import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eraseGuestFromBrowser, loadProfile, newGuest, otherGuests, recentGuests, saveProfile } from "./profile";

describe("deleting a guest account", () => {
  const original = (globalThis as { localStorage?: unknown }).localStorage;
  let data: Map<string, string>;

  beforeEach(() => {
    data = new Map();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
  });
  afterEach(() => {
    (globalThis as { localStorage?: unknown }).localStorage = original;
  });

  function withData(id: string) {
    data.set(`cd.progress.${id}`, "{}");
    data.set(`k.notebook.${id}`, "{}");
    data.set(`k.tests.${id}`, "{}");
    data.set(`cd.welcomed.${id}`, "true");
  }

  it("removes everything kept for the last guest, including the code drafts, and keeps browser settings", () => {
    const asha = newGuest("Asha", "comet", "new");
    saveProfile(asha);
    withData(asha.id);
    data.set("cd.drafts", '{"c":"int main(void){}"}');
    data.set("cd.stdin", '{"c":"5"}');
    data.set("cd.theme", '"dark"');

    expect(otherGuests(asha.id)).toBe(0);
    eraseGuestFromBrowser(asha.id);

    expect(loadProfile()).toBeNull();
    expect(recentGuests()).toEqual([]);
    for (const key of [`cd.progress.${asha.id}`, `k.notebook.${asha.id}`, `k.tests.${asha.id}`, `cd.welcomed.${asha.id}`, "cd.drafts", "cd.stdin", "cd.guests"]) {
      expect(data.has(key), key).toBe(false);
    }
    expect(data.get("cd.theme")).toBe('"dark"');
  });

  it("keeps the shared code drafts and the other guest's data when another guest uses this browser", () => {
    const ravi = newGuest("Ravi", "rocket", "some");
    saveProfile(ravi);
    withData(ravi.id);
    const asha = newGuest("Asha", "comet", "new");
    saveProfile(asha);
    withData(asha.id);
    data.set("cd.drafts", '{"c":"int main(void){}"}');

    expect(otherGuests(asha.id)).toBe(1);
    eraseGuestFromBrowser(asha.id);

    expect(recentGuests().map((g) => g.name)).toEqual(["Ravi"]);
    expect(data.has(`cd.progress.${asha.id}`)).toBe(false);
    expect(data.has(`k.tests.${asha.id}`)).toBe(false);
    expect(data.has(`cd.progress.${ravi.id}`)).toBe(true);
    expect(data.has("cd.drafts")).toBe(true);
    expect(loadProfile()).toBeNull();
  });

  it("works when storage is unavailable", () => {
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(() => eraseGuestFromBrowser("guest-x")).not.toThrow();
  });
});
