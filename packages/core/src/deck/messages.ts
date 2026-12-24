// Korean text for the core's diagnostics. The core reports in English (CLI and tests read those); the editor shows
// this translation when the interface is Korean. A message with no rule here is shown as is.
type Rule = [RegExp, (m: RegExpMatchArray) => string];

const RULES: Rule[] = [
  // deck.json theme
  [/^theme mode must be auto, light or dark \(got (.*)\)$/, (m) => `theme 화면은 auto · light · dark 중 하나(지금 ${m[1]})`],
  [/^theme (colors|dark): unknown token (\S+) \((.*)\)$/, (m) => `theme ${m[1]}에 없는 토큰 ${m[2]}. 쓸 수 있는 토큰: ${m[3]}`],
  [/^theme (colors|dark): (\S+) is not a color: (.*)$/, (m) => `theme ${m[1]}의 ${m[2]} 값이 색이 아님: ${m[3]}`],
  [/^theme (light|dark): (\S+) on bg has contrast ([\d.]+):1, needs ([\d.]+):1 \(WCAG 2\.2\)$/, (m) => `${m[1] === 'light' ? '밝은' : '어두운'} 화면에서 ${m[2]}와 배경의 대비가 ${m[3]}:1. ${m[4]}:1 이상 필요(WCAG 2.2)`],
  // grammar (.dg)
  [/^fig needs an id$/, () => 'fig 뒤에 그림 id 필요'],
  [/^unknown space key (\S+) \((.*)\)$/, (m) => `space에 없는 키 ${m[1]}. 쓸 수 있는 키: ${m[2]}`],
  [/^(\w+) needs an id and a "label"$/, (m) => `${m[1]} 뒤에 id와 "이름" 필요`],
  [/^legend must be (.+) \(got (.*)\)$/, (m) => `legend는 ${m[1]} 중 하나(지금 ${m[2]})`],
  [/^legend line\|st$/, () => 'legend 뒤에는 line이나 st만 가능'],
  [/^node needs an id$/, () => 'node 뒤에 상자 id 필요'],
  [/^table needs an id$/, () => 'table 뒤에 표 이름 필요'],
  [/^unknown table key (\S+) \((.*)\)$/, (m) => `table에 없는 키 ${m[1]}=. 쓸 수 있는 키: ${m[2]}`],
  [/^table (\S+): a column starts with its name$/, (m) => `표 ${m[1]}: 컬럼 줄은 이름부터`],
  [/^table (\S+): duplicate column (\S+)$/, (m) => `표 ${m[1]}: 컬럼 ${m[2]} 중복`],
  [/^table (\S+): unknown column key (\S+) \(fk\)$/, (m) => `표 ${m[1]}: 컬럼에 없는 키 ${m[2]}=. fk=만 가능`],
  [/^fk=(\S+): unknown table (\S+)$/, (m) => `fk=${m[1]}: 없는 표 ${m[2]}`],
  [/^fk=(\S+): table (\S+) has no column (\S+)$/, (m) => `fk=${m[1]}: 표 ${m[2]}에 없는 컬럼 ${m[3]}`],
  [/^rel must be (.+) \(got (.*)\)$/, (m) => `rel은 ${m[1]} 중 하나(지금 ${m[2]})`],
  [/^rel= joins two tables$/, () => 'rel=은 표와 표 사이 선에만'],
  [/^duplicate node (\S+)$/, (m) => `상자 id ${m[1]} 중복`],
  [/^unknown word (.+)$/, (m) => `알 수 없는 낱말 ${m[1]}`],
  [/^unknown node key (\S+)$/, (m) => `node에 없는 키 ${m[1]}=`],
  [/^unknown line kind (\S+) \((.*)\)$/, (m) => `없는 선 종류 k=${m[1]}. 쓸 수 있는 종류: ${m[2]}`],
  [/^unknown edge key (\S+)$/, (m) => `선에 없는 키 ${m[1]}=`],
  [/^unknown line: (.*)$/, (m) => `읽을 수 없는 줄: ${m[1]}`],
  [/^unknown zone (\S+)$/, (m) => `없는 영역 ${m[1]}`],
  [/^id (.+): use letters, digits, _ and -$/, (m) => `id ${m[1]}: 글자, 숫자, _, -만 사용`],
  [/^unknown node (\S+)$/, (m) => `없는 상자 ${m[1]}. node 줄 먼저 필요`],
  [/^unknown edge (\S+)$/, (m) => `없는 선 ${m[1]}`],
  [/^zone (\S+) has unknown nodes (.+)$/, (m) => `영역 ${m[1]}에 없는 상자: ${m[2]}`],
  [/^unknown lane (\S+)$/, (m) => `없는 띠 ${m[1]}. lane 줄 먼저 필요`],
  [/^(\S+): unknown column (\S+)$/, (m) => `상자 ${m[1]}의 열 ${m[2]}: cols에 없음`],
  [/^(\S+): unknown row (\S+)$/, (m) => `상자 ${m[1]}의 줄 ${m[2]}: rows에 없음`],
  [/^unknown range (.+)$/, (m) => `없는 범위 ${m[1]}`],
  [/^not a number: (.*)$/, (m) => `숫자가 아님: ${m[1]}`],
  [/^view needs an id and members after ":" \(box ids, @zone, \*, -id\)$/, () => 'view 뒤에 id와 ":" 다음 구성원(상자 id, @영역, *, -id) 필요'],
  [/^view (\S+): unknown member (\S+)$/, (m) => `뷰 ${m[1]}: 없는 구성원 ${m[2]}`],
  [/^view (\S+) has the figure's own id$/, (m) => `뷰 id ${m[1]}가 그림 id와 같음`],
  [/^warning (\S+): zone (\S+): cannot draw as rectangle or L shape \(foreign boxes (.+)\)\. Move boxes to other columns or rows$/,
    (m) => `그림 ${m[1]}: 영역 ${m[2]}를 직사각형이나 L자로 그릴 수 없음(사이에 낀 상자 ${m[3]}). 상자를 다른 열이나 줄로 옮기기`],
  [/^warning (\S+): no route (\S+) -> (\S+)$/, (m) => `그림 ${m[1]}: ${m[2]} -> ${m[3]} 선을 그을 길 없음`],
  [/^(?:node|box) (\S+): unknown icon (\S+)$/, (m) => `상자 ${m[1]}: 없는 아이콘 ${m[2]}`],
  [/^node (\S+): pack (\S+) has no icon (\S+)$/, (m) => `상자 ${m[1]}: ${m[2]} 묶음에 없는 아이콘 ${m[3]}`],
  // deck
  [/^duplicate figure id (\S+) \(also in (.+)\)$/, (m) => `그림 id ${m[1]} 중복(${m[2]}에도 있음)`],
  [/^a second figure (\S+) in one file: give it its own \.dg file$/, (m) => `한 파일에 그림 둘: ${m[1]}은 다른 .dg 파일로 나누기`],
  [/^not read: diagram files go under diagrams\/$/, () => '읽지 않음: 그림 파일은 diagrams/ 아래에'],
  [/^missing logo (\S+) \(add logos\/\S+\)\. Boxes fall back to the line icon$/, (m) => `로고 ${m[1]} 없음, 선 아이콘으로 대신함. logos/${m[1]}.svg 필요`],
  [/^(in|out)=(\S+): no such box in (\S+)$/, (m) => `${m[1]}=${m[2]}: 그림 ${m[3]}에 없는 상자`],
  [/^(in|out)=(\S+): (\S+) has no view=$/, (m) => `${m[1]}=${m[2]}: 상자 ${m[3]}에 view= 가 없음`],
  [/^box (\S+): unknown view (\S+)$/, (m) => `상자 ${m[1]}: 없는 그림 ${m[2]}(view=)`],
  [/^box (\S+): view points to its own figure$/, (m) => `상자 ${m[1]}: view=가 자기 그림을 가리킴`],
  [/^view (\S+): (.+)$/, (m) => `뷰 ${m[1]}: ${one(m[2])}`],
  [/^not used any more: (.+?) \(archdeck draws diagrams only(; view= opens a detail figure)?\)$/, (m) => `이제 쓰지 않아 무시함: ${m[1]}${m[2] ? '. 상세 그림은 view=로 연결' : ''}`],
  [/^bad ban pattern (.+)$/, (m) => `금지어 정규식 오류 ${m[1]}`],
];

function one(msg: string): string {
  for (const [re, f] of RULES) {
    const m = msg.match(re);
    if (m) return f(m);
  }
  return msg;
}

export function koMessage(msg: string): string {
  return msg.split('; ').map(one).join('; ');
}
