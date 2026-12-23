// Texts the renderer and the figure page add. Add a language by adding a table with the same keys.
export const L10N: Record<string, Record<string, string>> = {
  en: {
    'nav.figures': 'Diagrams', 'zoom.in': 'Zoom in', 'zoom.out': 'Zoom out', 'zoom.fit': 'Fit', 'open.all': 'Expand all', 'open.none': 'Collapse all', 'open.fold': 'Collapse', 'view.open': 'Click: expand\nDouble-click: go inside', 'fig.default': 'Architecture diagram', 'a11y.boxes': '{n} boxes', 'a11y.boxes.1': '1 box', 'a11y.lines': '{n} lines', 'a11y.lines.1': '1 line', 'a11y.open': 'opens details', 'tag.skel': 'minimal',
    'line.data': 'data', 'line.ctrl': 'control', 'line.sync': 'request, response', 'line.dlq': 'dead letter', 'line.met': 'metrics', 'line.evt': 'event', 'line.rule': 'rule, lookup',
    'dg.al': 'at least once', 'dg.eo': 'exactly once', 'dg.am': 'at most once', 'dg.al1': 'at least once, deduplicated downstream', 'dg.q': 'not verified',
  },
  ko: {
    'nav.figures': '그림 목록', 'zoom.in': '확대', 'zoom.out': '축소', 'zoom.fit': '맞춤', 'open.all': '모두 펼치기', 'open.none': '모두 접기', 'open.fold': '접기', 'view.open': '클릭: 펼치기\n두 번 클릭: 안으로 이동', 'fig.default': '구성도', 'a11y.boxes': '상자 {n}개', 'a11y.boxes.1': '상자 1개', 'a11y.lines': '선 {n}개', 'a11y.lines.1': '선 1개', 'a11y.open': '누르면 자세히', 'tag.skel': '최소 구현',
    'line.data': '데이터', 'line.ctrl': '제어', 'line.sync': '응답 · 호출', 'line.dlq': 'DLQ', 'line.met': '지표 수집', 'line.evt': '이벤트', 'line.rule': '규칙 · 조회',
    'dg.al': '최소 1번', 'dg.eo': '정확히 1번', 'dg.am': '최대 1번', 'dg.al1': '최소 1번, 뒤에서 중복 제거', 'dg.q': '확인 전',
  },
};

export function strings(lang: string | undefined): Record<string, string> {
  const base = L10N.en;
  const l = L10N[(lang ?? 'en').split('-')[0]];
  return { ...base, ...(l ?? {}) };
}
