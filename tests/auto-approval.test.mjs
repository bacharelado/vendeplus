import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from './helpers/database.mjs';
import {handleAccount} from '../functions/_shared/account.ts';
import {catalogQuery} from '../functions/_shared/catalog-query.ts';
import {autoApprovalBlockers,AUTO_APPROVAL_MAX_PRICE_CENTS,AUTO_APPROVAL_MIN_ACCOUNT_AGE_SECONDS} from '../functions/_shared/auto-approval.ts';

const eligible={
 emailVerified:true,profileComplete:true,sellerStatus:'pending',hasPhoto:true,
 priceCents:7000,title:'Assistência técnica Samsung',description:'Software, firmware e diagnóstico com o dono presente.',
 videoId:null,accountAgeSeconds:AUTO_APPROVAL_MIN_ACCOUNT_AGE_SECONDS,hasApprovedListingBefore:false,
};

test('regras: anúncio dentro do padrão não tem bloqueio',()=>{
 assert.deepEqual(autoApprovalBlockers(eligible),[]);
 assert.deepEqual(autoApprovalBlockers({...eligible,sellerStatus:'approved',accountAgeSeconds:0}),[],'vendedor já aprovado dispensa idade mínima');
 assert.deepEqual(autoApprovalBlockers({...eligible,accountAgeSeconds:0,hasApprovedListingBefore:true}),[],'anúncio anterior aprovado dispensa idade mínima');
 assert.deepEqual(autoApprovalBlockers({...eligible,priceCents:AUTO_APPROVAL_MAX_PRICE_CENTS}),[],'preço no teto aprova');
});

test('regras: cada fuga segura o anúncio em pending',()=>{
 const cases=[
  [{emailVerified:false},'email_nao_confirmado'],
  [{profileComplete:false},'perfil_incompleto'],
  [{sellerStatus:'suspended'},'vendedor_suspenso'],
  [{hasPhoto:false},'sem_foto'],
  [{priceCents:null},'preco_ausente'],
  [{priceCents:0},'preco_ausente'],
  [{priceCents:AUTO_APPROVAL_MAX_PRICE_CENTS+1},'preco_acima_do_teto'],
  [{videoId:'abc123'},'com_video'],
  [{title:'Documentos falsos baratos'},'conteudo_sinalizado'],
  [{description:'Só vendo com pagamento antecipado via Pix antes da entrega.'},'conteudo_sinalizado'],
  [{description:'Lucro garantido todo mês, dinheiro facil.'},'conteudo_sinalizado'],
  [{accountAgeSeconds:AUTO_APPROVAL_MIN_ACCOUNT_AGE_SECONDS-1},'conta_muito_nova'],
 ];
 for(const [change,reason] of cases)
  assert.ok(autoApprovalBlockers({...eligible,...change}).includes(reason),reason);
});

function harness(){
 const {sqlite,db}=database();
 const request=async(path,method='GET',data,cookie='')=>{
  const response=await handleAccount({request:new Request('https://preview.vendeplus.pages.dev/api/account/'+path,{method,headers:{Origin:'https://preview.vendeplus.pages.dev','Content-Type':'application/json',Cookie:cookie},body:data===undefined?undefined:JSON.stringify(data)}),env:{MARKETPLACE_DB:db}});
  return {status:response.status,body:await response.json(),cookie:response.headers.get('Set-Cookie')};
 };
 return {sqlite,db,request};
}
const registration=email=>({name:'Vendedora de teste',email,password:'Senha longa para teste 2026!',whatsapp:'5592000000000',neighborhood:'Poranga II',acceptContact:true});
const offer=(change={})=>({requestId:crypto.randomUUID(),title:'Item de teste automático',description:'Item para testar a aprovação automática.',priceCents:7000,category:'Casa',condition:'Usado',fulfillment:'Retirada combinada',neighborhood:'Poranga II',...change});
// E-mail confirmado, perfil completo, conta antiga, vendedor `pending`,
// SEM WhatsApp confirmado: publica sozinho pelo perfil, não pelo número.
function readySeller(h,id){
 h.sqlite.prepare('UPDATE marketplace_accounts SET email_verified_at=unixepoch(),created_at=unixepoch()-7200 WHERE id=?').run(id);
 h.sqlite.prepare(`INSERT INTO marketplace_seller_profiles(seller_id,avatar_url,full_name,reference_point,social_url,declaration_accepted_at,declaration_ip)
  VALUES(?,'https://example.invalid/foto.png','Vendedora Teste Silva','Perto da praça','https://instagram.com/teste',unixepoch(),'203.0.113.1')
  ON CONFLICT(seller_id) DO UPDATE SET avatar_url=excluded.avatar_url,full_name=excluded.full_name,reference_point=excluded.reference_point,social_url=excluded.social_url,declaration_accepted_at=excluded.declaration_accepted_at`).run(id);
}

