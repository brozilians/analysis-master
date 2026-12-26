const pins={"APACHE-2.0.txt":"cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30","MODEL-NOTICE.txt":"70e8423245aa8264b5a0fdc35ef47ddc9a357b6a18940880d64daced91f2599c","ORT-LICENSE":"2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c","ORT-ThirdPartyNotices.txt":"e9e90971a8e75a9a8ac0c6412e29c1202d079998389915aa485f46c816c3b4cc","Qualitative.json":"b51ee043f395e9b3b0b567505f513221b3e60a002794c5e9e5f6f152153a0bcd","Quantitative.json":"69a9a3ea0f2964ada10c8ff6de30f1ad949ab5f175b27492af3aff5028d6c843","THIRD_PARTY.txt":"c3212c8ff6ad2b7df347bdba1f7afd072090140e615a36417801627221fd3b68","TOKENIZER-LICENSE":"c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4","agreement.js":"a17b9f6736e31925425f226725d2bf68ffd00bb46ef89acb223eb3f12f214ad1","analysis.js":"bd87aa55f23e6a6c56b893cd5f4fb7da530dcb8b8a2df2166275e97b28a136b7","assets.js":"8c6621b89c1d8d49de7372f7c64084499a1e2be3665c050bd021d7f00855ba1e","builder.js":"a916016d022387b9055d359fef1704282056550699cc291c8a684e1cf745f39b","compute.js":"56f0226fd446de9ac895454e48fa5e32239e85ccafe7761831b57b4f9e3efd00","demo.json":"aa9bf596df461fa86b90368e52e1ffffc7053525a848c4bba09bd29ab0f52d39","diary.js":"b1127f51e4d3a12191750d1003de6e7fd9b56ccc80c5e7158df9db735bc6910c","domain.js":"5d26ba3747ea9a316844e0611b96ff96ffd0b9c9e37476a064c3b3002651c0a5","exchange.js":"4b80248c0da9e6830af26079510cd031bcf2499632861baa0f731b388fcc8e99","files.js":"d6c81ba418cc0ae5a1743293eb48a5d3b7c01f4f0d6b47735d330133e510f997","icon.svg":"5b54661e2af8b36e759bc3d0aeaf29dbc22f4992f8b9332728d0517fe08b2d2e","index.html":"6dbdb13b5d8de38240380de65c6b18e44e86ddfa2260f1f7ec67f99609bf6767","intake.js":"87eca583634f5d0235cef470d4a06b1039fb352259c7ca7c3d61997cb1257ec7","integrate.js":"1395fcc53731cb3d9804f0b30a6753e893c09bb0d1f85ce6f21107ed3676f304","joint.js":"22eda97ae5591378f462da2af8950f08502bb108e775014c2243b9ad9864b4ed","journey.js":"ca595c49b263bb8e8b8910e04d47968335ee09b6ebfa00929b7338accf91d85c","lab.js":"d96a94dacdaf0b9a8e02de88f4d654fef2f9542ee5040c2e0cc0343d58630a34","local.js":"cee32f441318c578b908cc1e9ed6c540edf4faac5d836ec16531de4ac65886ed","main.js":"e93a3b37dbbae7fedd56e6c1d4be3254f5f9c327c44dfa275976c30cfb808383","metrics.js":"177f207cf5ed8df28c1ab9f97f67ad0113ef96c6f471f4de2548cb0cbaea073d","neural.js":"fd4ba7a1eb3a33377f8a616865827a6c36e413d40a23a205d251ebbab00895fc","numerics.js":"1548830c9f8f55304435f7bfb1b8911b00d979446160c44b456b9285a787f24a","ort-wasm-simd-threaded.mjs":"30dd851d9c00622940500f71ddd2ff8820c5cb65270816080175b958705385a8","ort.wasm.bundle.min.mjs":"e53392ea5f0e654acf1866c16564b340661ed5d238f692c3c2bd40b940f924a2","panel.js":"02fef2da8229369695a3e504f45b14d3fbe4a4e400b728a9d2b58a5d2d3705de","people.js":"391dda393995f0ce9423b62b14ad5d73a7c0ec49d8c06bbd78887e15f46bd852","plot.js":"55c8669473fdee36c46d57ef21efde6a10724d67a2834d73ead8d11ad5daed7d","print.css":"35a971872bcadebd58c14e28fa178170c2c7348e0c15330152334e88e4bcf613","qual.js":"3c162999e01ca6c116d4e533b2223f2b710198a2ff99c24eaec89340cefc3c4e","report.js":"4ef97c71ff966e5b549250883880253295b3e596ead53c8f8a962634ab54fef7","spec.js":"c5735aeae9416874764a521698dd5d207744dae2cd647ac7458f0c105b9b063f","storage.js":"059b0066de378726bc7fe12ddf20544fa7ea99a236dbdf3f2c31fcc010ff682e","studio.js":"48e208bdc75776c9eb35adbe23583b24dc4ab9805de2cac81f94a3df4f78548e","style.css":"21372577f9273666f1e9f90c07d7468d1622ce59db0817ef9e0edcbd9aa61013","survey.js":"d01c4eddb4d6bfbd79f164e713a25a55899f7b73bc35a87e71d1febfeb028673","table.js":"0f258ce9502c667197bf2857901b0c21fd1d0b8318fc1248e66cc4b830915fc1","token.js":"598c0e3a0449f7963f9d741b3c24b4957d81bd229e13f6da6abe461e6dc40ba4","workspace.js":"dc85bd2750eab8786dbcfde45384a93279230a712469ab632e2d724231551f72"}
const base=self.registration.scope
const prefix='analysis-master:'+base+':'
const key=prefix+'e92482924de8014b5faa20d86432e8f1058cdaf8229db3d08a2cd86394d6f52f'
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
