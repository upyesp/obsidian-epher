// The Obsidian adapter (ADR-0100): load the settings and the shared Prism
// grammar, register the epher code block processor and the vault listener,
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
import {
  MarkdownView,
  type App,
  type MarkdownPostProcessorContext,
  type SettingDefinitionItem,
} from "obsidian";
import grammar from "../vendor/epher.prism.js";
import { capMessage } from "./caps";
import { createEngine, type AnalysisPayload, type Engine } from "./engine";
import { decodeBase64Gzip } from "./inline";
import { matchPaneEntries } from "./match";
import { renderBlock, type BlockMessage } from "./render";
import {
  AUTO_EVALUATE_DESCRIPTION,
  AUTO_EVALUATE_KEY,
  AUTO_EVALUATE_NAME,
  DEFAULT_SETTINGS,
  epherSettingDefinitions,
  type EpherSettings,
} from "./settings";
import { wasmBase64 } from "virtual:engine-inline";

/** How long a note waits after a modification before it is re-analyzed:
 *  the same 200 ms the language server debounces with. */
const DEBOUNCE_MS = 200;

/** The line a trap leaves in the note it broke. It shows once, above the
 *  note's first epher fence: a wasm trap carries no fence location, so the
 *  plugin cannot say which fence caused it. */
const TRAP_MESSAGE: BlockMessage = {
  text: "Evaluation failed; it retries when you edit the note",
  severity: "error",
};

/** The settings shape lives in ./settings with its search definition; the
 *  adapter only needs the type. */
export type { EpherSettings } from "./settings";

/** One rendered epher block and the source it was rendered from. */
interface BlockRecord {
  el: HTMLElement;
  /** The note path this block belongs to. */
  path: string;
  source: string;
  /** The section's first line, or `null` when Obsidian gave no section.
   *  The fence's content starts one line later. */
  sectionStart: number | null;
  /** Whether the rendered container is inside a blockquote or a callout.
   *  The engine projects only top-level fences, so this block has no
   *  payload entry and must not consume one. */
  inCallout: boolean;
  /** The row-id prefix, unique to this fence in this vault session. */
  idPrefix: string;
}

/** Everything the plugin remembers about one note path. */
interface NoteState {
  blocks: BlockRecord[];
  /** The last analysis, keyed by the note text it was made from. */
  cache: { text: string; payload: AnalysisPayload } | null;
  /** The pending modify debounce, or `null`. */
  timer: number | null;
  /** Whether a read and analysis is under way. */
  running: boolean;
  /** Whether a request arrived while running and must run once more. */
  rerun: boolean;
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
  private prism: PrismLike | null = null;
  private readonly notes = new Map<string, NoteState>();
  /** The serial behind each fence's row ids, unique within the session. */
  private blockSerial = 0;

  override async onload(): Promise<void> {
    const stored = (await this.loadData()) as Partial<EpherSettings> | null;
    this.settings = {
      autoEvaluate:
        typeof stored?.autoEvaluate === "boolean" ? stored.autoEvaluate : DEFAULT_SETTINGS.autoEvaluate,
    };

    const prism = (await loadPrism()) as PrismLike;
    prism.languages.epher = grammar;
    this.prism = prism;

    // Obsidian calls a code block processor in Reading view and in Live
    // Preview; there it shows the block while the cursor is outside the
    // fence and its own source while the cursor is inside, so one handler
    // serves both surfaces. The engine is decoded and instantiated on the
    // first note that renders, not here: a vault with no epher fences
    // never pays for it.
    this.registerMarkdownCodeBlockProcessor("epher", (source, el, ctx) =>
      this.process(source, el, ctx),
    );
    this.addSettingTab(new EpherSettingTab(this.app, this));
    this.registerEvent(this.app.vault.on("modify", (file) => this.onModify(file)));
  }

  override onunload(): void {
    for (const state of this.notes.values()) {
      if (state.timer !== null) window.clearTimeout(state.timer);
    }
    this.notes.clear();
    this.engine = null;
  }

  /** Decode the inlined wasm and create the engine on first use.
   *  fflate's gunzip is synchronous, so the engine is ready in one step
   *  and a trap is replaced by the next call. */
  ensureEngine(): Engine {
    if (!this.engine) this.engine = createEngine(decodeBase64Gzip(wasmBase64));
    return this.engine;
  }

