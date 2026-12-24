import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { findBrowser } from '../dist/chrome.js';

const here = dirname(fileURLToPath(import.meta.url));
const cli = resolve(here, '../dist/cli.js');
const run = (a: string[], input?: string) => spawnSync(process.execPath, [cli, ...a], { encoding: 'utf8', input });
const noBrowser = (() => { try { findBrowser(); return false; } catch { return 'no Chrome, Edge or Chromium on this machine'; } })();
const GOOD = 'fig a "A"\nnode x "X" icon=server\nnode y "Y" icon=storage\nx -> y "go" k=sync\n';

interface Reply { id: number | null; error: { code: number }; result: { protocolVersion: string; isError?: boolean; tools: { name: string }[]; content: { text: string; mimeType: string; data: string }[] } }

/** Sends messages to `archdeck mcp` and returns every line it answered, by id. */
async function talk(msgs: (object | string)[]): Promise<Record<string, Reply>> {
  const p = spawn(process.execPath, [cli, 'mcp']);
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  for (const m of msgs) p.stdin.write((typeof m === 'string' ? m : JSON.stringify(m)) + '\n');
  p.stdin.end();
  const code = await new Promise((r) => p.on('close', r));
  assert.equal(code, 0);
  return Object.fromEntries(out.trim().split('\n').map((l) => { const j = JSON.parse(l); return [String(j.id), j]; }));
}
const call = (id: number, name: string, args: object) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });

