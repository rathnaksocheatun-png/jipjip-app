const BASE=new URL('./',self.registration.scope);
const CACHE='jipjip-shell-v3';
const ASSETS=['','index.html','styles.css','app.js','config.js','manifest.webmanifest','assets/icon.svg'].map(path=>new URL(path,BASE).href);
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key))))));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==location.origin||!url.pathname.startsWith(BASE.pathname))return;
  event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request).catch(()=>caches.match(new URL('index.html',BASE).href))));
});
