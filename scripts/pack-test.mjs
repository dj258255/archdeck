// What a user gets: packs archdeck-core and archdeck as npm would, installs both into an empty project outside this
// repository and runs the commands of the README there. Publishes nothing and needs no network.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dir = mkdtempSync(join(tmpdir(), 'archdeck-pack-'));
// on Windows pnpm, npm and npx are .cmd files, which only a shell starts
const win = process.platform === 'win32';
const sh = (cmd, args, cwd) => execFileSync(cmd, win ? args.map((a) => `"${a}"`) : args, { cwd, encoding: 'utf8', shell: win, stdio: ['ignore', 'pipe', 'pipe'] });
const ok = (what, v) => { console.log(`${v ? 'ok ' : 'NO '} ${what}`); if (!v) process.exitCode = 1; };
try {
  const tgz = join(dir, 'tgz'), app = join(dir, 'app');
  mkdirSync(tgz); mkdirSync(app);
  for (const p of ['core', 'cli']) sh('pnpm', ['pack', '--pack-destination', tgz], join(root, 'packages', p));
  const files = readdirSync(tgz).map((f) => join(tgz, f));
  ok(`two packages (${files.map((f) => basename(f)).join(', ')})`, files.length === 2);
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'app', private: true, type: 'module' }));
  writeFileSync(join(app, 'AGENTS.md'), '# Rules\n\nKeep this.\n');
  sh('npm', ['install', '--offline', '--no-audit', '--no-fund', ...files], app);
  for (const p of ['archdeck', 'archdeck-core']) ok(`${p} carries its license`, /Apache License\s+Version 2\.0/.test(readFileSync(join(app, 'node_modules', p, 'LICENSE'), 'utf8')) && JSON.parse(readFileSync(join(app, 'node_modules', p, 'package.json'), 'utf8')).license === 'Apache-2.0');
  const npx = (...a) => sh('npx', ['--offline', 'archdeck', ...a], app);
  npx('init', '--lang', 'ko');
  const agents = readFileSync(join(app, 'AGENTS.md'), 'utf8');
  ok('init keeps AGENTS.md and adds a section', agents.startsWith('# Rules\n\nKeep this.\n') && agents.includes('docs/architecture/diagrams'));
  ok('init adds the skill', existsSync(join(app, '.claude/skills/archdeck/SKILL.md')));
  const again = npx('init');
  ok('init again changes nothing', !/created|updated/.test(again) && readFileSync(join(app, 'AGENTS.md'), 'utf8') === agents);
  ok('check is clean', JSON.parse(npx('check', 'docs/architecture', '--json')).ok);
  writeFileSync(join(app, 'schema.sql'), 'create table a (id int primary key);\ncreate table b (id int primary key, a_id int not null references a(id));\n');
  npx('import', 'schema.sql', '--out', 'docs/architecture/diagrams/erd.dg', '--id', 'erd');
  npx('render', '-i', 'docs/architecture/diagrams/erd.dg', '-o', 'erd.svg');
  ok('schema.sql becomes an ERD', /fr-erd-many0/.test(readFileSync(join(app, 'erd.svg'), 'utf8')));
  ok('fonts travel with the package', /data:font\/woff2/.test(readFileSync(join(app, 'erd.svg'), 'utf8')));
  npx('build', 'docs/architecture');
  ok('build', existsSync(join(app, 'docs/architecture/dist/index.html')));
  writeFileSync(join(app, 'use.js'), `import { parse, layout, figureSVG } from 'archdeck-core'; import { run } from 'archdeck'; import 'archdeck-core/packs/lucide'; console.log(typeof run, figureSVG(layout(parse('fig a "A"\\nnode x "X"')).figure).startsWith('<svg'));`);
  ok('import from code', sh('node', ['use.js'], app).trim() === 'function true');
} catch (e) { console.error(e.stderr || e.message); process.exitCode = 1; } finally { rmSync(dir, { recursive: true, force: true }); }
