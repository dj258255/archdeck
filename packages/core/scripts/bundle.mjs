// Browser files for a plain <script> tag (global archDeck) and for import from a URL, like mermaid.min.js / mermaid.esm.min.mjs.
import { build } from 'esbuild';
const common = { entryPoints: ['src/browser.ts'], bundle: true, minify: true, target: 'es2020', legalComments: 'eof', logLevel: 'warning' };
await build({ ...common, format: 'iife', globalName: 'archDeck', outfile: 'dist/archdeck.min.js' });
await build({ ...common, format: 'esm', outfile: 'dist/archdeck.esm.min.mjs' });
