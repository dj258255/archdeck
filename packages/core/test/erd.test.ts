import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addEdge, addNode, buildDeck, convert, figureSVG, fromMermaidER, fromSQL, importDiagram, layout, moveNode, parse, removeEdge, removeNode, renameNode, setNodeIcon, viewSpec } from '../dist/index.js';

const SRC = `fig db "Shop"

table users "Members"
  id bigint pk
  email varchar(255) uk "sign-in"   # comment

table orders
  id bigint pk
  user_id bigint fk=users.id
  gift_to bigint null fk=users.id
  total numeric(12, 2)

table bills
  id bigint pk
  order_id bigint uk fk=orders

table notes
  id bigint pk
  parent_id bigint null fk=notes.id
`;
type E = { rel?: string; d: string; lb?: string };
type N = { id: string; x: number; y: number; bw: number; bh: number; rowY: number[]; cols: { key: string; name: string; type: string; note?: string }[] };
const pts = (d: string) => { const P: [number, number][] = []; let x = 0, y = 0; for (const m of d.matchAll(/([MHVL])([-\d. ]+)/g)) { const v = m[2].trim().split(/\s+/).map(Number); if (m[1] === 'H') x = v[0]; else if (m[1] === 'V') y = v[0]; else [x, y] = v; P.push([x, y]); } return P; };

