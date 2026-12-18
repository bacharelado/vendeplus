import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequest} from '../functions/api/listings.ts';
const request=new Request('https://vendeplus.test/api/listings');
test('API sem banco não devolve anúncios fictícios',async()=>{const result=await onRequest({request,env:{}});assert.equal(result.status,503);assert.deepEqual(await result.json(),{error:'CATALOG_UNAVAILABLE'})});
test('API pública rejeita escritas',async()=>{const result=await onRequest({request:new Request(request,{method:'POST'}),env:{}});assert.equal(result.status,405);assert.equal(result.headers.get('Allow'),'GET, HEAD')});
test('falha do banco não expõe detalhes internos',async()=>{const env={MARKETPLACE_DB:{prepare:()=>({all:()=>{throw Error('internal-secret')}})}};const result=await onRequest({request,env});assert.equal(result.status,503);assert.doesNotMatch(await result.text(),/internal-secret/)});
test('API usa consulta restrita e só expõe campos públicos',async()=>{let query='';const env={MARKETPLACE_DB:{prepare:sql=>{query=sql;return {all:async()=>({success:true,results:[{id:1,title:'Produto de teste',description:'Descrição de teste',priceCents:2000,category:'Casa',condition:'Usado',seller:'Anunciante de teste',fulfillment:'A combinar',createdAt:1,contactWhatsapp:'javascript:bad',email:'private',auth_token:'secret'}]})}}}};const result=await onRequest({request,env});const value=await result.json();assert.equal(result.status,200);assert.match(query,/l.status='published' AND s.status='approved'/);assert.match(query,/profileComplete/);assert.match(query,/whatsappVerified/);assert.match(query,/LIMIT 201/);assert.equal(value.listings[0].email,undefined);assert.equal(value.listings[0].auth_token,undefined);assert.equal(value.listings[0].contactWhatsapp,undefined);assert.equal(value.listings[0].status,'PUBLICADO')});
test('API vazia responde lista vazia e HEAD não inclui corpo',async()=>{const env={MARKETPLACE_DB:{prepare:()=>({all:async()=>({success:true,results:[]})})}};const result=await onRequest({request,env});assert.deepEqual(await result.json(),{listings:[]});const head=await onRequest({request:new Request(request,{method:'HEAD'}),env});assert.equal(await head.text(),'')});

test('M2: catálogo limita a 200, cursor pagina sem repetir e link direto encontra fora da primeira página',async()=>{
 const {database}=await import('./helpers/database.mjs');const h=database();
 for(let i=0;i<5;i++)h.sqlite.prepare("INSERT INTO marketplace_sellers(id,display_name,whatsapp,verified_whatsapp,status) VALUES (?,?,'5592999999999','5592999999999','approved')").run('seller-'+i,'Vendedor '+i);
 const insert=h.sqlite.prepare("INSERT INTO marketplace_listings(id,seller_id,title,description,price_cents,category,condition,fulfillment,status,created_at) VALUES (?,?,'Mesa de teste','Descrição teste',1000,'Casa','Novo','Retirada',?,?)");
 // Distribui 201 anúncios entre cinco vendedores: no máximo 41 por vendedor.
 for(let i=1;i<=201;i++)insert.run(i,'seller-'+Math.floor((i-1)/41),'published',i);
 const env={MARKETPLACE_DB:h.db};
 const first=await (await onRequest({request,env})).json();assert.equal(first.listings.length,200);assert.equal(typeof first.nextCursor,'string');
 assert.equal(first.listings.some(item=>item.id===1),false);
 const second=await (await onRequest({request:new Request(request.url+'?before='+encodeURIComponent(first.nextCursor)),env})).json();
 assert.equal(second.listings.length,1);assert.equal(second.listings[0].id,1);assert.equal(second.nextCursor,undefined);
 const ids=new Set([...first.listings,...second.listings].map(item=>item.id));assert.equal(ids.size,201);
 const detail=await (await onRequest({request:new Request(request.url+'?id=1'),env})).json();assert.equal(detail.listings[0].id,1);
 h.sqlite.exec("UPDATE marketplace_listings SET status='paused' WHERE id=1");
 assert.deepEqual((await (await onRequest({request:new Request(request.url+'?id=1'),env})).json()).listings,[]);
 assert.equal((await onRequest({request:new Request(request.url+'?before=invalid'),env})).status,400);
});