test('auto-aprovação publica pendente com foto e aprova o vendedor junto',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration('auto@example.invalid'));
 readySeller(h,owner.body.account.id);
 const created=await h.request('listings','POST',offer(),owner.cookie);
 assert.equal(created.status,201);
 assert.equal(created.body.status,'pending','sem foto ainda não entra');
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,0);
 // A foto chega depois (upload): abrir a lista reavalia e publica sozinho.
 h.sqlite.prepare("UPDATE marketplace_listings SET image_url='https://preview.vendeplus.pages.dev/api/media/foto.png' WHERE id=?").run(created.body.id);
 const list=await h.request('listings','GET',undefined,owner.cookie);
 assert.equal(list.body.listings[0].status,'published');
 assert.equal(h.sqlite.prepare('SELECT status FROM marketplace_sellers WHERE id=?').get(owner.body.account.id).status,'approved');
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,1);
 assert.equal(h.sqlite.prepare("SELECT count(*) AS n FROM marketplace_listing_events WHERE event='auto_published'").get().n,1);
});

test('pendente fora das regras continua pending para o administrador',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration('manual@example.invalid'));
 readySeller(h,owner.body.account.id);
 const caro=await h.request('listings','POST',offer({priceCents:AUTO_APPROVAL_MAX_PRICE_CENTS+100}),owner.cookie);
 const golpe=await h.request('listings','POST',offer({description:'Entrego depois do pagamento antecipado, pix antes de tudo.'}),owner.cookie);
 const semFoto=await h.request('listings','POST',offer(),owner.cookie);
 for(const id of [caro.body.id,golpe.body.id])
  h.sqlite.prepare("UPDATE marketplace_listings SET image_url='https://preview.vendeplus.pages.dev/api/media/foto.png' WHERE id=?").run(id);
 const list=await h.request('listings','GET',undefined,owner.cookie);
 assert.deepEqual(list.body.listings.map(item=>item.status),['pending','pending','pending']);
 assert.equal(h.sqlite.prepare('SELECT status FROM marketplace_sellers WHERE id=?').get(owner.body.account.id).status,'pending');
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,0);
 assert.ok(semFoto.body.id>0);
});

test('conta muito nova, sem e-mail ou sem perfil completo não auto-aprova',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration('nova@example.invalid'));
 const created=await h.request('listings','POST',offer(),owner.cookie);
 h.sqlite.prepare("UPDATE marketplace_listings SET image_url='https://preview.vendeplus.pages.dev/api/media/foto.png' WHERE id=?").run(created.body.id);
 let list=await h.request('listings','GET',undefined,owner.cookie);
 assert.equal(list.body.listings[0].status,'pending','sem confirmações');
 readySeller(h,owner.body.account.id);
 h.sqlite.prepare('UPDATE marketplace_accounts SET created_at=unixepoch() WHERE id=?').run(owner.body.account.id);
 list=await h.request('listings','GET',undefined,owner.cookie);
 assert.equal(list.body.listings[0].status,'pending','conta muito nova');
 h.sqlite.prepare('UPDATE marketplace_accounts SET created_at=unixepoch()-7200,email_verified_at=NULL WHERE id=?').run(owner.body.account.id);
 list=await h.request('listings','GET',undefined,owner.cookie);
 assert.equal(list.body.listings[0].status,'pending','sem e-mail confirmado');
 h.sqlite.prepare('UPDATE marketplace_accounts SET email_verified_at=unixepoch() WHERE id=?').run(owner.body.account.id);
 h.sqlite.prepare('UPDATE marketplace_seller_profiles SET declaration_accepted_at=NULL WHERE seller_id=?').run(owner.body.account.id);
 list=await h.request('listings','GET',undefined,owner.cookie);
 assert.equal(list.body.listings[0].status,'pending','sem perfil completo');
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,0);
});

test('editar pendente corrigindo o preço publica sem clique do admin',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration('edita@example.invalid'));
 readySeller(h,owner.body.account.id);
 const created=await h.request('listings','POST',offer({priceCents:AUTO_APPROVAL_MAX_PRICE_CENTS+100}),owner.cookie);
 h.sqlite.prepare("UPDATE marketplace_listings SET image_url='https://preview.vendeplus.pages.dev/api/media/foto.png' WHERE id=?").run(created.body.id);
 const edited=await h.request('listings/'+created.body.id,'PATCH',{...offer(),action:'edit'},owner.cookie);
 assert.equal(edited.status,200);
 assert.equal(edited.body.status,'published');
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,1);
});

test('editar anúncio publicado para preço acima do teto volta para análise',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration('teto@example.invalid'));
 readySeller(h,owner.body.account.id);
 const created=await h.request('listings','POST',offer(),owner.cookie);
 h.sqlite.prepare("UPDATE marketplace_listings SET image_url='https://preview.vendeplus.pages.dev/api/media/foto.png' WHERE id=?").run(created.body.id);
 const list=await h.request('listings','GET',undefined,owner.cookie);
 assert.equal(list.body.listings[0].status,'published');
 const edited=await h.request('listings/'+created.body.id,'PATCH',{...offer({priceCents:AUTO_APPROVAL_MAX_PRICE_CENTS+100}),action:'edit'},owner.cookie);
 assert.equal(edited.status,200);
 assert.equal(edited.body.status,'pending');
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,0);
});
