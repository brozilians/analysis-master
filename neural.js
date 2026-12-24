import * as ort from './ort.wasm.bundle.min.mjs'
import {Tokenizer} from './token.js'
ort.env.wasm.numThreads=1
ort.env.wasm.wasmPaths=new URL('./',location.href).href
self.onmessage=async({data:{pack,texts}})=>{
 try{
 const model=new Uint8Array(pack,0,67361323)
 ort.env.wasm.wasmBinary=new Uint8Array(pack,68072817,11210254)
 const tok=new Tokenizer({...JSON.parse(new TextDecoder().decode(new Uint8Array(pack,67361323,711494))),truncation:null,padding:null},{do_lower_case:true,unk_token:'[UNK]',cls_token:'[CLS]',sep_token:'[SEP]',pad_token:'[PAD]',mask_token:'[MASK]'})
 const session=await ort.InferenceSession.create(new Uint8Array(model),{executionProviders:['wasm']})
 const results=[]
 for(const text of texts){
 const ids=tok.encode(text,{add_special_tokens:false}).ids
 if(!ids.length||ids.length>504)throw Error('Choose 1–504 tokens. No text was truncated.')
 const chunks=[]
 for(let i=0;i<ids.length;i+=126){
 const x=[101,...ids.slice(i,i+126),102]
 const tensor=a=>new ort.Tensor('int64',BigInt64Array.from(a,BigInt),[1,x.length])
 const {logits}=await session.run({input_ids:tensor(x),attention_mask:tensor(x.map(()=>1))})
 const v=Array.from(logits.data,z=>Math.exp(z-Math.max(...logits.data)))
 chunks.push(v.reverse().map(z=>z/v.reduce((a,b)=>a+b)))
 }
 results.push({tokens:ids.length,chunks})
 }
 postMessage({results})
 }catch(e){postMessage({error:String(e)})}
}
