// archdeck init: puts diagrams as code into an existing project and connects AI assistants to them, so an assistant that
// changes the system also changes its picture. A deck folder, a short section in AGENTS.md (Codex, Cursor and others read
// it), the MCP server in .mcp.json, and for Claude Code a skill and a hook that checks every edited .dg file and ```dg block.
// Nothing that is already there is overwritten; running it again only adds what is missing.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { starterDeck } from 'archdeck-core';

const MARK = ['<!-- archdeck:start -->', '<!-- archdeck:end -->'] as const;

const skill = (dir: string, cmd: string) => `---
name: archdeck
description: Reads and updates this project's architecture diagrams and ERD, kept as .dg text in ${dir}. Also draws \`\`\`dg blocks in Markdown files such as a README. Use when asked for an architecture diagram, a diagram in a README, system diagram, data flow or ERD (구성도, 아키텍처 그림, ERD), and after changes that add, remove or reconnect a service, database, queue, external API or table.
---

# Diagrams as code

The diagrams of this project are the \`.dg\` files in \`${dir}/diagrams/\`. Placement is automatic: write boxes, tables and lines only.

1. Read the grammar once: \`${cmd} guide\`. Do not guess syntax.
2. Open the \`.dg\` file that shows the part in question. Change only the lines the request needs; keep ids, comments and order, so the diff stays small. The first \`overview.dg\` and \`api.dg\` are samples from \`init\`: replace them with this project.
3. Draw what the code does. Check names and connections in the source, configuration or schema; ask when they cannot be found.
4. Check: \`${cmd} check ${dir} --json\` (a hook also reports problems right after each edit). Fix every diagnostic and run it again until \`diagnostics\` is empty.
5. Look at the picture before you finish; a diagram can pass the check and still say something wrong: \`${cmd} render -i ${dir}/diagrams/<file>.dg -o <file>.png\` (needs Chrome, Edge or Chromium). With \`view=\` boxes also look at them opened: \`${cmd} export ${dir} --format png --open all --out <folder>\`.
6. Tell the user which lines changed.

- New ERD from a schema: \`${cmd} import schema.sql --out ${dir}/diagrams/erd.dg --id erd\`. Then write a title on the \`fig\` line and a name after each table id.
- A box opens a detail with \`view=<figure id>\`; put the detail in its own file. \`${cmd} tree ${dir}\` shows which figure opens which and where each file is; look there first when there are many.
- Files may lie in folders under \`${dir}/diagrams/\`, best one per area of the system. Links go by figure id, so moving a file breaks nothing.
- New id for a figure: \`${cmd} rename <old> <new> ${dir}\`. It changes the links too; do not do it by hand.
- A diagram inside a README or another Markdown file: write a \`\`\`dg block there, check it with \`${cmd} check <file>.md --json\`, then \`${cmd} md <file>.md --write\` puts the picture above the block. Edit the block, never the image line or the SVG file, and run the command again after each edit.
- For people: \`${cmd} serve ${dir}\` (live preview), \`${cmd} export ${dir} --format pdf\` (overview and details in one file).
`;

const agents = (dir: string, cmd: string) => `${MARK[0]}
## Architecture diagrams

Diagrams are code: the \`.dg\` files under \`${dir}/diagrams/\` (overview: \`${cmd} tree ${dir}\`). When a change adds, removes or reconnects a service, store, queue, external API or table, update the matching lines in the same change.
Grammar: \`${cmd} guide\`. Check until there are no diagnostics: \`${cmd} check ${dir} --json\`.
A \`\`\`dg block in a Markdown file: after an edit run \`${cmd} md <file>.md --write\`, which updates its picture.
${MARK[1]}
`;

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Splits a command line at spaces, keeping "quoted parts" whole. */
const words = (cmd: string) => [...cmd.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);

