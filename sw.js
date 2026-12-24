const pins={"THIRD_PARTY.txt":"c3212c8ff6ad2b7df347bdba1f7afd072090140e615a36417801627221fd3b68","agreement.js":"a17b9f6736e31925425f226725d2bf68ffd00bb46ef89acb223eb3f12f214ad1","analysis.js":"bd87aa55f23e6a6c56b893cd5f4fb7da530dcb8b8a2df2166275e97b28a136b7","builder.js":"a916016d022387b9055d359fef1704282056550699cc291c8a684e1cf745f39b","compute.js":"56f0226fd446de9ac895454e48fa5e32239e85ccafe7761831b57b4f9e3efd00","demo.json":"17e4617f51d0826356d5fa917d1392997a9b93569c5a81e5e192c83d590f7eec","diary.js":"b1127f51e4d3a12191750d1003de6e7fd9b56ccc80c5e7158df9db735bc6910c","domain.js":"a1e225b0f34152e9126ca94920757fbb1f12af95f8310f8b931c49c1e00a75f1","exchange.js":"4b80248c0da9e6830af26079510cd031bcf2499632861baa0f731b388fcc8e99","files.js":"50b003061361830519c03277ecbbf9422af0f705c87dc22d8571a4bdcd6721cb","icon.svg":"5b54661e2af8b36e759bc3d0aeaf29dbc22f4992f8b9332728d0517fe08b2d2e","index.html":"9049d26c393acd1600be44c20548898f048aa230bfabd472b3660bb15783c38d","integrate.js":"274d4328636fd6f999bc451edd23a4b2f04b808f886052a59862e8feb9d0ba55","joint.js":"2ec129931e3ddddec5d6f12c7137808f97137bb98fa3cf53d4a866ed6a8e1585","lab.js":"05f21246fe846900168749ffcb83736a12eaa8b336502b6b3f0a9952d10c169d","local.js":"7afcb6d91faceb990f7bc38684826dc732b5862fc9d824c65ea162faba247a7e","main.js":"cf98887606b34b8104fd8f07bf053f5a209ab41cbe8b358cf7f8a45ffbe9edb8","metrics.js":"177f207cf5ed8df28c1ab9f97f67ad0113ef96c6f471f4de2548cb0cbaea073d","numerics.js":"1548830c9f8f55304435f7bfb1b8911b00d979446160c44b456b9285a787f24a","panel.js":"02fef2da8229369695a3e504f45b14d3fbe4a4e400b728a9d2b58a5d2d3705de","plot.js":"55c8669473fdee36c46d57ef21efde6a10724d67a2834d73ead8d11ad5daed7d","print.css":"35a971872bcadebd58c14e28fa178170c2c7348e0c15330152334e88e4bcf613","qual.js":"3c162999e01ca6c116d4e533b2223f2b710198a2ff99c24eaec89340cefc3c4e","report.js":"ab2087060aa07a0b912691b15876577c2066453dd252e058d49d69e45cbf2281","spec.js":"c5735aeae9416874764a521698dd5d207744dae2cd647ac7458f0c105b9b063f","storage.js":"059b0066de378726bc7fe12ddf20544fa7ea99a236dbdf3f2c31fcc010ff682e","studio.js":"57cae540535ff943931187f2a352e5ea8c1fa606e802685f157434c472436f70","style.css":"3125762e9ea76e6fc4619d5de12cc5096c156329b5186844fa540867efa3d1a6","table.js":"0f258ce9502c667197bf2857901b0c21fd1d0b8318fc1248e66cc4b830915fc1","workspace.js":"58fe78b4ec54dc2fa8215da51b8feb77882dbb564b0f266ab55d7400471ab518"}
const base=self.registration.scope
const prefix='analysis-master:'+base+':'
const key=prefix+'53e54206a0a1c96a9c038ef9001d334f3defe18d68af50daed87b16c88694733'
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
