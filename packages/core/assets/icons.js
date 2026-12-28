// 아이콘 세트와 아이콘 그림. 아이콘은 이 저장소에서 직접 그린 24 격자 선 그림(외부 아이콘 세트 아님)
// ICONS: 24 격자 선 아이콘. 굵기 1.6 · 둥근 끝 · 채우기 없음. 기술 제품은 logos/ 로고를 쓰고 일반 개념만 여기서 그린다
// figSVG(D): "아이콘 + 이름 + 한 줄 설명"을 선으로 잇는 그림. 구역은 옅은 바탕과 이름만. 상자 · 그림자 · 그라디언트 없음
const ICONS={
  factory:'<path d="M3 20.5V10.5l5 3v-3l5 3v-3l5 3V4h3v16.5z"/><path d="M7 17h2M11.5 17h2M16 17h2"/>',
  server:'<rect x="4" y="4" width="16" height="7" rx="1.5"/><rect x="4" y="13" width="16" height="7" rx="1.5"/><path d="M7.5 7.5h.01M7.5 16.5h.01M11 7.5h6M11 16.5h6"/>',
  topic:'<rect x="3" y="7" width="18" height="10" rx="1.5"/><path d="M7.5 7v10M12 7v10M16.5 7v10"/>',
  file:'<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  storage:'<ellipse cx="12" cy="6" rx="7" ry="2.6"/><path d="M5 6v12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V6M5 12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6"/>',
  screen:'<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16v4"/>',
  contract:'<path d="M6 3h12v18H6z"/><path d="M9 8h6M9 12h6M9 16l1.8 1.8L15 14"/>',
  person:'<circle cx="12" cy="8" r="3.6"/><path d="M5 20.5c.8-3.8 3.6-5.8 7-5.8s6.2 2 7 5.8"/>',
  alarm:'<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5h4"/>',
  agent:'<rect x="3.5" y="9" width="12" height="11" rx="1.5"/><path d="M12 4h8v8M20 4l-8.5 8.5"/>',
  gateway:'<path d="M14 4h5v16h-5"/><path d="M3.5 12h11M11 8.5l3.5 3.5-3.5 3.5"/>',
  endpoint:'<rect x="9" y="4" width="12" height="16" rx="1.5"/><path d="M12.5 8.5h5M12.5 12h5"/><path d="M2.5 15h8M7.5 12l3 3-3 3"/>',
  metrics:'<path d="M4 20h16"/><path d="M7 16.5v-4M11 16.5V7M15 16.5v-6M19 16.5V9.5"/>',
  quality:'<circle cx="12" cy="12" r="8.5"/><path d="M8.3 12.2l2.5 2.5 4.9-5"/>',
  clean:'<path d="M3.5 5h17l-6.5 7.5V19l-4 1.5v-8z"/>',
  train:'<rect x="6" y="6" width="12" height="12" rx="1.5"/><rect x="9.5" y="9.5" width="5" height="5"/><path d="M9.5 2.5v3.5M14.5 2.5v3.5M9.5 18v3.5M14.5 18v3.5M2.5 9.5H6M2.5 14.5H6M18 9.5h3.5M18 14.5h3.5"/>',
  model:'<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  approve:'<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z"/><path d="M8.6 12l2.4 2.4 4.4-4.6"/>',
  deploy:'<path d="M7 18.5H6a4 4 0 0 1-.6-8A5.5 5.5 0 0 1 16 8.6a4.5 4.5 0 0 1 2 9.9h-1"/><path d="M12 20.5V12M8.8 15l3.2-3.2 3.2 3.2"/>',
  edge:'<rect x="3.5" y="12" width="17" height="7" rx="1.5"/><path d="M7 15.5h.01M10.5 15.5h.01M17 12V8M8.5 7.5a5 5 0 0 1 7 0M6 5a8.5 8.5 0 0 1 12 0"/>',
  graph:'<circle cx="6" cy="6.5" r="2.4"/><circle cx="18" cy="6.5" r="2.4"/><circle cx="12" cy="17.5" r="2.4"/><path d="M8.4 6.5h7.2M7.3 8.6l3.5 6.8M16.7 8.6l-3.5 6.8"/>',
  synth:'<path d="M12 3.5l8.5 4.5L12 12.5 3.5 8z"/><path d="M3.5 12L12 16.5l8.5-4.5M3.5 16L12 20.5l8.5-4.5"/>',
  twin:'<rect x="3" y="7" width="9" height="9" rx="1"/><rect x="12" y="8" width="9" height="9" rx="1" stroke-dasharray="2.2 2"/><path d="M12 11.5h2"/>',
  standard:'<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5M8.5 7.5h7"/>',
  platform:'<path d="M12 3.5l9 4.5-9 4.5L3 8z"/><path d="M3 12l9 4.5 9-4.5M3 16l9 4.5 9-4.5"/>',
  sink:'<path d="M12 3.5v10M8 9.5l4 4 4-4"/><path d="M4 14v5.5h16V14"/>',
  pipeline:'<rect x="2.5" y="9" width="5" height="6" rx="1"/><rect x="9.5" y="9" width="5" height="6" rx="1"/><rect x="16.5" y="9" width="5" height="6" rx="1"/><path d="M7.5 12h2M14.5 12h2"/>',
  plane:'<rect x="4" y="5" width="16" height="14" rx="1.5"/><path d="M8 10h8M13.5 7.5L16 10l-2.5 2.5M16 14H8M10.5 11.5L8 14l2.5 2.5"/>',
  key:'<circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3M21 12v3"/>',
  org:'<path d="M4 21V5h10v16M14 9h6v12M2.5 21h19"/><path d="M7 9h1M10 9h1M7 13h1M10 13h1M7 17h1M10 17h1M17 13h.01M17 17h.01"/>'
};
const ICON_NAMES=Object.keys(ICONS);
// 아이콘 하나(그림 안 중첩 svg). s = 한 변 크기
// 묶음 아이콘(icon=묶음:이름)은 그림 자료 D.icons에 실려 옴: {v: viewBox, k: stroke|fill, b: 속 그림}
function icoSVG(name,x,y,s,P){const p=P&&P[name];if(p)return p.k==='fill'?`<svg class="ico" x="${x}" y="${y}" width="${s}" height="${s}" viewBox="${p.v}" fill="currentColor" stroke="none">${p.b}</svg>`:`<svg class="ico" x="${x}" y="${y}" width="${s}" height="${s}" viewBox="${p.v}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${p.b}</svg>`;
  return `<svg class="ico" x="${x}" y="${y}" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]||ICONS.server}</svg>`}
