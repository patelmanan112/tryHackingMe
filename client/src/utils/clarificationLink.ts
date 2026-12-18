import type { BlockerLevel, Finding, FindingStatus } from "../../../shared/schema.js";
import type { AnsweredQuestionRecord, EditableBriefState } from "./formatCopy.js";

export const CLARIFY_CHANNEL_NAME = "briefready_clarify";
export const PENDING_REPLY_PREFIX = "briefready_pending_reply_";
export const PENDING_FEEDBACK_PREFIX = "briefready_pending_feedback_";

export interface ClientFeedbackEntry {
  id: string;
  rating: number;
  label: string;
  comment: string;
  submittedAt: string;
}

export interface ClarificationSnapshot {
  v: 1;
  projectTitle: string;
  summary: string;
  originalMessage?: string;
  confirmedPoints: Array<{ id: string; category: string; text: string }>;
  questions: Array<{
    id: string;
    rank: number;
    blockerLevel: BlockerLevel;
    question: string;
    rationale: string;
    findingId?: string;
  }>;
}

export interface ClientClarificationAnswer {
  questionId: string;
  findingId?: string;
  question: string;
  answer: string;
}

export interface ClientClarificationReply {
  v: 1;
  replyId?: string;
  projectTitle: string;
  respondedAt: string;
  clientName?: string;
  answers: ClientClarificationAnswer[];
  extraNotes?: string;
}

export interface ScopeDiffEntry {
  id: string;
  appliedAt: string;
  decision?: AnswerReviewDecision;
  question?: string;
  clientAnswer?: string;
  clientName?: string;
  beforeClarityPct: number;
  afterClarityPct: number;
  resolvedFindings: Array<{
    findingId: string;
    category: string;
    previousStatus: FindingStatus;
    newStatus: FindingStatus;
    answer: string;
  }>;
  addedChecklistTitles: string[];
  clearedQuestionCount: number;
  extraNotes?: string;
}

export type AnswerReviewDecision = "confirm" | "exclude" | "keep_open";

