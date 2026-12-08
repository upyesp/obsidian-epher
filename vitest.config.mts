import { defineConfig } from "vitest/config";
import { glueFactorySource } from "./scripts/glue-factory.mjs";

/** The build's glue factory, for the tests: vitest has no esbuild plugin
 *  pipeline, so the virtual module is served from the same transform. */
const glueFactory = {
  name: "epher-glue-factory",
  resolveId(id: string): string | null {
    return id === "virtual:epher-glue" ? "\0virtual:epher-glue" : null;
  },
  load(id: string): string | null {
    return id === "\0virtual:epher-glue" ? glueFactorySource(process.cwd()) : null;
  },
};

export default defineConfig({
  plugins: [glueFactory],
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "jsdom",
  },
});
