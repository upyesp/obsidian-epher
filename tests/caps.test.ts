// The engine owns the caps (ADR-0100): a note over either limit comes back
// with `capped` and no evaluation. The plugin only turns those counts into
// the line every fence of the note shows.

// @vitest-environment node
import { describe, expect, it } from "vitest";
import { capMessage, type CappedPayload } from "../src/caps";
import type { AnalysisPayload } from "../src/engine";
import { fixtureNames, fixturePayload } from "./fixtures";

const caps: CappedPayload = {
  statements: 201,
  bytes: 1497,
  statementsLimit: 200,
  bytesLimit: 131072,
};

describe("capMessage", () => {
  it("names the statement cap and what the note projected", () => {
    const message = capMessage(caps);

    expect(message).toContain("200-statement cap (201 projected)");
    expect(message).not.toContain("128 KB");
    expect(message).toContain("source only");
  });

  it("names the byte cap and what the note projected", () => {
    const message = capMessage({ ...caps, statements: 200, bytes: 131073 });

    expect(message).toContain("128 KB cap (131073 bytes projected)");
    expect(message).not.toContain("200-statement");
  });

  it("names both caps when the note is over both", () => {
    const message = capMessage({ ...caps, bytes: 131073 });

    expect(message).toContain("200-statement cap");
    expect(message).toContain("128 KB cap");
  });

  it("has nothing to say when no cap is crossed", () => {
    expect(
      capMessage({ statements: 1, bytes: 9, statementsLimit: 200, bytesLimit: 131072 }),
    ).toBe("");
  });
});

describe("the engine's capped payload", () => {
  it("carries the counts and limits and no evaluation at all", () => {
    const payload = fixturePayload<AnalysisPayload>("capped-statements");

    expect(payload.capped).toBeDefined();
    expect(payload.capped!.statements).toBeGreaterThan(payload.capped!.statementsLimit);
    expect(payload.capped!.statementsLimit).toBe(200);
    expect(payload.capped!.bytesLimit).toBe(131072);
    for (const fence of payload.fences) {
      expect(fence.values).toEqual([]);
      expect(fence.diagnostics).toEqual([]);
      expect(fence.graphs).toEqual([]);
    }
  });

  it("is carried by the capped fixture alone", () => {
    for (const name of fixtureNames()) {
      const payload = fixturePayload<AnalysisPayload>(name);
      if (name === "capped-statements") expect(payload.capped, name).toBeDefined();
      else expect(payload.capped, name).toBeUndefined();
    }
  });
});