export interface PendingAnswerReviewItem {
  id: string;
  replyId: string;
  questionId: string;
  findingId?: string;
  findingCategory?: string;
  question: string;
  clientAnswer: string;
  clientName?: string;
  clientMessage?: string;
  respondedAt: string;
  suggestedKind: ClarificationAnswerKind;
  status: "pending" | "decided";
  decision?: AnswerReviewDecision;
  confirmedWording?: string;
  decidedAt?: string;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(token: string): Uint8Array {
  const padded = token.replace(/-/g, "+").replace(/_/g, "/");
  const mod = padded.length % 4;
  const normalized = mod === 0 ? padded : `${padded}${"=".repeat(4 - mod)}`;
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

const CLARIFY_SNAPSHOT_PREFIX = "briefready_clarify_snap_";

export function buildClarificationSnapshot(
  brief: EditableBriefState,
  originalMessage?: string
): ClarificationSnapshot {
  const confirmedPoints = brief.findings
    .filter((f) => f.status === "CONFIRMED")
    .slice(0, 12)
    .map((f) => ({
      id: f.id,
      category: f.category,
      text: f.quotes[0] ? `"${f.quotes[0]}" — ${f.explanation}` : f.explanation,
    }));

  return {
    v: 1,
    projectTitle: brief.projectTitle,
    summary: brief.summary,
    originalMessage: originalMessage?.trim() || undefined,
    confirmedPoints,
    questions: brief.questions.map((q) => ({
      id: q.id,
      rank: q.rank,
      blockerLevel: q.blockerLevel,
      question: q.question,
      rationale: q.rationale,
      findingId: q.findingId,
    })),
  };
}

export function saveClarificationSnapshotForProject(
  projectId: string,
  brief: EditableBriefState,
  originalMessage?: string
): void {
  if (!projectId || typeof window === "undefined") return;
  try {
    const snap = buildClarificationSnapshot(brief, originalMessage);
    window.localStorage.setItem(
      `${CLARIFY_SNAPSHOT_PREFIX}${projectId}`,
      JSON.stringify(snap)
    );
  } catch {
    // Ignore storage quota issues
  }
}

export interface StorageLikeMinimal {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly length?: number;
  key?: (index: number) => string | null;
}

export function loadClarificationSnapshotForProject(
  projectId: string,
  storage?: StorageLikeMinimal | null
): ClarificationSnapshot | null {
  if (!projectId) return null;
  const store =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  if (!store) return null;
  try {
    const raw = store.getItem(`${CLARIFY_SNAPSHOT_PREFIX}${projectId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ClarificationSnapshot>;
    if (
      parsed.v !== 1 ||
      typeof parsed.projectTitle !== "string" ||
      !Array.isArray(parsed.questions)
    ) {
      return null;
    }
    return {
      v: 1,
      projectTitle: parsed.projectTitle,
      summary: typeof parsed.summary === "string" ? parsed.summary : "",
      originalMessage:
        typeof parsed.originalMessage === "string"
          ? parsed.originalMessage
          : undefined,
      confirmedPoints: Array.isArray(parsed.confirmedPoints)
        ? parsed.confirmedPoints
        : [],
      questions: parsed.questions,
    };
  } catch {
    return null;
  }
}

export function removeClarificationSnapshotForProject(
  projectId: string,
  storage?: StorageLikeMinimal | null
): void {
  if (!projectId) return;
  const store =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  if (!store) return;
  try {
    store.removeItem(`${CLARIFY_SNAPSHOT_PREFIX}${projectId}`);
    store.removeItem(`${PENDING_REPLY_PREFIX}${projectId}`);
    store.removeItem(`${PENDING_FEEDBACK_PREFIX}${projectId}`);
  } catch {
    // Ignore cleanup errors
  }
}

export function clearAllClarificationSnapshots(
  storage?: StorageLikeMinimal | null
): void {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  if (!store) return;
  try {
    if (typeof store.length === "number" && typeof store.key === "function") {
      const toDelete: string[] = [];
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (
          key &&
          (key.startsWith(CLARIFY_SNAPSHOT_PREFIX) ||
            key.startsWith(PENDING_REPLY_PREFIX) ||
            key.startsWith(PENDING_FEEDBACK_PREFIX))
        ) {
          toDelete.push(key);
        }
      }
      for (const k of toDelete) {
        store.removeItem(k);
      }
    }
  } catch {
    // Ignore cleanup errors
  }
}

export function canSyncReplyInCurrentBrowser(
  projectId: string,
  storage?: StorageLikeMinimal | null
): boolean {
  if (!projectId) return false;
  return loadClarificationSnapshotForProject(projectId, storage) !== null;
}

export type ClarifySnapshotState =
  | { kind: "loaded"; snapshot: ClarificationSnapshot }
  | { kind: "sample" }
  | { kind: "invalid" };

export function resolveClarifySnapshotState(params: {
  projectId: string;
  token: string;
  storage?: StorageLikeMinimal | null;
}): ClarifySnapshotState {
  const cleanPid = params.projectId.trim();
  const cleanToken = params.token.trim();

  if (cleanPid) {
    const fromStorage = loadClarificationSnapshotForProject(cleanPid, params.storage);
    if (fromStorage) {
      return { kind: "loaded", snapshot: fromStorage };
    }
  }

  if (cleanToken) {
    const fromToken = decodeClarificationSnapshot(cleanToken);
    if (fromToken) {
      return { kind: "loaded", snapshot: fromToken };
    }
  }

  if (cleanPid || cleanToken) {
    return { kind: "invalid" };
  }

  return { kind: "sample" };
}

export function buildClarifyStatusMessages(params: {
  syncedConnected: boolean;
  projectTitle: string;
  rating: number;
  hasClientMessage?: boolean;
}) {
  const { syncedConnected, projectTitle, rating, hasClientMessage } = params;
  if (syncedConnected) {
    return {
      popupTitle: "Answers connected to BriefReady!",
      popupBody:
        "Your answers and message have been queued in the open BriefReady review panel in this browser (nothing is confirmed until your lead reviews them).",
      inlineStatus: "Answers connected to BriefReady review queue!",
      feedbackNotice:
        "Thank you! Your feedback has been synced to the open BriefReady workspace.",
      thankYouEyebrow: "Submission Complete",
      thankYouHeadline: "Thank you! Everything has been submitted.",
      thankYouBody: `Your scope answers${hasClientMessage ? ", client message," : ""} and ${rating}/5 feedback for ${projectTitle} have been sent to your project lead's review queue in this browser. You can safely close this window.`,
    };
  }

  return {
    popupTitle: "Answers ready — not sent yet",
    popupBody:
      "Your answers are NOT sent yet because this link is on a separate device or browser session. Copy the return link below and send it back to your project lead.",
    inlineStatus: "Saved locally — not sent yet. Copy return link to send.",
    feedbackNotice:
      "Feedback saved on this page — NOT sent automatically. Send the Copy return link below to your project lead.",
    thankYouEyebrow: "Ready to Send",
    thankYouHeadline: "Answers ready — copy the return link to send",
    thankYouBody: `Your answers${hasClientMessage ? ", message," : ""} and ${rating}/5 feedback for ${projectTitle} are NOT sent automatically. Copy and send the return link below to your project lead.`,
  };
}

const LEVEL_CHAR_TO_FULL: Record<string, BlockerLevel> = {
  c: "critical",
  h: "high",
  m: "medium",
  l: "low",
};

export function encodeClarificationSnapshot(
  brief: EditableBriefState
): string {
  // Compact tuple payload keeps shareable URLs much shorter (~70% smaller)
  const confirmedLabels = brief.findings
    .filter((f) => f.status === "CONFIRMED")
    .slice(0, 6)
    .map((f) => f.quotes[0] ?? f.category);

  const compactQuestions = brief.questions.map((q) => [
    q.id,
    q.rank,
    q.blockerLevel[0] ?? "h",
    q.question,
    q.findingId ?? "",
  ]);

  const compactPayload = [
    2,
    brief.projectTitle.slice(0, 80),
    confirmedLabels,
    compactQuestions,
  ];
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(compactPayload)));
}

