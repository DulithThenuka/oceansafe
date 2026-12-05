const cacheName='oceansafe-report-shell-__VERSION__';
const files=__FILES__;
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  await cache.addAll(files.map(url=>new Request(url,{cache:'reload',redirect:'error'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys())if(name.startsWith('oceansafe-report-shell-') && name!==cacheName)await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET' || url.origin!==location.origin)return;
  if(request.mode==='navigate' && (url.pathname==='/' || url.pathname==='/index.html')){
    event.respondWith(fetch(request).catch(async()=> (await caches.open(cacheName)).match('/offline.html')));
  }else if(url.pathname.startsWith('/assets/') && files.includes(url.pathname)){
    event.respondWith((async()=>await (await caches.open(cacheName)).match(url.pathname) || fetch(request))());
  }
});