describe('for AI assistants', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'archdeck-ai-'));
  it('check --json: one file, stdin and a folder; line numbers on stdout only as JSON', () => {
    const f = join(tmp, 'a.dg');
    writeFileSync(f, GOOD.replace('icon=storage', 'icon=nosuch').replace('k=sync', 'k=call'));
    const r = run(['check', f, '--json']);
    assert.equal(r.status, 0);
    const j = JSON.parse(r.stdout);
    assert.equal(j.ok, false);
    assert.deepEqual(j.diagnostics.map((d: { message: string; line?: number }) => [d.line, d.message.split(' (')[0]]), [[4, 'unknown line kind call'], [undefined, 'node y: unknown icon nosuch']]);
    const bad = run(['check', '-', '--json'], 'fig a "A"\nx -> y\n');
    assert.equal(bad.status, 1);
    assert.deepEqual(JSON.parse(bad.stdout).diagnostics[0], { file: 'stdin', line: 2, message: 'unknown node x', severity: 'error' });
    const dir = JSON.parse(run(['check', resolve(here, '../../../examples/online-shop'), '--json']).stdout);
    assert.equal(dir.ok, true);
    assert.equal(dir.figures.shop.edgesThroughBoxes, 0);
    assert.equal(JSON.parse(run(['check', '-', '--json'], '').stdout).ok, false);
  });
  it('guide prints the grammar, icons finds names that render', () => {
    assert.match(run(['guide']).stdout, /^# archdeck diagram grammar/);
    const names = run(['icons', 'database']).stdout.trim().split('\n');
    assert.ok(names.includes('tabler:database') && names.includes('lucide:database'));
    const dg = 'fig a "A"\n' + names.map((n, i) => `node n${i} "N" icon=${n}`).join('\n') + '\n';
    assert.equal(JSON.parse(run(['check', '-', '--json'], dg).stdout).ok, true);
    assert.equal(run(['icons', 'zzzzqq']).status, 1);
  });
  it('mcp: handshake, tool list, check, errors', async () => {
    const r = await talk([
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' }, call(3, 'check', { source: GOOD }), call(4, 'check', {}), call(5, 'nope', {}),
      { jsonrpc: '2.0', id: 6, method: 'resources/list' }, call(7, 'render', { source: 'fig a "A"\nx -> y\n' }), call(8, 'render', { source: GOOD, output: join(tmp, 'x.sh') }),
      call(9, 'render', { source: GOOD, output: join(tmp, 'x.svg') }), 'not json',
      { jsonrpc: '2.0', id: 10, method: 'initialize', params: { protocolVersion: '1999-01-01' } },
    ]);
    assert.equal(r[1].result.protocolVersion, '2025-06-18');
    assert.equal(r[10].result.protocolVersion, '2025-11-25');
    assert.deepEqual(r[2].result.tools.map((t) => t.name), ['guide', 'check', 'render', 'markdown', 'icons']);
    assert.equal(JSON.parse(r[3].result.content[0].text).ok, true);
    assert.equal(r[4].result.isError, true);
    assert.equal(r[5].error.code, -32602);
    assert.equal(r[6].error.code, -32601);
    assert.match(r[7].result.content[0].text, /unknown node x/);
    assert.equal(r[8].result.isError, true);
    assert.equal(existsSync(join(tmp, 'x.sh')), false);
    assert.match(readFileSync(join(tmp, 'x.svg'), 'utf8'), /<svg /);
    assert.equal(r.null.error.code, -32700);
  });
  it('init connects an assistant: MCP server, hook, skill; keeps and adds to what is there', () => {
    const at = mkdtempSync(join(tmpdir(), 'archdeck-init-')), read = (p: string) => JSON.parse(readFileSync(join(at, p), 'utf8'));
    mkdirSync(join(at, '.claude'));
    writeFileSync(join(at, '.mcp.json'), '{\n    "mcpServers": { "other": { "command": "x" } }\n}\n');
    writeFileSync(join(at, '.claude/settings.json'), JSON.stringify({ model: 'opus', hooks: { PostToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo' }] }] } }));
    const cmd = `"${process.execPath}" "${cli}"`;
    assert.match(run(['init', at, '--command', cmd]).stdout, /updated {2}\.mcp\.json \(MCP server added\)\nupdated {2}\.claude\/settings\.json \(hook added\)/);
    assert.deepEqual(read('.mcp.json').mcpServers, { other: { command: 'x' }, archdeck: { command: process.execPath, args: [cli, 'mcp'] } });
    assert.match(readFileSync(join(at, '.mcp.json'), 'utf8'), /^ {4}"mcpServers"/m, 'the indent of the file is kept');
    const set = read('.claude/settings.json');
    assert.equal(set.model, 'opus');
    assert.deepEqual(set.hooks.PostToolUse.map((g: { matcher: string }) => g.matcher), ['Bash', 'Edit|Write']);
    assert.deepEqual(set.hooks.PostToolUse[1].hooks.map((h: { if: string; command: string }) => [h.if, h.command]), ['Edit(**/*.dg)', 'Write(**/*.dg)', 'Edit(**/*.md)', 'Write(**/*.md)'].map((w) => [w, `${cmd} hook`]));
    const again = run(['init', at, '--command', cmd]).stdout;
    assert.doesNotMatch(again, /created|updated|skipped/);
    // the command written to the file runs as it is, in a shell
    const dg = join(at, 'docs/architecture/diagrams/overview.dg'), good = readFileSync(dg, 'utf8');
    const hook = (file: string) => spawnSync(set.hooks.PostToolUse[1].hooks[0].command, { shell: true, encoding: 'utf8', input: JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: file } }) });
    assert.deepEqual([hook(dg).status, hook(dg).stderr], [0, '']);
    writeFileSync(dg, good + 'nosuch -> alsono\n');
    const r = hook(dg);
    assert.equal(r.status, 2);
    assert.match(r.stderr, new RegExp(`error diagrams/overview\\.dg:${good.split('\n').length}: unknown node nosuch`));
    assert.equal(hook(join(at, '.mcp.json')).status, 0, 'other files are not looked at');
    assert.equal(run(['hook'], 'not json').status, 1);
    writeFileSync(join(at, '.mcp.json'), '{ // note\n}');
    assert.match(run(['init', at]).stdout, /skipped {2}\.mcp\.json: .*Add the MCP server by hand/);
    assert.equal(readFileSync(join(at, '.mcp.json'), 'utf8'), '{ // note\n}');
  });
  it('mcp check and render by path: a file is judged with its deck', async () => {
    const shop = resolve(here, '../../../examples/online-shop');
    const file = join(shop, 'diagrams', JSON.parse(run(['tree', shop, '--json']).stdout)[0].path.replace(/^diagrams\//, ''));
    const r = await talk([call(1, 'check', { path: file }), call(2, 'check', { path: shop }), call(3, 'check', { path: join(tmp, 'none.dg') }), call(4, 'render', { path: file, output: join(tmp, 'shop.svg') }), call(5, 'render', { path: cli })]);
    for (const k of [1, 2]) assert.deepEqual([JSON.parse(r[k].result.content[0].text).ok, Object.keys(JSON.parse(r[k].result.content[0].text).figures).length > 1], [true, true]);
    assert.match(r[3].result.content[0].text, /no such file/);
    assert.match(readFileSync(join(tmp, 'shop.svg'), 'utf8'), /<svg /);
    assert.equal(r[5].result.isError, true);
  });
  it('init adds the Markdown hooks to a project connected before they existed', () => {
    const at = mkdtempSync(join(tmpdir(), 'archdeck-old-')), f = join(at, '.claude/settings.json');
    mkdirSync(join(at, '.claude'));
    const old = ['Edit', 'Write'].map((t) => ({ type: 'command', if: `${t}(**/*.dg)`, command: 'npx archdeck hook' }));
    writeFileSync(f, JSON.stringify({ hooks: { PostToolUse: [{ matcher: 'Edit|Write', hooks: old }] } }));
    run(['init', at]);
    const all = JSON.parse(readFileSync(f, 'utf8')).hooks.PostToolUse.flatMap((g: { hooks: { if: string }[] }) => g.hooks.map((h) => h.if));
    assert.deepEqual(all, ['Edit(**/*.dg)', 'Write(**/*.dg)', 'Edit(**/*.md)', 'Write(**/*.md)']);
  });
  it('Markdown: check, hook and mcp judge the ```dg blocks with the lines of the .md', async () => {
    const good = join(tmp, 'good.md'), bad = join(tmp, 'bad.md'), none = join(tmp, 'none.md');
    writeFileSync(good, `# T\n\n\`\`\`dg\n${GOOD}\`\`\`\n`);
    writeFileSync(bad, `# T\n\n\`\`\`dg\n${GOOD}x -> nosuch\n\`\`\`\n`);
    writeFileSync(none, '# T\n');
    assert.deepEqual(JSON.parse(run(['check', bad, '--json']).stdout).diagnostics, [{ file: 'bad.md', line: 8, message: 'unknown node nosuch', severity: 'error' }]);
    assert.equal(run(['check', good]).status, 0);
    const hook = (file: string) => run(['hook'], JSON.stringify({ tool_input: { file_path: file } }));
    assert.deepEqual([good, bad, none].map((f) => hook(f).status), [0, 2, 0]);
    assert.match(hook(bad).stderr, /error bad\.md:8: unknown node nosuch/);
    const r = await talk([call(1, 'check', { path: good }), call(2, 'render', { path: good, output: join(tmp, 'md.svg') }), call(3, 'render', { path: bad, output: join(tmp, 'no.svg') }), call(4, 'render', { path: none, output: join(tmp, 'no.svg') }), call(5, 'markdown', { path: bad }), call(6, 'markdown', { path: none })]);
    assert.equal(JSON.parse(r[1].result.content[0].text).ok, true);
    assert.match(readFileSync(join(tmp, 'md.svg'), 'utf8'), /<svg /);
    assert.match(r[3].result.content[0].text, /bad\.md:8/);
    assert.deepEqual([3, 4, 5, 6].map((k) => r[k].result.isError), [true, true, true, true]);
    assert.match((await talk([call(1, 'markdown', { path: good })]))[1].result.content[0].text, /good-diagrams/);
    assert.equal((await talk([call(1, 'markdown', { path: good })]))[1].result.content[0].text, 'nothing to change');
  });
  it('mcp render returns a PNG to look at', { skip: noBrowser }, async () => {
    const c = (await talk([call(1, 'render', { source: GOOD })]))[1].result.content;
    assert.equal(c[0].mimeType, 'image/png');
    assert.equal(Buffer.from(c[0].data, 'base64').subarray(1, 4).toString(), 'PNG');
  });
});
