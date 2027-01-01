/* 離線備援：有網路時永遠拿最新的，沒網路時用上次存的。改版時把 v 加一。 */
const C='trip-v81';
const SHELL=['./','index.html','styles.css','app.js','boot.js','sky.js','vendor/suncalc.js','planner.js','manifest.webmanifest','trips/index.sealed.json','trip.sealed.json','trip.js','fonts/num-500.woff2','fonts/num-600.woff2','icons/icon-192.png',
  /* 外掛主題「液態玻璃」：漏掉一支，離線時就沒有玻璃 */
  'themes/sky-glass.css','themes/sky-glass.js','themes/sky-glass/gl.js','themes/sky-glass/glyph.js','themes/sky-glass/look.js','themes/sky-glass/word.js','themes/sky-glass/sky.js','themes/sky-glass/pane.js','themes/sky-glass/film.js','themes/sky-glass/glass.js','themes/sky-glass/dress.js',
  /* 外掛主題「白宇宙」：漏掉一支，離線時就只有簡單版 */
  'themes/white-universe.js','themes/white-universe/app.css','themes/white-universe/brush.js','themes/white-universe/cloth.js','themes/white-universe/dress.js','themes/white-universe/fibres.js','themes/white-universe/fold.js','themes/white-universe/glyph.js','themes/white-universe/hole.js','themes/white-universe/ink.js','themes/white-universe/kit.js','themes/white-universe/look.css','themes/white-universe/paper.js','themes/white-universe/print.js','themes/white-universe/pull.js','themes/white-universe/read.js','themes/white-universe/room.js','themes/white-universe/shards.js','themes/white-universe/slabs.js','themes/white-universe/strands.js','themes/white-universe/trip.js','themes/white-universe/universe.js','themes/white-universe/world.js'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>Promise.all(SHELL.map(u=>c.add(u).catch(()=>{})))))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
  e.respondWith(fetch(r,{cache:'no-cache'}).then(res=>{const cp=res.clone();caches.open(C).then(c=>c.put(r,cp)).catch(()=>{});return res}).catch(()=>caches.match(r,{ignoreSearch:true}).then(m=>m||caches.match('index.html'))));
});
