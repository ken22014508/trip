/* 主題：白宇宙（white-universe）。一張厚白紙，紙上一個黑洞；從容的時候紙是完整的，其他時候是碎的。
   這一支很小，每個人都會載，只負責登記。真正的東西都在 themes/white-universe/ 裡，選了這個主題才載入：
   look.css、app.css（樣子）、dress.js（app 的哪個東西是哪塊紙）、room.js 和其他 18 支（畫紙）。
   樣子的規格在工坊的 themes/white-universe/SPEC.md。 */
(function(){
'use strict';
var ID='white-universe',LAST='wu-last',me=document.currentScript,BASE=(me?me.src.replace(/[^\/]*$/,''):'themes/')+ID+'/',R=document.documentElement;
var css=[],mod=null,want=false,ctx=null,loading=null,bad=false;
function ls(v){try{if(v===undefined)return localStorage.getItem(LAST);if(v)localStorage.setItem(LAST,'1');else localStorage.removeItem(LAST)}catch(e){}}
/* 樣式還沒到的那一下先不露出來，免得閃一下沒排版的樣子 */
var hold=document.createElement('style');hold.textContent='html.wu-wait,html.wu-wait body{background:#efece5!important}html.wu-wait :is(#app,#tabs,#sheet,#fx,#drops){visibility:hidden!important}';
function sheets(){return Promise.all(css.length?[]:['look.css','app.css'].map(function(n){return new Promise(function(ok,no){var l=document.createElement('link');l.rel='stylesheet';l.href=BASE+n;l.onload=ok;l.onerror=function(){no(new Error('載不到 '+n))};css.push(l);document.head.appendChild(l)})}))}
function load(){if(loading)return loading;document.head.appendChild(hold);
  ['dress','room','read'].forEach(function(n){var l=document.createElement('link');l.rel='modulepreload';l.href=BASE+n+'.js';document.head.appendChild(l)});
  loading=Promise.all([import(BASE+'dress.js'),sheets()]).then(function(a){mod=a[0]});
  loading.catch(function(e){bad=true;if(window.console)console.warn('白宇宙：'+e.message)});return loading}
function show(v){css.forEach(function(l){l.media=v?'all':'not all'})}
function after(c){ctx=c;if(!want){want=true;ls(1);show(true)}if(bad)return;
  if(mod){mod.after(c);return}
  R.classList.add('wu-wait');load().then(function(){if(want)mod.after(ctx)},function(){show(false)}).then(function(){R.classList.remove('wu-wait')})}
/* 團員頁（別人傳來的連結）app 不會叫主題，自己看：主題是白宇宙、頁面是團員頁，就一樣換上 */
var B=document.body;
new MutationObserver(function(){if(want||bad||B.dataset.tab!=='guest'||!B.classList.contains('th-'+ID))return;want=true;show(true);
  if(mod){mod.guest();return}
  R.classList.add('wu-wait');load().then(function(){if(want)mod.guest()},function(){show(false)}).then(function(){R.classList.remove('wu-wait')})
}).observe(B,{attributes:true,attributeFilter:['class','data-tab']});
/* 上次就是白宇宙：不用等 app 準備好，先開始載，跟其他檔案一起到 */
if(ls()==='1')load();
(window.TripThemes=window.TripThemes||[]).push({
  id:ID,name:'白宇宙',desc:'一張厚白紙和一個黑洞，趕的時候紙會裂開',wx:true,own:true,
  after:after,
  swap:function(c,fx,old){if(old&&old.parentNode)old.remove();if(mod&&!bad)mod.leap();Promise.resolve().then(fx.done);return function(){}},
  off:function(){want=false;ls(0);R.classList.remove('wu-wait');if(mod)mod.off();show(false)}
});
})();
