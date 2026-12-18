import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  AnalysisStrategySchema,
  MAX_AUDIO_BYTES_DEFAULT,
  MAX_REQUEST_CHARS_DEFAULT,
  createAnalyzeInputSchema,
  type AnalysisStrategy,
} from "../shared/schema.js";
import {
  GeminiLlmAdapter,
  MockLlmAdapter,
  createLlmAdapter,
} from "./adapters/index.js";
import {
  type LlmAdapter,
  ProviderConfigurationError,
  ProviderUpstreamError,
} from "./adapters/types.js";
import { createRateLimiter } from "./middleware/rateLimiter.js";
import {
  MalformedModelOutputError,
  analyzeAudioRequest,
  analyzeClientRequest,
} from "./services/analyzeService.js";

export interface AppConfig {
  adapter?: LlmAdapter;
  fallbackAdapter?: LlmAdapter | null;
  geminiAdapter?: LlmAdapter;
  corsOrigin?: string;
  maxRequestChars?: number;
  maxAudioBytes?: number;
  jsonBodyLimit?: string;
  rateLimitWindowMs?: number;
  rateLimitMax?: number;
  trustProxy?: number;
  serveStatic?: boolean;
}

function resolveTrustProxy(raw: number | string | undefined): number {
  if (typeof raw === "number") {
    return Number.isInteger(raw) && raw >= 0 ? raw : 0;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed)) {
      return Number.parseInt(trimmed, 10);
    }
  }
  return 0;
}

function isAllowedAudioMime(mime: string): boolean {
  const base = mime.split(";")[0]?.trim().toLowerCase() ?? "";
  return (
    base.startsWith("audio/") ||
    base === "video/webm" ||
    base === "application/ogg"
  );
}

