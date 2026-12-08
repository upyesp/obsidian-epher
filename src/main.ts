import { Plugin } from "obsidian";
import { createEngine, type Engine } from "./engine";
import { decodeBase64Gzip } from "./inline";
import { wasmBase64 } from "virtual:engine-inline";

/**
 * The plugin entry point. Ticket #360 adds the markdown code block
 * processor, the per-note registry and the settings on top of the engine
 * this class loads; the scaffold only proves the inlined engine starts.
 */
export default class EpherPlugin extends Plugin {
  private engine: Engine | null = null;

  override async onload(): Promise<void> {
    this.engine = createEngine(await decodeBase64Gzip(wasmBase64));
  }

  /** The loaded engine, for the renderer ticket's adapter. */
  getEngine(): Engine | null {
    return this.engine;
  }
}
