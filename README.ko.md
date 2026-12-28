# 아키덱(archdeck)

코드로 그리고 관리하는 아키텍처 · ERD. 상자와 선을 짧은 문법으로 적으면 배치와 선 긋기는 자동. 출력은 SVG · PNG · PDF · draw.io · Excalidraw, 그리고 상자를 누르면 상세가 열리는 HTML 한 파일.

[브라우저에서 써 보기](https://dj258255.github.io/archdeck/) · [AI 연결](https://dj258255.github.io/archdeck/ai/) · [English](README.md)

<a href="docs/images/online-shop.png#gh-light-mode-only"><img alt=".dg 파일로 그린 온라인 쇼핑몰" src="docs/images/online-shop.png"></a><a href="docs/images/online-shop.dark.png#gh-dark-mode-only" style="display:none"><img alt=".dg 파일로 그린 온라인 쇼핑몰" src="docs/images/online-shop.dark.png"></a>

```
fig shop "온라인 쇼핑몰" box=row
node web   "웹 앱" icon=screen
node order "주문 서비스" "장바구니 · 결제" icon=server
node db    "주문 DB" icon=storage view=erd
web -> order "HTTPS" k=sync
order -> db "쓰기"
```

## 구성

| 경로 | 내용 |
|---|---|
| `packages/cli` | `archdeck` 명령: `init` · `render` · `serve` · `build` · `export` · `check` · `import` · `tree` · `rename` · `mcp` 등 |
| `packages/core` | `archdeck-core`: 문법 읽기 · 자동 배치 · 내보내기 · `<archdeck-figure>` · `archdeck.min.js`. 브라우저 · Node 공용, 실행 의존성 없음 |
| `packages/vscode` | VS Code([마켓](https://marketplace.visualstudio.com/items?itemName=archdeck.archdeck-vscode), [Open VSX](https://open-vsx.org/extension/archdeck/archdeck-vscode)): `.dg` 파일을 열면 옆에 그림, 마크다운 미리보기의 ` ```dg ` 블록도 그림 |
| `packages/obsidian` | 옵시디언([커뮤니티 플러그인](https://community.obsidian.md/plugins/archdeck)): `.dg` 파일과 노트 안 ` ```dg ` 블록이 그림 |
| `examples/` | 온라인 쇼핑몰, 이벤트 파이프라인, 3계층 웹 서비스. 한국어와 영어 |

## 설치

Node 22 이상. 그림을 넣을 프로젝트 폴더에서

```bash
npx archdeck init --lang ko                      # docs/architecture/, AGENTS.md, .mcp.json, Claude Code용 스킬과 훅
npx archdeck serve docs/architecture             # 127.0.0.1에서 미리보기, 저장하면 새로고침
npx archdeck md README.md --write                # 마크다운의 dg 블록을 그림으로
```

이 저장소에서 실행(pnpm)

```bash
pnpm install && pnpm build
pnpm archdeck serve examples/online-shop
pnpm archdeck render -i examples/online-shop/diagrams/shop.dg -o shop.svg
```

PNG · PDF는 설치된 Chrome · Edge · Chromium 사용. `--browser-path` 또는 `CHROME_PATH`로 지정.

## 프로젝트에 붙이기

```bash
npx archdeck init --lang ko
```

`docs/architecture/`(첫 그림), `AGENTS.md` 한 구역, `.mcp.json`(MCP 서버), Claude Code 스킬과 훅을 만듦. 있는 파일은 그대로 두거나 더하기만 함.

## README에 그림 넣기

md 파일에 ` ```dg ` 블록을 적고 `archdeck md README.md --write` 실행. 같은 파일의 블록 위에 그림이 들어가고, 블록은 접힌 채 남음. 깃허브의 밝은 화면 · 어두운 화면에 맞는 그림이 각각 보임. 아래 그림도 이렇게 만든 것:

<!-- archdeck:figure -->
<a href="README.ko-diagrams/readme.svg#gh-light-mode-only"><img alt="글이 그림이 되는 순서" src="README.ko-diagrams/readme.svg"></a><a href="README.ko-diagrams/readme.dark.svg#gh-dark-mode-only" style="display:none"><img alt="글이 그림이 되는 순서" src="README.ko-diagrams/readme.dark.svg"></a>

<details><summary>dg</summary>

```dg
fig readme "글이 그림이 되는 순서" box=row legend=none
node md  "README.md" "dg 블록" icon=file
node act "GitHub Action" "push할 때마다" icon=pipeline
node pic "그림" "README 안의 SVG" icon=screen
md -> act "push" k=evt
act -> pic "그리기"
```

</details>
<!-- /archdeck:figure -->

고친 뒤에는 다시 실행하거나, push할 때마다 GitHub가 하게 둠:

```yaml
# .github/workflows/diagrams.yml
name: diagrams
on:
  push:
    branches: [main]
    paths: ['**.md']
permissions:
  contents: write
jobs:
  draw:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: dj258255/archdeck@main
        with:
          files: README.md docs
```

`commit: false`면 검사만 함(PR용). 그림이 블록과 다르면 실패. 웹 페이지에서는 `archdeck.min.js`가 블록을 바로 그림.

## AI 코딩 도구와 같이 쓰기

| 방법 | 하는 일 |
|---|---|
| `archdeck mcp` | MCP 서버(stdio): `guide` · `check` · `render` · `markdown` · `icons` |
| `archdeck hook` | Claude Code 훅: 방금 고친 `.dg`나 ` ```dg ` 블록을 검사해 문제를 줄 번호와 함께 전달 |
| `archdeck guide` | 문법 전체를 한 장으로 출력. 규칙 파일에 넣는 용도 |
| 스킬 | `init`이 추가. Claude Code가 정해진 순서로 그림을 그리고 고침 |
| `archdeck check <폴더> --json` | 문제를 JSON으로. 스크립트 · CI용 |

## 문법

```
fig pipe "이벤트 파이프라인"
cols 원천 수집 토픽                    # 왼쪽부터 열
lane plat "플랫폼"                   # 바깥 띠, 상자는 @plat으로 들어감
node app "앱" "이벤트를 보냄" col=원천 icon=screen
node in "수집 API" "형식 검사 후 씀" @plat col=수집 icon=endpoint no=1
node tp "메시지 브로커" "종류별 토픽" @plat col=토픽 icon=topic
app -> in "HTTPS" k=sync
in -> tp "쓰기" k=data               # k = data · sync · ctrl · evt · dlq · met · rule
legend line data "데이터"
view core "토픽까지만" : in tp           # 같은 상자로 만든 다른 그림
```

`cols` · `rows` · `col=`은 생략 가능. 없으면 선 방향으로 열을 정함.

ERD는 `table` 줄, 관계선은 `fk=`로 자동:

```
fig erd "주문 DB"
table users "회원"
  id bigint pk
  email text uk
table orders "주문"
  id bigint pk
  user_id bigint fk=users.id
```

상자에 `view=<그림 id>`를 달면 누를 때 그 그림이 열림. 전체 문법은 [안내문](packages/core/assets/ai-guide.md)(영어), `archdeck guide`로도 출력.

## 모양

| 키 | 값 |
|---|---|
| `box=` | `icon` · `card` · `row` |
| `style=` | `clean` · `sketch`(손그림) · `mono`(흑백) · `blueprint`(청사진) |
| `legend=` | `bottom` · `right` · `left` · `top` · `none` |
| 색 · 어두운 화면 · 배경 | `deck.json`의 `"theme"` |

그림 하나는 `fig` 줄에, 전체는 `deck.json`에 적음.

## 형식

- 내보내기: `svg` · `png` · `pdf` · `html` · `drawio` · `excalidraw` · `mermaid` · `d2` · `plantuml`
- 가져오기: SQL(`CREATE TABLE`), Mermaid(flowchart · erDiagram), draw.io

## 웹 페이지에 넣기

```html
<script src="archdeck.min.js"></script>   <!-- packages/core/dist/archdeck.min.js -->
<pre class="dg">fig a "안녕"
node web "웹" icon=screen
node db "DB" icon=storage
web -> db "SQL"</pre>
```

## 개발

테스트는 Node 24 필요. `website/`는 사이트의 AI 연결 페이지와 그것을 붙이는 스크립트.

```bash
pnpm lint && pnpm typecheck && pnpm test
pnpm pack:test       # 두 꾸러미를 묶어 빈 프로젝트에서 실행, 인터넷 안 씀
```

## 라이선스

[Apache-2.0](LICENSE). 함께 든 것: Pretendard(OFL-1.1), Lucide(ISC), Tabler Icons(MIT), Simple Icons(CC0-1.0). 각 라이선스 파일은 `packages/core/fonts/`와 `packages/core/icon-packs/`에 있음. 제품 로고는 각 회사의 상표.
