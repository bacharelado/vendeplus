import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from './helpers/database.mjs';
import {handleAccount} from '../functions/_shared/account.ts';

function harness(){
 const {sqlite,db}=database();
 const request=async(path,method='GET',data,cookie='')=>{
  const response=await handleAccount({request:new Request('https://preview.vendeplus.pages.dev/api/account/'+path,{method,headers:{Origin:'https://preview.vendeplus.pages.dev','Content-Type':'application/json',Cookie:cookie},body:data===undefined?undefined:JSON.stringify(data)}),env:{MARKETPLACE_DB:db}});
  return {status:response.status,body:await response.json(),cookie:response.headers.get('Set-Cookie')};
 };
 return {sqlite,db,request};
}
const registration=(email,name='Vendedora de teste')=>({name,email,password:'Senha longa para teste 2026!',whatsapp:'5592000000000',neighborhood:'Poranga II',acceptContact:true});
const offer=()=>({requestId:crypto.randomUUID(),title:'Item publicado sozinho',description:'Item para testar a lista de publicados sozinhos.',priceCents:7000,category:'Casa',condition:'Usado',fulfillment:'Retirada combinada',neighborhood:'Poranga II'});

test('endpoint admin lista eventos auto_published sem dados de contato',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration('auto-lista@example.invalid'));
 h.sqlite.prepare('UPDATE marketplace_accounts SET email_verified_at=unixepoch(),created_at=unixepoch()-7200 WHERE id=?').run(owner.body.account.id);
 h.sqlite.prepare(`INSERT INTO marketplace_seller_profiles(seller_id,avatar_url,full_name,reference_point,social_url,declaration_accepted_at) VALUES(?,'https://example.invalid/foto.png','Vendedora Teste Silva','Perto da praça','https://instagram.com/teste',unixepoch())`).run(owner.body.account.id);
 const created=await h.request('listings','POST',offer(),owner.cookie);
 assert.equal(created.status,201);
 h.sqlite.prepare("UPDATE marketplace_listings SET image_url='https://preview.vendeplus.pages.dev/api/media/foto.png' WHERE id=?").run(created.body.id);
 const own=await h.request('listings','GET',undefined,owner.cookie);
 assert.equal(own.body.listings[0].status,'published');
 assert.equal(h.sqlite.prepare("SELECT count(*) AS n FROM marketplace_listing_events WHERE listing_id=? AND event='auto_published'").get(created.body.id).n,1);

 const visitor=await h.request('admin/auto-published');
 assert.equal(visitor.status,401);
 const seller=await h.request('admin/auto-published','GET',undefined,owner.cookie);
 assert.equal(seller.status,403);

 const admin=await h.request('register','POST',registration('admin-lista@example.invalid','Administrador de teste'));
 h.sqlite.prepare("UPDATE marketplace_accounts SET role='admin' WHERE id=?").run(admin.body.account.id);
 const listed=await h.request('admin/auto-published','GET',undefined,admin.cookie);
 assert.equal(listed.status,200);
 assert.equal(listed.body.events.length,1);
 assert.deepEqual(
  Object.keys(listed.body.events[0]).sort(),
  ['category','eventId','listingId','neighborhood','priceCents','publishedAt','seller','status','title'],
 );
 assert.equal(listed.body.events[0].listingId,created.body.id);
 assert.equal(listed.body.events[0].title,'Item publicado sozinho');
 assert.equal(listed.body.events[0].status,'published');
 assert.equal(listed.body.events[0].seller,'Vendedora de teste');
});
