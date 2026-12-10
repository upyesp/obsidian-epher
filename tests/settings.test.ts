import { describe, expect, it } from "vitest";
import {
  AUTO_EVALUATE_DESCRIPTION,
  AUTO_EVALUATE_KEY,
  AUTO_EVALUATE_NAME,
  DEFAULT_SETTINGS,
  epherSettingDefinitions,
} from "../src/settings";

describe("settings definitions", () => {
  it("publishes the one toggle to settings search", () => {
    const definitions = epherSettingDefinitions();

    expect(definitions).toHaveLength(1);
    expect(definitions[0]).toEqual({
      name: AUTO_EVALUATE_NAME,
      desc: AUTO_EVALUATE_DESCRIPTION,
      control: {
        type: "toggle",
        key: AUTO_EVALUATE_KEY,
        defaultValue: true,
      },
    });
  });

  it("keeps the definition and the tab on the same key and default", () => {
    // The tab reads the same three constants, so the row it draws and the row
    // search finds cannot drift apart without this failing.
    const definition = epherSettingDefinitions()[0];
    if (!definition) throw new Error("expected one definition");

    expect(definition.control.key).toBe("autoEvaluate");
    expect(definition.control.defaultValue).toBe(DEFAULT_SETTINGS.autoEvaluate);
    expect(definition.name).toBe("Automatic evaluation");
  });
});
