# archdeck

Architecture diagrams and ERDs as code. Write boxes and lines in a small text grammar; placement and line routing are automatic. Output: SVG, PNG, PDF, draw.io, Excalidraw, or one HTML page where a box opens its own detail.

[Try it in the browser](https://dj258255.github.io/archdeck/) · [AI tools](https://dj258255.github.io/archdeck/ai/) · [한국어](README.ko.md)

<a href="docs/images/online-shop.en.png#gh-light-mode-only"><img alt="An online shop drawn from a .dg file" src="docs/images/online-shop.en.png"></a><a href="docs/images/online-shop.en.dark.png#gh-dark-mode-only" style="display:none"><img alt="An online shop drawn from a .dg file" src="docs/images/online-shop.en.dark.png"></a>

```
fig shop "Online shop" box=row
node web   "Web app" icon=screen
node order "Order service" "cart, checkout" icon=server
node db    "Order DB" icon=storage view=erd
web -> order "HTTPS" k=sync
order -> db "write"
```

## Packages

| Path | What |
|---|---|
| `packages/cli` | `archdeck` command: `init`, `render`, `serve`, `build`, `export`, `check`, `import`, `tree`, `rename`, `mcp`, and more |
| `packages/core` | `archdeck-core`: grammar, layout, exports, `<archdeck-figure>`, `archdeck.min.js`. Browser and Node, no runtime dependencies |
| `packages/vscode` | VS Code ([Marketplace](https://marketplace.visualstudio.com/items?itemName=archdeck.archdeck-vscode), [Open VSX](https://open-vsx.org/extension/archdeck/archdeck-vscode)): a `.dg` file opens with its picture beside it, ` ```dg ` blocks are pictures in the Markdown preview |
| `packages/obsidian` | Obsidian ([community plugin](https://community.obsidian.md/plugins/archdeck)): `.dg` files and ` ```dg ` blocks in notes are drawn |
| `examples/` | An online shop, an event pipeline and a three-tier web service, in English and Korean |

## Install

With Node 22 or newer, in your project:

```bash
npx archdeck init                                # docs/architecture/, AGENTS.md, .mcp.json, a skill and a hook for Claude Code
npx archdeck serve docs/architecture             # live preview on 127.0.0.1
npx archdeck md README.md --write                # pictures of the dg blocks in a Markdown file
```

From this repository, with pnpm:

```bash
pnpm install && pnpm build
pnpm archdeck serve examples/online-shop-en
pnpm archdeck render -i examples/online-shop-en/diagrams/shop.dg -o shop.svg
```

PNG and PDF use an installed Chrome, Edge or Chromium. `--browser-path` or `CHROME_PATH` picks one.

## Add it to a project

```bash
npx archdeck init
```

Creates `docs/architecture/` with a first diagram, a section in `AGENTS.md`, the MCP server in `.mcp.json`, and a skill and hook for Claude Code. Files that exist are kept or only added to.

## In a README

Write a ` ```dg ` block in a Markdown file and run `archdeck md README.md --write`. The picture goes above the block, in the same file; the block stays, folded. GitHub shows a light or a dark picture, by the theme of the reader. This one is made that way:

<!-- archdeck:figure -->
<a href="README-diagrams/readme.svg#gh-light-mode-only"><img alt="From text to picture" src="README-diagrams/readme.svg"></a><a href="README-diagrams/readme.dark.svg#gh-dark-mode-only" style="display:none"><img alt="From text to picture" src="README-diagrams/readme.dark.svg"></a>

<details><summary>dg</summary>

```dg
fig readme "From text to picture" box=row legend=none
node md  "README.md" "a dg block" icon=file
node act "GitHub Action" "on every push" icon=pipeline
node pic "Picture" "SVG in the README" icon=screen
md -> act "push" k=evt
act -> pic "draw"
```

</details>
<!-- /archdeck:figure -->

After an edit run it again, or let GitHub do it on every push:

```yaml
# .github/workflows/diagrams.yml
name: diagrams
on:
  push:
    branches: [main]
    paths: ['**.md']
permissions:
  contents: write
jobs:
  draw:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: dj258255/archdeck@main
        with:
          files: README.md docs
```

`commit: false` only checks, for pull requests: the job fails when a picture is out of date. On a web page `archdeck.min.js` draws the blocks by itself.

## With AI coding tools

| Way | What it does |
|---|---|
| `archdeck mcp` | MCP server (stdio): `guide`, `check`, `render`, `markdown`, `icons` |
| `archdeck hook` | Claude Code hook: checks the `.dg` file or ` ```dg ` block just edited and hands back the problems with line numbers |
| `archdeck guide` | The whole grammar on one page, for a rules file |
| Skill | `init` adds it: Claude Code draws and updates diagrams by its steps |
| `archdeck check <folder> --json` | Problems as JSON, for scripts and CI |

## Grammar

```
fig web "Three-tier web service"
cols client edge app data            # columns, left to right
lane vpc "Private network"           # outer band, boxes join with @vpc
zone tier "App tier" kind=ours : lb api
node lb  "Load balancer" "TLS" @vpc col=edge icon=gateway no=1
node api "API servers" "stateless" @vpc col=app icon=server
node db  "Database" "primary + replica" @vpc col=data icon=storage
lb -> api k=sync
api -> db "SQL" k=data               # k = data, sync, ctrl, evt, dlq, met, rule
legend line data "data"
view app "Inside the network" : @vpc -lb   # another figure from the same boxes
```

`cols`, `rows` and `col=` are optional: without them the columns follow the lines.

An ERD uses `table` lines, and `fk=` draws the relation:

```
fig erd "Shop database"
table users "Members"
  id bigint pk
  email text uk
table orders
  id bigint pk
  user_id bigint fk=users.id
```

`view=<figure id>` on a box opens that figure. The full reference is [the guide](packages/core/assets/ai-guide.md), also printed by `archdeck guide`.

## Looks

| Where | Choices |
|---|---|
| `box=` | `icon`, `card`, `row` |
| `style=` | `clean`, `sketch`, `mono`, `blueprint` |
| `legend=` | `bottom`, `right`, `left`, `top`, `none` |
| Colours, dark mode, background | `deck.json` `"theme"` |

On the `fig` line for one figure, in `deck.json` for all of them.

## Formats

- Out: `svg`, `png`, `pdf`, `html`, `drawio`, `excalidraw`, `mermaid`, `d2`, `plantuml`
- In: SQL (`CREATE TABLE`), Mermaid (flowchart, erDiagram), draw.io

## In a page

```html
<script src="archdeck.min.js"></script>   <!-- packages/core/dist/archdeck.min.js -->
<pre class="dg">fig a "Hello"
node web "Web" icon=screen
node db "DB" icon=storage
web -> db "SQL"</pre>
```

## Development

The tests need Node 24. `website/` holds the AI tools page of the site and the script that adds it.

```bash
pnpm lint && pnpm typecheck && pnpm test
pnpm pack:test       # packs both packages and runs them in an empty project, offline
```

## License

[Apache-2.0](LICENSE). Bundled: Pretendard (OFL-1.1), Lucide (ISC), Tabler Icons (MIT), Simple Icons (CC0-1.0); their license files are in `packages/core/fonts/` and `packages/core/icon-packs/`. Product logos are trademarks of their owners.