export function decodeClarificationSnapshot(
  token: string
): ClarificationSnapshot | null {
  try {
    const clean = token.trim();
    if (!clean) return null;
    const json = new TextDecoder().decode(base64UrlToBytes(clean));
    const parsed = JSON.parse(json) as unknown;

    // Support compact v2 tuple format
    if (Array.isArray(parsed) && parsed[0] === 2 && typeof parsed[1] === "string") {
      const confirmedLabels = Array.isArray(parsed[2]) ? (parsed[2] as string[]) : [];
      const rawQuestions = Array.isArray(parsed[3]) ? (parsed[3] as unknown[][]) : [];
      return {
        v: 1,
        projectTitle: parsed[1],
        summary: "",
        confirmedPoints: confirmedLabels.map((label, idx) => ({
          id: `c${idx + 1}`,
          category: "Confirmed",
          text: String(label),
        })),
        questions: rawQuestions.map((row, idx) => ({
          id: String(row[0] ?? `q${idx + 1}`),
          rank: Number(row[1] ?? idx + 1),
          blockerLevel: LEVEL_CHAR_TO_FULL[String(row[2] ?? "h")] ?? "high",
          question: String(row[3] ?? ""),
          rationale: "Needed to finalize scope and quote accurately.",
          findingId: row[4] ? String(row[4]) : undefined,
        })),
      };
    }

    // Legacy v1 JSON object format
    const obj = parsed as Partial<ClarificationSnapshot>;
    if (
      obj.v !== 1 ||
      typeof obj.projectTitle !== "string" ||
      !Array.isArray(obj.questions)
    ) {
      return null;
    }
    return {
      v: 1,
      projectTitle: obj.projectTitle,
      summary: typeof obj.summary === "string" ? obj.summary : "",
      confirmedPoints: Array.isArray(obj.confirmedPoints)
        ? obj.confirmedPoints
        : [],
      questions: obj.questions,
    };
  } catch {
    return null;
  }
}

export const REPLY_PREFIX = "BRIEFREADY_REPLY_V1:";

export function encodeClarificationReplyToken(
  reply: ClientClarificationReply
): string {
  const compact = [
    2,
    reply.replyId ?? `rep_${Date.now()}`,
    reply.clientName ?? "",
    reply.answers
      .filter((a) => a.answer.trim().length > 0)
      .map((a) => [a.questionId, a.findingId ?? "", a.question, a.answer]),
    reply.extraNotes ?? "",
  ];
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(compact)));
}

export function encodeClarificationReplyBlock(
  reply: ClientClarificationReply
): string {
  return `${REPLY_PREFIX}${encodeClarificationReplyToken(reply)}`;
}

