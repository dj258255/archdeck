// dist/extension.cjs with everything in it, the font pieces beside it, and archdeck.vsix (a zip VS Code installs).
//   node scripts/build.mjs [--vsix]
import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zip } from '../../../scripts/zip.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), at = (...p) => join(root, ...p);
rmSync(at('dist'), { recursive: true, force: true });
mkdirSync(at('dist'));
await build({ entryPoints: [at('src/extension.ts')], outfile: at('dist/extension.cjs'), bundle: true, minify: true, platform: 'node', format: 'cjs', target: 'node20', external: ['vscode'], legalComments: 'eof', logLevel: 'warning', tsconfigRaw: { compilerOptions: { strict: true } } });
cpSync(at('../core/fonts/pretendard/woff2-dynamic-subset'), at('dist/fonts'), { recursive: true });
cpSync(at('../core/fonts/pretendard/LICENSE.txt'), at('dist/fonts/LICENSE.txt'));

if (process.argv.includes('--vsix')) {
  const p = JSON.parse(readFileSync(at('package.json'), 'utf8')), nls = JSON.parse(readFileSync(at('package.nls.json'), 'utf8'));
  const text = (s) => s.replace(/%(\w+)%/, (_, k) => nls[k]).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  // the store pages read these from the manifest, not from package.json
  const repo = p.repository.url, links = { Source: repo, Getstarted: repo, GitHub: repo, Support: p.bugs.url, Learn: p.homepage };
  const props = [['Microsoft.VisualStudio.Code.Engine', p.engines.vscode], ...Object.entries(links).map(([k, v]) => [`Microsoft.VisualStudio.Services.Links.${k}`, v]), ['Microsoft.VisualStudio.Services.GitHubFlavoredMarkdown', 'true']];
  const files = {
    'extension.vsixmanifest': `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
<Metadata><Identity Language="en-US" Id="${p.name}" Version="${p.version}" Publisher="${p.publisher}"/><DisplayName>${text(p.displayName)}</DisplayName><Description xml:space="preserve">${text(p.description)}</Description><Tags>${[...p.keywords, '__ext_dg'].join(',')}</Tags><Categories>${p.categories.join(',')}</Categories><GalleryFlags>Public</GalleryFlags><Properties>${props.map(([k, v]) => `<Property Id="${k}" Value="${v}"/>`).join('')}</Properties><License>extension/LICENSE.txt</License><Icon>extension/${p.icon}</Icon></Metadata>
<Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation><Dependencies/>
<Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/><Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true"/><Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE.txt" Addressable="true"/><Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/${p.icon}" Addressable="true"/></Assets>
</PackageManifest>`,
    '[Content_Types].xml': '<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="json" ContentType="application/json"/><Default Extension="cjs" ContentType="application/javascript"/><Default Extension="css" ContentType="text/css"/><Default Extension="md" ContentType="text/markdown"/><Default Extension="txt" ContentType="text/plain"/><Default Extension="png" ContentType="image/png"/><Default Extension="woff2" ContentType="font/woff2"/><Default Extension="vsixmanifest" ContentType="text/xml"/></Types>',
  };
  const add = (f) => { files[`extension/${relative(root, f).split('\\').join('/')}`] = readFileSync(f); };
  for (const f of ['package.json', 'package.nls.json', 'package.nls.ko.json', 'language-configuration.json', 'README.md', 'preview.css', p.icon, 'syntaxes/archdeck.tmLanguage.json', 'dist/extension.cjs']) add(at(f));
  for (const f of ['LICENSE', 'NOTICE']) if (existsSync(at(f))) files[`extension/${f}.txt`] = readFileSync(at(f));
  for (const f of readdirSync(at('dist/fonts'))) add(at('dist/fonts', f));
  writeFileSync(at('dist/archdeck.vsix'), zip(files));
  console.log(at('dist/archdeck.vsix'));
}
