# archdeck

Architecture diagrams and ERDs as code. Write boxes, tables and lines in a small text grammar; placement and line routing are automatic. AI coding tools can edit the text, and Git shows what changed.

## Start in a project

```bash
npx archdeck init        # docs/architecture/, AGENTS.md, .mcp.json, a skill and a hook for Claude Code
npx archdeck serve docs/architecture     # live preview
```

Then ask your coding tool: "We added a payment service. Update the diagram."

## Diagram

```
fig shop "Online shop" box=row
node web   "Web app" icon=screen
node order "Order service" "cart, checkout" icon=server
node db    "Order DB" icon=storage view=erd
web -> order "HTTPS" k=sync
order -> db "write"
```

## ERD

```
fig erd "Order DB"
table users "Members"
  id bigint pk
  email text uk
table orders
  id bigint pk
  user_id bigint fk=users.id
```

`fk=` draws the relation. An existing schema: `npx archdeck import schema.sql --out docs/architecture/diagrams/erd.dg`.

## Many diagrams

`view=<figure id>` on a box is the only thing that nests diagrams. Folders under `diagrams/` are for people: sort files by area (`orders/`, `data/`) and move them at any time, since links go by figure id.

```
$ npx archdeck tree
Online shop           shop   diagrams/shop.dg
├─ Inside orders      order  diagrams/orders/order.dg
│  └─ Stock booking   stock  diagrams/orders/stock.dg
└─ Order database     data   diagrams/data/data.dg
```

`npx archdeck rename order purchase` changes the figure's id, its file name and every `view=` that opens it (`--dry-run` shows it first). `npx archdeck check` fails on a link to nothing, on one id in two files and on two figures in one file.

## Commands

| Command | Does |
|---|---|
| `init [folder]` | Adds diagrams to a project and connects AI assistants: `AGENTS.md`, `.mcp.json`, a Claude Code skill and hook. Keeps what exists |
| `render -i a.dg -o a.svg` | One picture: svg, png, pdf, excalidraw, drawio, mmd, d2, puml |
| `serve`, `build` | Live preview, one HTML page |
| `export <folder> --format pdf` | One PDF: the overview, then every detail below it, linked |
| `tree`, `rename <old> <new>` | Which diagram opens which, and a new id everywhere at once |
| `check <folder> --json` | Problems with line numbers, for scripts and AI |
| `md README.md --write` | The picture of each ` ```dg ` block above it, in the same file. `--check` for CI |
| `import <file>` | SQL, Mermaid (flowchart, erDiagram), draw.io |
| `guide`, `icons`, `mcp` | The grammar on one page, icon names, an MCP server |
| `hook` | For a Claude Code hook: checks the `.dg` file or ` ```dg ` block just edited and hands back the problems |

PNG and PDF use an installed Chrome, Edge or Chromium. Node 22 or newer.

## License

[Apache-2.0](LICENSE)
