import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from './helpers/database.mjs';
import {handleAccount} from '../functions/_shared/account.ts';
import {removeListingPhoto} from '../functions/_shared/photo-cleanup.ts';
import {onRequest as mediaRequest} from '../functions/api/media/[[path]].ts';
import {catalogQuery} from '../functions/_shared/catalog-query.ts';

const origin='https://preview.vendeplus.pages.dev';
const image=origin+'/api/media/c-123e4567-e89b-12d3-a456-426614174000.png';
const password='ExclusiveTest!2026';
const registration=(email)=>({name:'Teste remoção',email,password,whatsapp:'5592000000000',neighborhood:'Poranga II',acceptContact:true});

async function accountRequest(db,env,path,method='GET',data,cookie=''){
 const response=await handleAccount({env:{MARKETPLACE_DB:db,...env},request:new Request(origin+'/api/account/'+path,{method,headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:data===undefined?undefined:JSON.stringify(data)})});
 return {response,body:await response.json()};
}

test('remoção guarda a foto e restauração publica anúncio e foto; foto antiga perdida fica pendente',async()=>{
 const {db,sqlite}=database(),env={CLOUDINARY_CLOUD_NAME:'qa-test',CLOUDINARY_API_KEY:'123',CLOUDINARY_API_SECRET:'qa-secret'};
 let deleted=0,photoMissing=false;
 const originalFetch=globalThis.fetch;
 try{
  globalThis.fetch=async(url,options={})=>{
   const address=String(url);
   if(address.includes('res.cloudinary.com'))return options.method==='HEAD'
    ?new Response(null,{status:photoMissing?404:200,headers:{'Content-Type':'image/png'}})
    :new Response(new Uint8Array([137,80,78,71]),{headers:{'Content-Type':'image/png'}});
   if(address.includes('/image/destroy')){deleted++;return Response.json({result:'ok'})}
   throw new Error('Unexpected fetch '+address);
  };
  const owner=await accountRequest(db,env,'register','POST',registration('photo-owner@example.invalid'));
  const admin=await accountRequest(db,env,'register','POST',registration('photo-admin@example.invalid'));
  assert.equal(owner.response.status,201);assert.equal(admin.response.status,201);
  const ownerCookie=owner.response.headers.get('Set-Cookie').split(';')[0],adminCookie=admin.response.headers.get('Set-Cookie').split(';')[0];
  sqlite.prepare("UPDATE marketplace_sellers SET status='approved',verified_whatsapp=whatsapp WHERE id=?").run(owner.body.account.id);
  sqlite.prepare('UPDATE marketplace_accounts SET email_verified_at=unixepoch() WHERE id=?').run(owner.body.account.id);
  sqlite.prepare(`INSERT INTO marketplace_seller_profiles(seller_id,avatar_url,full_name,reference_point,social_url,declaration_accepted_at) VALUES(?,'https://example.invalid/avatar.png','Teste Vendedora Silva','Perto da praça','https://instagram.com/teste',unixepoch())`).run(owner.body.account.id);
  sqlite.prepare("UPDATE marketplace_accounts SET role='admin' WHERE id=?").run(admin.body.account.id);
  sqlite.prepare("INSERT INTO marketplace_listings(id,seller_id,title,description,price_cents,category,condition,fulfillment,status,image_url) VALUES(1,?,'Cadeira de teste','Cadeira conservada para testar remoção e restauração.',12000,'Casa','Usado','Retirada combinada','published',?)").run(owner.body.account.id,image);

  const sellerRemoved=await accountRequest(db,env,'listings/1','PATCH',{status:'removed'},ownerCookie);
  assert.equal(sellerRemoved.response.status,200);assert.equal(sellerRemoved.body.status,'removed');
  assert.equal(deleted,0,'vendedor não apaga a foto ao remover');
  assert.equal(sqlite.prepare('SELECT image_url FROM marketplace_listings WHERE id=1').get().image_url,image);
  assert.equal(sqlite.prepare(catalogQuery).all().length,0,'anúncio removido sai da vitrine');

  const removedList=await accountRequest(db,env,'admin/removed-listings','GET',undefined,adminCookie);
  assert.equal(removedList.response.status,200);assert.equal(removedList.body.listings[0].title,'Cadeira de teste');
  const restored=await accountRequest(db,env,'admin/listings/1/restore','POST',{},adminCookie);
  assert.equal(restored.response.status,200);assert.equal(restored.body.status,'published');
  assert.equal(sqlite.prepare(catalogQuery).all().length,1,'restauração volta à vitrine');
  assert.equal(sqlite.prepare(catalogQuery).get().image,image,'a foto guardada acompanha o anúncio publicado');
  assert.equal(sqlite.prepare("SELECT event FROM marketplace_listing_events WHERE listing_id=1 ORDER BY id DESC LIMIT 1").get().event,'admin_restored');
  const photo=await mediaRequest({request:new Request(image),env:{MARKETPLACE_DB:db,...env}});
  assert.equal(photo.status,200);assert.deepEqual(new Uint8Array(await photo.arrayBuffer()),new Uint8Array([137,80,78,71]));

  const adminRemoved=await accountRequest(db,env,'admin/listings/1','POST',{status:'removed',password},adminCookie);
  assert.equal(adminRemoved.response.status,200);assert.equal(deleted,0,'admin não apaga a foto ao remover');
  const restoredAgain=await accountRequest(db,env,'admin/listings/1/restore','POST',{},adminCookie);
  assert.equal(restoredAgain.body.status,'published');assert.equal(sqlite.prepare(catalogQuery).all().length,1);

  sqlite.prepare("INSERT INTO marketplace_reports(listing_id,reporter_hash,reason,details) VALUES(1,?,'other','Teste do fluxo de denúncia')").run('a'.repeat(64));
  const reportRemoved=await accountRequest(db,env,'admin/reports/listing/1','POST',{decision:'removed',password},adminCookie);
  assert.equal(reportRemoved.response.status,200);assert.equal(deleted,0,'remoção via denúncia também preserva a foto');
  assert.equal(sqlite.prepare('SELECT image_url FROM marketplace_listings WHERE id=1').get().image_url,image);

  sqlite.prepare('UPDATE marketplace_seller_profiles SET declaration_accepted_at=NULL WHERE seller_id=?').run(owner.body.account.id);
  const incompleteProfileRestore=await accountRequest(db,env,'admin/listings/1/restore','POST',{},adminCookie);
  assert.equal(incompleteProfileRestore.body.status,'pending','perfil incompleto não volta direto à vitrine');
  assert.equal(sqlite.prepare(catalogQuery).all().length,0);

  await accountRequest(db,env,'admin/listings/1','POST',{status:'removed',password},adminCookie);
  photoMissing=true;
  const lostPhotoRestore=await accountRequest(db,env,'admin/listings/1/restore','POST',{},adminCookie);
  assert.equal(lostPhotoRestore.response.status,200);assert.equal(lostPhotoRestore.body.status,'pending');
  assert.match(lostPhotoRestore.body.warning,/Foto perdida, peça reenvio ao vendedor/);
  assert.equal(sqlite.prepare(catalogQuery).all().length,0,'foto indisponível não publica anúncio quebrado');
  assert.equal(sqlite.prepare("SELECT event FROM marketplace_listing_events WHERE listing_id=1 ORDER BY id DESC LIMIT 1").get().event,'admin_restored');

  sqlite.prepare('UPDATE marketplace_seller_profiles SET avatar_url=? WHERE seller_id=?').run(image,owner.body.account.id);
  await removeListingPhoto(db,{LISTING_IMAGES:{delete:async()=>{deleted++}}},image,origin,1);
  assert.equal(deleted,0,'foto ainda referenciada como avatar nunca é apagada');
 }finally{globalThis.fetch=originalFetch;sqlite.close()}
});
