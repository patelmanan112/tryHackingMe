import type { BlockerLevel, Finding, FindingStatus } from "../../../shared/schema.js";
import type { EditableBriefState } from "./formatCopy.js";

export interface ClarificationSnapshot {
  v: 1;
  projectTitle: string;
  summary: string;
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

export function encodeClarificationSnapshot(
  brief: EditableBriefState
): string {
  const confirmedPoints = brief.findings
    .filter((f) => f.status === "CONFIRMED")
    .slice(0, 12)
    .map((f) => ({
      id: f.id,
      category: f.category,
      text: f.quotes[0] ? `"${f.quotes[0]}" — ${f.explanation}` : f.explanation,
    }));

  const payload: ClarificationSnapshot = {
    v: 1,
    projectTitle: brief.projectTitle,
    summary: brief.summary,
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

  const json = JSON.stringify(payload);
  return bytesToBase64Url(new TextEncoder().encode(json));
}

export function decodeClarificationSnapshot(
  token: string
): ClarificationSnapshot | null {
  try {
    const clean = token.trim();
    if (!clean) return null;
    const json = new TextDecoder().decode(base64UrlToBytes(clean));
    const parsed = JSON.parse(json) as Partial<ClarificationSnapshot>;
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
      confirmedPoints: Array.isArray(parsed.confirmedPoints)
        ? parsed.confirmedPoints
        : [],
      questions: parsed.questions,
    };
  } catch {
    return null;
  }
}

export const REPLY_PREFIX = "BRIEFREADY_REPLY_V1:";

export function encodeClarificationReplyToken(
  reply: ClientClarificationReply
): string {
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(reply)));
}

export function encodeClarificationReplyBlock(
  reply: ClientClarificationReply
): string {
  return `${REPLY_PREFIX}${encodeClarificationReplyToken(reply)}`;
}

export function parseClarificationReplyInput(
  raw: string
): ClientClarificationReply | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    // 1. Support full return URL containing ?reply=...
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://") || trimmed.includes("?reply=")) {
      const qIdx = trimmed.indexOf("reply=");
      if (qIdx !== -1) {
        const token = trimmed.slice(qIdx + "reply=".length).split("&")[0] ?? "";
        const json = new TextDecoder().decode(
          base64UrlToBytes(decodeURIComponent(token))
        );
        const parsed = JSON.parse(json) as ClientClarificationReply;
        if (parsed.v === 1 && Array.isArray(parsed.answers)) {
          return parsed;
        }
      }
    }

    // 2. Support prefixed token BRIEFREADY_REPLY_V1:<base64url>
    if (trimmed.startsWith(REPLY_PREFIX)) {
      const token = trimmed.slice(REPLY_PREFIX.length).trim();
      const json = new TextDecoder().decode(base64UrlToBytes(token));
      const parsed = JSON.parse(json) as ClientClarificationReply;
      if (parsed.v === 1 && Array.isArray(parsed.answers)) {
        return parsed;
      }
    }

    // 3. Support raw JSON payload
    if (trimmed.startsWith("{")) {
      const parsed = JSON.parse(trimmed) as Partial<ClientClarificationReply>;
      if (Array.isArray(parsed.answers)) {
        return {
          v: 1,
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
  if (!trimmed || openQuestions.length === 0) return null;

  // Support plain line-by-line answers (e.g. "1. Answer..." or one answer per line)
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((l) => !/^q\d*[:.\s]/i.test(l));

  if (lines.length === 0) return null;

  const answers: ClientClarificationAnswer[] = [];
  for (let idx = 0; idx < lines.length && idx < openQuestions.length; idx++) {
    const q = openQuestions[idx]!;
    const cleaned = lines[idx]!.replace(/^(?:\d+[.)]\s*|A\d*[:.\s-]+)/i, "").trim();
    if (!cleaned) continue;
    answers.push({
      questionId: q.id,
      findingId: q.findingId,
      question: q.question,
      answer: cleaned,
    });
  }

  if (answers.length === 0) return null;

  return {
    v: 1,
    replyId: `manual_${Date.now()}`,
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
    lines.push(`Q: ${item.question}`);
    lines.push(`A: ${ans}`);
  }
  if (reply.extraNotes?.trim()) {
    lines.push(`Additional notes: ${reply.extraNotes.trim()}`);
  }
  return lines.join("\n");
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
  const answeredQuestionIds = new Set<string>();

  for (const item of answeredItems) {
    answeredQuestionIds.add(item.questionId);
    if (item.findingId) {
      answeredByFindingId.set(item.findingId, item);
    }
  }

  // Fallback matching by question text if findingId wasn't preserved
  for (const q of prevBrief.questions) {
    if (answeredQuestionIds.has(q.id) && q.findingId && !answeredByFindingId.has(q.findingId)) {
      const match = answeredItems.find((a) => a.questionId === q.id);
      if (match) answeredByFindingId.set(q.findingId, match);
    }
  }

  const resolvedFindings: ScopeDiffEntry["resolvedFindings"] = [];
  const addedChecklistTitles: string[] = [];
  const nextChecklist = [...prevBrief.checklist];

  const nextFindings: Finding[] = prevBrief.findings.map((f) => {
    const answerItem = answeredByFindingId.get(f.id);
    if (!answerItem) return f;

    const cleanAnswer = answerItem.answer.trim();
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
        const title = `Confirm & implement ${f.category}: ${cleanAnswer.slice(0, 72)}`;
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

  // For answered questions not mapped to an existing finding, add a user-confirmed finding + checklist item
  let unmappedCounter = 0;
  for (const ans of answeredItems) {
    if (ans.findingId && prevBrief.findings.some((f) => f.id === ans.findingId)) {
      continue;
    }
    unmappedCounter += 1;
    const cleanAnswer = ans.answer.trim();
    const newId = `uc_reply_${nextFindings.length + unmappedCounter}`;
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
    const checkTitle = `Clarified requirement: ${cleanAnswer.slice(0, 72)}`;
    nextChecklist.push({
      id: `cc_${nextChecklist.length + 1}`,
      title: checkTitle,
      findingIds: [newId],
      origin: "user",
      completed: false,
    });
    addedChecklistTitles.push(checkTitle);
  }

  const remainingQuestions = prevBrief.questions
    .filter((q) => !answeredQuestionIds.has(q.id))
    .map((q, idx) => ({ ...q, rank: idx + 1 }));

  const clearedQuestionCount =
    prevBrief.questions.length - remainingQuestions.length;

  const afterClarityPct = computeClarityPct(nextFindings);

  const nextBrief: EditableBriefState = {
    ...prevBrief,
    findings: nextFindings,
    checklist: nextChecklist,
    questions: remainingQuestions,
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