  /** The shared Prism grammar, or an escape-only fallback. A fence's
   *  source is never inserted as raw HTML, even without Prism. */
  private readonly highlight = (code: string): string => {
    if (!this.prism) return escapeHtml(code);
    return this.prism.highlight(code, grammar, "epher");
  };

  /**
   * The code block processor: render this fence's source as a source-only
   * grid inside the container Obsidian owns, register it, then read the
   * note and render its values. Obsidian calls it in both Reading view
   * and Live Preview, and swaps its rendered block for the fence's source
   * while the cursor is inside.
   */
  private async process(
    source: string,
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext,
  ): Promise<void> {
    // The section's first line, taken before the container is cleared. The
    // fence's content starts one line later; the payload's `startLine`
    // uses that same line, so two identical fences stay distinct. A
    // callout or any other blockquote is not projected and gets no
    // section, so its record is marked unmatchable and shows source only.
    const sectionStart = ctx.getSectionInfo(el)?.lineStart ?? null;
    const inCallout = el.closest("blockquote, .callout") !== null;
    const state = this.stateFor(ctx.sourcePath);
    const idPrefix = `epher-block-${(this.blockSerial += 1)}`;
    const block = renderBlock({
      source,
      entry: null,
      doc: el.ownerDocument,
      highlight: this.highlight,
      message: null,
      idPrefix,
    });
    // Obsidian owns the container and its widget lifecycle; only its
    // contents are replaced. Clearing first keeps a reused container from
    // holding a second grid.
    el.empty();
    el.append(block);
    state.blocks.push({
      el: block,
      path: ctx.sourcePath,
      source,
      sectionStart,
      inCallout,
      idPrefix,
    });
    this.wireEdit(block, ctx.sourcePath, sectionStart);

    if (this.settings.autoEvaluate) await this.refresh(ctx.sourcePath);
  }

  /** Obsidian focuses a rendered code block's wrapper on mousedown but
   *  does not put the cursor back into the fence, so a code block
   *  processor has to supply click-to-edit itself. The expand button
   *  stops its own mousedown and click in `renderBlock`; the skip here
   *  stays as the second guard for a bubble that still reaches the grid.
   *  Every render calls this: `renderBlocks` replaces the source-only
   *  block with a fresh one, and a listener left on the old node would
   *  never fire. */
  private wireEdit(block: HTMLElement, path: string, sectionStart: number | null): void {
    block.addEventListener("mousedown", (event) => {
      const target = event.target;
      if (target instanceof Element && target.closest("button.epher-expand")) return;
      if (this.editBlock(block, path, sectionStart)) event.preventDefault();
    });
  }

  /** Put the cursor at the fence's first content line, in the pane that
   *  holds this block, so Live Preview swaps the grid back to its source.
   *  Returns false when no source-mode view of the note contains the
   *  block (Reading view, for example), where a click is not an edit. */
  private editBlock(block: HTMLElement, path: string, sectionStart: number | null): boolean {
    if (sectionStart === null) return false;
    const view = this.markdownViewForBlock(path, block);
    if (!view) return false;
    const at = { line: sectionStart + 1, ch: 0 };
    view.editor.setCursor(at);
    view.editor.scrollIntoView({ from: at, to: at }, true);
    view.editor.focus();
    return true;
  }

