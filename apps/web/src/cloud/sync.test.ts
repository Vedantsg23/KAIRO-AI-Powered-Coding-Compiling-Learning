import { afterEach, describe, expect, it } from "vitest";
import { eraseAccountFromBrowser, fingerprint, forgetAccount, keysFor, mergeItem, mergeProgress } from "./sync";

describe("fingerprint", () => {
  it("tells different texts apart and is stable", () => {
    expect(fingerprint("int main(){}")).toBe(fingerprint("int main(){}"));
    expect(fingerprint("a")).not.toBe(fingerprint("b"));
    expect(fingerprint("ab")).not.toBe(fingerprint("ba"));
  });
});

describe("mergeItem", () => {
  const synced = fingerprint("v1");
  it("takes whichever copy exists", () => {
    expect(mergeItem(undefined, "cloud", undefined)).toEqual({ value: "cloud", upload: false });
    expect(mergeItem("local", undefined, undefined)).toEqual({ value: "local", upload: true });
  });
  it("takes the cloud copy when only another device changed it", () => {
    expect(mergeItem("v1", "v2", synced)).toEqual({ value: "v2", upload: false });
  });
  it("keeps and uploads this browser's copy when only it changed", () => {
    expect(mergeItem("v2", "v1", synced)).toEqual({ value: "v2", upload: true });
  });
  it("keeps this browser's copy when both changed", () => {
    expect(mergeItem("mine", "theirs", synced)).toEqual({ value: "mine", upload: true });
  });
  it("needs nothing when both agree", () => {
    expect(mergeItem("same", "same", undefined)).toEqual({ value: "same", upload: false });
  });
});

describe("mergeProgress", () => {
  const p = (xp: number) => JSON.stringify({ version: 1, xp });
  it("keeps the progress with more XP", () => {
    expect(mergeProgress(p(120), p(80))).toEqual({ value: p(120), upload: true });
    expect(mergeProgress(p(40), p(80))).toEqual({ value: p(80), upload: false });
    expect(mergeProgress(undefined, p(80))).toEqual({ value: p(80), upload: false });
    expect(mergeProgress(p(10), undefined)).toEqual({ value: p(10), upload: true });
  });
});

describe("removing an account from this browser", () => {
  const store = new Map<string, string>();
  const fake = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
  };
  const id = "user-1";
  const seed = () => {
    store.clear();
    for (const key of Object.values(keysFor(id))) store.set(key, "x");
    store.set(`cd.avatar.${id}`, '"comet"');
    store.set(`cd.experience.${id}`, '"new"');
    store.set("cd.drafts.user-2", "other account");
  };
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  it("sign-out keeps the emblem and level choices", () => {
    (globalThis as { localStorage?: unknown }).localStorage = fake;
    seed();
    forgetAccount(id);
    expect([...store.keys()].sort()).toEqual([`cd.avatar.${id}`, "cd.drafts.user-2", `cd.experience.${id}`].sort());
  });

  it("deleting the account removes everything kept for it, and nothing of other accounts", () => {
    (globalThis as { localStorage?: unknown }).localStorage = fake;
    seed();
    eraseAccountFromBrowser(id);
    expect([...store.keys()]).toEqual(["cd.drafts.user-2"]);
  });
});
