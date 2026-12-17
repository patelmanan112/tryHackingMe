import { describe, expect, it } from "vitest";
import { getProviderPublicInfo } from "../shared/providerInfo.js";
import type { AnalyzedBrief } from "../shared/schema.js";
import { createProjectHistoryEntry } from "../client/src/utils/projectHistory.js";
import {
  DEMO_USER_ID,
  getActiveUserAccount,
  loadUserProjects,
  loginDemoAccount,
  loginUserAccount,
  logoutUserAccount,
  registerUserAccount,
  saveUserProjects,
  type StorageLike,
} from "../client/src/utils/authStorage.js";

function createMemoryStorage(): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

function makeSampleAnalyzed(): AnalyzedBrief {
  return {
    projectTitle: "User Scoped Website",
    summary: "Sample brief.",
    findings: [
      {
        id: "f1",
        category: "Deliverable",
        status: "CONFIRMED",
        quotes: ["website"],
        explanation: "Website confirmed.",
        origin: "extracted",
      },
    ],
    checklist: [
      {
        id: "c1",
        title: "Build website",
        findingIds: ["f1"],
        origin: "extracted",
        completed: false,
      },
    ],
    questions: [],
    upcomingQuestions: [],
    manualVerifications: [],
    contradictions: [],
    sourceType: "text",
    isDraft: true,
    requiresManualReview: true,
    warnings: [],
    provider: getProviderPublicInfo("mock"),
  };
}

describe("Per-User Auth & Unique User ID Storage Isolation", () => {
  it("assigns distinct usr_ IDs on registration, enforces password login, and isolates saved projects per user", async () => {
    const store = createMemoryStorage();

    const regA = await registerUserAccount(
      { name: "Manan Patel", email: "manan@example.com", password: "secret123" },
      store
    );
    expect(regA.ok).toBe(true);
    if (!regA.ok) return;
    expect(regA.user.id).toMatch(/^usr_[a-f0-9]+$/);

    // Reject duplicate email
    const dup = await registerUserAccount(
      { name: "Duplicate", email: "manan@example.com", password: "secret123" },
      store
    );
    expect(dup.ok).toBe(false);

    const entryA = createProjectHistoryEntry({
      id: "proj_a",
      submittedText: "Build website A.",
      rawMessageText: "Build website A.",
      validated: makeSampleAnalyzed(),
    });
    saveUserProjects(regA.user.id, [entryA], store);

    // Register User B -> unique ID and empty isolated project list
    const regB = await registerUserAccount(
      { name: "Aryan Dev", email: "aryan@example.com", password: "password99" },
      store
    );
    expect(regB.ok).toBe(true);
    if (!regB.ok) return;
    expect(regB.user.id).not.toBe(regA.user.id);
    expect(loadUserProjects(regB.user.id, store)).toEqual([]);

    // Wrong password rejected
    const badLogin = await loginUserAccount(
      { email: "manan@example.com", password: "wrong" },
      store
    );
    expect(badLogin.ok).toBe(false);

    // Valid login restores User A's active account and projects
    const okLogin = await loginUserAccount(
      { email: "manan@example.com", password: "secret123" },
      store
    );
    expect(okLogin.ok).toBe(true);
    expect(getActiveUserAccount(store)?.id).toBe(regA.user.id);
    expect(loadUserProjects(regA.user.id, store)).toHaveLength(1);

    // Logout clears active user
    logoutUserAccount(store);
    expect(getActiveUserAccount(store)).toBeNull();
  });

  it("refuses to store or load projects when user is not logged in (null/empty userId)", () => {
    const store = createMemoryStorage();
    const entry = createProjectHistoryEntry({
      id: "proj_guest",
      submittedText: "Build website.",
      rawMessageText: "Build website.",
      validated: makeSampleAnalyzed(),
    });

    saveUserProjects(null, [entry], store);
    saveUserProjects("", [entry], store);

    expect(store.map.size).toBe(0);
    expect(loadUserProjects(null, store)).toEqual([]);
  });

  it("logs in Demo Reviewer cleanly with preloaded sample project and avoids duplicates on repeated clicks", () => {
    const store = createMemoryStorage();
    const demo1 = loginDemoAccount(store);
    expect(demo1.id).toBe(DEMO_USER_ID);
    expect(getActiveUserAccount(store)?.id).toBe(DEMO_USER_ID);

    const demoProjects1 = loadUserProjects(DEMO_USER_ID, store);
    expect(demoProjects1).toHaveLength(1);
    expect(demoProjects1[0]?.brief.projectTitle).toContain("Motorcycle");

    // Repeated clicks should not duplicate the seeded demo project
    loginDemoAccount(store);
    expect(loadUserProjects(DEMO_USER_ID, store)).toHaveLength(1);
  });
});
