import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from './helpers/database.mjs';
import {handleAccount} from '../functions/_shared/account.ts';
import {catalogQuery} from '../functions/_shared/catalog-query.ts';
import {autoApprovePendingListings} from '../functions/_shared/auto-approval.ts';
import {onRequest as contactRequest} from '../functions/api/contact.ts';

function harness(){
 const {sqlite,db}=database();
 const request=async(path,method='GET',data,cookie='')=>{
  const response=await handleAccount({request:new Request('https://preview.vendeplus.pages.dev/api/account/'+path,{method,headers:{Origin:'https://preview.vendeplus.pages.dev','Content-Type':'application/json',Cookie:cookie,'CF-Connecting-IP':'203.0.113.9'},body:data===undefined?undefined:JSON.stringify(data)}),env:{MARKETPLACE_DB:db}});
  return {status:response.status,body:await response.json(),cookie:response.headers.get('Set-Cookie')};
 };
 return {sqlite,db,request};
}
const registration=email=>({name:'Loja Teste',email,password:'Senha longa para teste 2026!',whatsapp:'5592000000000',neighborhood:'Centro',acceptContact:true});
const offer=()=>({requestId:crypto.randomUUID(),title:'Item perfil completo',description:'Item para testar perfil completo.',priceCents:7000,category:'Casa',condition:'Usado',fulfillment:'Retirada combinada',neighborhood:'Centro'});
const completeProfile={name:'Loja Teste',bio:'',slug:'',sellerType:'person',businessName:'',fullName:'Maria Teste Silva',neighborhood:'Centro',referencePoint:'Perto da praça central',avatarUrl:'https://example.invalid/loja.png',socialUrl:'https://instagram.com/lojateste',declaration:true};

test('perfil completo publica sozinho sem WhatsApp confirmado e contato libera',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration('completa@example.invalid'));
 const id=owner.body.account.id;
 h.sqlite.prepare('UPDATE marketplace_accounts SET email_verified_at=unixepoch(),created_at=unixepoch()-7200 WHERE id=?').run(id);
 const created=await h.request('listings','POST',offer(),owner.cookie);
 h.sqlite.prepare("UPDATE marketplace_listings SET image_url='https://preview.vendeplus.pages.dev/api/media/foto.png' WHERE id=?").run(created.body.id);
 let list=await h.request('listings','GET',undefined,owner.cookie);
 assert.equal(list.body.listings[0].status,'pending','sem perfil completo não publica');
 const saved=await h.request('profile','PATCH',completeProfile,owner.cookie);
 assert.equal(saved.status,200);assert.equal(saved.body.profileComplete,true);
 assert.equal(saved.body.autoPublished,1,'completar o perfil publica o pendente');
 const row=h.sqlite.prepare('SELECT full_name,declaration_accepted_at,declaration_ip FROM marketplace_seller_profiles WHERE seller_id=?').get(id);
 assert.equal(row.full_name,'Maria Teste Silva');assert.ok(row.declaration_accepted_at>0);assert.equal(row.declaration_ip,'203.0.113.9');
 const catalog=h.sqlite.prepare(catalogQuery).all();
 assert.equal(catalog.length,1);assert.equal(catalog[0].canContact,1);
 assert.equal(catalog[0].profileComplete,1);assert.equal(catalog[0].whatsappVerified,0,'selo WhatsApp ausente sem confirmação');
 const contact=await contactRequest({request:new Request('https://preview.vendeplus.pages.dev/api/contact?listing='+created.body.id,{headers:{'CF-Connecting-IP':'198.51.100.2'}}),env:{MARKETPLACE_DB:h.db}});
 assert.equal(contact.status,302);assert.match(contact.headers.get('Location'),/^https:\/\/wa\.me\/5592000000000/);
 // Selo WhatsApp confirmado aparece quando o caminho manual confirma.
 h.sqlite.prepare('UPDATE marketplace_sellers SET verified_whatsapp=whatsapp WHERE id=?').run(id);
 assert.equal(h.sqlite.prepare(catalogQuery).all()[0].whatsappVerified,1);
});

test('vendedor suspenso continua bloqueado mesmo com perfil completo',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration('suspensa@example.invalid'));
 const id=owner.body.account.id;
 h.sqlite.prepare('UPDATE marketplace_accounts SET email_verified_at=unixepoch(),created_at=unixepoch()-7200 WHERE id=?').run(id);
 await h.request('profile','PATCH',completeProfile,owner.cookie);
 const created=await h.request('listings','POST',offer(),owner.cookie);
 h.sqlite.prepare("UPDATE marketplace_listings SET image_url='https://preview.vendeplus.pages.dev/api/media/foto.png',status='pending' WHERE id=?").run(created.body.id);
 h.sqlite.prepare("UPDATE marketplace_sellers SET status='suspended' WHERE id=?").run(id);
 assert.equal(await autoApprovePendingListings(h.db,id),0);
 assert.equal(h.sqlite.prepare('SELECT status FROM marketplace_listings WHERE id=?').get(created.body.id).status,'pending');
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,0);
});
