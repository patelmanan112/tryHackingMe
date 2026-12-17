import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { ProviderPublicInfo } from "../../../shared/providerInfo.js";
import {
  AnalyzedBriefSchema,
  MAX_REQUEST_CHARS_DEFAULT,
  type AnalysisStrategy,
  type AnalyzedBrief,
} from "../../../shared/schema.js";
import {
  applyClarificationReplyToBrief,
  parseClarificationReplyInput,
  type ClientClarificationReply,
} from "../utils/clarificationLink.js";
import type { EditableBriefState } from "../utils/formatCopy.js";
import {
  appendFollowUpToEntry,
  composeProjectThreadText,
  countStatuses,
  createProjectHistoryEntry,
  type ProjectHistoryEntry,
} from "../utils/projectHistory.js";

const SESSION_HISTORY_KEY = "briefready_session_history_v1";

function loadSessionHistory(): ProjectHistoryEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(SESSION_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ProjectHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

declare const __INITIAL_PROVIDER__: ProviderPublicInfo;

declare global {
  interface Window {
    __BRIEFREADY_PROVIDER__?: ProviderPublicInfo;
  }
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");
const ANALYZE_ENDPOINT = `${API_BASE}/api/analyze`;

function getInitialProvider(): ProviderPublicInfo {
  if (typeof window !== "undefined" && window.__BRIEFREADY_PROVIDER__) {
    return window.__BRIEFREADY_PROVIDER__;
  }
  return __INITIAL_PROVIDER__;
}

export type BackendStatus = "checking" | "ready" | "waking" | "offline";

interface BriefSessionContextValue {
  provider: ProviderPublicInfo;
  strategy: AnalysisStrategy;
  setStrategy: (strategy: AnalysisStrategy) => void;
  backendStatus: BackendStatus;
  history: ProjectHistoryEntry[];
  activeProjectId: string | null;
  isLoading: boolean;
  errorMessage: string | null;
  clearError: () => void;
  setActiveProjectId: (id: string | null) => void;
  analyzeText: (rawText: string) => Promise<string | null>;
  analyzeAudio: (
    audioFile: File,
    fallbackTranscript?: string
  ) => Promise<string | null>;
  addFollowUpMessage: (projectId: string, rawReply: string) => Promise<void>;
  updateProjectBrief: (
    projectId: string,
    updater: (prev: EditableBriefState) => EditableBriefState
  ) => void;
  importClarificationReply: (
    projectId: string,
    rawOrReply: string | ClientClarificationReply
  ) => { ok: boolean; error?: string };
  deleteProject: (projectId: string) => void;
  clearHistory: () => void;
}

const BriefSessionContext = createContext<BriefSessionContextValue | null>(null);

function formatApiErrorMessage(
  response: Response,
  rawText: string,
  parsedBody: Record<string, unknown> | null
): string {
  if (parsedBody && typeof parsedBody.error === "string") {
    return parsedBody.error;
  }
  if (response.status >= 500 && !rawText.trim()) {
    return "Backend API server is not responding on port 3001. Run `npm run dev` (or `npm run dev:server`) and try again.";
  }
  return `Analysis failed with HTTP ${response.status}.`;
}

async function parseAnalyzeApiResponse(
  response: Response
): Promise<{ ok: true; data: AnalyzedBrief } | { ok: false; error: string }> {
  const rawText = await response.text();
  let parsedBody: Record<string, unknown> | null = null;
  if (rawText.trim()) {
    try {
      parsedBody = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      parsedBody = null;
    }
  }

  if (!response.ok) {
    return {
      ok: false,
      error: formatApiErrorMessage(response, rawText, parsedBody),
    };
  }

  if (!parsedBody) {
    return {
      ok: false,
      error: "Backend API returned an empty response. Check that `npm run dev:server` is running.",
    };
  }

  const result = AnalyzedBriefSchema.safeParse(parsedBody);
  if (!result.success) {
    return {
      ok: false,
      error: "Server returned an unexpected brief format. Please retry.",
    };
  }

  return { ok: true, data: result.data };
}

export function BriefSessionProvider({ children }: { children: ReactNode }) {
  const [provider, setProvider] = useState<ProviderPublicInfo>(getInitialProvider);
  const [strategy, setStrategy] = useState<AnalysisStrategy>("local-first");
  const [backendStatus, setBackendStatus] = useState<BackendStatus>("checking");
  const [history, setHistory] = useState<ProjectHistoryEntry[]>(loadSessionHistory);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() => {
    const initial = loadSessionHistory();
    return initial[0]?.id ?? null;
  });
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.sessionStorage.setItem(SESSION_HISTORY_KEY, JSON.stringify(history));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [history]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const controller = new AbortController();
    const wakeTimer = window.setTimeout(() => {
      setBackendStatus((prev) => (prev === "checking" ? "waking" : prev));
    }, 2000);
    const timeoutTimer = window.setTimeout(() => {
      controller.abort();
    }, 60000);

    const healthUrl = API_BASE ? `${API_BASE}/` : "/";
    fetch(healthUrl, { method: "GET", signal: controller.signal })
      .then((res) => {
        if (res.status < 500) {
          setBackendStatus("ready");
        } else {
          setBackendStatus("waking");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setBackendStatus("offline");
        }
      })
      .finally(() => {
        window.clearTimeout(wakeTimer);
        window.clearTimeout(timeoutTimer);
      });

    return () => {
      window.clearTimeout(wakeTimer);
      window.clearTimeout(timeoutTimer);
      controller.abort();
    };
  }, []);

  const clearError = () => setErrorMessage(null);

  const analyzeText = async (rawText: string): Promise<string | null> => {
    if (isLoading) return null;
    setErrorMessage(null);
    const normalized = rawText.replace(/\r\n/g, "\n");
    if (!normalized.trim()) {
      setErrorMessage("Please paste a client request before analyzing.");
      return null;
    }
    if (normalized.length > MAX_REQUEST_CHARS_DEFAULT) {
      setErrorMessage(
        `Request exceeds the ${MAX_REQUEST_CHARS_DEFAULT.toLocaleString()} character limit.`
      );
      return null;
    }

    setIsLoading(true);
    try {
      const response = await fetch(ANALYZE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: normalized, strategy }),
      });

      const result = await parseAnalyzeApiResponse(response);
      if (!result.ok) {
        setErrorMessage(result.error);
        return null;
      }

      const validated = result.data;
      setBackendStatus("ready");
      if (!validated.provider.name.includes("Fallback")) {
        setProvider(validated.provider);
      }
      const newId = `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const entry = createProjectHistoryEntry({
        id: newId,
        submittedText: normalized,
        rawMessageText: normalized,
        validated,
      });
      setHistory((prev) => [entry, ...prev]);
      setActiveProjectId(newId);
      return newId;
    } catch {
      setErrorMessage(
        "Unable to analyze the request right now. Please check that the server is running and try again."
      );
      return null;
    } finally {
      setIsLoading(false);
    }
  };

  const analyzeAudio = async (
    audioFile: File,
    fallbackTranscript?: string
  ): Promise<string | null> => {
    if (isLoading) return null;
    setErrorMessage(null);
    setIsLoading(true);
    try {
      const formData = new FormData();
      formData.append("audio", audioFile);
      formData.append("strategy", strategy);
      if (fallbackTranscript) {
        formData.append("fallbackTranscript", fallbackTranscript);
      }

      const response = await fetch(ANALYZE_ENDPOINT, {
        method: "POST",
        body: formData,
      });

      const result = await parseAnalyzeApiResponse(response);
      if (!result.ok) {
        setErrorMessage(result.error);
        return null;
      }

      const validated = result.data;
      setBackendStatus("ready");
      if (!validated.provider.name.includes("Fallback")) {
        setProvider(validated.provider);
      }
      const transcriptText = validated.transcript ?? "";
      const newId = `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const entry = createProjectHistoryEntry({
        id: newId,
        submittedText: transcriptText,
        rawMessageText: transcriptText,
        validated,
      });
      setHistory((prev) => [entry, ...prev]);
      setActiveProjectId(newId);
      return newId;
    } catch {
      setErrorMessage(
        "Unable to transcribe and analyze the audio right now. Please check that the server is running and try again."
      );
      return null;
    } finally {
      setIsLoading(false);
    }
  };

  const addFollowUpMessage = async (projectId: string, rawReply: string) => {
    if (isLoading) return;
    const target = history.find((item) => item.id === projectId);
    if (!target) return;

    setErrorMessage(null);
    const normalizedReply = rawReply.replace(/\r\n/g, "\n").trim();
    const nextMessages = [
      ...target.messages.map((m) => ({ label: m.label, text: m.text })),
      {
        label: `Follow-up #${target.messages.length}`,
        text: normalizedReply,
      },
    ];
    const combinedText = composeProjectThreadText(nextMessages);
    if (combinedText.length > MAX_REQUEST_CHARS_DEFAULT) {
      setErrorMessage(
        `Combined project thread exceeds the ${MAX_REQUEST_CHARS_DEFAULT.toLocaleString()} character limit.`
      );
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch(ANALYZE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: combinedText, strategy }),
      });

      const result = await parseAnalyzeApiResponse(response);
      if (!result.ok) {
        setErrorMessage(result.error);
        return;
      }

      const validated = result.data;
      setBackendStatus("ready");
      if (!validated.provider.name.includes("Fallback")) {
        setProvider(validated.provider);
      }
      const updated = appendFollowUpToEntry({
        entry: target,
        newMessageText: normalizedReply,
        newMessageSourceType: "text",
        combinedSubmittedText: combinedText,
        validated,
      });
      setHistory((prev) =>
        prev.map((item) => (item.id === projectId ? updated : item))
      );
    } catch {
      setErrorMessage(
        "Unable to update the project with this follow-up right now."
      );
    } finally {
      setIsLoading(false);
    }
  };

  const updateProjectBrief = (
    projectId: string,
    updater: (prev: EditableBriefState) => EditableBriefState
  ) => {
    const now = new Date().toISOString();
    setHistory((prev) =>
      prev.map((entry) =>
        entry.id === projectId
          ? { ...entry, updatedAt: now, brief: updater(entry.brief) }
          : entry
      )
    );
  };

  const importClarificationReply = (
    projectId: string,
    rawOrReply: string | ClientClarificationReply
  ): { ok: boolean; error?: string } => {
    const target = history.find((item) => item.id === projectId);
    if (!target) {
      return { ok: false, error: "Project not found in current session." };
    }

    const parsed =
      typeof rawOrReply === "string"
        ? parseClarificationReplyInput(rawOrReply)
        : rawOrReply;
    if (!parsed) {
      return {
        ok: false,
        error:
          "Invalid clarification reply format. Paste the BRIEFREADY_REPLY_V1 token, JSON, or return link.",
      };
    }

    const nonEmptyCount = parsed.answers.filter((a) => a.answer.trim().length > 0).length;
    if (nonEmptyCount === 0 && !parsed.extraNotes?.trim()) {
      return {
        ok: false,
        error: "The imported client reply has no filled answers yet.",
      };
    }

    const now = new Date().toISOString();
    const { nextBrief, diff, replyMessageText } = applyClarificationReplyToBrief({
      prevBrief: target.brief,
      reply: parsed,
      nowIso: now,
    });

    const msgIndex = target.messages.length;
    const nextMessages = replyMessageText
      ? [
          ...target.messages,
          {
            id: `msg_${msgIndex + 1}`,
            label: "Client Clarification",
            sourceType: "text" as const,
            text: replyMessageText,
            timestamp: now,
            ...countStatuses(nextBrief),
          },
        ]
      : target.messages;

    const combinedText = composeProjectThreadText(
      nextMessages.map((m) => ({ label: m.label, text: m.text }))
    );

    setHistory((prev) =>
      prev.map((entry) =>
        entry.id === projectId
          ? {
              ...entry,
              updatedAt: now,
              submittedText: combinedText,
              messages: nextMessages,
              brief: nextBrief,
              scopeDiffs: [...(entry.scopeDiffs ?? []), diff],
            }
          : entry
      )
    );
    return { ok: true };
  };

  const deleteProject = (projectId: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== projectId));
    if (activeProjectId === projectId) {
      setActiveProjectId(null);
    }
  };

  const clearHistory = () => {
    setHistory([]);
    setActiveProjectId(null);
  };

  return (
    <BriefSessionContext.Provider
      value={{
        provider,
        strategy,
        setStrategy,
        backendStatus,
        history,
        activeProjectId,
        isLoading,
        errorMessage,
        clearError,
        setActiveProjectId,
        analyzeText,
        analyzeAudio,
        addFollowUpMessage,
        updateProjectBrief,
        importClarificationReply,
        deleteProject,
        clearHistory,
      }}
    >
      {children}
    </BriefSessionContext.Provider>
  );
}

export function useBriefSession() {
  const ctx = useContext(BriefSessionContext);
  if (!ctx) {
    throw new Error("useBriefSession must be used inside BriefSessionProvider.");
  }
  return ctx;
}
