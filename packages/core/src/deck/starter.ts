// Files of a new deck (`archdeck new`). Generic content only.
import type { DeckFiles } from './build.js';

export function starterDeck(title = 'New architecture', lang = 'en'): DeckFiles {
  const ko = lang.startsWith('ko');
  return {
    'deck.json': JSON.stringify({ title, lang, share: { ban: [] } }, null, 2) + '\n',
    'diagrams/overview.dg': `fig overview "${ko ? '예시 구성도' : 'Example overview'}"
cols client entry service store
rows main

node user "${ko ? '사용자' : 'User'}" "${ko ? '브라우저' : 'browser'}" col=client icon=person
node api "${ko ? 'API 서버' : 'API server'}" "${ko ? '요청을 받음' : 'handles requests'}" col=entry icon=endpoint view=api no=1
node svc "${ko ? '서비스' : 'Service'}" "${ko ? '업무 처리' : 'business logic'}" col=service icon=server
node db "${ko ? '데이터베이스' : 'Database'}" "${ko ? '기록' : 'records'}" col=store icon=storage

user -> api "HTTPS" k=sync
api -> svc k=sync
svc -> db "SQL" k=data

legend line sync "${ko ? '호출' : 'request'}"
legend line data "${ko ? '데이터' : 'data'}"
`,
    'diagrams/api.dg': `# ${ko ? '「API 서버」 상자(view=api)를 누르면 열리는 그림' : 'Opens when the "API server" box (view=api) is clicked'}
fig api "${ko ? 'API 서버 안' : 'Inside the API server'}"

node auth "${ko ? '로그인 확인' : 'Sign-in check'}" icon=key
node limit "${ko ? '요청 수 제한' : 'Rate limit'}" icon=gateway
node route "${ko ? '서비스로 넘김' : 'Routing'}" icon=server

auth -> limit k=sync
limit -> route k=sync
`,
  };
}
