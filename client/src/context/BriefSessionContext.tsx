import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from "react";
import type { ProviderPublicInfo } from "../../../shared/providerInfo.js";
import {
  AnalyzedBriefSchema,
  MAX_REQUEST_CHARS_DEFAULT,
  type AnalyzedBrief,
} from "../../../shared/schema.js";
import type { EditableBriefState } from "../utils/formatCopy.js";
import {
  appendFollowUpToEntry,
  composeProjectThreadText,
  createProjectHistoryEntry,
  type ProjectHistoryEntry,
} from "../utils/projectHistory.js";

declare const __INITIAL_PROVIDER__: ProviderPublicInfo;

declare global {
  interface Window {
    __BRIEFREADY_PROVIDER__?: ProviderPublicInfo;
  }
}

function getInitialProvider(): ProviderPublicInfo {
  if (typeof window !== "undefined" && window.__BRIEFREADY_PROVIDER__) {
    return window.__BRIEFREADY_PROVIDER__;
  }
  return __INITIAL_PROVIDER__;
}

interface BriefSessionContextValue {
  provider: ProviderPublicInfo;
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
  deleteProject: (projectId: string) => void;
  clearHistory: () => void;
}

const BriefSessionContext = createContext<BriefSessionContextValue | null>(null);

export function BriefSessionProvider({ children }: { children: ReactNode }) {
  const [provider, setProvider] = useState<ProviderPublicInfo>(getInitialProvider);
  const [history, setHistory] = useState<ProjectHistoryEntry[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const clearError = () => setErrorMessage(null);

  const analyzeText = async (rawText: string): Promise<string | null> => {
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
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: normalized }),
      });

      const body = (await response.json()) as Record<string, unknown>;
      if (!response.ok) {
        setErrorMessage(
          typeof body.error === "string"
            ? body.error
            : `Analysis failed with status ${response.status}.`
        );
        return null;
      }

      const validated: AnalyzedBrief = AnalyzedBriefSchema.parse(body);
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
    setErrorMessage(null);
    setIsLoading(true);
    try {
      const formData = new FormData();
      formData.append("audio", audioFile);
      if (fallbackTranscript) {
        formData.append("fallbackTranscript", fallbackTranscript);
      }

      const response = await fetch("/api/analyze", {
        method: "POST",
        body: formData,
      });

      const body = (await response.json()) as Record<string, unknown>;
      if (!response.ok) {
        setErrorMessage(
          typeof body.error === "string"
            ? body.error
            : `Audio analysis failed with status ${response.status}.`
        );
        return null;
      }

      const validated: AnalyzedBrief = AnalyzedBriefSchema.parse(body);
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
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: combinedText }),
      });

      const body = (await response.json()) as Record<string, unknown>;
      if (!response.ok) {
        setErrorMessage(
          typeof body.error === "string"
            ? body.error
            : `Follow-up analysis failed with status ${response.status}.`
        );
        return;
      }

      const validated: AnalyzedBrief = AnalyzedBriefSchema.parse(body);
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
