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
        "Your answers and message have been synced directly to the open BriefReady workspace in this browser.",
      inlineStatus: "Answers connected to BriefReady!",
      feedbackNotice:
        "Thank you! Your feedback has been synced to the open BriefReady workspace.",
      thankYouEyebrow: "Submission Complete",
      thankYouHeadline: "Thank you! Everything has been submitted.",
      thankYouBody: `Your scope answers${hasClientMessage ? ", client message," : ""} and ${rating}/5 feedback for ${projectTitle} have been synced to BriefReady in this browser. You can safely close this window.`,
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
    // 1. Support full or partial return URL containing ?reply=... or ?r=...
    const paramMatch = trimmed.match(/[?&](?:reply|r)=([^&#\s]+)/i);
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

export type ClarificationAnswerKind = "confirmed" | "refusal" | "uncertain";

const UNCERTAIN_ANSWER_REGEX =
  /\b(?:not\s+sure|unsure|uncertain|not\s+decided(?:\s+yet)?|undecided|tbd|to\s+be\s+(?:confirmed|decided)|don'?t\s+know|no\s+idea|idk|maybe|perhaps|possibly|later|defer(?:red)?|phase\s*(?:2|two)|pending|need\s+to\s+check|will\s+(?:confirm|check|let\s+you\s+know)|haven'?t\s+decided|depends|whatever\s+works|up\s+to\s+you|not\s+yet)\b/i;

const CLEAR_REFUSAL_REGEX =
  /^(?:no|nope|none|nah|never|not\s+needed|not\s+required|not\s+wanted|don'?t\s+need|do\s+not\s+need|won'?t\s+need|skip(?:\s+it|\s+this)?|exclude(?:\s+it|\s+this)?|leave\s+(?:it|this)\s+out|out\s+of\s+scope|not\s+in\s+v1|not\s+for\s+v1)(?:[.!,\s]|$)|\b(?:not\s+needed|not\s+required|no\s+thanks|out\s+of\s+scope|exclude\s+from\s+v1|skip\s+for\s+v1)\b/i;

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

export function classifyClarificationAnswer(
  answer: string
): ClarificationAnswerKind {
  const clean = answer.trim();
  if (!clean) return "uncertain";

  if (UNCERTAIN_ANSWER_REGEX.test(clean)) {
    return "uncertain";
  }
  if (CLEAR_REFUSAL_REGEX.test(clean)) {
    return "refusal";
  }
  if (/\?\s*$/.test(clean)) {
    return "uncertain";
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

  // Unsure how to classify -> keep UNCLEAR
  return "uncertain";
}

function truncateAtWordBoundary(value: string, maxLength = 96): string {
  const clean = value.trim().replace(/\s+/g, " ");
  if (clean.length <= maxLength) return clean;
  const sliced = clean.slice(0, maxLength);
  const lastSpace = sliced.lastIndexOf(" ");
  const boundary = lastSpace >= Math.floor(maxLength * 0.5) ? sliced.slice(0, lastSpace) : sliced;
  return `${boundary.replace(/[,:;.-]+$/, "")}...`;
}

export function applyClarificationReplyToBrief(params: {
  prevBrief: EditableBriefState;
  reply: ClientClarificationReply;
  nowIso?: string;
}): {
  nextBrief: EditableBriefState;
  diff: ScopeDiffEntry;
  replyMessageText: string;
} {
  const { prevBrief, reply } = params;
  const now = params.nowIso ?? new Date().toISOString();
  const beforeClarityPct = computeClarityPct(prevBrief.findings);

  const answeredItems = reply.answers.filter((a) => a.answer.trim().length > 0);
  const answeredByFindingId = new Map<string, ClientClarificationAnswer>();
  const resolvedQuestionIds = new Set<string>();
  const uncertainQuestionIds = new Set<string>();

  for (const item of answeredItems) {
    const kind = classifyClarificationAnswer(item.answer);
    if (kind === "uncertain") {
      uncertainQuestionIds.add(item.questionId);
    } else {
      resolvedQuestionIds.add(item.questionId);
    }
    if (item.findingId) {
      answeredByFindingId.set(item.findingId, item);
    }
  }

  // Fallback matching by questionId if findingId wasn't preserved on the reply item
  for (const q of prevBrief.questions) {
    const touched =
      resolvedQuestionIds.has(q.id) || uncertainQuestionIds.has(q.id);
    if (touched && q.findingId && !answeredByFindingId.has(q.findingId)) {
      const match = answeredItems.find((a) => a.questionId === q.id);
      if (match) answeredByFindingId.set(q.findingId, match);
    }
  }

  const resolvedFindings: ScopeDiffEntry["resolvedFindings"] = [];
  const addedChecklistTitles: string[] = [];
  const nextChecklist = [...prevBrief.checklist];
  const nextExclusions = [...prevBrief.exclusions];

  const nextFindings: Finding[] = prevBrief.findings.map((f) => {
    const answerItem = answeredByFindingId.get(f.id);
    if (!answerItem) return f;

    const cleanAnswer = answerItem.answer.trim();
    const kind = classifyClarificationAnswer(cleanAnswer);

    if (kind === "refusal") {
      const exclusionLabel = `${f.category}: ${cleanAnswer}`;
      if (
        !nextExclusions.some(
          (ex) => ex.label.toLowerCase() === exclusionLabel.toLowerCase()
        )
      ) {
        nextExclusions.push({
          id: `ex_reply_${nextExclusions.length + 1}`,
          label: exclusionLabel,
          rationale: `Client declined or excluded via clarification reply ("${cleanAnswer}").`,
          origin: "user",
        });
      }
      if (f.status !== "UNCLEAR") {
        resolvedFindings.push({
          findingId: f.id,
          category: f.category,
          previousStatus: f.status,
          newStatus: "UNCLEAR",
          answer: `${cleanAnswer} (excluded)`,
        });
      }
      return {
        ...f,
        status: "UNCLEAR",
        quotes: f.quotes.length > 0 ? f.quotes : [cleanAnswer],
        explanation: `${f.explanation} Client declined/excluded: "${cleanAnswer}".`,
        question: undefined,
        flaggedForReview: false,
        reviewReason: "Client declined this item via clarification reply; added to exclusions.",
        origin: "user",
      };
    }

    if (kind === "uncertain") {
      const qKeep =
        f.question ??
        prevBrief.questions.find((q) => q.findingId === f.id)?.question ??
        answerItem.question;
      return {
        ...f,
        status: "UNCLEAR",
        quotes: f.quotes.length > 0 ? f.quotes : [cleanAnswer],
        explanation: `${f.explanation} Client replied (still undecided): "${cleanAnswer}".`,
        question: qKeep,
        flaggedForReview: true,
        reviewReason: "Client answer is uncertain or deferred; keep question open.",
        origin: f.origin,
      };
    }

    // Concrete confirmation
    if (f.status !== "CONFIRMED") {
      resolvedFindings.push({
        findingId: f.id,
        category: f.category,
        previousStatus: f.status,
        newStatus: "CONFIRMED",
        answer: cleanAnswer,
      });

      const alreadyHasChecklist = nextChecklist.some((c) =>
        c.findingIds.includes(f.id)
      );
      if (!alreadyHasChecklist) {
        const title = `Confirm & implement ${f.category}: ${truncateAtWordBoundary(cleanAnswer, 96)}`;
        nextChecklist.push({
          id: `cc_${nextChecklist.length + 1}`,
          title,
          findingIds: [f.id],
          origin: "user",
          completed: false,
        });
        addedChecklistTitles.push(title);
      }
    }

    return {
      ...f,
      status: "CONFIRMED",
      quotes: f.quotes.includes(cleanAnswer) ? f.quotes : [...f.quotes, cleanAnswer],
      explanation: `${f.explanation} Client clarified: "${cleanAnswer}".`,
      question: undefined,
      flaggedForReview: false,
      reviewReason: "Updated from Client Clarification Link reply (review wording before final contract).",
      origin: "user",
    };
  });

  // For answered questions not mapped to an existing finding, classify before committing
  let unmappedCounter = 0;
  for (const ans of answeredItems) {
    if (ans.findingId && prevBrief.findings.some((f) => f.id === ans.findingId)) {
      continue;
    }
    const cleanAnswer = ans.answer.trim();
    const kind = classifyClarificationAnswer(cleanAnswer);

    if (kind === "refusal") {
      const label = `${ans.question.slice(0, 56)}: ${cleanAnswer}`;
      if (!nextExclusions.some((ex) => ex.label.toLowerCase() === label.toLowerCase())) {
        nextExclusions.push({
          id: `ex_reply_${nextExclusions.length + 1}`,
          label,
          rationale: "Declined by client via clarification link.",
          origin: "user",
        });
      }
      continue;
    }

    unmappedCounter += 1;
    const newId = `uc_reply_${nextFindings.length + unmappedCounter}`;

    if (kind === "uncertain") {
      nextFindings.push({
        id: newId,
        category: "Client Clarification",
        status: "UNCLEAR",
        quotes: [cleanAnswer],
        explanation: `Client replied "${cleanAnswer}" in response to "${ans.question}" (remains unresolved).`,
        question: ans.question,
        flaggedForReview: true,
        origin: "extracted",
      });
      continue;
    }

    nextFindings.push({
      id: newId,
      category: "Client Clarification",
      status: "CONFIRMED",
      quotes: [cleanAnswer],
      explanation: `Resolved via Client Clarification Link in response to "${ans.question}".`,
      origin: "user",
      reviewReason: "Imported from Client Clarification Link reply.",
    });
    resolvedFindings.push({
      findingId: newId,
      category: "Client Clarification",
      previousStatus: "MISSING",
      newStatus: "CONFIRMED",
      answer: cleanAnswer,
    });
    const checkTitle = `Clarified requirement: ${truncateAtWordBoundary(cleanAnswer, 96)}`;
    nextChecklist.push({
      id: `cc_${nextChecklist.length + 1}`,
      title: checkTitle,
      findingIds: [newId],
      origin: "user",
      completed: false,
    });
    addedChecklistTitles.push(checkTitle);
  }

  // Only remove questions whose answer was a concrete confirmation or clear refusal;
  // uncertain/ambiguous answers leave the question open.
  const remainingQuestions = prevBrief.questions
    .filter((q) => !resolvedQuestionIds.has(q.id))
    .map((q, idx) => ({ ...q, rank: idx + 1 }));

  const clearedQuestionCount =
    prevBrief.questions.length - remainingQuestions.length;

  const afterClarityPct = computeClarityPct(nextFindings);

  const newAnsweredRecords: AnsweredQuestionRecord[] = answeredItems.map((ans, idx) => ({
    id: `ans_${Date.now()}_${idx + 1}`,
    question: ans.question,
    answer: ans.answer.trim(),
    clientName: reply.clientName?.trim() || undefined,
    clientMessage: idx === 0 ? reply.extraNotes?.trim() || undefined : undefined,
    answeredAt: now,
    findingId: ans.findingId,
  }));

  if (newAnsweredRecords.length === 0 && reply.extraNotes?.trim()) {
    newAnsweredRecords.push({
      id: `ans_${Date.now()}_note`,
      question: "Client message / clarification",
      answer: reply.extraNotes.trim(),
      clientName: reply.clientName?.trim() || undefined,
      answeredAt: now,
    });
  }

  const remainingUnclearCount = nextFindings.filter((f) => f.status === "UNCLEAR").length;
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

  const nextBrief: EditableBriefState = {
    ...prevBrief,
    findings: nextFindings,
    checklist: nextChecklist,
    questions: remainingQuestions,
    exclusions: nextExclusions,
    manualVerifications: nextManualVerifications,
    answeredQuestions: [
      ...(prevBrief.answeredQuestions ?? []),
      ...newAnsweredRecords,
    ],
  };

  const diff: ScopeDiffEntry = {
    id: `diff_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    appliedAt: now,
    clientName: reply.clientName?.trim() || undefined,
    beforeClarityPct,
    afterClarityPct,
    resolvedFindings,
    addedChecklistTitles,
    clearedQuestionCount,
    extraNotes: reply.extraNotes?.trim() || undefined,
  };

  return {
    nextBrief,
    diff,
    replyMessageText: formatClientReplyAsMessageText(reply),
  };
}
