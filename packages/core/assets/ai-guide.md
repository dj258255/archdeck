# archdeck diagram grammar, for AI assistants

archdeck turns plain text (.dg) into architecture diagrams and ERDs. You write boxes, tables and lines; placement and line routing are automatic.
Answer with one ```dg code block per diagram and nothing the grammar below does not define.

## Smallest useful diagram

```dg
fig shop "Online shop" box=row
zone app "Services" kind=ours : api order
node web   "Web app"     "browser"          icon=screen
node api   "API gateway" "auth, rate limit" icon=gateway
node order "Order service" "cart, checkout" icon=server
node db    "Order DB"    "PostgreSQL"       icon=storage
node mq    "Event bus"   "order events"     icon=topic
web -> api "HTTPS" k=sync
api -> order k=sync
order -> db "write"
order -> mq "order placed" k=evt
legend line sync "request"
legend line data "data"
legend line evt "event"
```

## Rules

- One statement per line. `#` starts a comment, also after a statement. Text shown on screen goes in double quotes; there is no escape, so use '…' inside.
- Ids: letters of any language, digits, `_` and `-`, no spaces. Box ids are unique in a file. Write a `node` line for every box a line, zone or view names.
- Start with `fig <id> "Title"`. A file holds one `fig` (saved as `diagrams/<id>.dg`, or in a folder under `diagrams/`) and any number of `view` lines. Figure and view ids are unique across all files; `view=<figure id>` finds the figure wherever its file lies.
- Names up to about 20 characters, descriptions (optional) about 30, line labels about 12. Write them in the user's language.
- 5 to 15 boxes in one figure. For more, draw an overview and put the inside of a box in its own figure.
- Do not draw a line for every fact. One line per pair of boxes is usually enough; leave out obvious replies.

## Placement

- Leave `col=` and `row=` out at first. Columns then follow the lines from left to right, starting at boxes nothing points at; lines that go back (a reply, a retry) are fine. Zones get their own rows where they would collide.
- To place boxes yourself: declare `cols a b c`, give every box a `col=`, and declare `rows r1 r2` with `row=` when one column holds boxes of different zones. Boxes in the same cell stack around its middle, so stacks of different heights sit between each other: next to a zone, give every box its own row instead of stacking. Column and row names are not shown and may equal box ids.
- A zone is drawn as a rectangle or L around its boxes, so no other box may sit between them. The warning "cannot draw as rectangle or L shape (foreign boxes x y)" means: x and y reach into it. Give them, or the zone's own stacked boxes, separate rows. That usually means writing `cols` and `rows` and giving every box of the figure its place.
- Colours and the background are not in the .dg file. They are in `deck.json` beside `diagrams/`: `"theme": {"colors": {"bg": "#12233f"}}` (`"transparent"` for none). On a dark background text and lines turn light by themselves.

## Statements

| Statement | Meaning |
|---|---|
| `fig id "Title" box=row legend=right style=clean` | Figure. box: icon (default, text below the icon), card, row (text beside the icon, best above 8 boxes). legend: bottom (default), right, left, top, none; for every figure of a deck `"legend": "right"` in deck.json. style: clean, sketch, mono, blueprint. The word `flow` makes every line move |
| `cols a b c` / `rows r1 r2` | Columns left to right, rows top to bottom |
| `node id "Name" "description" icon=server` | Box. Also `col=` `row=` `tag=Team` (small label above the box) `no=1` `st=plan` (dashed: not built yet) `st=dim` `view=<figure id>` `alt="for screen readers"` |
| `a -> b "label" k=sync` | Line. Also `no=1` (step number, for the one path worth following) `line=ortho\|round\|curve\|straight` `end=arrow\|none\|both\|dot` `anim=flow` |
| `zone id "Label" : a b c` | Border around the listed boxes. `kind=ours` your own system (blue), `kind=later` planned (dashed). A zone may lie inside another; otherwise a box belongs to one zone |
| `view id "Title" : a b @app -c` | A smaller figure from the same boxes with the lines, zones and legend entries that still apply. Members: box ids, `@<zone id>` (its boxes), `*` (all), `-<box id>` (leave out) |
| `legend line sync "request"` | Legend entry for a line kind; `legend st plan "planned"` for a box state. Only what you list is shown: list each kind you used |

Line kinds (`k=`), chosen by what travels:

