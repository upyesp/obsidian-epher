// The train's decision: when an epher release should re-vendor this
// plugin, and when it must not (ADR-0100's version rule, the release
// contract, and the two manual recovery paths). The rule lives in
// scripts/train.mjs; the workflow only carries out what it decides.

// @vitest-environment node
import { describe, expect, it } from "vitest";
import { exitCodeFor, normalizeTag, planTrain } from "../scripts/train.mjs";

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

describe("planTrain — nothing to do", () => {
  it("skips an engine version that is already vendored", () => {
    const plan = planTrain(state({ engineVersion: "0.9.33", vendoredVersion: "0.9.33" }));

    expect(plan.action).toBe("skip");
    expect(plan.reason).toContain("0.9.33");
    expect(plan.reason).toContain("already vendored");
    expect(plan.trainVersion).toBeUndefined();
  });
});

describe("planTrain — a fresh train", () => {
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

describe("planTrain — already published", () => {
  it("skips a version that already has a tag or release", () => {
    const plan = planTrain(state({ releasedVersions: ["0.9.33", "0.9.34"] }));

    expect(plan.action).toBe("skip");
    expect(plan.trainVersion).toBe("0.9.34");
    expect(plan.reason).toContain("already");
    expect(plan.reason).toContain("0.9.34");
  });
});

describe("planTrain — refused", () => {
  it("refuses an engine version that is not a bare x.y.z", () => {
    for (const engineVersion of ["0.9.35-rc.1", "0.9", "v0.9.34", ""]) {
      const plan = planTrain(state({ engineVersion }));

      expect(plan.action, engineVersion).toBe("refuse");
      expect(plan.reason).toContain("x.y.z");
    }
  });

  it("refuses a resync that would move the plugin version backwards", () => {
    // The plugin already spent both escapes (0.9.35 released) and the
    // engine now releases the version in between: mirroring it would
    // publish 0.9.34 after 0.9.35.
    const plan = planTrain(
      state({ engineVersion: "0.9.34", pluginVersion: "0.9.35", releasedVersions: ["0.9.35"] }),
    );

    expect(plan.action).toBe("refuse");
    expect(plan.reason).toContain("0.9.35");
    expect(plan.reason).toContain("backwards");
  });
});

describe("planTrain — force", () => {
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

describe("exitCodeFor", () => {
  it("gives the workflow a code per decision", () => {
    expect(exitCodeFor("skip")).toBe(0);
    expect(exitCodeFor("vendor")).toBe(10);
    expect(exitCodeFor("refuse")).toBe(20);
  });
});