// 글자 폭 대강(한글 1em · 영문 0.56em)
function txW(s,px){let w=0;for(const c of String(s||''))w+=/[가-힣ㄱ-ㆎ一-鿿①-⑳]/.test(c)?px:c===' '?px*.3:/[A-Z0-9]/.test(c)?px*.62:px*.53;return w}
// 노드 아이콘 크기. 로고는 가로세로 비율(LOGO)대로, 넓은 로고는 높이를 줄임
function figIco(n){const lg=n.lg&&typeof LOGO!=='undefined'&&(n.lg in LOGO)?n.lg:null;if(!lg)return {lg:null,w:40,h:40};const r=LOGO[lg]||1;if(r>1.6){const w=Math.min(96,Math.round(24*r));return {lg,w,h:Math.round(w/r)}}return {lg,w:38,h:38}}
// D = {w,h,zones:[{x,y,w,h,label,kind}],nodes:[{id,x,y,name,sub,own,lg|ic,st,ev}],edges:[{f,t,fs,ts,mid,d,k,lb,lb2,lx,ly,anc,rot}],legend:{lines:[[k,글]],st:[[st,글]]}}
// 노드 (x,y)는 아이콘 가운데. no가 있으면 아이콘 왼쪽 위에 번호 배지(설명 순서 번호). 이름은 아이콘 아래, 한 줄 설명은 그 아래, 담당(own)은 맨 아래 작게
const T_=k=>((typeof window!=='undefined'&&window.L10N)||{})[k]||k;
// 전달 보장 배지(선 속성 g) 표기. 범례 이름은 L10N
const DGT={al:'1+',eo:'=1',am:'≤1',al1:'1+→1',q:'?'};
// 손그림(style=sketch): 곧은 선 조각마다 조금 휜 곡선으로. 같은 그림이면 같은 모양(경로 글자로 씨앗)
function skPath(d,pass){let h=2166136261^(pass||0);for(let i=0;i<d.length;i++){h^=d.charCodeAt(i);h=Math.imul(h,16777619)}
  const rnd=()=>{h=Math.imul(h^(h>>>15),2246822507);h=Math.imul(h^(h>>>13),3266489909);h^=h>>>16;return(h>>>0)/4294967296};
  const t=d.match(/[MLHVZ][^MLHVZ]*/gi)||[];let x=0,y=0,sx=0,sy=0,o='';const f=v=>v.toFixed(1);
  const seg=(x2,y2)=>{const dx=x2-x,dy=y2-y,l=Math.hypot(dx,dy);if(l<0.5){x=x2;y=y2;return}const b=Math.min(l*0.025,5)*(rnd()*2-1),jx=(rnd()-0.5)*2.4,jy=(rnd()-0.5)*2.4;
    o+=`Q${f((x+x2)/2-dy/l*b+jx*0.5)} ${f((y+y2)/2+dx/l*b+jy*0.5)} ${f(x2+jx*0.4)} ${f(y2+jy*0.4)}`;x=x2;y=y2};
  t.forEach(c=>{const C=c[0].toUpperCase(),v=c.slice(1).trim().split(/[ ,]+/).filter(Boolean).map(Number);
    if(C==='M'){x=sx=v[0];y=sy=v[1];o+=`M${f(x+(rnd()-0.5))} ${f(y+(rnd()-0.5))}`;for(let i=2;i+1<v.length;i+=2)seg(v[i],v[i+1])}
    else if(C==='L')for(let i=0;i+1<v.length;i+=2)seg(v[i],v[i+1]);else if(C==='H')v.forEach(a=>seg(a,y));else if(C==='V')v.forEach(a=>seg(x,a));else seg(sx,sy)});return o}
