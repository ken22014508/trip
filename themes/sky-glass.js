/* 主題：液態玻璃（sky-glass）。隔著一片玻璃看真的天空。
   這一支只決定「app 的哪個元件是哪種玻璃」和「現在的天氣、時間是哪一片天空」；玻璃怎麼畫在 themes/sky-glass/ 裡，選了這個主題才會載入。
   app 的元件都留著，只加屬性（data-g、data-ink…）和少數自己的小元件（class 都是 sg- 開頭）。樣子的規格在工坊的 themes/sky-glass/SPEC.md。 */
(function(){
'use strict';
var ID='sky-glass',CORE=['gl','glyph','look','word','sky','pane','film','glass','dress'],me=document.currentScript,BASE=(me?me.src.replace(/[^\/]*$/,''):'themes/')+ID+'/';
var room=null,box=null,want=false,loading=null,mo=null,ctx=null,fails=false,B=document.body;
var $=function(s,r){return (r||document).querySelector(s)},$$=function(s,r){return [].slice.call((r||document).querySelectorAll(s))};
function put(e,k,v){if(e&&e.getAttribute(k)!==String(v))e.setAttribute(k,v)}
function cut(e,k){if(e&&e.hasAttribute(k))e.removeAttribute(k)}
function mk(t,c,h){var e=document.createElement(t);e.className=c;if(h!=null)e.innerHTML=h;return e}
function em(s){var n=0;for(var i=0;i<s.length;i++)n+=/[\x20-\x7e]/.test(s[i])?.56:1;return n}

/* ---------- 天空：app 的天氣和時間 → 三片天空的哪一片、太陽多高 ---------- */
/* 雨、雷雨＝雨夜那一片；雪、霧＝結霜的清晨；其他看太陽：日出前後是清晨，白天跟著太陽高度，天黑以後是星空 */
function skyOf(c){
  var at=c.at,wi=c.vm&&c.vm.m&&c.vm.m.wi;if(wi)at=new Date(+at+(wi.t-c.now)*60000); /* 拖路線條試算：時間快轉，太陽跟著走 */
  var ll=c.ll||[34,134],p=window.SunCalc?SunCalc.getPosition(at,ll[0],ll[1]):{altitude:.8,azimuth:0},alt=p.altitude*180/Math.PI,am=p.azimuth<0,w=c.wx,code=w?+w.code||0:0;
  if(w&&(w.pr>=.2||code>=51&&code<=67||code>=80&&code<=82||code>=95)&&!(code>=71&&code<=77))return [1,[-.25,.226]];
  var y=alt>0?.80*Math.min(1,alt/42):Math.max(-.055,alt/100),dawn=function(v){return [2,[.10+.05*Math.max(0,Math.min(1,(v+.02)/.44)),v]]};
  if(code>=71&&code<=77||code===85||code===86)return dawn(alt<0?-.02:Math.min(.12,y*.3));
  if(code===45||code===48)return dawn(alt<0?-.02:Math.min(.42,y));
  if(am&&alt>-14&&alt<9)return dawn(alt<0?Math.max(-.10,alt/140):Math.min(.42,.42*alt/9));
  return [0,[-.10+.30*Math.max(0,Math.min(1,(y+.055)/.855)),y]]}
var skyNow=[0,[.20,.80]];
function setSky(c){skyNow=skyOf(c);var w=skyNow[0];for(var i=0;i<3;i++)B.classList.toggle('sgw'+i,i===w);B.classList.toggle('sgn',w===0&&skyNow[1][1]<.06);if(room)room.sky(w,skyNow[1])}

/* ---------- 每個元件是哪種玻璃 ---------- */
/* 前面的先比對，中了就不再往下。null＝這個不要玻璃 */
var KIND=[
  ['.wxb,.pv,.pvw,.askbar,.strip,.panel,.tile,.tonight,.ticket,.geoask,.calc,.ref.back','plate'],
  ['#sheet .menu,#sheet .stepper',null],['.menu','plate'],
  ['.leave,.pb,.gb.pri,.chip.on,.days .on','slab'],
  ['.opt,.gb,.gb2,.mini,.chip,.ib,.rb,.back,.tel,.days button,.lk','pill'],
  ['input[type=text],input[type=number],input[type=time],input[type=password],textarea,select','slot'],
  ['.gapp,.sg-page>.sub,.sg-page>p.sub','plate']];
var LINES='.menu button,.rowb,.item,.todo,.mrow,.mi,.rtl,.lmp .stop,.linemap .stop';
function deco(root){
  $$('svg',root).forEach(function(s){if(s.getAttribute('viewBox')!=='0 0 24 24')put(s,'data-raw','')});
  KIND.slice().reverse().forEach(function(k){$$(k[0],root).forEach(function(e){if(e.closest('[data-raw]')&&!/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName))return;e._sg=k[1]})});
  $$(KIND.map(function(k){return k[0]}).join(','),root).forEach(function(e){var g=e._sg;if(g==='slab'||g==='pill')if(e.disabled)g='slot';if(g)put(e,'data-g',g);else if(e._sg===null)cut(e,'data-g')});
  /* 輸入框裡面打的字還是手機原本的字，只有框是玻璃 */
  $$('input,textarea,select',root).forEach(function(e){if(!e.closest('.pv'))put(e,'data-raw','')});
  $$(LINES,root).forEach(function(e){if(e.previousElementSibling&&!$(':scope>.sg-hr',e)&&(e.previousElementSibling.matches(LINES)||e.matches('.rowb,.mi,.mrow'))){var h=mk('i','sg-hr');put(h,'data-g','line');e.appendChild(h)}});
  /* 開關、勾勾、示範時間的拉桿：線和珠子 */
  $$('.todo',root).forEach(function(t){var i=$('input',t),b=$('.sg-ck',t);if(!b){b=mk('i','sg-ck');put(b,'data-g','pill');i.after(b);i.addEventListener('change',function(){tick(t,i,b)})}tick(t,i,b)});
  $$('.pv input[type=range]',root).forEach(function(r){var p=r.parentNode,l=$('.sg-pv',p);if(!l){l=mk('i','sg-pv','<i data-bead=""></i>');put(l,'data-wire','');put(l,'aria-hidden','true');r.after(l);r.addEventListener('input',function(){slide(r,l)})}slide(r,l)});
  $$('.lt',root).forEach(function(e){put(e,'data-ink','late')});
  $$('.stop',root).forEach(stop);
  $$('.lmp,.linemap',root).forEach(function(p){if(p.classList.contains('linemap')&&p.closest('.lmp'))return;put(p,'data-g','plate');if(!$(':scope>.sg-rail',p)){var w=mk('i','sg-rail');put(w,'data-wire','.lmp,.linemap');put(w,'aria-hidden','true');p.appendChild(w)}});
  /* 路線圖：每一站是線上的一顆珠子；要準時的紅、搭車的藍 */
  $$('.rmap',root).forEach(function(p){var n=$$('.r.n',p);if(!n.length)return;n.forEach(function(r){var i=$('.k i',r);if(i)put(i,'data-bead',r.classList.contains('at')?'':r.classList.contains('sm')?YEL:BLU)});
    if(!$(':scope>.sg-rail',p)){var w=mk('i','sg-rail');put(w,'data-wire','.rmap');put(w,'aria-hidden','true');w.style.top=n[0].offsetTop+11+'px';w.style.bottom=Math.max(0,p.offsetHeight-n[n.length-1].offsetTop-11)+'px';p.appendChild(w)}});
  /* 「外觀」現在用的是哪一個 */
  $$('.th.on',root).forEach(function(b){if(!$('.sg-now',b)){var m=mk('i','sg-now','<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12.5l4.500 4.500L19 7.500"/></svg>');put(m,'aria-hidden','true');b.appendChild(m)}});
}
function tick(t,i,b){var h=i.checked?'✓':'';if(b.textContent!==h)b.textContent=h}
function slide(r,l){var v=((r.value-r.min)/(r.max-r.min)*100).toFixed(2)+'%',b=l.firstChild;if(b.style.left!==v)b.style.left=v}
/* 行程的一列：珠子的顏色是哪一類的站，現在那一顆是透明的大珠子，去不了的掉在線下面、名字刮掉 */
var RED='1,.30,.20',YEL='1,.66,.14',BLU='.10,.42,1';
function stop(s){var c=s.classList,d=$('.dot',s),b=$('.body b',s),t=$('.tg',s),skip=c.contains('skip');
  if(d){put(d,'data-bead',c.contains('next')||skip?'':c.contains('core')?RED:c.contains('optl')?YEL:BLU);if(skip)put(d,'data-off','')}
  if(b&&skip&&!$('s',b))b.innerHTML='<s>'+b.innerHTML+'</s>';
  if(t)put(t,'data-g',t.classList.contains('w')?'frame':t.classList.contains('s')?'pill':'slot')}

/* ---------- 「現在」頁 ---------- */
function warn(e,kind,word,ink){if(!e)return;e.classList.add('sg-warn');put(e,'data-g',kind);if(word){var b=mk('b','sg-w',word);if(ink)put(b,'data-ink',ink);e.insertBefore(b,e.firstChild)}
  var d=mk('span','sg-t');while(e.childNodes.length>(word?1:0))d.appendChild(e.childNodes[word?1:0]);e.appendChild(d)}
function nowPage(p,c){var st=$('.stage',p),vm=c.vm;if(!st)return;var v=vm&&vm.o?vm.o.st:'go',m=vm&&vm.m||{};
  var dial=$('.dial',st);if(dial){var arc=$('.arc',dial);put(dial,'data-ring',arc?arc.dataset.f:1);put(dial,'data-tone',v);put($('svg',dial),'data-raw','');var rem=$('.rem',dial),big=$('.big',dial),sr=$('.sr',dial);
    if(sr){put(sr,'data-line','');put(big.querySelector('.roll'),'data-raw','')}else{var tx=$('.txt',big);if(tx)tx.style.setProperty('--n',Math.max(3,em(tx.textContent)).toFixed(2))}
    /* 拖路線條試算：結果變成圓環裡的小牌子，跟三種警告同一套形狀 */
    if(m.wi&&v!=='go'){var lost=!m.wi.bad&&m.wi.newLost&&m.wi.newLost.length;put(rem,'data-g',m.wi.bad?'crack':lost?'frame':'tank');put(rem,'data-seed',8);if(!lost)put(rem,'data-ink',m.wi.bad?'late':'tight');else put(rem,'data-ink','')}else put(rem,'data-ink',v);
    if(rem.dataset.ink==='')cut(rem,'data-ink')}
  var al=$('.alert',st);if(al){var lab=$('.lab',al);al.classList.add('sg-warn');put(al,'data-g',m.kind==='conf'?'crack':'plate');if(m.kind==='conf'){put(al,'data-seed',5);put(lab,'data-ink','late');lab.className='lab sg-w';var d=mk('div','sg-t');while(lab.nextSibling)d.appendChild(lab.nextSibling);al.appendChild(d)}else al.classList.add('sg-gap')}
  /* 圓環下面那幾行：怎麼去、在哪裡搭，收成一塊板子；很緊的時候這塊板子只剩一層黃水 */
  if(dial&&!m.wi){var info=[],n=dial.nextElementSibling;while(n&&n.matches('.ref:not(.lost):not(.back),.bind')){info.push(n);n=n.nextElementSibling}
    if(info.length){var card=mk('div','sg-info'),t=mk('div','sg-t');dial.after(card);info.forEach(function(x){t.appendChild(x)});
      if(v==='tight'){card.classList.add('sg-warn');put(card,'data-g','tank');put(card,'data-level',info.length>1?'.2':'.27');var w=mk('b','sg-w','很緊');put(w,'data-ink','tight');card.appendChild(w)}else put(card,'data-g','plate');card.appendChild(t)}}
  $$('.ref.lost',st).forEach(function(e){var s=e.textContent,i=s.indexOf('：'),h=s.slice(0,i),r=s.slice(i+1),sv=$('svg',e);if(sv)sv.remove();e.textContent='';
    if(/去不了/.test(h)){e.textContent='';r.split('、').forEach(function(x){var q=mk('span','sg-n');q.appendChild(document.createElement('s')).textContent=x;e.appendChild(q)});warn(e,'frame','去不了')}else{e.textContent=r;warn(e,'tank',h,'tight');put(e,'data-level','.27')}});
  strip($('.strip',st));
  var h=$('.hd b',p)}
/* 路線條：app 的 SVG 還在（拖動靠它），看不見；照同樣的位置擺線、珠子和字。字放不下的時候換到線的另一邊，再不行就往旁邊挪 */
var RAIL=52,meas=null;function wide(s,z){meas=meas||document.createElement('canvas').getContext('2d');meas.font='500 '+z+'px "PingFang TC","Hiragino Sans","Noto Sans TC","Microsoft JhengHei",sans-serif';return meas.measureText(s).width+2}
function strip(s){if(!s)return;var lw=$('.lw',s),sv=$('.lline',s),mb=$('.me',s),ml=$('.me-l',s);if(!sv)return;put(sv,'data-raw','');
  var W=lw.clientWidth||340,X=function(v){return +v/360*W},o=mk('div','sg-line');put(o,'aria-hidden','true');var w=mk('i','sg-wire');put(w,'data-wire','.lw');o.appendChild(w);
  if(mb){put(mb,'data-bead','');$$('i',mb).forEach(function(i){i.style.display='none'})}
  var used={up:[],down:[]},put1=function(txt,x,z,row,ink){var ls=txt.filter(Boolean),wd=Math.max.apply(0,ls.map(function(t){return wide(t,z)})),fit=function(lane,x0){return !used[lane].some(function(r){return x0-wd/2<r[1]+5&&x0+wd/2>r[0]-5})},cl=function(v){return Math.max(wd/2,Math.min(W-wd/2,v))},c0=cl(x),best=null;
      (row==='down'?['down','up']:['up','down']).forEach(function(l){[0,14,-14,28,-28,44,-44].forEach(function(d){var q=cl(c0+d);if(fit(l,q)&&(!best||Math.abs(q-x)+(l===row?0:24)<best[2]))best=[l,q,Math.abs(q-x)+(l===row?0:24)]})});
      if(!best)return false;used[best[0]].push([best[1]-wd/2,best[1]+wd/2]);var t=mk('span','sg-lb '+best[0]);ls.forEach(function(l){t.appendChild(mk('span','')).textContent=l});t.style.left=(best[1]-wd/2).toFixed(1)+'px';t.style.width=Math.ceil(wd)+'px';if(ink)put(t,'data-ink',ink);o.appendChild(t);return true};
  if(ml){ml.classList.add('sg-on-svg');var bad=ml.classList.contains('bad'),wn=ml.classList.contains('warn');put1([ml.textContent],parseFloat(ml.style.left)/100*W,14,'down',bad?'late':wn?'tight':'')}
  var gs=$$('.slim',sv).map(function(g){return {x:X($('line',g).getAttribute('x1')),t:$('text',g).textContent,soft:g.classList.contains('soft')}});
  gs.forEach(function(g){var k=mk('i','sg-tk');put(k,'data-g','pill');k.style.left=g.x.toFixed(1)+'px';o.appendChild(k);put1([g.t],g.x,14,'down')});
  var cs=$$('circle.sst',sv),ns=$$('.snm',sv),ts=cs.map(function(c,i){var n=ns[i];return n&&n.nextElementSibling});
  cs.forEach(function(c,i){var x=X(c.getAttribute('cx')),b=mk('i','sg-bd'),cl=c.classList;put(b,'data-bead',cl.contains('core')?RED:cl.contains('soft')?YEL:BLU);if(cl.contains('bad'))put(b,'data-off','');b.style.left=x.toFixed(1)+'px';o.appendChild(b);
    var nm=ns[i]?ns[i].textContent:'',tm=ts[i]?ts[i].textContent:'',ink=cl.contains('bad')?'late':'';put1([tm,nm],x,14,i%2?'down':'up',ink)||put1([tm],x,14,'up',ink)});
  if(!cs.length)s.classList.add('sg-solo');lw.appendChild(o)}

/* ---------- 整頁 ---------- */
function title(p){$$('.hd',p).forEach(function(h){var b=$('div>b',h);if(!b)return;b.classList.add('sg-h');var wb=$('.wxb',h),free=(p.clientWidth||362)-14-(wb?wb.offsetWidth+12:0)-$$('.back,.ib',h).length*54,z=Math.min(44,(free-b.textContent.length)/em(b.textContent)*.97);b.style.fontSize=(z<31?31:z).toFixed(1)+'px'})}
/* #app 的內容包一層，玻璃靠這一層知道捲到哪 */
function wrap(app){var p=$(':scope>.sg-page',app);if(!p&&app.firstChild){p=mk('div','sg-page');put(p,'data-layer',0);while(app.firstChild)p.appendChild(app.firstChild);app.appendChild(p)}return p}
function after(c){ctx=c;
  if(!box){box=mk('div','sg-box');put(box,'aria-hidden','true');B.insertBefore(box,B.firstChild)}
  want=true;setSky(c);var p=wrap(c.app);
  if(c.tab==='now')nowPage(p,c);deco(p);title(p);tabs();sheet();watch();start();if(room)room.refresh()}
/* 分頁列：透鏡是一塊厚玻璃，滑到選到的那一格，也可以按著拖 */
function tabs(){var t=document.getElementById('tabs'),i=$('.ind',t);if(!t)return;put(t,'data-layer',1);put(t,'data-g','plate');put(i,'data-g','slab');$$('svg',t).forEach(function(s){put(s,'data-raw','')});put($('.lz',t),'data-raw','');
  if(t._sg)return;t._sg=1;var id=null,x0=0,on=false,n=function(e){var r=t.getBoundingClientRect();return Math.max(0,Math.min(2.999,(e.clientX-r.left)/r.width*3))};
  t.addEventListener('pointerdown',function(e){if(!want)return;id=e.pointerId;x0=e.clientX;on=false});
  t.addEventListener('pointermove',function(e){if(!want||e.pointerId!==id)return;if(!on&&Math.abs(e.clientX-x0)>8){on=true;try{t.setPointerCapture(id)}catch(x){}}if(on){i.style.transition='none';i.style.transform='translateX('+(Math.max(0,Math.min(2,n(e)-.5))*100)+'%)';if(room)room.live(80)}});
  var end=function(e){if(e.pointerId!==id)return;id=null;if(!on)return;i.style.transition='';i.style.transform='';if(room)room.live(420);if(e.type==='pointerup'){var b=$$('button',t)[Math.floor(n(e))];if(b&&!b.classList.contains('on'))b.click()}};t.addEventListener('pointerup',end);t.addEventListener('pointercancel',end);
  t.addEventListener('click',function(){if(room)room.live(420)})}
/* 底部面板：板子不動，裡面那一層自己捲。給櫃檯看的那張是全白的，不做成玻璃 */
function sheet(){var s=document.getElementById('sheet');if(!s)return;if(s.classList.contains('full')){put(s,'data-raw','');return}cut(s,'data-raw');var b=$('.sb',s),n=$('.sbi',s);if(!b||!n)return;put(b,'data-layer',2);put(b,'data-g','plate');put(n,'data-layer',3);put(n,'data-inner','');deco(n)}
/* 輸入框是真的網頁元件，畫在玻璃上面：被面板蓋住的要先藏起來，不然會透出來 */
function under(p){var s=document.getElementById('sheet'),b=!s.hidden&&$('.sb',s),y=b?b.offsetTop:1e9;$$('input,textarea,select',p).forEach(function(e){var u=e.getBoundingClientRect().bottom>y;if(e.classList.contains('sg-under')!==u)e.classList.toggle('sg-under',u)})}
var due=0;function watch(){if(mo)return;mo=new MutationObserver(function(){if(due||!want)return;due=1;Promise.resolve().then(function(){due=0;if(!want)return;sheet();/* 團員頁不會叫 after，在這裡補 */var a=document.getElementById('app'),nw=!$(':scope>.sg-page',a),p=wrap(a);if(p){deco(p);if(nw)title(p);under(p)}mo.takeRecords()})});
  [document.getElementById('sheet'),document.getElementById('app')].forEach(function(e){mo.observe(e,{subtree:true,childList:true,attributes:true,attributeFilter:['class','disabled','hidden']})})}
function load(){return loading||(loading=CORE.reduce(function(p,n){return p.then(function(){return new Promise(function(ok,no){var s=document.createElement('script');s.src=BASE+n+'.js';s.onload=ok;s.onerror=function(){no(new Error('載不到 '+n))};document.head.appendChild(s)})})},Promise.resolve()).catch(function(e){loading=null;throw e}))}
function start(){if(room){if(!room.is&&!fails)fails=!room.on();return}if(fails)return;
  load().then(function(){if(!want||room||!window.SG)return;room=SG.dress(B,{box:box,w:skyNow[0],sun:skyNow[1],want:function(){return want},covered:function(){var s=document.getElementById('sheet');return !s.hidden&&s.classList.contains('full')},changed:function(ok){if(!ok)fails=true}});fails=!room.on();if(!fails)room.warm(warm())},function(e){if(window.console)console.warn('液態玻璃：',e.message)})}
/* 先把行程裡的字做好：地名、數字、常用的說明 */
function warm(){var s='0123456789:';try{DAYS.forEach(function(d){s+=d.name;d.items.forEach(function(i){s+=i.name+(i.cons||'')});for(var k in d.places)s+=d.places[k]})}catch(e){}
  var L=[],seen={};[[21,s],[14,s],[17,s+'現在行程更多備案筆記要準時去不了'],[15,s+'還有分搭往在的路線圖注意事項計畫有變走過去約參考']].forEach(function(r){Array.from(r[1]).forEach(function(c){var k=c+r[0];if(c.trim()&&!seen[k]){seen[k]=1;L.push([c,r[0]])}})});return L.reverse()}

(window.TripThemes=window.TripThemes||[]).push({
  id:ID,name:'液態玻璃',desc:'隔著厚玻璃看真的天空，下雨起霧、清晨結霜，換頁是水沖下來',wx:true,
  after:after,
  /* 「走了」：水從上面沖下來，把舊的字捲走，留下新的字。玻璃記得舊的那一頁，所以 app 的複本不用 */
  swap:function(c,fx,old){if(old&&old.parentNode)old.remove();if(!room||!room.turn(function(){fx.done()})){fx.done();return function(){}}return function(){if(room.turning)room.stop()}},
  off:function(){want=false;if(mo){mo.disconnect();mo=null}if(room&&room.is)room.off();if(box){box.remove();box=null;room=null}
    B.classList.remove('sgw0','sgw1','sgw2','sgn','sg-on','sg-pre');
    ['tabs','sheet'].forEach(function(i){var t=document.getElementById(i);$$('[data-g],[data-layer],[data-raw],[data-ink],[data-bead]',t).concat(t).forEach(function(e){['data-g','data-layer','data-raw','data-inner','data-ink','data-bead'].forEach(function(k){cut(e,k)})});$$('.sg-hr,.sg-ck,.sg-rail,.sg-now',t).forEach(function(e){e.remove()})})}
});
/* 檢查用：主控台打 skyGlass.room() */
window.skyGlass={room:function(){return room},sky:function(){return skyNow},skyOf:skyOf};
})();
