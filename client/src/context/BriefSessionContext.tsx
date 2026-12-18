import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  getProviderPublicInfo,
  type ProviderPublicInfo,
} from "../../../shared/providerInfo.js";
import {
  AnalyzedBriefSchema,
  MAX_REQUEST_CHARS_DEFAULT,
  type AnalysisStrategy,
  type AnalyzedBrief,
} from "../../../shared/schema.js";
import {
  getActiveUserAccount,
  loadUserProjects,
  loginDemoAccount,
  loginUserAccount,
  logoutUserAccount,
  registerUserAccount,
  saveUserProjects,
  type UserAccount,
} from "../utils/authStorage.js";
import {
  CLARIFY_CHANNEL_NAME,
  PENDING_FEEDBACK_PREFIX,
  PENDING_REPLY_PREFIX,
  applyClarificationDecisionToBrief,
  clearAllClarificationSnapshots,
  formatClientReplyForDisplay,
  parseClarificationReplyFlexible,
  queueClarificationReplyToBrief,
  removeClarificationSnapshotForProject,
  type AnswerReviewDecision,
  type ClientClarificationReply,
  type ClientFeedbackEntry,
} from "../utils/clarificationLink.js";
import {
  applyChangeRequestDecision,
  classifyChangeRequestAnalysis,
  lockProjectBriefScope,
  unlockProjectBriefScope,
  type ChangeRequestCandidateItem,
} from "../utils/changeRequestCheck.js";
import type {
  ChangeRequestDecision,
  EditableBriefState,
} from "../utils/formatCopy.js";
import {
  appendFollowUpToEntry,
  composeProjectThreadText,
  countStatuses,
  createProjectHistoryEntry,
  type ProjectHistoryEntry,
} from "../utils/projectHistory.js";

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
  return typeof __INITIAL_PROVIDER__ !== "undefined"
    ? __INITIAL_PROVIDER__
    : getProviderPublicInfo("mock");
}

export type BackendStatus = "checking" | "ready" | "waking" | "offline";