| Kind | Use for |
|---|---|
| data (default) | writing or moving data: save, load, copy |
| sync | a request that waits for an answer: HTTP, RPC, a payment |
| rule | reading or looking something up: a query, a cache read |
| evt | an event or message nobody waits for |
| ctrl | an instruction: deploy, start, schedule, configure |
| met | metrics, logs, traces (drawn much like ctrl: use one of the two in a figure) |
| dlq | failed or rejected messages |

## Tables (ERD)

```dg
fig erd "Shop database"
table users "Members"
  id bigint pk
  email varchar(255) uk "sign-in"
table orders "Orders"
  id bigint pk
  user_id bigint fk=users.id
  coupon_id bigint null fk=coupons.id
  total numeric(12,2)
table coupons
  id bigint pk
  code text uk
users -> orders "places"
```

- `table id "Name in words"`, then one indented line per column: name, type, then any of `null` `pk` `uk` `fk=<table>.<column>` `"note"`. The table id is the real table name.
- `fk=` draws the relation by itself, with its marks taken from `null` and `uk`. Do not write a line for it, unless it needs a label: `users -> orders "places"` labels that relation.
- Relation without a key column: `a -> b rel=n:m` (`1:1` `1:n` `n:1` `n:m`).
- Leave `col=` and `row=` out. Table lines also take `tag=` `st=plan` `view=`; icons do not apply. Up to about 15 tables in one figure; split larger schemas by area, or cut them with `view` lines.
- From a schema file: `archdeck import schema.sql`. Do not retype it.

## Icons

Built in: server, storage (database, cache, any store), topic (queue, event bus), gateway (entry, load balancer), endpoint (API), screen (web, app), person, org (company, outside service), file, key (sign-in), alarm (notification), metrics (monitoring), pipeline (steps), deploy, approve (shield with a check), quality (check mark), contract (checklist), standard (book), clean (filter), sink (tray), graph, platform (layers), synth (layers), model (cube), train (chip), agent (goes out from a box), plane (two-way exchange), twin (a copy), edge (device with signal), factory.
Packs: `icon=lucide:<name>` and `icon=tabler:<name>` with the names of lucide.dev and tabler.io/icons. Do not invent names: use a built-in icon when unsure.

## Detail figures

`node order "Order service" view=order` opens the figure `order` when the box is clicked. Write the inside of a box as its own figure (another ```dg block starting with `fig order "…"`). Use `view` lines only for a cut of the same boxes, such as one flow; they show up as tabs and need no `view=`.

The reader opens a detail inside the figure around it, so both must make sense together:

- A box with the same id and name in both figures is one box. Repeat the neighbours in the detail (`node db "Orders DB"`) and draw the detail's own lines to them; when it opens they are joined, and those lines replace the outer line between the two. This is the way to show several exits.
- Any other line of the box goes to the one inner box nothing points at (or, going out, the one that points at nothing). When there are several it stops at the border.
- To name the inner box yourself: `api -> db "save booking" in=bookings` (a box or table in the detail of `db`), `api -> mail "notify" out=book` (a box in the detail of `api`). With `view=<an ERD>` always write `in=`.
- Look at the opened figure, not only at the closed one: `archdeck export <folder> --format png --open all` (or `--open api,db`). `check` finds broken links and syntax; it cannot tell that a line says the wrong thing.

## Checking your work

- Command line: `archdeck check <file.dg | folder> --json` prints `{ok, diagnostics: [{severity, file, line, message}], figures}`. Fix every entry and run it again until `diagnostics` is empty (`line` is missing when a problem belongs to the whole figure; `ok` is true only without any entry; exit code 1 means errors, warnings alone exit 0).
- `figures.<id>`: `edgesThroughBoxes` and `labelsOnLines` should be 0, `crossings` at most about one per five lines. Otherwise reorder the boxes, split the figure, or set `cols` and `rows`.
- `archdeck icons <word>` finds icon names. `archdeck render -i a.dg -o a.png` draws the picture.
- A ```dg block in a README or another Markdown file: `archdeck check <file.md> --json`, then `archdeck md <file.md> --write` puts its picture above the block, in the same file. Edit the block, not the image, and run it again.
- MCP: `archdeck mcp` serves the tools guide, check, render, markdown and icons over stdio. `check` and `render` take the `path` of a file, or its text as `source`.
- Claude Code: `archdeck init` adds a hook that checks each edited `.dg` file and ```dg block and hands back the problems.

## Changing an existing diagram

Keep ids, comments and line order; change only the lines the request needs, so the difference stays small in version control.
