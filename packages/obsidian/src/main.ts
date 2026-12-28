// Archdeck in Obsidian: a .dg file of the vault opens as its picture, with the code beside it on demand, and ```dg blocks
// in notes are drawn. Everything runs in the app; nothing is sent anywhere.
import { getLanguage, Plugin, TextFileView, type TFile, type WorkspaceLeaf } from 'obsidian';
import { aroundFile, buildDeck, decodeText, deckText, embedFont, figureFiles, figureSVG, fontFaceCSS, koMessage, piecesFor, placeOf, previewPage, reachable, registerIconPack, themeOf, type BuildResult, type DeckFiles, type IconPack } from 'archdeck-core';
import FONTS from 'archdeck-fonts';
import ICONS from 'archdeck-icons';

const VIEW = 'archdeck', WAIT = 150;
const ko = getLanguage().startsWith('ko'), say = (m: string) => (ko ? koMessage(m) : m);
const T = ko
  ? { code: '코드 보기 · 숨기기', none: '표시할 그림 없음', fresh: '새 아키텍처 그림', file: '그림', dg: 'fig %id "새 그림"\n\nnode a "상자 A" "하는 일" icon=server\nnode b "상자 B" "하는 일" icon=storage\n\na -> b "글"\n' }
  : { code: 'Show or hide the code', none: 'No diagram to show', fresh: 'New architecture diagram', file: 'diagram', dg: 'fig %id "New diagram"\n\nnode a "Box A" "what it does" icon=server\nnode b "Box B" "what it does" icon=storage\n\na -> b "label"\n' };