function decodeReplyTokenPayload(rawToken: string): ClientClarificationReply | null {
  const clean = decodeURIComponent(rawToken.trim().split(/[#&\s]/)[0] ?? "");
  if (!clean) return null;
  const json = new TextDecoder().decode(base64UrlToBytes(clean));
  const parsed = JSON.parse(json) as unknown;

  if (Array.isArray(parsed) && parsed[0] === 2) {
    const rows = Array.isArray(parsed[3]) ? (parsed[3] as unknown[][]) : [];
    return {
      v: 1,
      replyId: String(parsed[1] ?? `rep_${Date.now()}`),
      projectTitle: "Client Reply",
      respondedAt: new Date().toISOString(),
      clientName: parsed[2] ? String(parsed[2]) : undefined,
      answers: rows.map((row) => ({
        questionId: String(row[0] ?? ""),
        findingId: row[1] ? String(row[1]) : undefined,
        question: String(row[2] ?? "Client clarification"),
        answer: String(row[3] ?? ""),
      })),
      extraNotes: parsed[4] ? String(parsed[4]) : undefined,
    };
  }

  const obj = parsed as Partial<ClientClarificationReply>;
  if (obj.v === 1 && Array.isArray(obj.answers)) {
    return {
      v: 1,
      replyId: obj.replyId,
      projectTitle: obj.projectTitle ?? "Client Reply",
      respondedAt: obj.respondedAt ?? new Date().toISOString(),
      clientName: obj.clientName,
      answers: obj.answers,
      extraNotes: obj.extraNotes,
    };
  }
  return null;
}

export function parseClarificationReplyInput(
  raw: string
): ClientClarificationReply | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    // 1. Support full or partial return URL containing #r=... / #reply=... or ?r=... / ?reply=...
    const paramMatch = trimmed.match(/[?&#](?:reply|r)=([^&#\s]+)/i);
    if (paramMatch?.[1]) {
      const decoded = decodeReplyTokenPayload(paramMatch[1]);
      if (decoded) return decoded;
    }

    // 2. Support prefixed token BRIEFREADY_REPLY_V1:<base64url>
    if (trimmed.startsWith(REPLY_PREFIX)) {
      const decoded = decodeReplyTokenPayload(trimmed.slice(REPLY_PREFIX.length));
      if (decoded) return decoded;
    }

    // 3. Support raw base64url token pasted directly without prefix
    if (/^[A-Za-z0-9_-]{24,}$/.test(trimmed)) {
      const decoded = decodeReplyTokenPayload(trimmed);
      if (decoded) return decoded;
    }

    // 4. Support raw JSON payload
    if (trimmed.startsWith("{")) {
      const parsed = JSON.parse(trimmed) as Partial<ClientClarificationReply>;
      if (Array.isArray(parsed.answers)) {
        return {
          v: 1,
          replyId: parsed.replyId,
          projectTitle: parsed.projectTitle ?? "Client Reply",
          respondedAt: parsed.respondedAt ?? new Date().toISOString(),
          clientName: parsed.clientName,
          answers: parsed.answers,
          extraNotes: parsed.extraNotes,
        };
      }
    }
  } catch {
    return null;
  }

  return null;
}

export function parseClarificationReplyFlexible(
  raw: string,
  openQuestions: Array<{ id: string; rank: number; question: string; findingId?: string }>,
  projectTitle: string
): ClientClarificationReply | null {
  const structured = parseClarificationReplyInput(raw);
  if (structured) return structured;

  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Support plain line-by-line answers (e.g. "1. Answer...", "A1: ...", or any plain notes)
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((l) => !/^(?:Q\d*\s*[:\-]|Question\s+\d+\s*:)/i.test(l));

  const effectiveLines = lines.length > 0 ? lines : [trimmed];
  const answers: ClientClarificationAnswer[] = [];

  for (let idx = 0; idx < effectiveLines.length; idx++) {
    const cleaned = effectiveLines[idx]!
      .replace(/^(?:\d+[.)]\s*|A\d*\s*[:.\-]\s*)/i, "")
      .trim();
    if (!cleaned) continue;

    const q = openQuestions[idx];
    answers.push({
      questionId: q?.id ?? `note_${idx + 1}`,
      findingId: q?.findingId,
      question: q?.question ?? "Client clarification note",
      answer: cleaned,
    });
  }

  if (answers.length === 0) return null;

  return {
    v: 1,
    replyId: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    projectTitle,
    respondedAt: new Date().toISOString(),
    answers,
  };
}

export function computeClarityPct(findings: Finding[]): number {
  if (findings.length === 0) return 0;
  const confirmed = findings.filter((f) => f.status === "CONFIRMED").length;
  return Math.round((confirmed / findings.length) * 100);
}

export function formatClientReplyForDisplay(
  reply: ClientClarificationReply
): string {
  const lines: string[] = [];
  if (reply.clientName?.trim()) {
    lines.push(`Client responder: ${reply.clientName.trim()}`);
  }
  for (const item of reply.answers) {
    const ans = item.answer.trim();
    if (!ans) continue;
    lines.push(`Q: ${item.question}`);
    lines.push(`A: ${ans}`);
  }
  if (reply.extraNotes?.trim()) {
    lines.push(`Additional notes: ${reply.extraNotes.trim()}`);
  }
  return lines.join("\n");
}

/**
 * Formats ONLY the client's own words (never echoing BriefReady's generated "Q: ..."
 * prompt text) so re-analysis and quote verification never mistake our own question
 * suggestions for client requirements.
 */
export function formatClientReplyAsMessageText(
  reply: ClientClarificationReply
): string {
  const lines: string[] = [];
  if (reply.clientName?.trim()) {
    lines.push(`Client responder: ${reply.clientName.trim()}`);
  }
  for (const item of reply.answers) {
    const ans = item.answer.trim();
    if (!ans) continue;
    lines.push(`A: ${ans}`);
  }
  if (reply.extraNotes?.trim()) {
    lines.push(`Additional notes: ${reply.extraNotes.trim()}`);
  }
  return lines.join("\n");
}

export type ClarificationAnswerKind = "confirmed" | "refusal" | "unsure";

const UNCERTAIN_ANSWER_REGEX =
  /\b(?:not\s+sure|unsure|uncertain|not\s+decided(?:\s+yet)?|undecided|tbd|to\s+be\s+(?:confirmed|decided)|don'?t\s+know|no\s+idea|idk|maybe|perhaps|possibly|later|defer(?:red)?|phase\s*(?:2|two)|pending|need\s+to\s+(?:check|ask)|ask\s+my\s+(?:partner|team|co-?founder|manager|client)|will\s+(?:confirm|check|ask|let\s+you\s+know)|haven'?t\s+(?:decided|thought)|have\s+not\s+thought|depends|whatever\s+works|up\s+to\s+you|you\s+decide|no\s+preference|not\s+yet)\b/i;

const MIXED_NO_PIVOT_REGEX =
  /^(?:no|nope)\s*[,;:]\s*(?:only|just|we\s+(?:only|just|want|need)|except|instead)\b/i;

const QUANTITATIVE_BOUND_REGEX =
  /^(?:no\s+more\s+than|no\s+less\s+than|no\s+fewer\s+than|no\s+later\s+than|not\s+more\s+than)\b/i;

const CLEAR_REFUSAL_REGEX =
  /^(?:no|nope|none|nah|never|not\s+at\s+all)(?:[.!,\s]|$)|\b(?:don'?t\s+(?:want|need)|do\s+not\s+(?:want|need)|won'?t\s+(?:need|be\s+doing)|will\s+not\s+(?:need|be\s+doing)|not\s+(?:really\s+)?(?:needed|required|wanted)|no\s+thanks|out\s+of\s+scope|skip(?:\s+(?:it|this|for\s+v1))?|exclude(?:\s+(?:it|this|from\s+v1))?|leave\s+(?:it|this)\s+out|not\s+in\s+v1|not\s+for\s+v1)\b/i;

const CONCRETE_DECISION_MARKER_REGEX =
  /\d|\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|monday|tuesday|wednesday|thursday|friday|saturday|sunday|q[1-4]|usd|eur|gbp|inr|stripe|paypal|razorpay|shopify|wordpress|react|next\.?js|webflow|cloudflare|vercel|aws|google|microsoft|sso|oauth|hipaa|gdpr|csv|pdf|cms|email|slack|crm|gallery|booking|blog)\b/i;

const FILLER_OR_VAGUE_WORDS = new Set([
  "a",
  "an",
  "the",
  "is",
  "are",
  "be",
  "it",
  "this",
  "that",
  "we",
  "i",
  "our",
  "for",
  "to",
  "on",
  "in",
  "of",
  "and",
  "or",
  "ok",
  "okay",
  "yes",
  "yeah",
  "yep",
  "sure",
  "fine",
  "good",
  "great",
  "thanks",
  "thank",
  "you",
  "hmm",
  "uh",
  "um",
  "same",
  "confirmed",
  "agree",
  "agreed",
  "sounds",
  "asap",
  "soon",
  "fast",
  "modern",
  "clean",
  "simple",
  "affordable",
  "cheap",
  "na",
  "pls",
  "please",
]);

/**
 * Suggestion-only helper that guesses what a client answer looks like for visual button emphasis.
 * Never auto-applies changes; a team member must explicitly click Confirm, Exclude, or Keep open.
 */
export function classifyClarificationAnswer(
  answer: string
): ClarificationAnswerKind {
  const clean = answer.trim().replace(/[’‘]/g, "'");
  if (!clean) return "unsure";

  if (MIXED_NO_PIVOT_REGEX.test(clean)) {
    return "unsure";
  }
  if (UNCERTAIN_ANSWER_REGEX.test(clean)) {
    return "unsure";
  }
  if (!QUANTITATIVE_BOUND_REGEX.test(clean) && CLEAR_REFUSAL_REGEX.test(clean)) {
    return "refusal";
  }
  if (/\?\s*$/.test(clean)) {
    return "unsure";
  }
  if (CONCRETE_DECISION_MARKER_REGEX.test(clean)) {
    return "confirmed";
  }

  const words = (clean.toLowerCase().match(/[a-z]{2,}/g) ?? []).filter(
    (w) => !FILLER_OR_VAGUE_WORDS.has(w)
  );
  if (words.length >= 2) {
    return "confirmed";
  }

  return "unsure";
}

function truncateAtWordBoundary(value: string, maxLength = 96): string {
  const clean = value.trim().replace(/\s+/g, " ");
  if (clean.length <= maxLength) return clean;
  const sliced = clean.slice(0, maxLength);
  const lastSpace = sliced.lastIndexOf(" ");
  const boundary = lastSpace >= Math.floor(maxLength * 0.5) ? sliced.slice(0, lastSpace) : sliced;
  return `${boundary.replace(/[,:;.-]+$/, "")}...`;
}

function normalizeMatchText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Stage 1 of two-step clarification import: queues client answers into `pendingAnswerReviews`
 * without altering findings, checklist, exclusions, or open questions. Deduplicates repeat imports.
 */
export function queueClarificationReplyToBrief(params: {
  prevBrief: EditableBriefState;
  reply: ClientClarificationReply;
  nowIso?: string;
}): {
  nextBrief: EditableBriefState;
  addedCount: number;
  replyMessageText: string;
} {
  const { prevBrief, reply } = params;
  const now = params.nowIso ?? reply.respondedAt ?? new Date().toISOString();
  const replyId =
    reply.replyId?.trim() || `${reply.respondedAt}_${reply.clientName?.trim() ?? ""}`;

  const existingReviews = prevBrief.pendingAnswerReviews ?? [];
  const replyMessageText = formatClientReplyAsMessageText(reply);

  // If the exact same replyId has already been queued/decided, skip duplicating
  if (existingReviews.some((item) => item.replyId === replyId)) {
    return {
      nextBrief: prevBrief,
      addedCount: 0,
      replyMessageText,
    };
  }

  const rawItems: ClientClarificationAnswer[] = reply.answers.filter(
    (a) => a.answer.trim().length > 0
  );
  if (rawItems.length === 0 && reply.extraNotes?.trim()) {
    rawItems.push({
      questionId: "note_1",
      question: "Client message / clarification",
      answer: reply.extraNotes.trim(),
    });
  }

  const newPendingItems: PendingAnswerReviewItem[] = [];
  for (let idx = 0; idx < rawItems.length; idx++) {
    const ans = rawItems[idx]!;
    const cleanAnswer = ans.answer.trim();
    const normQ = normalizeMatchText(ans.question);
    const normA = normalizeMatchText(cleanAnswer);

    // Prevent duplicates if an already-pending card has the identical question & exact answer
    const isAlreadyPending =
      existingReviews.some(
        (item) =>
          item.status === "pending" &&
          normalizeMatchText(item.question) === normQ &&
          normalizeMatchText(item.clientAnswer) === normA
      ) ||
      newPendingItems.some(
        (item) =>
          normalizeMatchText(item.question) === normQ &&
          normalizeMatchText(item.clientAnswer) === normA
      );
    if (isAlreadyPending) continue;

    const matchedQuestion =
      prevBrief.questions.find((q) => q.id === ans.questionId) ??
      prevBrief.questions.find((q) => normalizeMatchText(q.question) === normQ);
    const resolvedFindingId = ans.findingId ?? matchedQuestion?.findingId;
    const matchedFinding = resolvedFindingId
      ? prevBrief.findings.find((f) => f.id === resolvedFindingId)
      : prevBrief.findings.find(
          (f) => f.question && normalizeMatchText(f.question) === normQ
        );

    newPendingItems.push({
      id: `rev_${Date.now()}_${existingReviews.length + newPendingItems.length + 1}_${idx}`,
      replyId,
      questionId: ans.questionId,
      findingId: matchedFinding?.id ?? resolvedFindingId,
      findingCategory: matchedFinding?.category,
      question: ans.question,
      clientAnswer: cleanAnswer,
      clientName: reply.clientName?.trim() || undefined,
      clientMessage: idx === 0 ? reply.extraNotes?.trim() || undefined : undefined,
      respondedAt: reply.respondedAt || now,
      suggestedKind: classifyClarificationAnswer(cleanAnswer),
      status: "pending",
    });
  }

  if (newPendingItems.length === 0) {
    return {
      nextBrief: prevBrief,
      addedCount: 0,
      replyMessageText,
    };
  }

  return {
    nextBrief: {
      ...prevBrief,
      pendingAnswerReviews: [...existingReviews, ...newPendingItems],
    },
    addedCount: newPendingItems.length,
    replyMessageText,
  };
}

/**
 * Stage 2 of two-step clarification review: applies an explicit human decision
 * ("confirm" | "exclude" | "keep_open") for one queued pending answer and records a ScopeDiffEntry.
 */
export function applyClarificationDecisionToBrief(params: {
  prevBrief: EditableBriefState;
  reviewItemId: string;
  decision: AnswerReviewDecision;
  confirmedWording?: string;
  nowIso?: string;
}): {
  nextBrief: EditableBriefState;
  diff: ScopeDiffEntry;
  decisionItem: PendingAnswerReviewItem;
} {
  const { prevBrief, reviewItemId, decision, confirmedWording } = params;
  const now = params.nowIso ?? new Date().toISOString();
  const reviews = prevBrief.pendingAnswerReviews ?? [];
  const targetReview = reviews.find((r) => r.id === reviewItemId);
  if (!targetReview) {
    throw new Error(`Pending answer review item "${reviewItemId}" not found.`);
  }

  const beforeClarityPct = computeClarityPct(prevBrief.findings);
  const cleanClientAnswer = targetReview.clientAnswer.trim();
  const effectiveConfirmedText = confirmedWording?.trim() || cleanClientAnswer;
  const normQuestion = normalizeMatchText(targetReview.question);

  // Locate related finding (by ID, matched question findingId, or question text)
  const matchedQuestion =
    prevBrief.questions.find((q) => q.id === targetReview.questionId) ??
    prevBrief.questions.find((q) => normalizeMatchText(q.question) === normQuestion);
  const lookupFindingId = targetReview.findingId ?? matchedQuestion?.findingId;

  let targetFinding = lookupFindingId
    ? prevBrief.findings.find((f) => f.id === lookupFindingId)
    : undefined;
  if (!targetFinding) {
    targetFinding = prevBrief.findings.find(
      (f) => f.question && normalizeMatchText(f.question) === normQuestion
    );
  }
  if (!targetFinding && targetReview.findingCategory) {
    const normCat = normalizeMatchText(targetReview.findingCategory);
    targetFinding = prevBrief.findings.find(
      (f) => normalizeMatchText(f.category) === normCat && f.status !== "CONFIRMED"
    );
  }

  const resolvedFindings: ScopeDiffEntry["resolvedFindings"] = [];
  const addedChecklistTitles: string[] = [];
  const nextChecklist = [...prevBrief.checklist];
  const nextExclusions = [...prevBrief.exclusions];
  let nextFindings = [...prevBrief.findings];
  let resolvedFindingId = targetFinding?.id;
  let resolvedCategory = targetFinding?.category ?? targetReview.findingCategory;

  if (decision === "confirm") {
    const wordingNote =
      confirmedWording?.trim() && confirmedWording.trim() !== cleanClientAnswer
        ? ` Confirmed wording: "${effectiveConfirmedText}" (from client answer: "${cleanClientAnswer}").`
        : ` Client clarified: "${cleanClientAnswer}".`;

    if (targetFinding) {
      if (targetFinding.status !== "CONFIRMED") {
        resolvedFindings.push({
          findingId: targetFinding.id,
          category: targetFinding.category,
          previousStatus: targetFinding.status,
          newStatus: "CONFIRMED",
          answer: effectiveConfirmedText,
        });
      }
      nextFindings = nextFindings.map((f) =>
        f.id === targetFinding!.id
          ? {
              ...f,
              status: "CONFIRMED",
              quotes: f.quotes.includes(cleanClientAnswer)
                ? f.quotes
                : [...f.quotes, cleanClientAnswer],
              explanation: `${f.explanation}${wordingNote}`,
              question: undefined,
              flaggedForReview: false,
              reviewReason:
                "Confirmed by team after Client Clarification review (review wording before final contract).",
              origin: "user",
            }
          : f
      );

      if (!nextChecklist.some((c) => c.findingIds.includes(targetFinding!.id))) {
        const title = `Confirm & implement ${targetFinding.category}: ${truncateAtWordBoundary(effectiveConfirmedText, 96)}`;
        nextChecklist.push({
          id: `cc_${nextChecklist.length + 1}_${Date.now().toString(36)}`,
          title,
          findingIds: [targetFinding.id],
          origin: "user",
          completed: false,
        });
        addedChecklistTitles.push(title);
      }
    } else {
      const newId = `uc_reply_${nextFindings.length + 1}`;
      resolvedFindingId = newId;
      resolvedCategory = "Client Clarification";
      nextFindings.push({
        id: newId,
        category: "Client Clarification",
        status: "CONFIRMED",
        quotes: [cleanClientAnswer],
        explanation: `Resolved via Client Clarification review in response to "${targetReview.question}".${
          confirmedWording?.trim() && confirmedWording.trim() !== cleanClientAnswer
            ? ` Confirmed as: "${effectiveConfirmedText}".`
            : ""
        }`,
        origin: "user",
        reviewReason: "Confirmed by team from Client Clarification reply.",
      });
      resolvedFindings.push({
        findingId: newId,
        category: "Client Clarification",
        previousStatus: "MISSING",
        newStatus: "CONFIRMED",
        answer: effectiveConfirmedText,
      });
      const checkTitle = `Clarified requirement: ${truncateAtWordBoundary(effectiveConfirmedText, 96)}`;
      nextChecklist.push({
        id: `cc_${nextChecklist.length + 1}_${Date.now().toString(36)}`,
        title: checkTitle,
        findingIds: [newId],
        origin: "user",
        completed: false,
      });
      addedChecklistTitles.push(checkTitle);
    }
  } else if (decision === "exclude") {
    const labelPrefix = targetFinding
      ? targetFinding.category
      : truncateAtWordBoundary(targetReview.question, 56);
    const exclusionLabel = `${labelPrefix}: ${truncateAtWordBoundary(cleanClientAnswer, 72)}`;
    if (
      !nextExclusions.some(
        (ex) => ex.label.toLowerCase() === exclusionLabel.toLowerCase()
      )
    ) {
      nextExclusions.push({
        id: `ex_reply_${nextExclusions.length + 1}_${Date.now().toString(36)}`,
        label: exclusionLabel,
        rationale: `Client answer: "${cleanClientAnswer}"`,
        origin: "user",
      });
    }

    if (targetFinding) {
      const prevStatus = targetFinding.status;
      nextFindings = nextFindings.map((f) =>
        f.id === targetFinding!.id
          ? {
              ...f,
              status: "UNCLEAR",
              quotes: f.quotes.includes(cleanClientAnswer)
                ? f.quotes
                : [...f.quotes, cleanClientAnswer],
              explanation: `${f.explanation} Client declined/excluded during review: "${cleanClientAnswer}".`,
              question: undefined,
              flaggedForReview: false,
              reviewReason: "Team excluded this item based on client answer.",
              origin: "user",
            }
          : f
      );
      if (prevStatus !== "UNCLEAR") {
        resolvedFindings.push({
          findingId: targetFinding.id,
          category: targetFinding.category,
          previousStatus: prevStatus,
          newStatus: "UNCLEAR",
          answer: `${cleanClientAnswer} (excluded)`,
        });
      }
    }
  } else {
    // decision === "keep_open": finding remains UNCLEAR with client answer stored as context, question stays open
    if (targetFinding) {
      const keptQuestion =
        targetFinding.question ?? matchedQuestion?.question ?? targetReview.question;
      nextFindings = nextFindings.map((f) =>
        f.id === targetFinding!.id
          ? {
              ...f,
              status: "UNCLEAR",
              quotes: f.quotes.includes(cleanClientAnswer)
                ? f.quotes
                : [...f.quotes, cleanClientAnswer],
              explanation: `${f.explanation} Client context (kept open): "${cleanClientAnswer}".`,
              question: keptQuestion,
              flaggedForReview: true,
              reviewReason: "Kept open during review; follow up with client before quoting.",
              origin: f.origin,
            }
          : f
      );
    } else {
      const newId = `uc_open_${nextFindings.length + 1}`;
      resolvedFindingId = newId;
      resolvedCategory = "Client Clarification";
      nextFindings.push({
        id: newId,
        category: "Client Clarification",
        status: "UNCLEAR",
        quotes: [cleanClientAnswer],
        explanation: `Client replied "${cleanClientAnswer}" to "${targetReview.question}" (kept open by team).`,
        question: targetReview.question,
        flaggedForReview: true,
        reviewReason: "Kept open during review; still unresolved.",
        origin: "user",
      });
    }
  }

  // Only confirm and exclude resolve open questions; keep_open leaves the open question in place
  const shouldCloseQuestion = decision === "confirm" || decision === "exclude";
  const remainingQuestions = shouldCloseQuestion
    ? prevBrief.questions
        .filter((q) => {
          if (matchedQuestion && q.id === matchedQuestion.id) return false;
          if (normalizeMatchText(q.question) === normQuestion) return false;
          if (resolvedFindingId && q.findingId === resolvedFindingId) return false;
          return true;
        })
        .map((q, idx) => ({ ...q, rank: idx + 1 }))
    : prevBrief.questions;

  const clearedQuestionCount =
    prevBrief.questions.length - remainingQuestions.length;

  const remainingUnclearCount = nextFindings.filter(
    (f) => f.status === "UNCLEAR"
  ).length;
  const nextManualVerifications = prevBrief.manualVerifications.map((mv) => {
    if (!/UNCLEAR quote\(s\)/i.test(mv.title)) return mv;
    if (remainingUnclearCount === 0) {
      return {
        ...mv,
        title: "All previously UNCLEAR quotes have been clarified",
        completed: true,
      };
    }
    return {
      ...mv,
      title: `Manually verify all ${remainingUnclearCount} UNCLEAR quote(s) against the raw client wording`,
    };
  });

  const decidedItem: PendingAnswerReviewItem = {
    ...targetReview,
    findingId: resolvedFindingId ?? targetReview.findingId,
    findingCategory: resolvedCategory ?? targetReview.findingCategory,
    status: "decided",
    decision,
    confirmedWording:
      decision === "confirm" && confirmedWording?.trim()
        ? confirmedWording.trim()
        : undefined,
    decidedAt: now,
  };

  const nextPendingReviews = reviews.map((r) =>
    r.id === reviewItemId ? decidedItem : r
  );

  const prevAnswered = prevBrief.answeredQuestions ?? [];
  const nextAnsweredRecord: AnsweredQuestionRecord = {
    id: `ans_${targetReview.id}`,
    question: targetReview.question,
    answer:
      decision === "confirm" ? effectiveConfirmedText : cleanClientAnswer,
    decision,
    clientName: targetReview.clientName,
    clientMessage: targetReview.clientMessage,
    answeredAt: now,
    findingId: resolvedFindingId,
  };
  const existingAnsIdx = prevAnswered.findIndex(
    (a) => a.id === nextAnsweredRecord.id
  );
  const nextAnsweredQuestions =
    existingAnsIdx >= 0
      ? prevAnswered.map((a, idx) =>
          idx === existingAnsIdx ? nextAnsweredRecord : a
        )
      : [...prevAnswered, nextAnsweredRecord];

  const afterClarityPct = computeClarityPct(nextFindings);

  const diff: ScopeDiffEntry = {
    id: `diff_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    appliedAt: now,
    decision,
    question: targetReview.question,
    clientAnswer: cleanClientAnswer,
    clientName: targetReview.clientName,
    beforeClarityPct,
    afterClarityPct,
    resolvedFindings,
    addedChecklistTitles,
    clearedQuestionCount,
    extraNotes: targetReview.clientMessage,
  };

  return {
    nextBrief: {
      ...prevBrief,
      findings: nextFindings,
      checklist: nextChecklist,
      questions: remainingQuestions,
      exclusions: nextExclusions,
      manualVerifications: nextManualVerifications,
      answeredQuestions: nextAnsweredQuestions,
      pendingAnswerReviews: nextPendingReviews,
    },
    diff,
    decisionItem: decidedItem,
  };
}
