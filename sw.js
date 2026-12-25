const pins={"APACHE-2.0.txt":"cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30","MODEL-NOTICE.txt":"70e8423245aa8264b5a0fdc35ef47ddc9a357b6a18940880d64daced91f2599c","ORT-LICENSE":"2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c","ORT-ThirdPartyNotices.txt":"e9e90971a8e75a9a8ac0c6412e29c1202d079998389915aa485f46c816c3b4cc","THIRD_PARTY.txt":"c3212c8ff6ad2b7df347bdba1f7afd072090140e615a36417801627221fd3b68","TOKENIZER-LICENSE":"c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4","agreement.js":"a17b9f6736e31925425f226725d2bf68ffd00bb46ef89acb223eb3f12f214ad1","analysis.js":"bd87aa55f23e6a6c56b893cd5f4fb7da530dcb8b8a2df2166275e97b28a136b7","assets.js":"8c6621b89c1d8d49de7372f7c64084499a1e2be3665c050bd021d7f00855ba1e","builder.js":"a916016d022387b9055d359fef1704282056550699cc291c8a684e1cf745f39b","compute.js":"56f0226fd446de9ac895454e48fa5e32239e85ccafe7761831b57b4f9e3efd00","demo.json":"d975dccfe596495c427f46224e3c81f6084edd02d4e95a9cc3b9cdae64029126","diary.js":"b1127f51e4d3a12191750d1003de6e7fd9b56ccc80c5e7158df9db735bc6910c","domain.js":"6be77d5a4de9c2b3c61f2950bdd4a71a1e0a60f24d3e6d3d03e35e7847175043","exchange.js":"4b80248c0da9e6830af26079510cd031bcf2499632861baa0f731b388fcc8e99","files.js":"50b003061361830519c03277ecbbf9422af0f705c87dc22d8571a4bdcd6721cb","icon.svg":"5b54661e2af8b36e759bc3d0aeaf29dbc22f4992f8b9332728d0517fe08b2d2e","index.html":"92d47465e22e66a3475b6c1a4146835e1aebfa27ec197782da8035d894818e84","integrate.js":"274d4328636fd6f999bc451edd23a4b2f04b808f886052a59862e8feb9d0ba55","joint.js":"2ec129931e3ddddec5d6f12c7137808f97137bb98fa3cf53d4a866ed6a8e1585","journey.js":"aaafab17fa06b9a12257b2f88d248cf0d9e565a30e90fa43cfb22c8af344ce17","lab.js":"05f21246fe846900168749ffcb83736a12eaa8b336502b6b3f0a9952d10c169d","local.js":"cee32f441318c578b908cc1e9ed6c540edf4faac5d836ec16531de4ac65886ed","main.js":"faf8233a968d26d8ab23da7f0b9d1f611f6118a5a162f3f742b51824edf43c2e","metrics.js":"177f207cf5ed8df28c1ab9f97f67ad0113ef96c6f471f4de2548cb0cbaea073d","neural.js":"fd4ba7a1eb3a33377f8a616865827a6c36e413d40a23a205d251ebbab00895fc","numerics.js":"1548830c9f8f55304435f7bfb1b8911b00d979446160c44b456b9285a787f24a","ort-wasm-simd-threaded.mjs":"30dd851d9c00622940500f71ddd2ff8820c5cb65270816080175b958705385a8","ort.wasm.bundle.min.mjs":"e53392ea5f0e654acf1866c16564b340661ed5d238f692c3c2bd40b940f924a2","panel.js":"02fef2da8229369695a3e504f45b14d3fbe4a4e400b728a9d2b58a5d2d3705de","plot.js":"55c8669473fdee36c46d57ef21efde6a10724d67a2834d73ead8d11ad5daed7d","print.css":"35a971872bcadebd58c14e28fa178170c2c7348e0c15330152334e88e4bcf613","qual.js":"3c162999e01ca6c116d4e533b2223f2b710198a2ff99c24eaec89340cefc3c4e","report.js":"7828ad1239782164b77ee2f3700e0c102c3933bafbfb6ce4844d42808a14f26f","spec.js":"c5735aeae9416874764a521698dd5d207744dae2cd647ac7458f0c105b9b063f","storage.js":"059b0066de378726bc7fe12ddf20544fa7ea99a236dbdf3f2c31fcc010ff682e","studio.js":"4ff7c2443753aeb76055b950ac0df80a86f9071776fda35a41e56c19c69e152d","style.css":"75b2fe60791c7cc10af14f99bbd26ea1910c3ae1b1e4d03750bfe602523e7670","table.js":"0f258ce9502c667197bf2857901b0c21fd1d0b8318fc1248e66cc4b830915fc1","token.js":"598c0e3a0449f7963f9d741b3c24b4957d81bd229e13f6da6abe461e6dc40ba4","workspace.js":"dc85bd2750eab8786dbcfde45384a93279230a712469ab632e2d724231551f72"}
const base=self.registration.scope
const prefix='analysis-master:'+base+':'
const key=prefix+'7354bb193251eb6d5289bd070d563946ef9ac55368498894f73572ea107e5fb4'
const assets=new Map(Object.keys(pins).map(file=>[new URL(file,base).href,file]))
assets.set(base,'index.html')
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(key)
 try{
  await Promise.all(Object.entries(pins).map(async([file,hash])=>{
   const url=new URL(file,base).href
   const response=await fetch(url,{cache:'no-store',credentials:'omit',redirect:'error'})
   if(!response.ok)throw Error('Incomplete release')
   const bytes=await response.clone().arrayBuffer()
   const sum=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
   if(sum!==hash)throw Error('Release mismatch')
   await cache.put(url,response)
  }))
 }catch(e){await caches.delete(key);throw e}
})()))
// Browser waits for the previous clients to close. Never force a running editor to reload.
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 const meta=await caches.open(prefix+'meta')
 const pointer=new URL('./active-release',base).href
 const prior=await (await meta.match(pointer))?.text()
 await meta.put(pointer,new Response(key.slice(prefix.length)))
 if(prior&&/^[a-f0-9]{64}$/.test(prior)&&prefix+prior!==key)await caches.delete(prefix+prior)
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return
 const u=new URL(event.request.url)
 if(event.request.mode==='navigate')u.search=''
 const file=assets.get(u.href)
 if(file)event.respondWith((async()=>await (await caches.open(key)).match(new URL(file,base).href)||new Response('Offline copy lost. Back up projects before repairing site storage.',{status:503}))())
})
// Cross-origin requests from controlled pages must match a pinned static GET.
const allowed=new Set(['model.onnx','tokenizer.json'].map(f=>'https://huggingface.co/KirillPo/sentiboard-models/resolve/9a956e320dfc9fbefd5d71725589ffa02b310889/distilbert-1.0-onnx-int8/'+f))
self.addEventListener('fetch',event=>{
 const r=event.request
 if(new URL(r.url).origin!==self.location.origin&&(!allowed.has(r.url)||r.method!=='GET'||r.credentials!=='omit'||r.referrer))event.respondWith(Response.error())
})
