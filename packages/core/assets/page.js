// 그림 페이지: 위쪽 이름으로 그림 고르기, view= 상자를 누르면 그 자리에서 펼침, 두 번 누르면(Shift+Enter) 들어감,
// Esc로 접기 · 나오기, 확대 · 끌기. 주소 #그림/그림+펼친상자+펼친상자
// 펼치기는 앞에 실린 archdeckOpen(core/src/page-engine.ts)이 맡음. 상세가 없는 페이지에는 없음
(()=>{
const $=(s,r=document)=>[...r.querySelectorAll(s)],figs=$('.fig'),byId=new Map(figs.map(f=>[f.dataset.fig,f]));
const opened=new Set($('[data-view]').map(n=>n.dataset.view)),tops=figs.filter(f=>!opened.has(f.dataset.fig)),nav=document.getElementById('figs');
const button=(text,go)=>{const b=document.createElement('button');b.textContent=text;b.onclick=go;return b};
const list=tops.length?tops:figs.slice(0,1);
if(list.length>1)list.forEach(f=>nav.append(button(f.dataset.title,()=>go([f.dataset.fig]))));
const eng=typeof archdeckOpen==='undefined'?null:archdeckOpen,calm=matchMedia('(prefers-reduced-motion:reduce)');
const all=document.getElementById('all'),plain=new Map(),opens={};
let path=[],open=[],z=1;
const pic=()=>byId.get(path[path.length-1]).querySelector('.pic');
const go=(p,o=opens[p[p.length-1]]||[])=>{location.hash=[p.map(encodeURIComponent).join('/'),...o.map(encodeURIComponent)].join('+')};
function show(){
  let ids=[],want=[];try{const [p,...o]=location.hash.slice(1).split('+');ids=p.split('/').map(decodeURIComponent).filter(x=>byId.has(x));want=o.map(decodeURIComponent)}catch{/* 깨진 주소는 첫 그림으로 */}
  if(!list.length)return;
  path=ids.length?ids:[list[0].dataset.fig];
  const id=path[path.length-1],stay=!byId.get(id).hidden&&shownOnce;
  shownOnce=true;
  figs.forEach(f=>{f.hidden=f.dataset.fig!==id});
  [...nav.children].forEach((b,i)=>{if(list[i].dataset.fig===path[0])b.setAttribute('aria-current','true');else b.removeAttribute('aria-current')});
  const h=byId.get(id).querySelector('.path');
  h.replaceChildren(...path.slice(0,-1).map((x,i)=>button(byId.get(x).dataset.title,()=>go(path.slice(0,i+1)))),byId.get(id).dataset.title);
  if(!redraw(id,want,stay))zoom(stay?z:1);
}
let shownOnce=false;
// 맞춤 크기: 칸 너비 · 창 높이에 들어가고 원래 크기의 1.25배까지(작은 그림이 너무 커지지 않게)
function fit(p,svg){
  const v=svg.viewBox.baseVal,lg=p.querySelector('.fwrap.lr .flg'),w=p.clientWidth-(lg&&p.clientWidth>760?lg.offsetWidth+20:0);
  return Math.min(w,v.width*1.25,Math.max(240,innerHeight-190)*v.width/v.height);
}
function zoom(next,cx,cy){
  const p=pic(),svg=p.querySelector('svg.ifig'),a=svg.getBoundingClientRect(),box=p.getBoundingClientRect(),x=cx===undefined?box.left+box.width/2:cx,y=cy===undefined?box.top+box.height/2:cy;
  z=Math.min(8,Math.max(1,next));
  svg.style.width=fit(p,svg)*z+'px';p.style.maxHeight=z===1?'':'calc(100vh - 140px)';p.classList.toggle('zin',z>1);p.style.setProperty('--pane',p.clientWidth+'px');
  // 포인터 아래 지점이 그대로 있게
  const b=svg.getBoundingClientRect();
  p.scrollLeft+=b.left+(x-a.left)/a.width*b.width-x;p.scrollTop+=b.top+(y-a.top)/a.height*b.height-y;
}
document.getElementById('zoom').onclick=e=>{const k=e.target.dataset.z;if(k&&path.length)zoom(k==='in'?z*1.25:k==='out'?z/1.25:1)};
let drag=null,moved=false;
const enter=n=>{const v=n&&n.dataset.view;if(v&&byId.has(v)&&!path.includes(v))go([...path,v])};
// 상자를 접으면 그 안에서 펼친 것도 같이 접음
const toggle=b=>go(path,open.includes(b)?open.filter(x=>x!==b&&!x.startsWith(b+'.')):[...open,b]);
let wait=0;
const press=n=>{if(eng&&n&&eng.has(n.dataset.view))toggle(n.dataset.id);else enter(n)};
all.onclick=()=>go(path,open.length?[]:eng.all(path[path.length-1]));
$('.pic').forEach(p=>{
  p.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();zoom(z*Math.exp(-e.deltaY*.01),e.clientX,e.clientY)},{passive:false});
  p.addEventListener('pointerdown',e=>{moved=false;if(e.pointerType==='mouse'&&e.button===0)drag={x:e.clientX,y:e.clientY,l:p.scrollLeft,t:p.scrollTop,p}});
  p.addEventListener('click',e=>{
    if(moved)return;
    const f=e.target.closest('.fold')||(!e.target.closest('.inode')&&e.target.closest('.fexp'));
    if(f){toggle(f.dataset.exp);return}
    // 두 번 누르기(들어가기)를 잠깐 기다림
    const n=e.target.closest('[data-view]');clearTimeout(wait);
    if(n&&e.detail<2)wait=setTimeout(press,eng?230:0,n);
  });
  p.addEventListener('dblclick',e=>{clearTimeout(wait);if(!moved)enter(e.target.closest('[data-view]'))});
  p.addEventListener('keydown',e=>{
    if(e.key!=='Enter'&&e.key!==' ')return;
    const f=e.target.closest('.fold'),n=e.target.closest('[data-view]');
    if(f||n)e.preventDefault();
    if(f)toggle(f.dataset.exp);else if(n)(e.shiftKey?enter:press)(n);
  });
});
addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>4)moved=true;if(moved){drag.p.scrollLeft=drag.l-dx;drag.p.scrollTop=drag.t-dy}});
addEventListener('pointerup',()=>{drag=null});
addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(open.length)toggle(open[open.length-1]);else if(path.length>1)go(path.slice(0,-1))});
addEventListener('hashchange',show);
addEventListener('resize',()=>{if(path.length)zoom(z)});
// 툴팁: 그림 안 <title> 대신 페이지가 그림. 마우스는 잠깐 머물면, 키보드는 포커스하면 나오고 누르거나 움직이면 사라짐
const tip=document.createElement('div');tip.id='tip';tip.setAttribute('role','tooltip');tip.hidden=true;document.body.append(tip);
const adopt=r=>$('svg.ifig title',r).forEach(t=>{const g=t.parentElement;if(!g.matches('svg'))g.dataset.tip=t.textContent;t.remove()});
adopt(document);
const rect=n=>{
  // Firefox는 <g>의 크기에 안쪽 아이콘 좌표까지 넣어 크게 알려 줌: 상자는 조각들의 자리를 합쳐서 잼
  const rs=[...(n.matches('.inode')?n.children:[n])].map(c=>c.getBoundingClientRect()).filter(r=>r.width||r.height),m=(f,k)=>Math[f](...rs.map(r=>r[k]));
  return {left:m('min','left'),top:m('min','top'),bottom:m('max','bottom'),width:m('max','right')-m('min','left')};
};
// 펼친 상자를 넣어 다시 배치해 그림. 있던 상자는 옮겨 가고 새 상자는 나온 자리에서 커짐
function redraw(id,want,stay){
  const p=pic();
  if(!eng){all.hidden=true;return false}
  let drawn=false;
  if(!plain.has(id))plain.set(id,p.innerHTML);
  if(want.join('+')!==(p.dataset.open||'')){
    const was=new Map($('.inode',p).map(g=>[g.dataset.id,rect(g)])),held=document.activeElement?.closest?.('.inode,.fold'),key=held&&p.contains(held)?held.dataset.id||held.dataset.exp:null;
    const d=want.length?eng.draw(id,want):{html:plain.get(id),opened:[]};
    p.innerHTML=d.html;p.dataset.open=want.join('+');open=d.opened;adopt(p);
    $('.fexp',p).forEach(fold);
    if(key)$('.inode,.fold',p).find(g=>(g.dataset.id||g.dataset.exp)===key||(g.dataset.id||'').startsWith(key+'.'))?.focus({preventScroll:true});
    // 좁은 창에서 그림이 커져도 글자가 읽히는 크기까지만 줄이고 펼친 자리를 가운데로. 펼친 자리가 칸에 다 들어가게
    // 하되 이름이 약 7~10px인 범위에서. 「맞춤」이면 전체
    drawn=true;
    const svg=p.querySelector('svg.ifig'),last=$('.fexp',p).find(x=>x.dataset.exp===open[open.length-1]);
    const read=Math.min(.56,Math.max(.42,p.clientWidth/((last?.getBBox().width||0)+50)))*svg.viewBox.baseVal.width/fit(p,svg);
    p.scrollLeft=p.scrollTop=0;zoom(open.length?Math.max(stay?z:1,read):1);
    if(z>1&&open.length){
      const a=last&&rect(last),b=p.getBoundingClientRect();
      if(a){p.scrollLeft+=a.left+a.width/2-b.left-b.width/2;p.scrollTop+=(a.top+a.bottom)/2-(b.top+b.bottom)/2}
    }
    if(stay&&!calm.matches)glide(p,was);
  }else open=want;
  opens[id]=open;
  all.hidden=!open.length&&!$('[data-view]',p).some(n=>eng.has(n.dataset.view));
  all.textContent=open.length?all.dataset.close:all.dataset.open;
  return drawn;
}
function fold(g){
  const t=g.querySelector('text');if(!t)return;
  const b=t.getBBox(),x=b.x+b.width+16,y=b.y+b.height/2,m=document.createElementNS('http://www.w3.org/2000/svg','g');
  Object.entries({class:'fold',role:'button',tabindex:0,'data-exp':g.dataset.exp,'data-tip':all.dataset.fold,'aria-label':all.dataset.fold+': '+t.textContent}).forEach(([k,v])=>m.setAttribute(k,v));
  m.innerHTML=`<circle cx="${x}" cy="${y}" r="9"/><path d="M${x-4.5} ${y}h9"/>`;g.append(m);
}
function glide(p,was){
  const svg=p.querySelector('svg.ifig'),k=svg.viewBox.baseVal.width/(svg.getBoundingClientRect().width||1),o={duration:420,easing:'cubic-bezier(.2,.7,.2,1)'};
  $('.inode',p).forEach(g=>{
    const id=g.dataset.id,old=was.get(id),a=old||[...was].find(([w])=>id.startsWith(w+'.'))?.[1];if(!a)return;
    const n=rect(g),t=`translate(${(a.left+a.width/2-n.left-n.width/2)*k}px,${((a.top+a.bottom)/2-(n.top+n.bottom)/2)*k}px)`;
    g.style.transformBox='fill-box';g.style.transformOrigin='center';
    g.animate(old?[{transform:t},{transform:'none'}]:[{transform:t+' scale(.6)',opacity:0},{transform:'none',opacity:1}],o);
  });
  $('.fe,.fz,.fl,.fflow',p).forEach(x=>x.animate([{opacity:0},{opacity:1}],o));
}
let tipOn=null,tipT;
const tipHide=()=>{clearTimeout(tipT);tipOn=null;tip.hidden=true};
const tipShow=n=>{
  // 줄이 여럿이면 「동작: 결과」 두 열
  const l=n.dataset.tip.split('\n');tip.className=l.length>1?'rows':'';
  tip.replaceChildren(...(l.length>1?l.flatMap(x=>{const k=x.indexOf(': ');return[x.slice(0,k),x.slice(k+2)]}):l).map(x=>Object.assign(document.createElement('span'),{textContent:x})));tip.hidden=false;
  const a=rect(n),w=tip.offsetWidth,h=tip.offsetHeight;
  tip.style.left=Math.max(8,Math.min(a.left+a.width/2-w/2,innerWidth-w-8))+'px';tip.style.top=(a.bottom+8+h>innerHeight-4?Math.max(4,a.top-8-h):a.bottom+8)+'px';
};
addEventListener('pointerover',e=>{const n=e.target.closest?.('[data-tip]');if(n===tipOn||e.pointerType==='touch')return;tipHide();if(n&&!e.buttons){tipOn=n;tipT=setTimeout(tipShow,350,n)}});
addEventListener('focusin',e=>{if(e.target.dataset?.tip&&e.target.matches(':focus-visible')){tipHide();tipOn=e.target;tipShow(e.target)}});
['pointerdown','focusout','keydown','scroll','wheel','hashchange','blur'].forEach(t=>addEventListener(t,tipHide,{capture:true,passive:true}));
show();
})();
