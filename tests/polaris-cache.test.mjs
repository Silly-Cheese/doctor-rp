import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../service-worker.js',import.meta.url),'utf8');
function setup({offline=false}={}){
 const handlers={}, stored=new Map(); const writes=[];
 const cache={match:async k=>stored.get(typeof k==='string'?k:k.url),put:async(k,v)=>{writes.push(typeof k==='string'?k:k.url);stored.set(typeof k==='string'?k:k.url,v)}};
 const self={registration:{scope:'https://example.test/hospital/'},addEventListener:(k,v)=>handlers[k]=v};
 vm.runInNewContext(source,{self,URL,Response,caches:{open:async()=>cache},fetch:async()=>{if(offline)throw Error('offline');return {ok:true,type:'basic',clone(){return this}}}});
 function request(path,mode='navigate',destination=''){let result;handlers.fetch({request:{url:'https://example.test'+path,method:'GET',mode,destination},respondWith:p=>result=p});return result;}
 return {request,writes,stored};
}
test('verification and unrelated pages cannot overwrite shell cache',async()=>{const s=setup();await s.request('/hospital/verify.html');await s.request('/hospital/other.html');assert.deepEqual(s.writes,[]);await s.request('/hospital/');assert.deepEqual(s.writes,['https://example.test/hospital/index.html']);});
test('unclassified record requests bypass caching',()=>{const s=setup();assert.equal(s.request('/hospital/api/records','cors'),undefined);});
test('offline verification fails closed, shell can recover',async()=>{const s=setup({offline:true});const cached=new Response('shell');s.stored.set('https://example.test/hospital/index.html',cached);assert.equal(await s.request('/hospital/'),cached);assert.equal((await s.request('/hospital/verify.html')).status,503);});