describe('tables (ERD)', () => {
  it('reads columns with their type, keys, null and note', () => {
    const S = parse(SRC);
    assert.deepEqual(S.nodes.get('users')!.cols!.map((c) => [c.name, c.type, c.pk, c.uk, c.note]), [['id', 'bigint', 1, undefined, undefined], ['email', 'varchar(255)', undefined, 1, 'sign-in']]);
    assert.equal(S.nodes.get('orders')!.cols![3].type, 'numeric(12, 2)');
  });
  it('draws a relation for every fk, with marks from uk and null', () => {
    const rel = parse(SRC).edges.map((e) => [e.f, e.t, e.rel]);
    assert.deepEqual(rel, [['users', 'orders', 'one:many0'], ['users', 'orders', 'opt:many0'], ['orders', 'bills', 'one:opt'], ['notes', 'notes', 'opt:many0']]);
  });
  it('gives the label of a written line to the relation instead of drawing two', () => {
    const S = parse(SRC + '\norders -> users "ordered by"\n');
    assert.equal(S.edges.length, 4);
    assert.deepEqual([S.edges[0].lb, S.edges[0].rel, S.edges[0]._fr, S.edges[0]._tr], ['ordered by', 'many0:one', 1, 0]);
  });
  it('reads rel= between tables without a key', () => {
    const t = 'fig f "F"\ntable a\n  id int pk\ntable b\n  id int pk\nnode n "N"\n';
    assert.equal(parse(t + 'a -> b rel=n:m').edges[0].rel, 'many:many');
    assert.throws(() => parse(t + 'a -> b rel=2:3'), /7: rel must be 1:1, 1:n, n:1, n:m/);
    assert.throws(() => parse(t + 'a -> n rel=1:n'), /rel= joins two tables/);
  });
  it('reports mistakes with the line of the column', () => {
    const bad = (l: string, re: RegExp) => assert.throws(() => parse(`fig f "F"\ntable a\n  id int pk\n  ${l}\n`), re);
    bad('x int fk=zz.id', /:4: fk=zz\.id: unknown table zz/);
    bad('x int fk=a.nope', /:4: fk=a\.nope: table a has no column nope/);
    bad('id int', /:4: table a: duplicate column id/);
    bad('x int col=3', /:4: table a: unknown column key col/);
    const d = buildDeck({ 'diagrams/f.dg': 'fig f "F"\ntable a icon=key\n  id int\n' }).diagnostics[0];
    assert.deepEqual([d.line, /unknown table key icon/.test(d.message)], [2, true]);
  });
  it('meets the column rows exactly, and never runs through a table', () => {
    const r = layout(parse(SRC)), T = new Map((r.figure.nodes as unknown as N[]).map((n) => [n.id, n]));
    assert.equal(r.metrics.edge_through_node, 0);
    const S = parse(SRC);
    (r.figure.edges as unknown as E[]).forEach((e, k) => {
      const P = pts(e.d), s = S.edges[k];
      for (const [p, id, row] of [[P[0], s.f, s._fr], [P[P.length - 1], s.t, s._tr]] as const) {
        const n = T.get(id)!;
        assert.ok(Math.abs(p[1] - (n.y + n.rowY[row!])) < 1.1, `${s.f}->${s.t} y ${p[1]} row ${n.y + n.rowY[row!]}`);
        assert.ok(Math.abs(Math.abs(p[0] - n.x) - n.bw / 2) < 1.1, `${s.f}->${s.t} x ${p[0]}`);
      }
      assert.equal(P[0][1], P[1][1], 'leaves the row sideways');
      assert.equal(P[P.length - 1][1], P[P.length - 2][1], 'arrives sideways');
    });
  });
  it('draws frames, keys and crow\'s feet; icons and tables mix', () => {
    const svg = figureSVG(layout(parse(SRC + 'node app "App" icon=screen\napp -> users "SQL"\n')).figure);
    assert.equal(svg.match(/class="ftb"/g)!.length, 4);
    assert.match(svg, /marker-start="url\(#fr-db-one\)" marker-end="url\(#fr-db-many0\)"/);
    assert.match(svg, />FK UK</);
    assert.match(svg, /class="ico/);
  });
  it('keeps tables in views', () => {
    const S = parse(SRC + '\nview v "Orders" : orders bills\n'), V = viewSpec(S, S.views[0]);
    assert.deepEqual(V.edges.map((e) => e.t), ['bills']);
    assert.equal(layout(V).figure.nodes.length, 2);
  });
  it('edits keep a table and its columns together', () => {
    assert.match(addNode(SRC, { name: 'New', place: { col: 'c1' } }).text, /parent_id bigint null fk=notes\.id\nnode box "New"/);
    assert.equal(parse(removeNode(SRC, 'users')).nodes.get('orders')!.cols!.length, 4);
    assert.ok(!/email|fk=users/.test(removeNode(SRC, 'users')));
    assert.deepEqual(parse(removeEdge(SRC, 'orders', 'bills')).edges.map((e) => e.t), ['orders', 'orders', 'notes']);
    assert.match(renameNode(SRC, 'orders', 'Orders'), /^table orders "Orders"$/m);
    assert.equal(setNodeIcon(SRC, 'orders', 'key'), SRC);
    assert.ok(parse(moveNode(SRC, 'orders', { col: 'c9', newCol: true })).cols.includes('c9'));
    assert.equal(parse(addEdge(SRC, 'notes', 'bills')).edges[0].t, 'bills');
  });
});

describe('ERD in other formats', () => {
  const S = () => parse(SRC), F = () => layout(S()).figure;
  it('Mermaid erDiagram reads back to the same tables and relations', () => {
    const m = convert(S(), 'mermaid').text;
    assert.match(m, /^erDiagram$/m);
    assert.match(m, /users \|\|--o\{ orders/);
    const back = parse(fromMermaidER(m, 'db').dg);
    assert.deepEqual([...back.nodes.keys()], ['users', 'orders', 'bills', 'notes']);
    assert.match(m, /users\["users \(Members\)"\]/);
    assert.equal(back.nodes.get('users')!.name, 'Members');
    assert.match(convert(parse('fig a "A"\ntable t\n  p numeric(10,2)\n'), 'mermaid').text, /numeric\(10,2\) p/);
    assert.deepEqual(back.edges.map((e) => [e.f, e.t]), S().edges.map((e) => [e.f, e.t]));
  });
  it('D2, PlantUML, draw.io, Excalidraw hold tables', () => {
    assert.match(convert(S(), 'd2').text, /shape: sql_table[\s\S]*users\.id <-> orders\.user_id/);
    assert.match(convert(S(), 'plantuml').text, /entity "users \(Members\)" as users \{\n {2}\* id : bigint <<PK>>\n {2}--/);
    const dio = convert(S(), 'drawio', F()).text;
    assert.equal(dio.match(/style="swimlane/g)!.length, 4);
    assert.equal(dio.match(/ source="b\d+" target="b\d+"/g)!.length, 4);
    const ex = JSON.parse(convert(S(), 'excalidraw', F()).text).elements as { type: string; startBinding: unknown; endBinding: unknown }[];
    assert.ok(ex.filter((e) => e.type === 'arrow').every((e) => e.startBinding && e.endBinding));
  });
});

describe('import a schema', () => {
  it('PostgreSQL: quoted and schema names, constraints, alter table, comments', () => {
    const r = fromSQL(`
-- dump
CREATE TABLE IF NOT EXISTS public."users" (
  id bigserial PRIMARY KEY,
  email character varying(255) NOT NULL UNIQUE,
  role text NOT NULL DEFAULT 'a, b' CHECK (role IN ('a', 'b')),
  tags text[] ,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.orders (
  id bigint GENERATED ALWAYS AS IDENTITY,
  user_id bigint NOT NULL,
  boss_id bigint REFERENCES users (id) ON DELETE SET NULL,
  price numeric(10,2) NOT NULL,
  CONSTRAINT orders_pkey PRIMARY KEY (id),
  CHECK (price > 0)
);
ALTER TABLE ONLY public.orders ADD CONSTRAINT fk1 FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
CREATE INDEX i ON orders (user_id);
COMMENT ON TABLE public.orders IS '주문';
COMMENT ON COLUMN public.orders.price IS '원 단위';
CREATE FUNCTION f() RETURNS trigger AS $$ BEGIN CREATE TABLE no (id int); END; $$ LANGUAGE plpgsql;
`, 'db');
    assert.equal(r.dg, `fig db "db"

table users
  id bigserial pk
  email varchar(255) uk
  role text
  tags text[] null
  created_at timestamptz

table orders "주문"
  id bigint pk
  user_id bigint fk=users.id
  boss_id bigint null fk=users.id
  price numeric(10,2) "원 단위"
`);
    assert.equal(parse(r.dg).edges.length, 2);
  });
  it('MySQL and SQLite: backticks, keys, inline comments, composite keys', () => {
    const r = fromSQL("CREATE TABLE `items` (\n `order_id` int unsigned NOT NULL COMMENT '주문 번호',\n `sku` varchar(20) CHARACTER SET utf8 NOT NULL,\n `kind` enum('x','y') DEFAULT NULL,\n PRIMARY KEY (`order_id`,`sku`),\n UNIQUE KEY `u` (`sku`),\n KEY `k` (`kind`),\n CONSTRAINT `c` FOREIGN KEY (`order_id`) REFERENCES `gone` (`id`)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8 COMMENT='주문 상품';\ncreate table t(id integer primary key autoincrement, \"key\" text)");
    assert.equal(r.dg, `fig schema "schema"

table items "주문 상품"
  order_id int unsigned pk "주문 번호"
  sku varchar(20) pk uk
  kind enum('x','y') null

table t
  id integer pk
  key text null
`);
    assert.deepEqual(r.lost, ['items.order_id: refers to gone.id, which is not in the file']);
    parse(r.dg);
  });
  it('picks the reader from the text', async () => {
    assert.equal((await importDiagram('create temp table a (id int)')).kind, 'sql');
    assert.equal((await importDiagram('erDiagram\n A ||--o{ B : has')).kind, 'mermaid-er');
    assert.equal((await importDiagram('flowchart LR\n a --> b')).kind, 'mermaid');
    assert.deepEqual(fromSQL('select 1').lost, ['no tables found']);
  });
});
