const CACHE="northstar-shell-v29";
const SHELL=["./","./index.html","./favicon.svg","./manifest.webmanifest"];
const scope=new URL(self.registration.scope);
const index=new URL("index.html",scope).href;
const unavailable=()=>new Response("Northstar is unavailable offline. Reconnect and reload.",{status:503,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});
self.addEventListener("install",event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener("activate",event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith("northstar-shell-")&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
async function networkFirst(request,key,allowFallback=true){
  try {
    const response=await fetch(request,{cache:"no-store"});
    if(response.ok&&response.type==="basic"){
      try { const cache=await caches.open(CACHE); await cache.put(key,response.clone()); } catch { /* Cache failure must not block a live response. */ }
    }
    return response;
  } catch {
    if(allowFallback){
      try { const cache=await caches.open(CACHE); const cached=await cache.match(key); if(cached)return cached; } catch {}
    }
    return unavailable();
  }
}
self.addEventListener("fetch",event=>{
  const request=event.request;
  if(request.method!=="GET")return;
  const url=new URL(request.url);
  if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
  if(request.mode==="navigate"){
    // Only the actual application shell may replace the cached shell.
    if(url.pathname===scope.pathname||url.pathname===new URL(index).pathname){
      event.respondWith(networkFirst(request,index)); return;
    }
    // Verification and other pages remain network-only; never cache their content.
    event.respondWith(fetch(request,{cache:"no-store"}).catch(unavailable)); return;
  }
  if(["script","style","image","font"].includes(request.destination)){
    event.respondWith(networkFirst(request,request)); 
  }
  // Never cache API, record, or other unclassified requests.
});
