// Build prepends CACHE and FILES. Only immutable, public shell resources may be cached.
self.addEventListener('install', e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES))));
self.addEventListener('activate', e=>e.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith('lxr-shell-')&&key!==CACHE)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('message',e=>{if(e.data==='APPLY')self.skipWaiting()});
self.addEventListener('fetch',e=>{
 const r=e.request,url=new URL(r.url);
 if(r.method!=='GET'||url.origin!==location.origin||url.pathname.startsWith('/api/')||url.pathname.startsWith('/socket.io/'))return;
 const path=r.mode==='navigate'?'/index.html':url.pathname;
 if(!FILES.includes(path))return;
 // A route without a live server still opens the cached shell so navigation
 // can fall back to Offline play instead of the browser's network error.
 // Read the shell from this build's own cache so a superseded version can never
 // serve an older index.html that points at deleted chunk files.
 const offline=()=>caches.open(CACHE).then(c=>c.match('/index.html')).then(page=>page??Response.error());
 e.respondWith(caches.open(CACHE).then(async c=>{
  const cached=await c.match(path);
  if(cached&&r.mode!=='navigate')return cached;
  try{return await fetch(r)}catch{return cached??offline()}
 }));
});
