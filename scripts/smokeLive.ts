import { AnalyzedBriefSchema } from "../shared/schema.js";

const DEFAULT_BASE_URL =
  process.argv[2] ||
  process.env.VITE_API_BASE_URL ||
  "https://tryhackingme.onrender.com";

const BAKERY_SAMPLE =
  "I need an online store for my bakery with 20 products, Razorpay payments, delivered in 3 weeks, budget 50k INR. I will provide the photos. Make it simple and user friendly. No blog needed.";

async function fetchJson(
  url: string,
  init?: RequestInit & { timeoutMs?: number }
): Promise<{ status: number; body: unknown }> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    init?.timeoutMs ?? 60_000
  );
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    const text = await res.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      // Keep raw text when response is not JSON
    }
    return { status: res.status, body };
  } finally {
    clearTimeout(timeout);
  }
}

async function runSmoke() {
  const base = DEFAULT_BASE_URL.replace(/\/+$/, "");
  console.log(`[smokeLive] Checking target API: ${base}`);

  // 1. Health check (allows up to 60s for Render free-tier cold start)
  const health = await fetchJson(`${base}/api/health`, { timeoutMs: 65_000 });
  if (
    health.status !== 200 ||
    typeof health.body !== "object" ||
    health.body === null ||
    (health.body as { ok?: unknown }).ok !== true
  ) {
    throw new Error(
      `Health check failed (${health.status}): ${JSON.stringify(health.body)}`
    );
  }
  console.log(
    `[PASS] GET /api/health -> 200`,
    JSON.stringify(health.body)
  );

  // 2. Functional local-only analysis check (bakery prompt)
  const analyze = await fetchJson(`${base}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: BAKERY_SAMPLE,
      strategy: "local-only",
    }),
  });
  if (analyze.status !== 200) {
    throw new Error(
      `POST /api/analyze failed (${analyze.status}): ${JSON.stringify(analyze.body)}`
    );
  }
  const parsed = AnalyzedBriefSchema.parse(analyze.body);
  const confirmedCategories = new Set(
    parsed.findings
      .filter((f) => f.status === "CONFIRMED")
      .map((f) => f.category)
  );
  if (
    !confirmedCategories.has("Budget") ||
    !confirmedCategories.has("Content Ownership") ||
    !confirmedCategories.has("Scope Constraint")
  ) {
    throw new Error(
      `Expected Budget, Content Ownership, and Scope Constraint CONFIRMED, got: ${[...confirmedCategories].join(", ")}`
    );
  }
  console.log(
    `[PASS] POST /api/analyze (local-only) -> 200 (${parsed.findings.filter((f) => f.status === "CONFIRMED").length} confirmed, ${parsed.checklist.length} checklist items)`
  );

  // 3a. Character limit check (exceeds 10,000-char schema limit -> HTTP 400)
  const overChars = await fetchJson(`${base}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: "a".repeat(10_500),
      strategy: "local-only",
    }),
  });
  const charErrMsg =
    typeof overChars.body === "object" && overChars.body !== null
      ? (overChars.body as { error?: unknown }).error
      : undefined;
  if (
    (overChars.status !== 400 && overChars.status !== 413) ||
    typeof charErrMsg !== "string" ||
    !charErrMsg.trim()
  ) {
    throw new Error(
      `Expected 400/413 with clear JSON error for >10k chars, got ${overChars.status}: ${JSON.stringify(overChars.body)}`
    );
  }
  console.log(
    `[PASS] POST /api/analyze (>10k chars) -> ${overChars.status}: "${charErrMsg}"`
  );

  // 3b. JSON body limit check (exceeds 32 KB Express body limit -> HTTP 413)
  const oversized = await fetchJson(`${base}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: "a".repeat(40_000),
      strategy: "local-only",
    }),
  });
  const errMsg =
    typeof oversized.body === "object" && oversized.body !== null
      ? (oversized.body as { error?: unknown }).error
      : undefined;
  if (oversized.status !== 413 || typeof errMsg !== "string" || !errMsg.trim()) {
    throw new Error(
      `Expected 413 with clear JSON error for >32KB payload, got ${oversized.status}: ${JSON.stringify(oversized.body)}`
    );
  }
  console.log(
    `[PASS] POST /api/analyze (>32KB body) -> ${oversized.status}: "${errMsg}"`
  );
}

runSmoke().catch((err) => {
  console.error("[FAIL] smokeLive:", err instanceof Error ? err.message : err);
  process.exit(1);
});
