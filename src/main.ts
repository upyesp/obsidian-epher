// The Obsidian adapter (ADR-0100): load the settings and the shared Prism
// grammar, register the markdown post processor and the vault listener,
// and own the per-note registry that makes one note's fences render from
// one analysis. Everything below this file is pure and tested in jsdom;
// this file is the thin part that needs a real vault.

import {
  Plugin,
  PluginSettingTab,
  Setting,
  TAbstractFile,
  TFile,
  loadPrism,
} from "obsidian";
import type { App, MarkdownPostProcessorContext } from "obsidian";
import grammar from "../vendor/epher.prism.js";
import { createEngine, type AnalysisPayload, type Engine } from "./engine";
import { decodeBase64Gzip } from "./inline";
import { capBreach, capMessage, scanFences } from "./fences";
import { matchFence } from "./match";
import { renderBlock, type BlockMessage } from "./render";
import { wasmBase64 } from "virtual:engine-inline";

/** How long a note waits after a modification before it is re-analyzed:
 *  the same 200 ms the language server debounces with. */
const DEBOUNCE_MS = 200;

/** The line a trap leaves in every epher block of the note it broke. */
const TRAP_MESSAGE = "Evaluation failed; it retries when you edit the note";

/** The one setting the plugin has, and its default. */
export interface EpherSettings {
  /** Evaluate fences when they render. Off shows their source only. */
  autoEvaluate: boolean;
}

const DEFAULT_SETTINGS: EpherSettings = { autoEvaluate: true };

/** One rendered epher block and the source it was rendered from. */
interface BlockRecord {
  el: HTMLElement;
  source: string;
}

/** Everything the plugin remembers about one note path. */
interface NoteState {
  blocks: BlockRecord[];
  /** The last analysis, keyed by the note text it was made from. */
  cache: { text: string; payload: AnalysisPayload } | null;
  /** The pending modify debounce, or `null`. */
  timer: number | null;
  /** Whether a read and analysis is under way. */
  busy: boolean;
  /** Whether a request arrived while busy and must run again. */
  again: boolean;
}

/** The parts of Prism this plugin uses. `loadPrism()` returns the real
 *  object; this keeps the call sites typed without importing Prism. */
interface PrismLike {
  languages: Record<string, unknown>;
  highlight(code: string, grammar: unknown, language: string): string;
}

export default class EpherPlugin extends Plugin {
  override settings: EpherSettings = { ...DEFAULT_SETTINGS };

  private engine: Engine | null = null;
  private enginePromise: Promise<Engine> | null = null;
  private prism: PrismLike | null = null;
  private readonly notes = new Map<string, NoteState>();

  override async onload(): Promise<void> {
    const stored = (await this.loadData()) as Partial<EpherSettings> | null;
    this.settings = {
      autoEvaluate:
        typeof stored?.autoEvaluate === "boolean" ? stored.autoEvaluate : DEFAULT_SETTINGS.autoEvaluate,
    };

    const prism = (await loadPrism()) as PrismLike;
    prism.languages.epher = grammar;
    this.prism = prism;

    // The engine is decoded and instantiated on the first note that
    // renders, not here: a vault with no epher fences never pays for it.
    this.registerMarkdownPostProcessor((el, ctx) => this.process(el, ctx));
    this.addSettingTab(new EpherSettingTab(this.app, this));
    this.registerEvent(this.app.vault.on("modify", (file) => this.onModify(file)));
  }

  override onunload(): void {
    for (const state of this.notes.values()) {
      if (state.timer !== null) window.clearTimeout(state.timer);
    }
    this.notes.clear();
    this.engine = null;
    this.enginePromise = null;
  }

  /** The loaded engine, or `null` before the first analysis. */
  getEngine(): Engine | null {
    return this.engine;
  }

  /** Decode the inlined wasm and create the engine on first use. */
  async ensureEngine(): Promise<Engine> {
    if (this.engine) return this.engine;
    if (!this.enginePromise) {
      this.enginePromise = (async () => createEngine(await decodeBase64Gzip(wasmBase64)))();
    }
    try {
      this.engine = await this.enginePromise;
      return this.engine;
    } finally {
      this.enginePromise = null;
    }
  }

  /** The shared Prism grammar, or an escape-only fallback. A fence's
   *  source is never inserted as raw HTML, even without Prism. */
  private readonly highlight = (code: string): string => {
    if (!this.prism) return escapeHtml(code);
    return this.prism.highlight(code, grammar, "epher");
  };