  /** The source-mode view whose container holds `block`. A Reading view
   *  block's own view is not source-mode, so no view contains it here
   *  and a click there is a no-op; it must not move another pane. */
  private markdownViewForBlock(path: string, block: HTMLElement): MarkdownView | null {
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const view = leaf.view as MarkdownView;
      if (
        view.file?.path === path &&
        view.getMode() === "source" &&
        view.editor &&
        view.containerEl.contains(block)
      ) {
        return view;
      }
    }
    return null;
  }

  /** The active source-mode view for a path, then any source-mode leaf
   *  for it, for the note text this plugin analyzes. Live Preview and
   *  source mode both report `source`; Reading view reports `preview`,
   *  so the vault read is its fallback. */
  private markdownViewFor(path: string): MarkdownView | null {
    const active = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (active?.file?.path === path && active.getMode() === "source" && active.editor) {
      return active;
    }
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const view = leaf.view as MarkdownView;
      if (view.file?.path === path && view.getMode() === "source" && view.editor) return view;
    }
    return null;
  }

  /** The text the note's fences are analyzed from: the active
   *  source-mode view's current editor text, then any source-mode leaf
   *  for the path, then the vault's cached read. The editor's text keeps
   *  an unsaved edit visible when a fence re-renders, and makes the
   *  payload's `startLine` values refer to the text on screen. `null`
   *  when the note has no source-mode view and cannot be read. */
  private async noteText(path: string): Promise<string | null> {
    const view = this.markdownViewFor(path);
    if (view) return view.editor.getValue();

    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return null;
    try {
      return await this.app.vault.cachedRead(file);
    } catch {
      return null;
    }
  }

  /** The state for one path, created on first use. */
  private stateFor(path: string): NoteState {
    let state = this.notes.get(path);
    if (!state) {
      state = { blocks: [], cache: null, timer: null, running: false, rerun: false };
      this.notes.set(path, state);
    }
    return state;
  }

  /** Read the note's current text and render every registered block of
   *  it. Coalesces the calls a note's sections make while the first read
   *  is in flight, so ten fences cost one read and, on a text match, one
   *  analysis. */
  private async refresh(path: string): Promise<void> {
    const state = this.notes.get(path);
    if (!state) return;
    if (state.running) {
      state.rerun = true;
      return;
    }
    state.running = true;
    try {
      if (!this.settings.autoEvaluate) {
        this.renderBlocks(state, null);
        return;
      }

      const text = await this.noteText(path);
      if (text === null) {
        // The note could not be read: show the source alone.
        this.renderBlocks(state, null);
        return;
      }

      if (!this.settings.autoEvaluate) {
        // The switch went off while the note was being read.
        this.renderBlocks(state, null);
        return;
      }

      if (state.cache?.text === text) {
        this.renderBlocks(state, state.cache.payload);
        return;
      }

      try {
        // The engine gates the caps itself: a note over either one
        // answers with `capped` and was never evaluated.
        const payload = this.ensureEngine().analyze(text);
        state.cache = { text, payload };
        this.renderBlocks(state, payload);
      } catch {
        // A wasm trap: discard this note's state and the engine, leave a
        // single error line in this note, and try again when the note is
        // next edited. Other notes keep working.
        this.recover(state);
      }
    } finally {
      state.running = false;
      if (state.rerun) {
        state.rerun = false;
        void this.refresh(path);
      }
    }
  }

  /** The rendered pane a block belongs to, keyed by its workspace leaf.
   *  Two panes of one note are two DOM trees, so the leaf element is the
   *  identity that gives each pane its own used-entry set. A block
   *  outside any leaf shares one fallback pane, which keeps the
   *  single-pane behaviour. */
  private paneOf(el: HTMLElement): Element | string {
    return el.closest(".workspace-leaf") ?? "no-pane";
  }

  /** Whether a rendered block is laid out. A mode switch can leave the
   *  previous rendering connected but hidden in the same pane. */
  private isVisible(el: HTMLElement): boolean {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  /** Which connected records may compete for a payload entry. A mode
   *  switch can leave the old rendering connected but hidden in the same
   *  pane; the visible record for a fence owns the entry, and its hidden
   *  twin must not consume it. Records at different lines or panes are
   *  distinct fences and stay matchable. */
  private matchableRecords(live: readonly BlockRecord[]): Map<BlockRecord, boolean> {
    const matchable = new Map<BlockRecord, boolean>();
    const byPane = new Map<Element | string, Map<number, BlockRecord>>();
    for (const record of live) {
      if (record.inCallout || record.sectionStart === null) continue;
      const pane = this.paneOf(record.el);
      let byLine = byPane.get(pane);
      if (!byLine) {
        byLine = new Map<number, BlockRecord>();
        byPane.set(pane, byLine);
      }
      const current = byLine.get(record.sectionStart);
      if (!current) {
        byLine.set(record.sectionStart, record);
        matchable.set(record, true);
        continue;
      }
      const recordVisible = this.isVisible(record.el);
      const currentVisible = this.isVisible(current.el);
      if (recordVisible && !currentVisible) {
        matchable.set(current, false);
        byLine.set(record.sectionStart, record);
        matchable.set(record, true);
      } else {
        matchable.set(record, false);
        if (currentVisible) matchable.set(current, true);
      }
    }
    return matchable;
  }

  /** The block whose fence starts first in the note, for a message that
   *  has no fence of its own (a wasm trap). A visible block wins over a
   *  hidden tab of the same note, so the message lands where the user is
   *  looking. */
  private firstRecord(state: NoteState): BlockRecord | null {
    let first: BlockRecord | null = null;
    for (const record of state.blocks) {
      if (!record.el.isConnected) continue;
      const line = record.sectionStart ?? Number.MAX_SAFE_INTEGER;
      const firstLine = first?.sectionStart ?? Number.MAX_SAFE_INTEGER;
      const visible = this.isVisible(record.el);
      const firstVisible = first ? this.isVisible(first.el) : false;
      if (
        first === null ||
        (visible && !firstVisible) ||
        (visible === firstVisible && line < firstLine)
      ) {
        first = record;
      }
    }
    return first;
  }

  /** Rebuild every live block of one note, in registry order. Blocks
   *  Obsidian has already removed are dropped. Matching is scoped per
   *  pane, so the same note open twice consumes the payload in both. A
   *  capped payload's line shows on every fence; a trap's one line shows
   *  only on the note's first fence, because a wasm trap carries no
   *  fence location. */
  private renderBlocks(
    state: NoteState,
    payload: AnalysisPayload | null,
    message: BlockMessage | null = null,
    messageOnce = false,
  ): void {
    const entries = payload?.fences ?? [];
    const capped = payload?.capped;
    const cappedMessage = capped ? capMessage(capped) : "";
    const onceTarget = messageOnce ? this.firstRecord(state) : null;
    const live = state.blocks.filter((record) => record.el.isConnected);
    const matchable = this.matchableRecords(live);
    // A capped payload holds no evaluation, so its entries carry no
    // values to place and nothing is matched.
    const matches = capped
      ? null
      : matchPaneEntries(
          live.map((record) => ({
            pane: this.paneOf(record.el),
            matchable: !record.inCallout && (matchable.get(record) ?? true),
            sectionStart: record.sectionStart,
            source: record.source,
          })),
          entries,
        );
    const kept: BlockRecord[] = [];

    live.forEach((record, index) => {
      const match = matches?.[index] ?? null;

      let line: BlockMessage | null = null;
      if (capped) {
        if (cappedMessage) line = { text: cappedMessage, severity: "notice" };
      } else if (message && (!messageOnce || record === onceTarget)) {
        line = message;
      }

      const block = renderBlock({
        source: record.source,
        entry: match?.entry ?? null,
        doc: record.el.ownerDocument,
        highlight: this.highlight,
        message: line,
        idPrefix: record.idPrefix,
      });
      record.el.replaceWith(block);
      record.el = block;
      this.wireEdit(block, record.path, record.sectionStart);
      kept.push(record);
    });
    state.blocks = kept;
  }

  /** Drop the failed note's cache and the engine instance, and show the
   *  one-line failure above the note's first fence. */
  private recover(state: NoteState): void {
    state.cache = null;
    this.engine = null;
    this.renderBlocks(state, null, TRAP_MESSAGE, true);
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
        this.renderBlocks(state, null);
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

  /** Obsidian 1.13+ renders a setting from these definitions, and settings
   *  search finds it there. The tab below still draws the row by hand: the
   *  definitions are additive, so an app that never calls them keeps the
   *  hand-drawn row. The declared floor travels with ADR-0002. */
  override getSettingDefinitions(): SettingDefinitionItem[] {
    return epherSettingDefinitions();
  }

  /** Search reads and writes through these two, so a toggle changed from
   *  search takes the same path as one changed in the tab: `setAutoEvaluate`
   *  saves the setting and re-renders open notes. */
  override getControlValue(key: string): unknown {
    if (key === AUTO_EVALUATE_KEY) return this.plugin.settings.autoEvaluate;
    return super.getControlValue(key);
  }

  override async setControlValue(key: string, value: unknown): Promise<void> {
    if (key === AUTO_EVALUATE_KEY) {
      await this.plugin.setAutoEvaluate(value === true);
      return;
    }
    await super.setControlValue(key, value);
  }

  override display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName(AUTO_EVALUATE_NAME)
      .setDesc(AUTO_EVALUATE_DESCRIPTION)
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
