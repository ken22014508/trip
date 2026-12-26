/* 離線備援：有網路時永遠拿最新的，沒網路時用上次存的。改版時把 v 加一。 */
const C='trip-v78';
const SHELL=['./','index.html','styles.css','app.js','boot.js','sky.js','vendor/suncalc.js','planner.js','manifest.webmanifest','trips/index.sealed.json','trip.sealed.json','trip.js','fonts/num-500.woff2','fonts/num-600.woff2','icons/icon-192.png',
  /* 外掛主題「液態玻璃」：漏掉一支，離線時就沒有玻璃 */
  'themes/sky-glass.css','themes/sky-glass.js','themes/sky-glass/gl.js','themes/sky-glass/glyph.js','themes/sky-glass/look.js','themes/sky-glass/word.js','themes/sky-glass/sky.js','themes/sky-glass/pane.js','themes/sky-glass/film.js','themes/sky-glass/glass.js','themes/sky-glass/dress.js'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>Promise.all(SHELL.map(u=>c.add(u).catch(()=>{})))))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
  e.respondWith(fetch(r,{cache:'no-cache'}).then(res=>{const cp=res.clone();caches.open(C).then(c=>c.put(r,cp)).catch(()=>{});return res}).catch(()=>caches.match(r,{ignoreSearch:true}).then(m=>m||caches.match('index.html'))));
});