  /**
   * The markdown post processor: replace each `code.language-epher` in
   * this section with a source-only grid, register it, then read the
   * note and render its values. Every other fence is left alone.
   */
  private async process(el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<void> {
    const codes = [...el.querySelectorAll<HTMLElement>("code.language-epher")].filter(
      (code) => code.closest(".epher-block") === null,
    );
    if (codes.length === 0) return;

    const state = this.stateFor(ctx.sourcePath);
    for (const code of codes) {
      const source = code.textContent ?? "";
      const block = renderBlock({
        source,
        entry: null,
        doc: code.ownerDocument,
        highlight: this.highlight,
        message: null,
      });
      // Replace the whole fenced block, so the grid is its only
      // rendering and Obsidian's own code styling does not frame it.
      const holder = code.parentElement?.tagName === "PRE" ? code.parentElement : code;
      holder.replaceWith(block);
      state.blocks.push({ el: block, source });
    }

    if (this.settings.autoEvaluate) await this.refresh(ctx.sourcePath);
  }

  /** The state for one path, created on first use. */
  private stateFor(path: string): NoteState {
    let state = this.notes.get(path);
    if (!state) {
      state = { blocks: [], cache: null, timer: null, busy: false, again: false };
      this.notes.set(path, state);
    }
    return state;
  }

  /** Read the note and render every registered block of it. Coalesces
   *  the calls a note's sections make while the first read is in flight,
   *  so ten fences cost one read and, on a text match, one analysis. */
  private async refresh(path: string): Promise<void> {
    const state = this.notes.get(path);
    if (!state) return;
    if (state.busy) {
      state.again = true;
      return;
    }
    state.busy = true;
    try {
      if (!this.settings.autoEvaluate) {
        this.renderBlocks(state, null, null);
        return;
      }

      const file = this.app.vault.getAbstractFileByPath(path);
      if (!(file instanceof TFile)) {
        this.renderBlocks(state, null, null);
        return;
      }

      let text: string;
      try {
        text = await this.app.vault.cachedRead(file);
      } catch {
        // The note could not be read: show the source alone.
        this.renderBlocks(state, null, null);
        return;
      }

      if (!this.settings.autoEvaluate) {
        // The switch went off while the note was being read.
        this.renderBlocks(state, null, null);
        return;
      }

      const breach = capBreach(scanFences(text));
      if (breach) {
        // Over a cap nothing is analyzed: every block shows its source
        // and the message naming the cap.
        this.renderBlocks(state, null, { text: capMessage(breach), severity: "notice" });
        return;
      }

      if (state.cache?.text === text) {
        this.renderBlocks(state, state.cache.payload, null);
        return;
      }

      try {
        const engine = await this.ensureEngine();
        if (this.engine !== engine) {
          // A trap in another note replaced the engine while this note
          // was waiting; go again with the fresh one.
          state.again = true;
          return;
        }
        const payload = engine.analyze(text);
        state.cache = { text, payload };
        this.renderBlocks(state, payload, null);
      } catch {
        // A wasm trap: discard this note's state and the engine, leave a
        // single error line in this note's blocks, and try again when
        // the note is next edited. Other notes keep working.
        this.recover(state);
      }
    } finally {
      state.busy = false;
      if (state.again) {
        state.again = false;
        void this.refresh(path);
      }
    }
  }

  /** Rebuild every live block of one note, in registry order. Blocks
   *  Obsidian has already removed are dropped. */
  private renderBlocks(
    state: NoteState,
    payload: AnalysisPayload | null,
    message: BlockMessage | null,
  ): void {
    const entries = payload?.fences ?? [];
    const used = new Set<number>();
    const kept: BlockRecord[] = [];

    for (const record of state.blocks) {
      if (!record.el.isConnected) continue;
      const match = matchFence(entries, record.source, used);
      if (match) used.add(match.index);

      const block = renderBlock({
        source: record.source,
        entry: match?.entry ?? null,
        doc: record.el.ownerDocument,
        highlight: this.highlight,
        message,
      });
      record.el.replaceWith(block);
      record.el = block;
      kept.push(record);
    }
    state.blocks = kept;
  }

  /** Drop the failed note's cache and the engine instance, and show the
   *  one-line failure in each of its blocks. */
  private recover(state: NoteState): void {
    state.cache = null;
    this.engine = null;
    this.enginePromise = null;
    this.renderBlocks(state, null, { text: TRAP_MESSAGE, severity: "error" });
  }

  /** A markdown file changed: re-read and re-analyze its note after the
   *  debounce, then re-render every epher block in that file. */
  private onModify(file: TAbstractFile): void {
    if (!(file instanceof TFile) || file.extension !== "md") return;
    const state = this.notes.get(file.path);
    if (!state) return;

    if (state.timer !== null) window.clearTimeout(state.timer);
    state.timer = window.setTimeout(() => {
      state.timer = null;
      void this.refresh(file.path);
    }, DEBOUNCE_MS);
  }

  /** Turn automatic evaluation on or off from the settings tab. Off
   *  re-renders every registered block source-only; on re-analyzes each
   *  note and renders its values again. */
  async setAutoEvaluate(autoEvaluate: boolean): Promise<void> {
    if (this.settings.autoEvaluate === autoEvaluate) return;
    this.settings.autoEvaluate = autoEvaluate;
    await this.saveData(this.settings);

    for (const [path, state] of this.notes) {
      if (state.timer !== null) {
        window.clearTimeout(state.timer);
        state.timer = null;
      }
      if (!autoEvaluate) {
        this.renderBlocks(state, null, null);
      } else {
        state.cache = null;
        void this.refresh(path);
      }
    }
  }
}

/** The plugin's one settings row. */
class EpherSettingTab extends PluginSettingTab {
  private readonly plugin: EpherPlugin;

  constructor(app: App, plugin: EpherPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  override display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName("Automatic evaluation")
      .setDesc(
        "Evaluate epher blocks when a note renders. Turn this off to show each block's source only until you turn it back on.",
      )
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.autoEvaluate).onChange(async (value) => {
          await this.plugin.setAutoEvaluate(value);
        }),
      );
  }
}

/** Escape a fence line for insertion as HTML, for the no-Prism fallback. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
