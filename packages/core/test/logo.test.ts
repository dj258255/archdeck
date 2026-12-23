import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { checkPack, figureSVG, layout, parse, registerIconPack } from '../dist/index.js';
import { logo } from '../dist/packs/logo.generated.js';

const meta = JSON.parse(readFileSync(new URL('../icon-packs/logo/pack.json', import.meta.url), 'utf8'));

describe('logo pack (Simple Icons)', () => {
  it('ships CC0 logos and Apache-2.0 ones with their license, and leaves out the rest', () => {
    assert.deepEqual(checkPack(logo), []);
    assert.equal(logo.kind, 'fill');
    for (const n of ['postgresql', 'redis', 'elasticsearch', 'apachekafka', 'docker', 'kubernetes', 'react', 'grafana']) assert.ok(logo.icons[n], n);
    assert.equal(meta.iconLicenses.apachekafka, 'Apache-2.0');
    assert.ok(Object.values(meta.iconLicenses).every((l) => l === 'Apache-2.0'));
    // GPL and CC-BY-SA logos stay out
    assert.ok(meta.droppedLicenses.includes('jenkins') && meta.droppedLicenses.includes('vuedotjs'));
    assert.ok(!logo.icons.jenkins);
    const lic = readFileSync(new URL('../icon-packs/logo/LICENSE', import.meta.url), 'utf8');
    assert.match(lic, /CC0 1\.0 Universal/);
    assert.match(lic, /Apache License\s+Version 2\.0/);
    assert.match(logo.copyright, /trademarks/);
  });
  it('draws a logo as a filled icon and notes the source', () => {
    registerIconPack(logo);
    const svg = figureSVG(layout(parse('fig f "F"\nnode db "주문 DB" icon=logo:postgresql\n')).figure);
    assert.match(svg, /fill="currentColor"|fill:currentColor|class="[^"]*fill/);
    assert.match(svg, /Simple Icons/);
  });
});
