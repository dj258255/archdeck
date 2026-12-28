# Archdeck for Obsidian

- A `.dg` file in the vault opens as its picture. Click a box with `view=` to open its detail in place, double-click to go into it; the `< >` button shows the code beside it
- ` ```dg ` blocks in notes are drawn, also in a PDF of the note
- Command **New architecture diagram**

Everything runs in the app; nothing is sent anywhere.

## 한국어

- 보관함의 `.dg` 파일을 열면 그림으로 보임. 오른쪽 위 `< >` 단추로 코드를 옆에 열어 고치면 바로 반영 · 저장
- 노트 안 ` ```dg ` 블록도 그림으로 보임
- 명령 「새 아키텍처 그림」

## Install

[Add to Obsidian](https://community.obsidian.md/plugins/archdeck), or search for Archdeck under Settings → Community plugins. Needs Obsidian 1.8.7 or newer. / 설정 → 커뮤니티 플러그인에서 Archdeck 검색. 옵시디언 1.8.7 이상

## Install by hand

Copy `main.js`, `manifest.json` and `styles.css` of a [release](https://github.com/dj258255/archdeck/releases) to `<vault>/.obsidian/plugins/archdeck/` and turn the plugin on under Settings → Community plugins.

From the source, `pnpm --filter archdeck-obsidian test` writes the same files to `dist/`. `pnpm --filter archdeck-obsidian test:app` tries it in a real Obsidian with a temporary vault.

## License

[Apache-2.0](LICENSE)
