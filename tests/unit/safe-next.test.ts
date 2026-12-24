import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/safe-next";

describe("safeNextPath", () => {
  it.each([
    "/",
    "/dashboard?view=provider",
    "/providers/abc/book?date=2026-12-28&period=afternoon&origin=M5V%202T6",
  ])("keeps the legitimate relative destination %s", (destination) => {
    expect(safeNextPath(destination)).toBe(destination);
  });

  it.each([
    [null],
    [""],
    ["//evil.example/account"],
    ["/\\evil.example"],
    ["/%5Cevil.example"],
    ["/%5cevil.example"],
    ["/%2F%2Fevil.example"],
    ["/%252F%252Fevil.example"],
    ["https://evil.example"],
    ["javascript:alert(1)"],
    ["dashboard?view=provider"],
    ["/dashboard\\evil.example"],
    ["/\u0000evil.example"],
    ["/%E0%A4%A"],
  ])("rejects the unsafe destination %s", (destination) => {
    expect(safeNextPath(destination)).toBe("/");
  });
});
