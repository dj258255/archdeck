import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkPack, figureSVG, layout, parse, registerIconPack } from '../dist/index.js';
import { tabler, tablerWords } from '../dist/packs/tabler.generated.js';

describe('Tabler pack', () => {
  it('passes the pack check, has no brand or coin marks, and has the architecture icons', () => {
    assert.deepEqual(checkPack(tabler), []);
    const names = Object.keys(tabler.icons);
    assert.ok(names.length > 5000);
    assert.equal(names.filter((n) => n.startsWith('brand-') || /bitcoin|ethereum/.test(n)).length, 0);
    for (const n of ['database', 'server-2', 'load-balancer', 'container', 'lambda', 'api', 'browser', 'device-mobile', 'firewall-check', 'bucket', 'webhook', 'topology-star']) assert.ok(tabler.icons[n], n);
    assert.ok(tablerWords['database'].length);
  });
  it('draws icon=tabler:… and credits the pack', () => {
    registerIconPack(tabler);
    const f = layout(parse('fig t "T"\nnode lb "LB" icon=tabler:load-balancer\nnode db "DB" icon=tabler:database\nlb -> db\n')).figure;
    assert.ok(f.credits?.some((c: string) => c.startsWith('Tabler')));
    assert.match(figureSVG(f), /^<!-- Tabler/);
  });
});
