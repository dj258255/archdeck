// export --format pdf: every figure of the deck in one PDF, top to bottom. The overview comes first and the detail of
// each box follows; clicking a box jumps to its detail and the line above a detail leads back.
import { boxLinks, figureSVG, isDark, outline, strings, svgSize, THEME_DEFAULTS, type BuildResult } from 'archdeck-core';

const PAD = 40, HEAD = 64;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function documentHTML(r: BuildResult): string {
  const items = outline(r.figures), at = new Map(items.map((x, k) => [x.id, `f${k}`]));
  const svgs = items.map((x) => figureSVG(r.figures[x.id], { logos: r.logos.ratios, logoUris: r.logos.uris, lang: r.config.lang, background: r.background ?? '#ffffff', themeCSS: r.themeCSS, still: true }));
  const sizes = svgs.map(svgSize), W = Math.ceil(Math.max(480, ...sizes.map((s) => s.w)) + 2 * PAD);
  const T = strings(r.config.lang);
  const css = items.map((_, k) => `@page p${k}{size:${W}px ${Math.ceil(sizes[k].h + HEAD + 2 * PAD)}px;margin:0}#f${k}{page:p${k};height:${Math.ceil(sizes[k].h + HEAD + 2 * PAD) - 1}px}`).join('');
  const paper = r.background && r.background !== 'transparent' ? r.background : '#ffffff', ink = THEME_DEFAULTS[isDark(paper) ? 'dark' : 'light'];
  const pages = items.map((x, k) => {
    const back = x.from ? `<a class="up" href="#${at.get(x.from)}">↑ ${esc(x.path.join(' › '))}</a>` : '';
    const links = boxLinks(svgs[k]).filter((l) => at.has(l.view)).map((l) => `<a class="hit" title="${esc(T['view.open'] ?? '')}" href="#${at.get(l.view)}" style="left:${l.x}px;top:${l.y}px;width:${l.w}px;height:${l.h}px"></a>`).join('');
    return `<section id="f${k}"><header>${back}<h1>${esc(x.title)}</h1></header><div class="fig" style="width:${sizes[k].w}px;height:${sizes[k].h}px">${svgs[k]}${links}</div></section>`;
  }).join('');
  return `<!doctype html><html lang="${r.config.lang ?? 'en'}"><meta charset="utf-8"><title>${esc(r.config.title ?? items[0]?.title ?? '')}</title><style>${css}
html,body{margin:0;background:${paper}}body{font-family:"ArchDeck","Pretendard",sans-serif;color:${ink.fg}}
section{position:relative;box-sizing:border-box;width:${W}px;padding:${PAD}px;break-after:page;overflow:hidden}section:last-child{break-after:auto}
header{height:${HEAD}px}h1{margin:0;font-size:24px;line-height:32px;font-weight:700}.up{display:block;font-size:14px;line-height:22px;color:${ink.acc};text-decoration:none}
.fig{position:relative}.fig svg.ifig{display:block}.hit{position:absolute;display:block}</style>${pages}</html>`;
}