export function createApp(config: AppConfig = {}) {
  const app = express();
  app.disable("x-powered-by");
  const trustProxyHops = resolveTrustProxy(
    config.trustProxy !== undefined ? config.trustProxy : process.env.TRUST_PROXY
  );
  app.set("trust proxy", trustProxyHops);

  const adapter = config.adapter ?? createLlmAdapter();
  const fallbackAdapter =
    config.fallbackAdapter !== undefined
      ? config.fallbackAdapter ?? undefined
      : adapter.info.isExternal
        ? new MockLlmAdapter()
        : undefined;
  const localAdapter =
    adapter.info.id === "mock"
      ? adapter
      : (fallbackAdapter ?? new MockLlmAdapter());
  const externalBackupAdapter =
    config.geminiAdapter ??
    (adapter.info.isExternal ? adapter : new GeminiLlmAdapter());

  function resolveExecutionPlan(strategy?: AnalysisStrategy) {
    if (strategy === "local-only") {
      return {
        primary: localAdapter,
        fallback: undefined,
        gemini: undefined,
        strategy: "local-only" as const,
      };
    }
    if (strategy === "local-first") {
      return {
        primary: localAdapter,
        fallback: undefined,
        gemini: externalBackupAdapter,
        strategy: "local-first" as const,
      };
    }
    if (strategy === "gemini-first") {
      return {
        primary: adapter.info.isExternal ? adapter : externalBackupAdapter,
        fallback: localAdapter,
        gemini: externalBackupAdapter,
        strategy: "gemini-first" as const,
      };
    }
    return {
      primary: adapter,
      fallback: fallbackAdapter,
      gemini: undefined,
      strategy: undefined,
    };
  }
  const maxRequestChars =
    config.maxRequestChars ??
    (Number(process.env.MAX_REQUEST_CHARS) || MAX_REQUEST_CHARS_DEFAULT);
  const maxAudioBytes = config.maxAudioBytes ?? MAX_AUDIO_BYTES_DEFAULT;
  const inputSchema = createAnalyzeInputSchema(maxRequestChars);
  const jsonBodyLimit = config.jsonBodyLimit ?? "32kb";

  const rateLimitWindowMs =
    config.rateLimitWindowMs ??
    (Number(process.env.RATE_LIMIT_WINDOW_MS) || 60_000);
  const rateLimitMax =
    config.rateLimitMax ?? (Number(process.env.RATE_LIMIT_MAX) || 20);

  // In-memory multer upload for audio files/recordings (never written to disk)
  const audioUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxAudioBytes,
      files: 1,
    },
    fileFilter: (_req, file, cb) => {
      if (isAllowedAudioMime(file.mimetype)) {
        cb(null, true);
      } else {
        cb(
          new Error(
            `Unsupported audio type "${file.mimetype}". Upload an audio file (mp3, wav, webm, m4a, ogg).`
          )
        );
      }
    },
  }).single("audio");

  // Basic security headers & CORS (supports split Vercel frontend + Render/Railway backend)
  const rawCorsOrigin = (config.corsOrigin ?? process.env.CORS_ORIGIN ?? "*").trim();
  const allowedOrigins = rawCorsOrigin
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");

    const requestOrigin = req.headers.origin?.replace(/\/+$/, "");
    if (allowedOrigins.includes("*")) {
      res.setHeader("Access-Control-Allow-Origin", "*");
    } else if (requestOrigin && allowedOrigins.includes(requestOrigin)) {
      res.setHeader("Access-Control-Allow-Origin", requestOrigin);
      res.setHeader("Vary", "Origin");
    }
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");

    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: jsonBodyLimit }));

  // Handle oversized or invalid JSON payloads without logging body text
  app.use(
    (
      err: Error & { type?: string; status?: number },
      _req: Request,
      res: Response,
      next: NextFunction
    ) => {
      if (err.type === "entity.too.large" || err.status === 413) {
        res.status(413).json({
          error: `Request payload exceeds maximum allowed size (${jsonBodyLimit}).`,
          code: "PAYLOAD_TOO_LARGE",
        });
        return;
      }
      if (err instanceof SyntaxError && "body" in err) {
        res.status(400).json({
          error: "Invalid JSON request body.",
          code: "INVALID_JSON",
        });
        return;
      }
      next(err);
    }
  );

  const analyzeRateLimiter = createRateLimiter({
    windowMs: rateLimitWindowMs,
    maxRequests: rateLimitMax,
  });

  function maybeParseAudioMultipart(
    req: Request,
    res: Response,
    next: NextFunction
  ): void {
    if (!req.is("multipart/form-data")) {
      next();
      return;
    }

    audioUpload(req, res, (err: unknown) => {
      if (!err) {
        next();
        return;
      }
      if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
        const maxMb = Math.round((maxAudioBytes / (1024 * 1024)) * 10) / 10;
        res.status(413).json({
          error: `Audio file exceeds the ${maxMb} MB limit.`,
          code: "AUDIO_TOO_LARGE",
        });
        return;
      }
      const message =
        err instanceof Error ? err.message : "Invalid audio upload.";
      res.status(400).json({
        error: message,
        code: "INVALID_AUDIO_UPLOAD",
      });
    });
  }

  // Dedicated health check endpoint for uptime monitors and cold-start wake-up checks
  app.get("/api/health", (_req: Request, res: Response) => {
    res.status(200).json({
      ok: true,
      service: "BriefReady API",
      provider: adapter.info.id,
      uptimeSec: Math.round(process.uptime()),
    });
  });

  // Single backend API endpoint: POST /api/analyze (accepts JSON text OR multipart audio)
  app.post(
    "/api/analyze",
    analyzeRateLimiter,
    maybeParseAudioMultipart,
    async (req: Request, res: Response) => {
      try {
        if (req.is("multipart/form-data")) {
          const file = req.file;
          if (!file || file.buffer.byteLength === 0) {
            res.status(400).json({
              error: "Please record or upload a non-empty audio file.",
              code: "INVALID_AUDIO_UPLOAD",
            });
            return;
          }

          const fallbackTranscript =
            typeof req.body?.fallbackTranscript === "string"
              ? req.body.fallbackTranscript
              : undefined;
          const strategyParsed = AnalysisStrategySchema.safeParse(
            req.body?.strategy
          );
          const plan = resolveExecutionPlan(
            strategyParsed.success ? strategyParsed.data : undefined
          );

          // Privacy rule: never log audio bytes or transcribed text
          const result = await analyzeAudioRequest(
            file.buffer,
            file.mimetype,
            plan.primary,
            {
              fileName: file.originalname,
              fallbackTranscript,
              maxTranscriptChars: maxRequestChars,
              strategy: plan.strategy,
              fallbackAdapter: plan.fallback,
              geminiAdapter: plan.gemini,
            }
          );
          res.status(200).json(result);
          return;
        }

        const parsed = inputSchema.safeParse(req.body);
        if (!parsed.success) {
          const message =
            parsed.error.issues[0]?.message ?? "Invalid analysis request.";
          res.status(400).json({
            error: message,
            code: "INVALID_INPUT",
          });
          return;
        }

        const plan = resolveExecutionPlan(parsed.data.strategy);

        // Privacy rule: never log req.body.text or client wording
        const result = await analyzeClientRequest(
          parsed.data.text,
          plan.primary,
          {
            sourceType: "text",
            strategy: plan.strategy,
            fallbackAdapter: plan.fallback,
            geminiAdapter: plan.gemini,
          }
        );
        res.status(200).json(result);
      } catch (error) {
        if (error instanceof MalformedModelOutputError) {
          console.error(
            `[analyze] code=${error.code} attempts=${error.attempts}`
          );
          res.status(502).json({
            error: error.message,
            code: error.code,
            details: error.validationSummary,
          });
          return;
        }
        if (error instanceof ProviderConfigurationError) {
          console.error("[analyze] code=PROVIDER_CONFIG_ERROR");
          res.status(503).json({
            error: error.message,
            code: "PROVIDER_NOT_CONFIGURED",
          });
          return;
        }
        if (error instanceof ProviderUpstreamError) {
          console.error("[analyze] code=PROVIDER_UPSTREAM_ERROR");
          res.status(error.statusCode).json({
            error: error.message,
            code: "PROVIDER_ERROR",
          });
          return;
        }

        console.error("[analyze] code=INTERNAL_ERROR");
        res.status(500).json({
          error: "Unexpected error while analyzing the request.",
          code: "INTERNAL_ERROR",
        });
      }
    }
  );

  // Serve built frontend in production when present; otherwise return health JSON on /
  const shouldServeStatic =
    config.serveStatic ?? process.env.NODE_ENV === "production";
  let servingStatic = false;
  if (shouldServeStatic) {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const cwdDistDir = path.resolve(process.cwd(), "client", "dist");
    const relativeDistDir = path.resolve(__dirname, "..", "client", "dist");
    const distDir = fs.existsSync(path.join(cwdDistDir, "index.html"))
      ? cwdDistDir
      : relativeDistDir;
    const indexPath = path.join(distDir, "index.html");

    if (fs.existsSync(indexPath)) {
      servingStatic = true;
      app.use(express.static(distDir));
      app.get("*", (_req: Request, res: Response) => {
        const html = fs.readFileSync(indexPath, "utf8");
        const serialized = JSON.stringify(adapter.info).replace(
          /</g,
          "\\u003c"
        );
        const injected = html.replace(
          "</head>",
          `<script>window.__BRIEFREADY_PROVIDER__=${serialized};</script></head>`
        );
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.send(injected);
      });
    }
  }

  if (!servingStatic) {
    app.get("/", (_req: Request, res: Response) => {
      res.status(200).json({
        ok: true,
        service: "BriefReady API",
        provider: adapter.info.id,
      });
    });
  }

  return app;
}
