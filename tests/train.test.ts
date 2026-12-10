// The train's decision: when an epher release should re-vendor this
// plugin, and when it must not (ADR-0100's version rule, the release
// contract, and the two manual recovery paths). The rule lives in
// scripts/train.mjs; the workflow only carries out what it decides.

// @vitest-environment node
import { describe, expect, it } from "vitest";
import { normalizeTag, planTrain } from "../scripts/train.mjs";

/** The state the plugin is in today, with the engine side varied. */
function state(overrides: Partial<Parameters<typeof planTrain>[0]> = {}) {
  return {
    engineVersion: "0.9.34",
    vendoredVersion: "0.9.33",
    pluginVersion: "0.9.33",
    releasedVersions: [] as string[],
    force: false,
    ...overrides,
  };
}

describe("planTrain: nothing to do", () => {
  it("skips an engine version that is already vendored", () => {
    const plan = planTrain(state({ engineVersion: "0.9.33", vendoredVersion: "0.9.33" }));

    expect(plan.action).toBe("skip");
    expect(plan.reason).toContain("0.9.33");
    expect(plan.reason).toContain("already vendored");
    expect(plan.trainVersion).toBeUndefined();
  });
});

describe("planTrain: a fresh train", () => {
  it("re-vendors at the engine's version when it is new", () => {
    const plan = planTrain(state());

    expect(plan.action).toBe("vendor");
    expect(plan.trainVersion).toBe("0.9.34");
    expect(plan.reason).toContain("0.9.34");
  });

  it("keeps the engine's major.minor: one train never spans two", () => {
    const plan = planTrain(state({ engineVersion: "0.10.0", vendoredVersion: "0.9.33" }));

    expect(plan.action).toBe("vendor");
    expect(plan.trainVersion).toBe("0.10.0");
  });
});

describe("planTrain: already published", () => {
  it("skips a version that already has a tag or release", () => {
    const plan = planTrain(state({ releasedVersions: ["0.9.33", "0.9.34"] }));

    expect(plan.action).toBe("skip");
    expect(plan.trainVersion).toBe("0.9.34");
    expect(plan.reason).toContain("already");
    expect(plan.reason).toContain("0.9.34");
  });
});

describe("planTrain: refused", () => {
  it("refuses an engine version that is not a bare x.y.z", () => {
    for (const engineVersion of ["0.9.35-rc.1", "0.9", "v0.9.34", ""]) {
      const plan = planTrain(state({ engineVersion }));

      expect(plan.action, engineVersion).toBe("refuse");
      expect(plan.reason).toContain("x.y.z");
    }
  });

  it("skips a resync that would move the plugin version backwards", () => {
    // The plugin already spent an escape (0.9.35 released) and the engine
    // now releases the version in between: mirroring it would publish
    // 0.9.34 after 0.9.35. Nothing is broken, so the run says so and
    // waits instead of failing every hour until the engine catches up.
    const plan = planTrain(
      state({ engineVersion: "0.9.34", pluginVersion: "0.9.35", releasedVersions: ["0.9.35"] }),
    );

    expect(plan.action).toBe("skip");
    expect(plan.reason).toContain("0.9.35");
    expect(plan.reason).toContain("ahead of engine 0.9.34");
  });

  it("refuses a committed pair outside the version rule, naming the rule's reason", () => {
    // The plugin sits three patches past the engine it vendors, which
    // ADR-0100 allows at most two of: the tree is already outside the rule
    // the release applies, so the train hands it to a person instead of
    // reporting a quiet skip.
    const plan = planTrain(state({ engineVersion: "0.9.34", pluginVersion: "0.9.37" }));

    expect(plan.action).toBe("refuse");
    expect(plan.reason).toContain("at most 2 escapes");
    expect(plan.reason).toContain("0.9.37");
  });

  it("refuses a plugin on another major.minor line than the engine it would mirror", () => {
    const plan = planTrain(state({ engineVersion: "0.9.34", pluginVersion: "0.10.1" }));

    expect(plan.action).toBe("refuse");
    expect(plan.reason).toContain("major.minor");
  });

  it("does not apply the escape rule to a plugin that trails its engine", () => {
    // Trailing is the normal case before a train: the resync to the engine's
    // version is the fix, so 0.9.30 -> 0.9.35 must still plan a train even
    // though the committed pair is outside the escape window.
    const plan = planTrain(state({ engineVersion: "0.9.35", pluginVersion: "0.9.30" }));

    expect(plan.action).toBe("vendor");
    expect(plan.trainVersion).toBe("0.9.35");
  });
});

describe("planTrain: force", () => {
  it("re-vendors the vendored version when a maintainer forces it", () => {
    const plan = planTrain(
      state({ engineVersion: "0.9.33", vendoredVersion: "0.9.33", force: true }),
    );

    expect(plan.action).toBe("vendor");
    expect(plan.trainVersion).toBe("0.9.33");
  });

  it("still refuses to republish a released version", () => {
    const plan = planTrain(
      state({
        engineVersion: "0.9.33",
        vendoredVersion: "0.9.33",
        releasedVersions: ["0.9.33"],
        force: true,
      }),
    );

    expect(plan.action).toBe("skip");
    expect(plan.reason).toContain("already");
  });
});

describe("normalizeTag", () => {
  it("strips the engine's v prefix and leaves a bare version alone", () => {
    expect(normalizeTag("v0.9.34")).toBe("0.9.34");
    expect(normalizeTag("0.9.34")).toBe("0.9.34");
    expect(normalizeTag("V0.9.34")).toBe("0.9.34");
  });

  it("leaves anything that is not a v-prefixed version untouched", () => {
    expect(normalizeTag("release-0.9.34")).toBe("release-0.9.34");
    expect(normalizeTag("")).toBe("");
  });
});

