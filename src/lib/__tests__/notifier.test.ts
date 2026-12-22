import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/pushNotify", () => ({ notifyUsers: async () => undefined }));
import { jourEnClair } from "@/lib/notifier";

describe("notifier", () => {
  it("écrit le jour en clair", () => {
    expect(jourEnClair("2026-12-22")).toBe("mardi 22 décembre");
    expect(jourEnClair("2027-01-01")).toBe("vendredi 1er janvier");
  });
});