interface BriefSessionContextValue {
  provider: ProviderPublicInfo;
  strategy: AnalysisStrategy;
  setStrategy: (strategy: AnalysisStrategy) => void;
  backendStatus: BackendStatus;
  currentUser: UserAccount | null;
  registerUser: (params: {
    name: string;
    email: string;
    password: string;
  }) => Promise<{ ok: true; user: UserAccount } | { ok: false; error: string }>;
  loginUser: (params: {
    email: string;
    password: string;
  }) => Promise<{ ok: true; user: UserAccount } | { ok: false; error: string }>;
  loginDemoUser: () => UserAccount;
  logoutUser: () => void;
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
  ) => { ok: boolean; error?: string; queuedCount?: number };
  decidePendingClarificationAnswer: (
    projectId: string,
    reviewItemId: string,
    decision: AnswerReviewDecision,
    confirmedWording?: string
  ) => void;
  lockScope: (projectId: string) => void;
  unlockScope: (projectId: string) => void;
  checkChangeRequest: (
    projectId: string,
    newMessage: string
  ) => Promise<
    | {
        ok: true;
        items: ChangeRequestCandidateItem[];
        isDuplicateMessage: boolean;
      }
    | { ok: false; error: string }
  >;
  decideChangeRequestItem: (
    projectId: string,
    item: ChangeRequestCandidateItem,
    decision: ChangeRequestDecision,
    customChecklistTitle?: string
  ) => void;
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
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() =>
    getActiveUserAccount()
  );
  const [history, setHistory] = useState<ProjectHistoryEntry[]>(() => {
    const active = getActiveUserAccount();
    return active ? loadUserProjects(active.id) : [];
  });
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() => {
    const active = getActiveUserAccount();
    const initial = active ? loadUserProjects(active.id) : [];
    return initial[0]?.id ?? null;
  });
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Persist projects ONLY when user is logged in; clear guest storage when logged out
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem("briefready_browser_projects_v1");
      window.sessionStorage.removeItem("briefready_session_history_v1");
    } catch {
      // Ignore cleanup errors
    }
    if (currentUser) {
      saveUserProjects(currentUser.id, history);
    } else {
      clearAllClarificationSnapshots();
    }
  }, [history, currentUser]);

  // Listen for cross-tab Client Clarification submissions in real time
  useEffect(() => {
    if (typeof window === "undefined") return;

    const applyIncomingReply = (pid: string, reply: ClientClarificationReply) => {
      if (!pid || !reply) return;
      const key =
        reply.replyId ?? `${reply.respondedAt}_${reply.clientName ?? ""}`;

      setHistory((prev) => {
        const target = prev.find((e) => e.id === pid);
        if (!target) return prev;
        if (target.appliedReplyIds?.includes(key)) return prev;

        const hasContent =
          reply.answers.some((a) => a.answer.trim().length > 0) ||
          Boolean(reply.extraNotes?.trim());
        if (!hasContent) return prev;

        const now = new Date().toISOString();
        const { nextBrief, addedCount, replyMessageText } =
          queueClarificationReplyToBrief({
            prevBrief: target.brief,
            reply,
            nowIso: now,
          });
        if (addedCount === 0 && !reply.extraNotes?.trim()) return prev;
        const displayReplyText = formatClientReplyForDisplay(reply);

        const msgIndex = target.messages.length;
        const nextMessages = replyMessageText
          ? [
              ...target.messages,
              {
                id: `msg_${msgIndex + 1}`,
                label: "Client Clarification (Pending Review)",
                sourceType: "text" as const,
                text: replyMessageText,
                displayText: displayReplyText,
                timestamp: now,
                ...countStatuses(nextBrief),
              },
            ]
          : target.messages;

        const combinedText = composeProjectThreadText(
          nextMessages.map((m) => ({ label: m.label, text: m.text })),
          nextBrief.pendingAnswerReviews
        );

        return prev.map((entry) =>
          entry.id === pid
            ? {
                ...entry,
                updatedAt: now,
                submittedText: combinedText,
                messages: nextMessages,
                brief: nextBrief,
                appliedReplyIds: [...(entry.appliedReplyIds ?? []), key],
              }
            : entry
        );
      });

      try {
        window.localStorage.removeItem(`${PENDING_REPLY_PREFIX}${pid}`);
      } catch {
        // Ignore cleanup errors
      }
    };

    const applyIncomingFeedback = (pid: string, fb: ClientFeedbackEntry) => {
      if (!pid || !fb) return;
      setHistory((prev) =>
        prev.map((entry) => {
          if (entry.id !== pid) return entry;
          if (entry.clientFeedbacks?.some((f) => f.id === fb.id)) return entry;
          return {
            ...entry,
            clientFeedbacks: [...(entry.clientFeedbacks ?? []), fb],
          };
        })
      );
      try {
        window.localStorage.removeItem(`${PENDING_FEEDBACK_PREFIX}${pid}`);
      } catch {
        // Ignore cleanup errors
      }
    };

    // Consume any pending replies submitted while this tab wasn't mounted
    try {
      for (let i = 0; i < window.localStorage.length; i++) {
        const storageKey = window.localStorage.key(i);
        if (storageKey && storageKey.startsWith(PENDING_REPLY_PREFIX)) {
          const pid = storageKey.slice(PENDING_REPLY_PREFIX.length);
          const rawVal = window.localStorage.getItem(storageKey);
          if (rawVal) {
            const parsed = JSON.parse(rawVal) as ClientClarificationReply;
            applyIncomingReply(pid, parsed);
          }
        } else if (storageKey && storageKey.startsWith(PENDING_FEEDBACK_PREFIX)) {
          const pid = storageKey.slice(PENDING_FEEDBACK_PREFIX.length);
          const rawVal = window.localStorage.getItem(storageKey);
          if (rawVal) {
            const parsed = JSON.parse(rawVal) as ClientFeedbackEntry;
            applyIncomingFeedback(pid, parsed);
          }
        }
      }
    } catch {
      // Ignore storage read errors
    }

    const onStorage = (ev: StorageEvent) => {
      if (!ev.key || !ev.newValue) return;
      try {
        if (ev.key.startsWith(PENDING_REPLY_PREFIX)) {
          const pid = ev.key.slice(PENDING_REPLY_PREFIX.length);
          const parsed = JSON.parse(ev.newValue) as ClientClarificationReply;
          applyIncomingReply(pid, parsed);
        } else if (ev.key.startsWith(PENDING_FEEDBACK_PREFIX)) {
          const pid = ev.key.slice(PENDING_FEEDBACK_PREFIX.length);
          const parsed = JSON.parse(ev.newValue) as ClientFeedbackEntry;
          applyIncomingFeedback(pid, parsed);
        }
      } catch {
        // Ignore malformed storage payload
      }
    };
    window.addEventListener("storage", onStorage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(CLARIFY_CHANNEL_NAME);
      channel.onmessage = (
        ev: MessageEvent<{
          type?: string;
          pid?: string;
          reply?: ClientClarificationReply;
          feedback?: ClientFeedbackEntry;
        }>
      ) => {
        if (ev.data?.type === "clarify_reply" && ev.data.pid && ev.data.reply) {
          applyIncomingReply(ev.data.pid, ev.data.reply);
        } else if (
          ev.data?.type === "clarify_feedback" &&
          ev.data.pid &&
          ev.data.feedback
        ) {
          applyIncomingFeedback(ev.data.pid, ev.data.feedback);
        }
      };
    }

    return () => {
      window.removeEventListener("storage", onStorage);
      channel?.close();
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const controller = new AbortController();
    const wakeTimer = window.setTimeout(() => {
      setBackendStatus((prev) => (prev === "checking" ? "waking" : prev));
    }, 2000);
    const timeoutTimer = window.setTimeout(() => {
      controller.abort();
    }, 60000);

    const healthUrl = API_BASE ? `${API_BASE}/api/health` : "/api/health";
    fetch(healthUrl, { method: "GET", signal: controller.signal })
      .then(async (res) => {
        if (res.status < 500) {
          setBackendStatus("ready");
          const ctype = res.headers.get("content-type") ?? "";
          if (ctype.includes("application/json")) {
            const payload = (await res.json()) as { provider?: unknown };
            if (typeof payload.provider === "string") {
              setProvider(getProviderPublicInfo(payload.provider));
            }
          }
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
    const combinedText = composeProjectThreadText(
      nextMessages,
      target.brief.pendingAnswerReviews
    );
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
  ): { ok: boolean; error?: string; queuedCount?: number } => {
    const target = history.find((item) => item.id === projectId);
    if (!target) {
      return { ok: false, error: "Project not found in current session." };
    }

    const parsed =
      typeof rawOrReply === "string"
        ? parseClarificationReplyFlexible(
            rawOrReply,
            target.brief.questions,
            target.brief.projectTitle
          )
        : rawOrReply;
    if (!parsed) {
      return {
        ok: false,
        error:
          "Could not read client answers. Paste the return URL, token, JSON, or one answer per line.",
      };
    }

    const replyKey =
      parsed.replyId ?? `${parsed.respondedAt}_${parsed.clientName ?? ""}`;
    if (target.appliedReplyIds?.includes(replyKey)) {
      return { ok: true, queuedCount: 0 };
    }

    const nonEmptyCount = parsed.answers.filter((a) => a.answer.trim().length > 0).length;
    if (nonEmptyCount === 0 && !parsed.extraNotes?.trim()) {
      return {
        ok: false,
        error: "The imported client reply has no filled answers yet.",
      };
    }

    const now = new Date().toISOString();
    const { nextBrief, addedCount, replyMessageText } =
      queueClarificationReplyToBrief({
        prevBrief: target.brief,
        reply: parsed,
        nowIso: now,
      });
    const displayReplyText = formatClientReplyForDisplay(parsed);

    const msgIndex = target.messages.length;
    const nextMessages =
      addedCount > 0 && replyMessageText
        ? [
            ...target.messages,
            {
              id: `msg_${msgIndex + 1}`,
              label: "Client Clarification (Pending Review)",
              sourceType: "text" as const,
              text: replyMessageText,
              displayText: displayReplyText,
              timestamp: now,
              ...countStatuses(nextBrief),
            },
          ]
        : target.messages;

    const combinedText = composeProjectThreadText(
      nextMessages.map((m) => ({ label: m.label, text: m.text })),
      nextBrief.pendingAnswerReviews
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
              appliedReplyIds: [...(entry.appliedReplyIds ?? []), replyKey],
            }
          : entry
      )
    );
    return { ok: true, queuedCount: addedCount };
  };

  const decidePendingClarificationAnswer = (
    projectId: string,
    reviewItemId: string,
    decision: AnswerReviewDecision,
    confirmedWording?: string
  ) => {
    const now = new Date().toISOString();
    setHistory((prev) =>
      prev.map((entry) => {
        if (entry.id !== projectId) return entry;
        const exists = (entry.brief.pendingAnswerReviews ?? []).some(
          (item) => item.id === reviewItemId
        );
        if (!exists) return entry;

        const { nextBrief, diff } = applyClarificationDecisionToBrief({
          prevBrief: entry.brief,
          reviewItemId,
          decision,
          confirmedWording,
          nowIso: now,
        });

        const updatedMessages = entry.messages.map((m, idx) =>
          idx === entry.messages.length - 1
            ? { ...m, ...countStatuses(nextBrief) }
            : m
        );
        const combinedText = composeProjectThreadText(
          updatedMessages.map((m) => ({ label: m.label, text: m.text })),
          nextBrief.pendingAnswerReviews
        );

        return {
          ...entry,
          updatedAt: now,
          submittedText: combinedText || entry.submittedText,
          messages: updatedMessages,
          brief: nextBrief,
          scopeDiffs: [...(entry.scopeDiffs ?? []), diff],
        };
      })
    );
  };

  const lockScope = (projectId: string) => {
    const now = new Date().toISOString();
    setHistory((prev) =>
      prev.map((entry) =>
        entry.id === projectId
          ? { ...entry, updatedAt: now, brief: lockProjectBriefScope(entry.brief, now) }
          : entry
      )
    );
  };

  const unlockScope = (projectId: string) => {
    const now = new Date().toISOString();
    setHistory((prev) =>
      prev.map((entry) =>
        entry.id === projectId
          ? { ...entry, updatedAt: now, brief: unlockProjectBriefScope(entry.brief) }
          : entry
      )
    );
  };

  const checkChangeRequest = async (
    projectId: string,
    newMessage: string
  ): Promise<
    | {
        ok: true;
        items: ChangeRequestCandidateItem[];
        isDuplicateMessage: boolean;
      }
    | { ok: false; error: string }
  > => {
    const target = history.find((item) => item.id === projectId);
    if (!target || !target.brief.lockedScope) {
      return { ok: false, error: "Lock the project scope before checking change requests." };
    }
    const normalized = newMessage.replace(/\r\n/g, "\n").trim();
    if (!normalized) {
      return { ok: false, error: "Paste the client's new message before checking." };
    }
    if (normalized.length > MAX_REQUEST_CHARS_DEFAULT) {
      return {
        ok: false,
        error: `Message exceeds the ${MAX_REQUEST_CHARS_DEFAULT.toLocaleString()} character limit.`,
      };
    }

    // Send ONLY the new client message (never the old thread, never pending answers)
    try {
      const response = await fetch(ANALYZE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: normalized, strategy }),
      });

      const result = await parseAnalyzeApiResponse(response);
      if (!result.ok) {
        return { ok: false, error: result.error };
      }

      setBackendStatus("ready");
      if (!result.data.provider.name.includes("Fallback")) {
        setProvider(result.data.provider);
      }

      const classified = classifyChangeRequestAnalysis({
        newMessage: normalized,
        analysis: result.data,
        brief: target.brief,
      });

      return {
        ok: true,
        items: classified.items,
        isDuplicateMessage: classified.isDuplicateMessage,
      };
    } catch {
      return {
        ok: false,
        error:
          "Unable to check this message right now. Please check that the server is running and try again.",
      };
    }
  };

  const decideChangeRequestItem = (
    projectId: string,
    item: ChangeRequestCandidateItem,
    decision: ChangeRequestDecision,
    customChecklistTitle?: string
  ) => {
    const now = new Date().toISOString();
    setHistory((prev) =>
      prev.map((entry) => {
        if (entry.id !== projectId) return entry;
        const { nextBrief } = applyChangeRequestDecision({
          prevBrief: entry.brief,
          item,
          decision,
          customChecklistTitle,
          nowIso: now,
        });
        return {
          ...entry,
          updatedAt: now,
          brief: nextBrief,
        };
      })
    );
  };

  const deleteProject = (projectId: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== projectId));
    removeClarificationSnapshotForProject(projectId);
    if (activeProjectId === projectId) {
      setActiveProjectId(null);
    }
  };

  const clearHistory = () => {
    clearAllClarificationSnapshots();
    setHistory([]);
    setActiveProjectId(null);
  };

  const registerUser = async (params: {
    name: string;
    email: string;
    password: string;
  }) => {
    const result = await registerUserAccount(params);
    if (result.ok) {
      setCurrentUser(result.user);
      const userProjects = loadUserProjects(result.user.id);
      setHistory(userProjects);
      setActiveProjectId(userProjects[0]?.id ?? null);
    }
    return result;
  };

  const loginUser = async (params: { email: string; password: string }) => {
    const result = await loginUserAccount(params);
    if (result.ok) {
      setCurrentUser(result.user);
      const userProjects = loadUserProjects(result.user.id);
      setHistory(userProjects);
      setActiveProjectId(userProjects[0]?.id ?? null);
    }
    return result;
  };

  const loginDemoUser = () => {
    const demoUser = loginDemoAccount();
    setCurrentUser(demoUser);
    const userProjects = loadUserProjects(demoUser.id);
    setHistory(userProjects);
    setActiveProjectId(userProjects[0]?.id ?? null);
    return demoUser;
  };

  const logoutUser = () => {
    logoutUserAccount();
    clearAllClarificationSnapshots();
    setCurrentUser(null);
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
        currentUser,
        registerUser,
        loginUser,
        loginDemoUser,
        logoutUser,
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
        decidePendingClarificationAnswer,
        lockScope,
        unlockScope,
        checkChangeRequest,
        decideChangeRequestItem,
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
