# Archdeck for VS Code

Architecture diagrams and ERDs as code. Open a `.dg` file and its picture appears beside it.

- The picture follows what you type, saved or not. Problems show on their lines
- Click a box with `view=` to open its detail in place, double-click to go into it. Files may lie in folders under `diagrams/`
- ` ```dg ` blocks in Markdown are pictures in the built-in preview
- **Open as PDF** (picture tab, or right-click on a `.dg` file): the overview, then every detail below it. Needs Chrome, Edge or Chromium

| Setting | Does |
|---|---|
| `archdeck.openPreview` | Show the picture when a `.dg` file opens (default on). A picture you close stays closed |
| `archdeck.browserPath` | Browser for PDF. Empty: the installed one |

Everything runs in the editor; nothing is sent anywhere.

## 한국어

- `.dg` 파일을 열면 코드 옆에 그림 표시. 저장 전에도 바로 바뀌고 오류는 그 줄에 표시
- `view=` 상자를 누르면 상세 그림으로 이동
- 마크다운 미리보기에서 ` ```dg ` 블록이 그림으로 보임
- 「PDF로 열기」: 그림 탭의 단추나 `.dg` 파일 오른쪽 클릭. Chrome · Edge · Chromium 필요

## Links

[Site and editor](https://dj258255.github.io/archdeck/) · [Grammar](https://dj258255.github.io/archdeck/grammar/) · [Source](https://github.com/dj258255/archdeck) · [`archdeck.vsix` of each version](https://github.com/dj258255/archdeck/releases)

From the source, `pnpm --filter archdeck-vscode test` writes `dist/archdeck.vsix`. `pnpm --filter archdeck-vscode test:app` tries it in a real VS Code with a temporary profile.

## License

[Apache-2.0](https://github.com/dj258255/archdeck/blob/main/LICENSE)