// 손그림 영역: 변마다 따로 긋고 양 끝을 조금 넘김(모서리에서 선이 삐져나옴)
function skBox(d,pass){const P=[];let x=0,y=0;(d.match(/[MLHVZ][^MLHVZ]*/gi)||[]).forEach(c=>{const C=c[0].toUpperCase(),v=c.slice(1).trim().split(/[ ,]+/).filter(Boolean).map(Number);
    if(C==='M'||C==='L')for(let i=0;i+1<v.length;i+=2){x=v[i];y=v[i+1];P.push([x,y])}else if(C==='H')v.forEach(a=>P.push([x=a,y]));else if(C==='V')v.forEach(a=>P.push([x,y=a]))});
  if(P.length&&Math.hypot(P[0][0]-P[P.length-1][0],P[0][1]-P[P.length-1][1])>0.5)P.push(P[0]);
  let o='';for(let i=0;i+1<P.length;i++){const [a,b]=[P[i],P[i+1]],l=Math.hypot(b[0]-a[0],b[1]-a[1]);if(l<1)continue;const ux=(b[0]-a[0])/l,uy=(b[1]-a[1])/l,ov=3+((i*7+pass*3)%4);
    o+=skPath(`M${a[0]-ux*ov} ${a[1]-uy*ov}L${b[0]+ux*ov} ${b[1]+uy*ov}`,pass*31+i)}return o}
// 선 모양 바꾸기. d는 M · H · V · L로 된 꺾은선
function lnShape(d,shape){if(!shape||shape==='ortho')return d;const P=[];let x=0,y=0;(d.match(/[MLHV][^MLHV]*/g)||[]).forEach(c=>{const v=c.slice(1).trim().split(/[ ,]+/).map(Number);if(c[0]==='M'||c[0]==='L'){x=v[0];y=v[1]}else if(c[0]==='H')x=v[0];else y=v[0];P.push([x,y])});
  if(P.length<2)return d;const f=v=>+v.toFixed(1);if(shape==='straight'){const a=P[0],b=P[P.length-1];return `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}`}
  let o=`M${f(P[0][0])} ${f(P[0][1])}`;for(let i=1;i<P.length-1;i++){const [a,b,c]=[P[i-1],P[i],P[i+1]],l1=Math.hypot(b[0]-a[0],b[1]-a[1]),l2=Math.hypot(c[0]-b[0],c[1]-b[1]);
    const r=shape==='curve'?Math.min(l1,l2)/2:Math.min(12,l1/2,l2/2);if(r<0.5){o+=`L${f(b[0])} ${f(b[1])}`;continue}
    const p1=[b[0]+(a[0]-b[0])*r/l1,b[1]+(a[1]-b[1])*r/l1],p2=[b[0]+(c[0]-b[0])*r/l2,b[1]+(c[1]-b[1])*r/l2];o+=`L${f(p1[0])} ${f(p1[1])}Q${f(b[0])} ${f(b[1])} ${f(p2[0])} ${f(p2[1])}`}
  const z=P[P.length-1];return o+`L${f(z[0])} ${f(z[1])}`}
