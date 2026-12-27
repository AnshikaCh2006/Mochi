/* Offline app shell only. Never intercept Gemini, authentication, or API requests. */
const CACHE='mochi-shell-v6';
const ROOT=new URL('./',self.location.href);
const paths=['','index.html','style.css','app.js','markdown.js','modes.js','memory.js','voice.js','files.js','backup.js','prompts.js','conversation-export.js','stream.js','install.js','manifest.webmanifest','mochi-icon.png','mochi-192.png','mochi-512.png','mochi-maskable.png'];
const assets=paths.map(path=>new URL(path,ROOT).href);
const assetSet=new Set(assets);
function cacheable(response){return response.ok&&!response.redirected&&response.type!=='opaque'}
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    await Promise.all(assets.map(async(url)=>{
      const response=await fetch(new Request(url,{cache:'reload',credentials:'same-origin'}));
      if(!cacheable(response))throw new Error('App shell asset unavailable');
      await cache.put(url,response);
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(k=>k.startsWith('mochi-shell-')&&k!==CACHE).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==ROOT.origin||!assetSet.has(url.href))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    try {
      const response=await fetch(request);
      // An actual server rejection (including sign-in/access errors) is returned,
      // not replaced with a cached private page. Only network failure falls back.
      if(cacheable(response))try{await cache.put(url.href,response.clone())}catch{}
      return response;
    } catch(error) {
      const saved=await cache.match(url.href);
      if(saved)return saved;
      throw error;
    }
  })());
});