/** Adds the server to .mcp.json. False when it is there already. */
function addServer(j: Json, cmd: string): boolean {
  const all = (j.mcpServers ??= {});
  if (!isObj(all)) throw new Error('mcpServers is not an object');
  if (all.archdeck) return false;
  const [command, ...args] = words(cmd);
  all.archdeck = { command, args: [...args, 'mcp'] };
  return true;
}

/** Adds the hook to .claude/settings.json. `if` spares starting node for other files; `hook` looks at the name again. */
function addHook(j: Json, cmd: string): boolean {
  const all = (j.hooks ??= {});
  if (!isObj(all)) throw new Error('hooks is not an object');
  const list = (all.PostToolUse ??= []);
  if (!Array.isArray(list)) throw new Error('hooks.PostToolUse is not a list');
  const there = list.flatMap((g: { hooks?: { command?: string; if?: string }[] }) => g?.hooks ?? []).filter((h) => h?.command === `${cmd} hook` || /archdeck.* hook$/.test(h?.command ?? ''));
  if (there.some((h) => !h.if)) return false; // runs for every file already
  const need = ['dg', 'md'].flatMap((x) => ['Edit', 'Write'].map((t) => `${t}(**/*.${x})`)).filter((w) => !there.some((h) => h.if === w));
  if (!need.length) return false;
  list.push({ matcher: 'Edit|Write', hooks: need.map((w) => ({ type: 'command', if: w, command: `${cmd} hook`, timeout: 60 })) });
  return true;
}

export interface InitOptions { dir?: string; lang?: string; title?: string; command?: string }

/** Returns one line per file: created, updated or kept. */
export function init(root: string, o: InitOptions = {}): string[] {
  const at = resolve(root), deck = resolve(at, o.dir ?? 'docs/architecture');
  const dir = relative(at, deck).split('\\').join('/');
  if (!dir || dir.startsWith('..')) throw new Error(`the diagram folder must be inside ${at}`);
  const cmd = o.command ?? 'npx archdeck';
  const log: string[] = [];
  const put = (path: string, text: string) => {
    const f = join(at, path);
    if (existsSync(f)) { log.push(`kept     ${path}`); return; }
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, text);
    log.push(`created  ${path}`);
  };
  if (existsSync(deck)) log.push(`kept     ${dir}/`);
  else for (const [p, v] of Object.entries(starterDeck(o.title ?? (o.lang?.startsWith('ko') ? '아키텍처' : 'Architecture'), o.lang ?? 'en'))) put(`${dir}/${p}`, String(v));
  put('.claude/skills/archdeck/SKILL.md', skill(dir, cmd));
  const merge = (path: string, what: string, add: (j: Json, cmd: string) => boolean) => {
    const f = join(at, path), old = existsSync(f) ? readFileSync(f, 'utf8') : undefined;
    try {
      const j: unknown = old?.trim() ? JSON.parse(old) : {};
      if (!isObj(j)) throw new Error('not a JSON object');
      if (!add(j, cmd)) { log.push(`kept     ${path}`); return; }
      const out = JSON.stringify(j, null, /^[ \t]+(?=")/m.exec(old ?? '')?.[0] ?? 2) + '\n';
      if (old === undefined) { put(path, out); return; }
      writeFileSync(f, out);
      log.push(`updated  ${path} (${what} added)`);
    } catch (e) { log.push(`skipped  ${path}: ${(e as Error).message}. Add the ${what} by hand`); }
  };
  merge('.mcp.json', 'MCP server', addServer);
  merge('.claude/settings.json', 'hook', addHook);
  const f = join(at, 'AGENTS.md');
  if (!existsSync(f)) put('AGENTS.md', agents(dir, cmd));
  else {
    const old = readFileSync(f, 'utf8');
    if (old.includes(MARK[0])) log.push('kept     AGENTS.md');
    else { writeFileSync(f, `${old.trimEnd()}\n\n${agents(dir, cmd)}`); log.push('updated  AGENTS.md (a section added at the end)'); }
  }
  return log;
}