const bytes = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
const font = (text: string) => fontFaceCSS(Object.fromEntries(piecesFor(text).filter((f) => FONTS[f]).map((f) => [f, bytes(FONTS[f])])));
/** The icon packs, unpacked when the first picture needs them. */
let packs: Promise<void> | undefined;
const icons = () => packs ??= (async () => {
  const text = await new Response(new Blob([bytes(ICONS)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  for (const p of JSON.parse(text) as IconPack[]) registerIconPack(p);
})();
// the colour of a note in Obsidian's own dark theme; it only shows behind the words on lines
const DARK = '#1e1e1e', DARK_CSS = themeOf({ colors: { bg: DARK } }, () => {})[1];
const langOf = (text: string) => (/[가-힣]/.test(text) ? 'ko' : 'en');

class DgView extends TextFileView {
  private nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join('');
  private area!: HTMLTextAreaElement;
  private pic!: HTMLElement;
  private note!: HTMLElement;
  private cur: HTMLIFrameElement | null = null;
  private next: HTMLIFrameElement | null = null;
  private built?: BuildResult;
  /** The place in the page: figures gone into, boxes open. */
  private at = '';
  private turn = 0;
  private timer = 0;

  override getViewType() { return VIEW; }
  override getDisplayText() { return this.file?.basename ?? 'Archdeck'; }
  override getIcon() { return 'workflow'; }

  override async onOpen() {
    const box = this.contentEl;
    box.empty();
    box.addClass('archdeck-view');
    this.area = box.createEl('textarea', { attr: { spellcheck: 'false', 'aria-label': T.code } });
    this.area.hidden = true;
    this.pic = box.createDiv({ cls: 'archdeck-pic' });
    this.note = box.createEl('pre', { cls: 'archdeck-note', attr: { role: 'status' } });
    this.note.hidden = true;
    this.area.addEventListener('input', () => { this.data = this.area.value; this.requestSave(); this.later(); });
    this.addAction('code', T.code, () => { this.area.hidden = !this.area.hidden; if (!this.area.hidden) this.area.focus(); });
    this.registerDomEvent(window, 'message', (e: MessageEvent) => {
      const p = (e.data as { archdeck?: unknown } | null)?.archdeck;
      if (this.cur && this.built && e.source === this.cur.contentWindow && typeof p === 'string' && placeOf(p, this.built.figures)) this.at = p;
    });
    this.registerEvent(this.app.workspace.on('css-change', () => this.later()));
    // a detail in another file changed
    this.registerEvent(this.app.vault.on('modify', (f) => { if (f !== this.file && /\.dg$|\/deck\.json$/.test(f.path)) this.later(); }));
  }

  override getViewData() { return this.data; }
  override setViewData(data: string, clear: boolean) {
    this.data = data;
    if (this.area.value !== data) this.area.value = data;
    if (clear) this.at = '';
    void this.draw();
  }
  override clear() { this.data = ''; this.area.value = ''; this.at = ''; this.built = undefined; }

  private later() { window.clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.draw(), WAIT); }

  private async draw() {
    const file = this.file, n = ++this.turn;
    if (!file) return;
    await icons();
    const all = new Map(this.app.vault.getFiles().map((f): [string, TFile] => [f.path, f]));
    const around = aroundFile(file.path, all.keys());
    let files: DeckFiles = {};
    for (const [p, key] of around.files) {
      const f = all.get(p);
      if (p === file.path) files[key] = this.data;
      else if (f) files[key] = /\.(png|woff2)$/.test(key) ? new Uint8Array(await this.app.vault.readBinary(f)) : decodeText(new Uint8Array(await this.app.vault.readBinary(f)));
    }
    if (n !== this.turn) return;
    const key = around.files.get(file.path)!;
    if (around.alone) files = reachable(files, key);
    files['deck.json'] ??= JSON.stringify({ title: '', lang: langOf(this.data) });
    const r = buildDeck(files), own = figureFiles(files).find((f) => f.path === key)?.id;
    const errors = r.diagnostics.filter((d) => d.severity === 'error');
    // while a line is half typed its figure does not parse: the last picture stays
    if (errors.length && this.built) for (const [id, f] of Object.entries(this.built.figures)) r.figures[id] ??= f;
    if (!this.at || !placeOf(this.at, r.figures)) this.at = own && own in r.figures ? encodeURIComponent(own) : '';
    this.built = r;
    this.note.hidden = !errors.length && !!this.at;
    this.note.setText(errors.length ? errors.slice(0, 3).map((d) => `${d.file.replace(/^diagrams\//, '')}${d.line ? ':' + d.line : ''}: ${say(d.message)}`).join('\n') : T.none);
    this.next?.remove();
    this.next = null;
    if (!this.at) { this.cur?.remove(); this.cur = null; return; }
    // the new picture loads behind the old one, so typing does not flicker
    const f = this.next = createEl('iframe', { attr: { sandbox: 'allow-scripts', title: this.getDisplayText() } });
    f.addClass('archdeck-loading');
    f.onload = () => { if (f !== this.next) return; f.removeClass('archdeck-loading'); this.cur?.remove(); this.cur = f; this.next = null; };
    f.srcdoc = embedFont(previewPage(r, { at: this.at, dark: document.body.hasClass('theme-dark'), nonce: this.nonce }), font(deckText(files, r.config.lang)));
    this.pic.append(f);
  }
}

export default class Archdeck extends Plugin {
  override onload() {
    this.registerView(VIEW, (leaf: WorkspaceLeaf) => new DgView(leaf));
    this.registerExtensions(['dg'], VIEW);
    this.registerMarkdownCodeBlockProcessor('dg', (source, el) => this.block(source, el));
    this.addCommand({ id: 'new', name: T.fresh, callback: () => void this.fresh() });
  }

  /** A block in a note: a light and a dark picture without paper; styles.css shows the one of the theme, and the light one in a PDF. */
  private async block(source: string, el: HTMLElement) {
    await icons();
    const r = buildDeck({ 'deck.json': JSON.stringify({ title: '', lang: langOf(source) }), 'diagrams/block.dg': source });
    const errors = r.diagnostics.filter((d) => d.severity === 'error' && !d.link), f = Object.values(r.figures)[0];
    if (errors.length || !f) {
      el.createEl('pre', { cls: 'archdeck-note archdeck-in-note', text: errors.map((d) => `${d.line ? `${d.line}: ` : ''}${say(d.message)}`).join('\n') || 'no figure: start with fig id "Title"' });
      return;
    }
    const face = font(source + (f.desc ?? ''));
    const draw = (cls: string, themeCSS: string) => {
      const svg = embedFont(figureSVG(f, { lang: r.config.lang, background: r.background, themeCSS }), face);
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      const img = el.createEl('img', { cls: `archdeck-img ${cls}`, attr: { alt: f.desc || f.title || f.id, src: url } });
      img.onload = () => URL.revokeObjectURL(url);
    };
    if (f.style === 'blueprint') { draw('', r.themeCSS); return; } // paints its own paper
    draw('archdeck-light', r.themeCSS);
    draw('archdeck-dark', DARK_CSS);
  }

  private async fresh() {
    const at = this.app.workspace.getActiveFile()?.parent?.path ?? '', dir = at === '/' || !at ? '' : `${at}/`;
    let k = 1;
    const name = () => `${T.file}${k > 1 ? k : ''}`;
    while (this.app.vault.getAbstractFileByPath(`${dir}${name()}.dg`)) k++;
    const f = await this.app.vault.create(`${dir}${name()}.dg`, T.dg.replace('%id', name()));
    await this.app.workspace.getLeaf(true).openFile(f);
  }
}