function figSVG(D){const NS={};const SK=D.style==='sketch';D.nodes.forEach(n=>{if(n.cols){NS[n.id]=Object.assign({},n,{I:{lg:null,w:n.bw,h:n.bh},bot:n.y+n.bh/2});return}if(D.box==='row'&&n.bw){NS[n.id]=Object.assign({},n,{I:{lg:null,w:n.bw,h:n.bh},bot:n.y+n.bh/2+6});return}const I=figIco(n);NS[n.id]=Object.assign({},n,{I,bot:n.y+I.h/2+28+(n.sub?20:0)+(n.ex?19:0)+(n.own?19:0)+9})});
  const side=(n,s)=>{const I=n.I,p=6;return s==='l'?[n.x-I.w/2-p,n.y]:s==='r'?[n.x+I.w/2+p,n.y]:s==='t'?[n.x,n.y-I.h/2-p]:[n.x,n.bot]};
  const route=e=>{if(e.d)return e.d;const a=NS[e.f],b=NS[e.t];if(!a||!b)return '';const fs=e.fs||(b.x>a.x+20?'r':b.x<a.x-20?'l':b.y>a.y?'b':'t'),ts=e.ts||(fs==='r'?'l':fs==='l'?'r':fs==='b'?'t':'b');
    const [x1,y1]=side(a,fs),[x2,y2]=side(b,ts);const hz=fs==='l'||fs==='r',hz2=ts==='l'||ts==='r';
    if(hz&&hz2){if(Math.abs(y1-y2)<1)return `M${x1} ${y1}H${x2}`;const m=e.mid!=null?e.mid:(x1+x2)/2;return `M${x1} ${y1}H${m}V${y2}H${x2}`}
    if(!hz&&!hz2){if(Math.abs(x1-x2)<1)return `M${x1} ${y1}V${y2}`;const m=e.mid!=null?e.mid:(y1+y2)/2;return `M${x1} ${y1}V${m}H${x2}V${y2}`}
    if(hz)return `M${x1} ${y1}H${x2}V${y2}`;return `M${x1} ${y1}V${y2}H${x2}`};
  const segs=d=>{const t=d.match(/[MHVL][^MHVL]*/g)||[];let x=0,y=0;const P=[];t.forEach(c=>{const v=c.slice(1).trim().split(/[ ,]+/).map(Number);if(c[0]==='M'||c[0]==='L'){x=v[0];y=v[1]}else if(c[0]==='H')x=v[0];else y=v[0];P.push([x,y])});return P};
  // 손그림이면 영역 테두리를 두 번 겹쳐 그림(펜 두 번 지난 느낌)
  // zones are drawn as outlines: a side that runs within 5px of another zone's side is moved 3px in, so two lines never read as one thick line
  const zpts=d=>{const t=d.match(/[MHVL]|-?[\d.]+/g)||[],P=[];let x=0,y=0;for(let i=0;i<t.length;){const c=t[i++];if(c==='H')x=+t[i++];else if(c==='V')y=+t[i++];else{x=+t[i++];y=+t[i++]}const q=P[P.length-1];if(!q||q[0]!==x||q[1]!==y)P.push([x,y])}
    const a=P[0],b=P[P.length-1];if(P.length>1&&a[0]===b[0]&&a[1]===b[1])P.pop();return P};
  const zall=(D.zones||[]).map(g=>g.d?zpts(g.d):null);
  const zin=(d,i)=>{const f=v=>+v.toFixed(2),P=zall[i],n=P.length;let ar=0;P.forEach((p,k)=>{const q=P[(k+1)%n];ar+=p[0]*q[1]-q[0]*p[1]});const s=ar>0?1:-1,Q=P.map(p=>[...p]);let hit=0;
    P.forEach((p,k)=>{const q=P[(k+1)%n],v=p[0]===q[0]?0:1;if(p[v]!==q[v])return;const lo=Math.min(p[1-v],q[1-v]),hi=Math.max(p[1-v],q[1-v]);
      if(!zall.some((R,j)=>j!==i&&R&&R.some((r,m)=>{const u=R[(m+1)%R.length];return r[v]===u[v]&&Math.abs(r[v]-p[v])<5&&Math.min(hi,Math.max(r[1-v],u[1-v]))-Math.max(lo,Math.min(r[1-v],u[1-v]))>1})))return;
      const dir=v?Math.sign(q[0]-p[0])*s:-Math.sign(q[1]-p[1])*s;Q[k][v]+=3*dir;Q[(k+1)%n][v]+=3*dir;hit=1});
    return hit?Q.map((p,k)=>k?(p[0]===Q[k-1][0]?`V${f(p[1])}`:`H${f(p[0])}`):`M${f(p[0])} ${f(p[1])}`).join('')+'Z':d};
  const zp=d=>SK?`<path class="fzf" d="${d}"/><path class="fz1" d="${skBox(d,0)}"/><path class="fz2" d="${skBox(d,1)}"/>`:`<path d="${d}"/>`;
  const z=(D.zones||[]).map((g,gi)=>g.d?`<g class="fz ${esc(g.kind)}${g.exp?' fexp':''}"${g.exp?` data-exp="${esc(g.exp)}"`:''}>${zp(zin(g.d,gi))}${g.label?`<text x="${g.lx}" y="${g.ly}">${esc(g.label)}</text>`:''}</g>`:SK?`<g class="fz ${esc(g.kind)}">${zp(`M${g.x} ${g.y}H${g.x+g.w}V${g.y+g.h}H${g.x}Z`)}<text x="${g.x+14}" y="${g.y+24}">${esc(g.label)}</text></g>`:`<g class="fz ${esc(g.kind)}"><rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}"/><text x="${g.x+14}" y="${g.y+24}">${esc(g.label)}</text></g>`).join('');
  const lb=[],bd=[];const ed=(D.edges||[]).map(e=>{const d=route(e);if(!d)return '';
    if(e.g&&DGT[e.g]&&e.gx!=null){const t=DGT[e.g],fs=D.gfs||13,w=Math.round(txW(t,fs)+(t.length>2?10:12)),h=fs+7;bd.push(`<g class="dg ${e.g}${e.gp?' plan':''}" transform="translate(${e.gx} ${e.gy})"><title>${esc(T_('dg.'+e.g))}${e.gt?'. '+esc(e.gt):''}</title><rect x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" rx="${h/2}"/><text y="0.5" style="font-size:${fs}px">${esc(t)}</text></g>`)}
    if(e.lb){let lx=e.lx,ly=e.ly,anc=esc(e.anc)||'middle';if(lx==null){const P=segs(d);let bi=1,bl=-1;for(let q=1;q<P.length;q++){const l=Math.hypot(P[q][0]-P[q-1][0],P[q][1]-P[q-1][1]);if(l>bl){bl=l;bi=q}}const [a,b]=[P[bi-1],P[bi]];if(Math.abs(a[1]-b[1])<1){lx=(a[0]+b[0])/2;ly=a[1]-9}else{lx=a[0]+9;ly=(a[1]+b[1])/2+5;anc='start'}}
      // 걸음 번호(선 no=): 글 앞에 번호 동그라미, 글은 그 오른쪽부터
      let nb='';if(e.no!=null&&!e.rot){const w=txW(e.lb,15)*1.05,sx=anc==='start'?lx:anc==='end'?lx-w-22:lx-(w+22)/2;nb=`<g class="fno flno ${esc(e.k)||(e.rel?'rel':'data')}"><circle cx="${(sx+8).toFixed(1)}" cy="${(ly-5).toFixed(1)}" r="9"/><text x="${(sx+8).toFixed(1)}" y="${(ly-4.4).toFixed(1)}">${esc(e.no)}</text></g>`;lx=+(sx+21).toFixed(1);anc='start'}
      const t=nb+`<text class="flb ${esc(e.k)||(e.rel?'rel':'data')}" x="${lx}" y="${ly}" text-anchor="${anc}"${e.rot?` transform="rotate(${e.rot} ${lx} ${ly})"`:''}>${esc(e.lb)}</text>`+(e.lb2?`<text class="flb ${esc(e.k)||(e.rel?'rel':'data')} sm" x="${lx}" y="${ly+17}" text-anchor="${anc}">${esc(e.lb2)}</text>`:'');lb.push(t)}
    // 흐르는 점: fig … flow 또는 선 anim=flow(anim=none이면 뺌). 움직임 줄이기 설정 · 인쇄에서는 멈춤
    // 선 모양(line=): round 모서리 둥글게 · curve 부드러운 곡선 · straight 첫 점에서 끝 점까지 곧게. 손그림은 곧은 조각에만 덧씌움
    const ds=lnShape(d,e.line);
    const d2=SK&&(!e.line||e.line==='straight')?skPath(ds,0):ds;
    // 흐름: 실선은 위로 점이 지나가고, 점선 종류는 점선 무늬 자체가 흐름(끊어진 틈에 점이 보이지 않게)
    const flowOn=e.anim==='flow'||(D.flow&&e.anim!=='none'),dashed=/^(evt|ctrl|met|dlq|rule)$/.test(e.k||'');
    // 표 사이 관계(rel): 양 끝에 하나 · 0또는1 · 여럿 표시(까마귀발), 흐름 없음
    if(e.rel){const [r1,r2]=e.rel.split(':'),rc=esc(e.k)||'rel';return `<path class="fe ${rc}" d="${d2}" marker-start="url(#fr-${D.id||'f'}-${r1})" marker-end="url(#fr-${D.id||'f'}-${r2})"/>`}
    const fl=flowOn&&!dashed?`<path class="fflow ${esc(e.k)||'data'}" d="${d2}"/>`:'';
    // 끝 모양(end=): none 없음 · both 양쪽 화살표 · dot 끝에 점
    const mk_=(p_,k_)=>`url(#${p_}-${D.id||'f'}-${esc(k_)||'data'})`;
    const me=e.end==='none'?'':` marker-end="${mk_(e.end==='dot'?'fo':'fa',e.k)}"`,ms=e.end==='both'?` marker-start="${mk_('fa',e.k)}"`:'';
    const p=`<path class="fe ${esc(e.k)||'data'}${flowOn&&dashed?' fmarch':''}" d="${d2}"${ms}${me}/>`;
    return p+fl}).join('');
  // 줄 모양 상자(fig … box=row): 아이콘 왼쪽, 이름 · 설명은 오른쪽에 왼쪽 맞춤. 크기(bw · bh · iw · ih)는 배치가 정함
  const rowNode=n=>{const W=n.bw,H=n.bh,iw=n.iw,ih=n.ih,x0=n.x-W/2,y0=n.y-H/2,ix=x0,iy=n.y-ih/2,tx0=x0+iw+10,f=v=>v.toFixed(1);
    const hit=`<rect class="fhit" x="${f(x0-6)}" y="${f(y0-6)}" width="${f(W+12)}" height="${f(H+12)}" rx="8"/>`;
    const ring=/plan|skel/.test(n.st||'')?`<rect class="fring" x="${f(x0-6)}" y="${f(y0-6)}" width="${f(W+12)}" height="${f(H+12)}" rx="9"/>`:'';
    const ic=n.lg&&typeof LOGO!=='undefined'&&(n.lg in LOGO)?`<image${(typeof LOGO_DARK!=='undefined'&&LOGO_DARK.includes(n.lg))?' class="lgd"':''} href="${logoURL(n.lg)}" x="${f(ix)}" y="${f(iy)}" width="${iw}" height="${ih}"/>`:icoSVG(n.ic||'server',ix,iy,iw,D.icons);
    const tg=n.tag||(/skel/.test(n.st||'')?T_('tag.skel'):''),tw=tg?Math.max(38,txW(tg,12.5)+14):0;
    const tag=tg?`<g class="fsk"><rect x="${f(n.x+W/2-tw)}" y="${f(y0-23)}" width="${f(tw)}" height="20" rx="1.5"/><text x="${f(n.x+W/2-tw/2)}" y="${f(y0-12.5)}">${esc(tg)}</text></g>`:'';
    const no=n.no?`<g class="fno"><circle cx="${f(x0-2)}" cy="${f(y0-4)}" r="11"/><text x="${f(x0-2)}" y="${f(y0-3.2)}">${esc(n.no)}</text></g>`:'';
    const lines=1+(n.sub?1:0)+(n.own?1:0);let y=n.y-(lines-1)*9.5+5.5;
    const tx=[`<text class="fn" style="text-anchor:start;font-size:16px" x="${f(tx0)}" y="${f(y)}">${esc(n.name)}</text>`];
    if(n.sub){y+=19;tx.push(`<text class="fs" style="text-anchor:start;font-size:13.5px" x="${f(tx0)}" y="${f(y)}">${esc(n.sub)}</text>`)}
    if(n.own){y+=17;tx.push(`<text class="fo" style="text-anchor:start;font-size:12.5px" x="${f(tx0)}" y="${f(y)}">${esc(n.own)}</text>`)}
    // 상세가 있는 상자: 아이콘 오른쪽 아래 파란 동그라미 +(누르면 펼침). 마우스를 올리면 안내
    const dr=n.vw?`<g class="fdr"><circle cx="${f(ix+iw-1)}" cy="${f(iy+ih-1)}" r="7.5"/><path d="M${f(ix+iw-4.5)} ${f(iy+ih-1)}h7M${f(ix+iw-1)} ${f(iy+ih-4.5)}v7"/></g>`:'';
    const aria=`role="button" aria-label="${esc([n.name,n.sub,n.alt,T_('a11y.open')].filter(Boolean).join(', '))}"`;
    const act=n.vw?` data-view="${esc(n.vw)}" tabindex="0" ${aria}`:'';
    return `<g class="inode row ${esc(n.st)}" data-id="${esc(n.id)}"${act}>${n.vw?`<title>${esc(T_('view.open'))}</title>`:''}${hit}${ring}${ic}${tag}${no}${dr}${tx.join('')}</g>`};
  // 표(table): 머리(테이블 이름 · 뜻)와 컬럼 줄(키 · 이름 · 타입 · 메모). 자리는 배치가 정함(tw: 칸 시작, rowY: 줄 가운데)
  const tableNode=n=>{const W=n.bw,H=n.bh,x0=n.x-W/2,y0=n.y-H/2,hd=34,px=x0+12,f=v=>v.toFixed(1),dash=/plan|skel/.test(n.st||'');
    const t=(c,x,y,s,a)=>`<text class="${c}" x="${f(x)}" y="${f(y)}"${a||''}>${esc(s)}</text>`;
    const box=`M${f(x0)} ${f(y0)}H${f(x0+W)}V${f(y0+H)}H${f(x0)}Z`,ln=n.cols.length?`M${f(x0)} ${f(y0+hd)}H${f(x0+W)}`:'';
    const frame=SK?`<path class="ftb bare" d="${box}"/><path class="ftl" d="${skBox(box,0)}${ln?skPath(ln,1):''}"/>`:`<path class="ftb${dash?' dash':''}" d="${box}"/>${ln?`<path class="ftl" d="${ln}"/>`:''}`;
    const head=`<text x="${f(px)}" y="${f(y0+22.5)}"><tspan class="ftn">${esc(n.tn||n.id)}</tspan>${n.name!==(n.tn||n.id)?`<tspan class="ftt" dx="14">${esc(n.name)}</tspan>`:''}</text>`;
    const rows=n.cols.map((c,i)=>{const y=n.y+n.rowY[i]+5;return (c.key?t('ftk',px,y-.5,c.key):'')+t('ftc',px+n.tw[0],y,c.name)+(c.type?t('ftt',px+n.tw[1],y,c.type):'')+(c.note?t('ftt',px+n.tw[2],y,c.note):'')}).join('');
    const tg=n.tag||(/skel/.test(n.st||'')?T_('tag.skel'):''),tw=tg?Math.max(38,txW(tg,12.5)+14):0;
    const tag=tg?`<g class="fsk"><rect x="${f(x0+W-tw)}" y="${f(y0-23)}" width="${f(tw)}" height="20" rx="1.5"/><text x="${f(x0+W-tw/2)}" y="${f(y0-12.5)}">${esc(tg)}</text></g>`:'';
    const cx=x0+W-17,cy=y0+17,dr=n.vw?`<g class="fdr"><circle cx="${f(cx)}" cy="${f(cy)}" r="8"/><path d="M${f(cx-3.5)} ${f(cy)}h7M${f(cx)} ${f(cy-3.5)}v7"/></g>`:'';
    const act=n.vw?` data-view="${esc(n.vw)}" tabindex="0" role="button" aria-label="${esc([n.name,n.alt,T_('a11y.open')].filter(Boolean).join(', '))}"`:'';
    return `<g class="inode table ${esc(n.st)}" data-id="${esc(n.id)}"${act}>${n.vw?`<title>${esc(T_('view.open'))}</title>`:''}${frame}<rect class="fhit" x="${f(x0)}" y="${f(y0)}" width="${W}" height="${H}"/>${head}${rows}${tag}${dr}</g>`};
  const nd=Object.values(NS).map(n=>{if(n.cols)return tableNode(n);if(D.box==='row'&&n.bw)return rowNode(n);const I=n.I,ix=n.x-I.w/2,iy=n.y-I.h/2;
    // 카드(box=card): 아이콘을 둥근 네모 틀에. 만드는 중(plan · skel)이면 틀이 점선
    const dashed=/plan|skel/.test(n.st||''),card=D.box==='card';
    const ring=card?`<rect class="ftile${dashed?' dash':''}" x="${(ix-10).toFixed(1)}" y="${(iy-10).toFixed(1)}" width="${(I.w+20).toFixed(1)}" height="${(I.h+20).toFixed(1)}" rx="12"/>`:dashed?`<rect class="fring" x="${(ix-8).toFixed(1)}" y="${(iy-8).toFixed(1)}" width="${(I.w+16).toFixed(1)}" height="${(I.h+16).toFixed(1)}" rx="10"/>`:'';
    const hit=`<rect class="fhit" x="${(Math.min(ix,n.x-Math.max(txW(n.name,17.5),txW(n.sub,15))/2)-8).toFixed(1)}" y="${(iy-10).toFixed(1)}" width="${(Math.max(I.w,txW(n.name,17.5),txW(n.sub,15))+16).toFixed(1)}" height="${(n.bot-iy+10).toFixed(1)}" rx="8"/>`;
    const ic=I.lg?`<image${(typeof LOGO_DARK!=='undefined'&&LOGO_DARK.includes(I.lg))?' class="lgd"':''} href="${logoURL(I.lg)}" x="${ix.toFixed(1)}" y="${iy.toFixed(1)}" width="${I.w}" height="${I.h}"/>`:icoSVG(n.ic||'server',ix,iy,I.w,D.icons);
    const tg=n.tag||(/skel/.test(n.st||'')?T_('tag.skel'):''),tw=tg?Math.max(38,txW(tg,12.5)+14):0,tx0=n.tl?ix-tw+10:ix+I.w-10;
    const tag=tg?`<g class="fsk"><rect x="${tx0.toFixed(1)}" y="${(iy-21).toFixed(1)}" width="${tw.toFixed(1)}" height="20" rx="1.5"/><text x="${(tx0+tw/2).toFixed(1)}" y="${(iy-10.5).toFixed(1)}">${esc(tg)}</text></g>`:'';
    // 번호 배지: 숫자 글자 가운데를 원 가운데에(central 기준, 숫자는 글자칸 가운데보다 0.9px 위라 그만큼 내림)
    const no=n.no?`<g class="fno"><circle cx="${(ix-5).toFixed(1)}" cy="${(iy-5).toFixed(1)}" r="14"/><text x="${(ix-5).toFixed(1)}" y="${(iy-4.1).toFixed(1)}">${esc(n.no)}</text></g>`:'';
    let y=n.y+I.h/2+28;const tx=[`<text class="fn" x="${n.x}" y="${y}">${esc(n.name)}</text>`];
    if(n.sub){y+=20;tx.push(`<text class="fs" x="${n.x}" y="${y}">${esc(n.sub)}</text>`)}
    if(n.ex){y+=19;tx.push(`<text class="fx" x="${n.x}" y="${y}">${esc(n.ex)}</text>`)}
    if(n.own){y+=19;tx.push(`<text class="fo" x="${n.x}" y="${y}">${esc(n.own)}</text>`)}
    // view=그림 id: 누르면 그 그림을 펼침(드릴다운). 아이콘 오른쪽 아래 파란 + 표시.
    // 상세가 있는 상자: 아이콘 오른쪽 아래 파란 동그라미 +(누르면 펼침). 마우스를 올리면 안내
    const dr=n.vw?`<g class="fdr"><circle cx="${(ix+I.w).toFixed(1)}" cy="${(iy+I.h).toFixed(1)}" r="9"/><path d="M${(ix+I.w-4).toFixed(1)} ${(iy+I.h).toFixed(1)}h8M${(ix+I.w).toFixed(1)} ${(iy+I.h-4).toFixed(1)}v8"/></g>`:'';
    // 누를 수 있는 상자는 단추로 읽힘(이름 · 설명 · alt=). 그림 전체 설명은 <desc>
    const aria=`role="button" aria-label="${esc([n.name,n.sub,n.alt,T_('a11y.open')].filter(Boolean).join(', '))}"`;
    const act=n.vw?` data-view="${esc(n.vw)}" tabindex="0" ${aria}`:'';
    return `<g class="inode ${esc(n.st)}" data-id="${esc(n.id)}"${act}>${n.vw?`<title>${esc(T_('view.open'))}</title>`:''}${hit}${ring}${ic}${tag}${no}${dr}${tx.join('')}</g>`}).join('');
  const ks=['data','ctrl','sync','dlq','met','evt','rule'];
  const ends=new Set((D.edges||[]).map(e=>e.end));
  const mk=ks.map(k=>`<marker id="fa-${D.id||'f'}-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M1 1.5L9 5L1 8.5" class="fm ${k}"/></marker>`+(ends.has('dot')?`<marker id="fo-${D.id||'f'}-${k}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse"><circle cx="5" cy="5" r="1.8" stroke-width="3.6" class="fm ${k}"/></marker>`:'')).join('');
  // 관계 끝 표시: one ||, opt o|, many 까마귀발, many0 o+까마귀발. 표 테두리에 닿는 쪽이 x=20
  const RM={one:'<path d="M10 2V12M14 2V12"/>',opt:'<path d="M14 2V12"/><circle cx="7" cy="7" r="3.4"/>',many:'<path d="M8 7L20 1.5M8 7L20 12.5"/>',many0:'<path d="M9 7L20 1.5M9 7L20 12.5"/><circle cx="5.4" cy="7" r="3.4"/>'};
  const rels=new Set((D.edges||[]).flatMap(e=>e.rel?e.rel.split(':'):[]));
  const rmk=[...rels].map(k=>`<marker id="fr-${D.id||'f'}-${k}" viewBox="0 0 20 14" refX="20" refY="7" markerWidth="20" markerHeight="14" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><g class="fr">${RM[k]}</g></marker>`).join('');
  const ttl=esc(D.title||T_('fig.default')),act=D.nodes.some(n=>n.vw),did='fd-'+(D.id||'f');
  // 누를 상자가 있으면 role=group(안의 단추가 읽히게), 없으면 한 장의 그림(role=img)
  // 모양(style=): 배치는 그대로, 색 · 선 · 모양만. blueprint는 제 바탕(파란 종이 + 모눈)을 깔음
  const look=D.style&&D.style!=='clean'?` s-${D.style}`:'';
  const bp=D.style==='blueprint'?`<pattern id="fgrid-${D.id||'f'}" width="24" height="24" patternUnits="userSpaceOnUse"><path class="fgrid" d="M24 0H0V24"/></pattern>`:'';
  const bg=D.style==='blueprint'?`<rect class="fbg" x="0" y="0" width="${D.w}" height="${D.h}"/><rect x="0" y="0" width="${D.w}" height="${D.h}" fill="url(#fgrid-${D.id||'f'})"/>`:'';
  const svg=`<svg class="ifig${look}" viewBox="0 0 ${D.w} ${D.h}" role="${act?'group':'img'}" aria-label="${ttl}"${D.desc?` aria-describedby="${did}"`:''}><title>${ttl}</title>${D.desc?`<desc id="${did}">${esc(D.desc)}</desc>`:''}<defs>${mk}${rmk}${bp}</defs>${bg}${z}${ed}${nd}${lb.join('')}${bd.join('')}</svg>`;
  const L=D.legend||{};const LN=k=>T_('line.'+k);
  const lg=[].concat((L.lines||[]).map(([k,t])=>`<span><i class="fl ${esc(k)}"></i>${esc(t||LN(k))}</span>`),(L.st||[]).map(([s,t])=>`<span><i class="fst ${esc(s)}"></i>${esc(t)}</span>`));
  if(!lg.length||D.lgAt==='none')return svg;
  // legend=: 오른쪽 · 왼쪽은 세로 한 줄(좁은 화면에서는 아래 · 위로 떨어짐), 위 · 아래는 가로로 늘어놓음
  const p=`<p class="flg${D.lgAt==='top'?' top':''}">${lg.join('')}</p>`;
  return D.lgAt==='right'?`<div class="fwrap lr">${svg}${p}</div>`:D.lgAt==='left'?`<div class="fwrap lr">${p}${svg}</div>`:D.lgAt==='top'?p+svg:svg+p}
