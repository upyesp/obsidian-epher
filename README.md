# epher for Obsidian

![A trip budget note in Reading view: an epher fence with a value beside every statement](docs/listing/screenshots/epher-reading.png)

Evaluate math inside your notes. Write an `epher` fence and it evaluates in
place: values beside their statements, graphs under theirs, diagnostics on the
line that caused them. Every fence in a note shares one script, so a
definition in one fence serves every later fence. The engine is WebAssembly
inlined in the plugin itself — no network, no process, no per-platform binary
— so it runs offline, built for desktop and mobile.

## Values beside every statement

Each statement's value appears at the end of its line, with the fence's source
syntax-highlighted:

````text
```epher
const nights = 7
hotel = 132 * nights
food = 48 * nights
train = 210
hotel + food + train
```
````

A `const` names a constant; a bare assignment names a value; a statement that
is just an expression shows what it evaluates to.

## Graphs under their statements

A `graph` statement draws the curve under its own line, with its roots,
maxima and minima labeled on the plot:

![A graph statement and its plotted curve, points of interest labeled](docs/listing/screenshots/epher-graphs.png)

A second `graph` in the same fence adds its curve to the same picture, so
plots build up statement by statement.

## Diagnostics on the line that caused them

A mistake does not stop the note. Values before the failure stay on their
lines, and the diagnostic appears under the statement that failed:

![An epher fence keeping its values, with a division-by-zero diagnostic under the failing line](docs/listing/screenshots/epher-diagnostics.png)

## Live Preview

The same rendering inside the editor. Results appear while you write, and a
fence you are editing shows its source until you leave it:

![The same trip budget in Live Preview, results rendered inline in the editor](docs/listing/screenshots/epher-live-preview.png)

## One script per note

Every `epher` fence in a note compiles into a single script. Define a function
or a constant in one fence, use it in the next. Editing a note re-evaluates
its fences together, so changing a definition refreshes its siblings.

## Offline, built for desktop and mobile

The math engine is a WebAssembly build of [epher](https://epher.org) inlined
into the plugin. Evaluation happens inside Obsidian: there is no network call,
no helper process, and no binary to download per platform. Built for desktop
and mobile, in light and dark themes:

![The graphs note in Obsidian's dark theme](docs/listing/screenshots/epher-dark-theme.png)

## Safe by construction

Two caps keep a runaway note from freezing Obsidian: a note may project at
most 200 statements and 128 KB across its `epher` fences, and over a cap
nothing evaluates — every fence shows its source plus a line naming the cap.
A crashing fence costs one line, not the plugin: the engine restarts fresh and
the rest of the vault keeps rendering.

## Settings

One switch, **Automatic evaluation**. Off shows every `epher` fence's source
only; on evaluates as you write.

## Install

Install **epher** from Obsidian's community plugins directory: open Settings →
Community plugins, choose Browse, and search for epher.

## License

[MIT](LICENSE) — the same license as epher, the engine it embeds.
