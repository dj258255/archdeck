import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildDeck, DgError, layout, parse, viewMembers, viewSpec, type DeckFiles } from '../dist/index.js';

const src = `fig sys "System"
cols edge app data
rows main side
lane net "Network"
zone tier "App tier" : api work
node lb   "LB"      @net col=edge row=main
node api  "API"     @net col=app  row=main view=inside
node work "Worker"  @net col=app  row=side st=plan
node db   "DB"      @net col=data row=main
lb -> api k=sync
api -> db k=data
api -> work k=evt
work -> db k=data
db -> api~db k=ctrl
legend line sync "call"
legend line data "data"
legend line evt "event"
legend st plan "planned"
view core "Core only" : @tier db
view noside "Without the worker" : * -work`;

describe('views (one model, several figures)', () => {
  const S = parse(src, 's.dg');
  it('reads view lines and the view= box key', () => {
    assert.deepEqual(S.views.map((v) => [v.id, v.title, v.members]), [['core', 'Core only', ['@tier', 'db']], ['noside', 'Without the worker', ['*', '-work']]]);
    assert.equal(S.nodes.get('api')!.vw, 'inside');
  });
  it('members: zones, all, removal, in order', () => {
    assert.deepEqual([...viewMembers(S, S.views[0])], ['api', 'work', 'db']);
    assert.deepEqual([...viewMembers(S, S.views[1])], ['lb', 'api', 'db']);
  });
  it('a view keeps the lines between kept boxes, closes empty columns and rows, trims the legend', () => {
    const V = viewSpec(S, S.views[0]);
    assert.equal(V.id, 'core');
    assert.deepEqual(V.cols, ['app', 'data']);
    assert.deepEqual(V.edges.map((e) => `${e.f}->${e.t}`), ['api->db', 'api->work', 'work->db', 'db->api~db']);
    assert.deepEqual(V.legend.lines.map(([k]) => k), ['data', 'evt']);
    assert.deepEqual(V.legend.st.map(([k]) => k), ['plan']);
    const W = viewSpec(S, S.views[1]);
    assert.deepEqual(W.rows, ['main']);
    assert.deepEqual(W.zones.map((z) => [z.id, z.members]), [['net', ['lb', 'api', 'db']], ['tier', ['api']]]);
    assert.deepEqual(W.legend.st, []);
    const f = layout(W).figure;
    assert.deepEqual(f.nodes.map((n) => n.id).sort(), ['api', 'db', 'lb']);
    assert.equal(f.nodes.find((n) => n.id === 'api')!.vw, 'inside');
  });
  it('the full figure is not changed by its views', () => {
    viewSpec(S, S.views[0]);
    assert.equal(S.nodes.size, 4);
    assert.equal(S.edges.length, 5);
    assert.deepEqual(S.cols, ['edge', 'app', 'data']);
  });
  it('unknown members and a view named like its figure are errors with a line', () => {
    assert.throws(() => parse('fig f\nnode a "A"\nview v : a b', 'x.dg'), (e: DgError) => e.line === 3 && /unknown member b/.test(e.message));
    assert.throws(() => parse('fig f\nnode a "A"\nview v : @nozone', 'x.dg'), /unknown member @nozone/);
    assert.throws(() => parse('fig f\nnode a "A"\nview f : a', 'x.dg'), /figure's own id/);
    assert.throws(() => parse('fig f\nnode a "A"\nview v', 'x.dg'), /view needs an id and members/);
  });
});

describe('views in a deck', () => {
  const deck = (extra: DeckFiles = {}): DeckFiles => ({
    'deck.json': '{"title":"T"}',
    'diagrams/sys.dg': src,
    'diagrams/inside.dg': 'fig inside "Inside the API"\nnode h "Handler"\nnode v "Validator"\nh -> v',
    ...extra,
  });
  it('every view becomes a figure; view= targets are checked', () => {
    const r = buildDeck(deck());
    assert.deepEqual(Object.keys(r.figures).sort(), ['core', 'inside', 'noside', 'sys']);
    assert.deepEqual(r.diagnostics, []);
    assert.equal(r.figures.sys.nodes.find((n) => n.id === 'api')!.vw, 'inside');
  });
  it('warns on an unknown view and a self view', () => {
    const r = buildDeck(deck({ 'diagrams/inside.dg': 'fig inside\nnode h "H" view=nowhere\nnode g "G" view=inside' }));
    const m = r.diagnostics.map((d) => d.message);
    assert.ok(m.includes('box h: unknown view nowhere'), m.join('\n'));
    assert.ok(m.includes('box g: view points to its own figure'), m.join('\n'));
  });
  it('a view id that clashes with another figure is reported', () => {
    const r = buildDeck(deck({ 'diagrams/core.dg': 'fig core\nnode a "A"' }));
    assert.ok(r.diagnostics.some((d) => d.severity === 'error' && d.message === 'duplicate figure id core (also in diagrams/core.dg)'));
  });
});
