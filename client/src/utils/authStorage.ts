import type { ProjectHistoryEntry } from "./projectHistory.js";

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

interface StoredAccountRecord extends UserAccount {
  salt: string;
  passwordHash: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const ACCOUNTS_KEY = "briefready_accounts_v1";
const CURRENT_USER_ID_KEY = "briefready_current_user_id_v1";
const USER_PROJECTS_PREFIX = "briefready_user_projects_";

function getDefaultStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function generateId(prefix: string): string {
  const bytes = new Uint8Array(6);
  if (typeof globalThis !== "undefined" && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${prefix}_${hex}`;
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof globalThis !== "undefined" && globalThis.crypto?.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await globalThis.crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  // Fallback non-browser hash for test environments lacking crypto.subtle
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function readAccounts(storage: StorageLike | null): StoredAccountRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredAccountRecord[]) : [];
  } catch {
    return [];
  }
}

function writeAccounts(storage: StorageLike | null, accounts: StoredAccountRecord[]) {
  if (!storage) return;
  storage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

function toPublicAccount(rec: StoredAccountRecord): UserAccount {
  return {
    id: rec.id,
    name: rec.name,
    email: rec.email,
    createdAt: rec.createdAt,
  };
}

function migrateLegacyDemoStorage(storage: StorageLike | null): void {
  if (!storage) return;
  const legacyId = "usr_demo_reviewer";
  const accounts = readAccounts(storage);
  const hasLegacyAccount = accounts.some((a) => a.id === legacyId);
  if (hasLegacyAccount) {
    const cleaned = accounts.filter((a) => a.id !== legacyId);
    if (!cleaned.some((a) => a.id === DEMO_USER_ID)) {
      cleaned.push({
        id: DEMO_USER_ID,
        name: "Demo Account",
        email: "demo@briefready.app",
        createdAt: "2026-12-17T00:00:00.000Z",
        salt: "demo_salt",
        passwordHash: "demo_only",
      });
    }
    writeAccounts(storage, cleaned);
  }

  const activeId = storage.getItem(CURRENT_USER_ID_KEY)?.trim();
  if (activeId === legacyId) {
    storage.setItem(CURRENT_USER_ID_KEY, DEMO_USER_ID);
  }

  const legacyProjects = storage.getItem(`${USER_PROJECTS_PREFIX}${legacyId}`);
  if (legacyProjects) {
    if (!storage.getItem(`${USER_PROJECTS_PREFIX}${DEMO_USER_ID}`)) {
      storage.setItem(`${USER_PROJECTS_PREFIX}${DEMO_USER_ID}`, legacyProjects);
    }
    storage.removeItem(`${USER_PROJECTS_PREFIX}${legacyId}`);
  }
}

export function getActiveUserAccount(
  storage: StorageLike | null = getDefaultStorage()
): UserAccount | null {
  if (!storage) return null;
  migrateLegacyDemoStorage(storage);
  const activeId = storage.getItem(CURRENT_USER_ID_KEY)?.trim();
  if (!activeId) return null;
  const found = readAccounts(storage).find((a) => a.id === activeId);
  return found ? toPublicAccount(found) : null;
}

export async function registerUserAccount(
  params: { name: string; email: string; password: string },
  storage: StorageLike | null = getDefaultStorage()
): Promise<{ ok: true; user: UserAccount } | { ok: false; error: string }> {
  const name = params.name.trim();
  const email = params.email.trim().toLowerCase();
  const password = params.password;

  if (name.length < 2) {
    return { ok: false, error: "Please enter your full name (at least 2 characters)." };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (password.length < 6) {
    return { ok: false, error: "Password must be at least 6 characters." };
  }
  if (!storage) {
    return { ok: false, error: "Browser storage is unavailable for accounts." };
  }

  const accounts = readAccounts(storage);
  if (accounts.some((a) => a.email === email)) {
    return {
      ok: false,
      error: "An account with this email already exists. Please log in instead.",
    };
  }

  let userId = generateId("usr");
  while (accounts.some((a) => a.id === userId)) {
    userId = generateId("usr");
  }

  const salt = generateId("slt");
  const passwordHash = await sha256Hex(`${salt}:${password}`);

  const record: StoredAccountRecord = {
    id: userId,
    name,
    email,
    createdAt: new Date().toISOString(),
    salt,
    passwordHash,
  };

  writeAccounts(storage, [...accounts, record]);
  storage.setItem(CURRENT_USER_ID_KEY, record.id);

  return { ok: true, user: toPublicAccount(record) };
}

export async function loginUserAccount(
  params: { email: string; password: string },
  storage: StorageLike | null = getDefaultStorage()
): Promise<{ ok: true; user: UserAccount } | { ok: false; error: string }> {
  const email = params.email.trim().toLowerCase();
  const password = params.password;

  if (!email || !password) {
    return { ok: false, error: "Email and password are required." };
  }
  if (!storage) {
    return { ok: false, error: "Browser storage is unavailable for login." };
  }

  const accounts = readAccounts(storage);
  const match = accounts.find((a) => a.email === email);
  if (!match) {
    return { ok: false, error: "Invalid email or password." };
  }

  const candidateHash = await sha256Hex(`${match.salt}:${password}`);
  if (candidateHash !== match.passwordHash) {
    return { ok: false, error: "Invalid email or password." };
  }

  storage.setItem(CURRENT_USER_ID_KEY, match.id);
  return { ok: true, user: toPublicAccount(match) };
}

export function logoutUserAccount(
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  storage.removeItem(CURRENT_USER_ID_KEY);
}

export function loadUserProjects(
  userId: string | null | undefined,
  storage: StorageLike | null = getDefaultStorage()
): ProjectHistoryEntry[] {
  // Strict rule: if user is NOT logged in, never load or store project data
  if (!userId || !storage) return [];
  try {
    const raw = storage.getItem(`${USER_PROJECTS_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ProjectHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveUserProjects(
  userId: string | null | undefined,
  projects: ProjectHistoryEntry[],
  storage: StorageLike | null = getDefaultStorage()
): void {
  // Strict rule: if user is NOT logged in, data MUST NOT be stored
  if (!userId || !storage) return;
  try {
    storage.setItem(`${USER_PROJECTS_PREFIX}${userId}`, JSON.stringify(projects));
  } catch {
    // Ignore storage quota errors
  }
}

export const DEMO_USER_ID = "usr_demo";

export function loginDemoAccount(
  storage: StorageLike | null = getDefaultStorage()
): UserAccount {
  const demoPublic: UserAccount = {
    id: DEMO_USER_ID,
    name: "Demo Account",
    email: "demo@briefready.app",
    createdAt: "2026-12-17T00:00:00.000Z",
  };

  if (!storage) return demoPublic;

  migrateLegacyDemoStorage(storage);

  const accounts = readAccounts(storage).filter((a) => a.id !== DEMO_USER_ID);
  writeAccounts(storage, [
    ...accounts,
    {
      ...demoPublic,
      salt: "demo_salt",
      passwordHash: "demo_only",
    },
  ]);

  storage.setItem(CURRENT_USER_ID_KEY, DEMO_USER_ID);

  // Seed one ready-to-explore sample brief on first demo login so judges can test immediately
  const existing = loadUserProjects(DEMO_USER_ID, storage);
  if (existing.length === 0) {
    const sampleText =
      "Build a website for my 24/7 motorcycle repair shop with a service showcase, booking form, and emergency call button within two months on a tight budget.";
    const sampleEntry: ProjectHistoryEntry = {
      id: "proj_demo_motorcycle",
      createdAt: "2026-12-17T09:00:00.000Z",
      updatedAt: "2026-12-17T09:00:00.000Z",
      submittedText: sampleText,
      messages: [
        {
          id: "msg_1",
          label: "Initial Request",
          sourceType: "text",
          text: sampleText,
          timestamp: "2026-12-17T09:00:00.000Z",
          confirmedCount: 3,
          unclearCount: 1,
          missingCount: 1,
        },
      ],
      warnings: [],
      provider: {
        id: "mock",
        name: "Local Analyzer + Whisper (Offline)",
        isExternal: false,
        retentionNotice: "Zero external transmission; processed locally.",
      },
      brief: {
        projectTitle: "Demo: 24/7 Motorcycle Shop Website",
        titleEditedByUser: false,
        summary:
          "Confirmed deliverables: website showcase, booking form, and 2-month window. Needs budget cap and emergency dispatch phone rules clarified.",
        summaryEditedByUser: false,
        sourceType: "text",
        findings: [
          {
            id: "f1",
            category: "Deliverable",
            status: "CONFIRMED",
            quotes: ["website"],
            explanation: "Client explicitly requested a website.",
            origin: "extracted",
          },
          {
            id: "f2",
            category: "Feature",
            status: "CONFIRMED",
            quotes: ["booking form", "emergency call button"],
            explanation: "Online booking form and emergency quick-call CTA confirmed.",
            origin: "extracted",
          },
          {
            id: "f3",
            category: "Timeline",
            status: "CONFIRMED",
            quotes: ["within two months"],
            explanation: "Client specified a two-month target launch window.",
            origin: "extracted",
          },
          {
            id: "f4",
            category: "Budget",
            status: "UNCLEAR",
            quotes: ["tight budget"],
            explanation: "\"tight budget\" signals cost sensitivity without a numeric ceiling.",
            question: "What numeric budget range fits your tight budget for this website?",
            origin: "extracted",
          },
          {
            id: "f5",
            category: "Content Ownership",
            status: "MISSING",
            quotes: [],
            explanation: "Who provides final bike photos, copy, and emergency phone routing is unsettled. To be confirmed.",
            question: "Who will supply final service/bike photos and confirm the 24/7 emergency dispatch number?",
            origin: "extracted",
          },
        ],
        checklist: [
          {
            id: "c1",
            title: "Build 24/7 motorcycle shop website",
            findingIds: ["f1"],
            origin: "extracted",
            completed: false,
          },
          {
            id: "c2",
            title: "Implement booking form and emergency call button",
            findingIds: ["f2"],
            origin: "extracted",
            completed: false,
          },
          {
            id: "c3",
            title: "Plan delivery milestone within two months",
            findingIds: ["f3"],
            origin: "extracted",
            completed: false,
          },
        ],
        questions: [
          {
            id: "q1",
            rank: 1,
            question: "What numeric budget range fits your tight budget for this website?",
            blockerLevel: "high",
            rationale: "Budget bounds determine custom build vs. lightweight template architecture.",
            findingId: "f4",
            origin: "extracted",
          },
          {
            id: "q2",
            rank: 2,
            question: "Who will supply final service/bike photos and confirm the 24/7 emergency dispatch number?",
            blockerLevel: "medium",
            rationale: "Content ownership and live routing prevent launch delays.",
            findingId: "f5",
            origin: "extracted",
          },
        ],
        upcomingQuestions: [
          {
            id: "uq1",
            phase: "Pre-Launch",
            question: "Who owns DNS/domain access for production cutover?",
            triggerCondition: "Before final QA and launch",
            origin: "extracted",
          },
        ],
        manualVerifications: [
          {
            id: "mv1",
            kind: "verify",
            title: "Verify booking form email/SMS routing reliability for 24/7 leads",
            rationale: "Ensure late-night inquiries trigger instant alerts.",
            completed: false,
            origin: "extracted",
          },
        ],
        contradictions: [
          {
            id: "contra_1",
            title: "Constrained budget expectation vs. custom booking features",
            severity: "high",
            category: "Budget vs. Architecture",
            explanation: "Budget framing (\"tight budget\") requires careful scoping alongside \"booking form\" workflows.",
            quotes: ["tight budget", "booking form"],
            recommendation: "Use a lightweight managed booking form embed instead of custom backend scheduling.",
            origin: "extracted",
          },
        ],
        milestones: [],
        exclusions: [],
      },
    };
    saveUserProjects(DEMO_USER_ID, [sampleEntry], storage);
  }

  return demoPublic;
}
