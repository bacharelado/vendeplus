import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {database} from './helpers/database.mjs';
import {handleAccount} from '../functions/_shared/account.ts';
import {sendVerificationEmail} from '../functions/_shared/email-verification.ts';

const registration=(email='novo@example.invalid')=>({name:'Conta de teste',email,password:'Senha longa para teste 2026!',whatsapp:'5592000000000',neighborhood:'Poranga II',acceptContact:true});
const offer=()=>({requestId:crypto.randomUUID(),title:'Item de teste',description:'Item para testar a verificação de e-mail.',priceCents:5000,category:'Casa',condition:'Usado',fulfillment:'Retirada combinada',neighborhood:'Poranga II'});

function harness(envExtra={}){
 const {sqlite,db}=database();
 const sent=[];
 const originalFetch=globalThis.fetch;
 globalThis.fetch=async(url,options)=>{sent.push({url,options,body:JSON.parse(options.body)});return new Response(JSON.stringify({messageId:'test'}),{status:201,headers:{'Content-Type':'application/json'}})};
 const request=async(path,method='GET',data,cookie='')=>{
  const response=await handleAccount({request:new Request('https://preview.vendeplus.pages.dev/api/account/'+path,{method,headers:{Origin:'https://preview.vendeplus.pages.dev','Content-Type':'application/json',Cookie:cookie},body:data===undefined?undefined:JSON.stringify(data)}),env:{MARKETPLACE_DB:db,...envExtra}});
  const text=await response.text();
  let body;try{body=JSON.parse(text)}catch{body=text}
  return {status:response.status,body,cookie:response.headers.get('Set-Cookie')};
 };
 const verify=async(token,method='POST')=>{
  const response=await handleAccount({request:new Request('https://preview.vendeplus.pages.dev/api/account/verify-email'+(method==='GET'?'?token='+token:''),{method,headers:{'Content-Type':'application/x-www-form-urlencoded'},body:method==='POST'?new URLSearchParams({token}):undefined}),env:{MARKETPLACE_DB:db,...envExtra}});
  return {status:response.status,body:await response.text()};
 };
 return {sqlite,db,sent,request,verify,restore:()=>{globalThis.fetch=originalFetch}};
}
const configured={BREVO_API_KEY:'chave-de-teste',EMAIL_FROM:'vendeplus@example.invalid',EMAIL_FROM_NAME:'VENDE+ ITA'};
const tokenFromEmail=h=>/token=([a-f0-9]{64})/.exec(h.sent.at(-1).body.htmlContent)[1];

test('cadastro envia e-mail pela Brevo, GET não consome e POST confirma uma vez',async()=>{
 const h=harness(configured);
 try{
  const res=await h.request('register','POST',registration());
  assert.equal(res.status,201);
  assert.equal(res.body.account.emailVerified,0);
  assert.deepEqual(res.body.emailVerification,{required:true,sent:true,configured:true});
  assert.equal(h.sent.length,1);
  assert.equal(h.sent[0].url,'https://api.brevo.com/v3/smtp/email');
  assert.equal(h.sent[0].options.headers['api-key'],'chave-de-teste');
  assert.equal(h.sent[0].body.to[0].email,registration().email);
  const token=tokenFromEmail(h);
  const row=h.sqlite.prepare('SELECT * FROM marketplace_email_verifications').get();
  assert.notEqual(row.token_hash,token);
  assert.ok(row.expires_at>Math.floor(Date.now()/1000)+47*3600);
  // Aprovado + perfil completo, mas e-mail pendente: não publica.
  h.sqlite.prepare("UPDATE marketplace_sellers SET status='approved',verified_whatsapp=whatsapp WHERE id=?").run(res.body.account.id);
  h.sqlite.prepare(`INSERT INTO marketplace_seller_profiles(seller_id,avatar_url,full_name,reference_point,social_url,declaration_accepted_at) VALUES(?,'https://example.invalid/foto.png','Conta Teste Silva','Perto da praça','https://instagram.com/teste',unixepoch())`).run(res.body.account.id);
  assert.equal((await h.request('listings','POST',offer(),res.cookie)).body.status,'pending');
  const page=await h.verify(token,'GET');
  assert.match(page.body,/Confirmar meu e-mail/);
  assert.equal(h.sqlite.prepare('SELECT email_verified_at FROM marketplace_accounts').get().email_verified_at,null);
  assert.match((await h.verify(token)).body,/E-mail confirmado/);
  assert.ok(h.sqlite.prepare('SELECT email_verified_at FROM marketplace_accounts').get().email_verified_at);
  assert.match((await h.verify(token)).body,/inválido ou vencido/);
  assert.equal((await h.request('listings','POST',offer(),res.cookie)).body.status,'published');
 }finally{h.restore()}
});

test('token vencido é recusado e reenvio invalida o anterior com rate limit',async()=>{
 const h=harness(configured);
 try{
  const res=await h.request('register','POST',registration());
  const first=tokenFromEmail(h);
  h.sqlite.prepare('UPDATE marketplace_email_verifications SET expires_at=unixepoch()-1').run();
  assert.match((await h.verify(first)).body,/inválido ou vencido/);
  for(let i=0;i<3;i++)assert.equal((await h.request('resend-email-verification','POST',{},res.cookie)).status,200);
  assert.equal((await h.request('resend-email-verification','POST',{},res.cookie)).status,429);
  const latest=tokenFromEmail(h);
  assert.notEqual(latest,first);
  assert.match((await h.verify(latest)).body,/E-mail confirmado/);
  const again=await h.request('resend-email-verification','POST',{},res.cookie);
  assert.equal(again.body.alreadyVerified,true);
 }finally{h.restore()}
});

test('sem chave configurada cadastro não quebra e fica pendente visível',async()=>{
 const h=harness();
 try{
  const res=await h.request('register','POST',registration());
  assert.equal(res.status,201);
  assert.deepEqual(res.body.emailVerification,{required:true,sent:false,configured:false});
  assert.equal(h.sent.length,0);
  assert.equal(h.sqlite.prepare('SELECT count(*) AS n FROM marketplace_email_verifications').get().n,1);
  const resend=await h.request('resend-email-verification','POST',{},res.cookie);
  assert.equal(resend.status,503);
  assert.equal(resend.body.configured,false);
 }finally{h.restore()}
});

test('sem migration aplicada degrada: legado conta como confirmado',async()=>{
 const h=harness(configured);
 try{
  h.sqlite.exec('DROP TABLE marketplace_email_verifications; ALTER TABLE marketplace_accounts DROP COLUMN email_verified_at;');
  const res=await h.request('register','POST',registration());
  assert.equal(res.status,201);
  assert.equal(res.body.account.emailVerified,1);
  assert.equal(res.body.emailVerification.required,false);
  assert.equal(h.sent.length,0);
 }finally{h.restore()}
});

test('sendVerificationEmail sem configuração não chama a rede',async()=>{
 let called=false;
 const result=await sendVerificationEmail({},{to:'a@example.invalid',name:'A',token:'a'.repeat(64),requestOrigin:'https://vendeplus.pages.dev'},async()=>{called=true;return new Response('{}')});
 assert.deepEqual(result,{sent:false,configured:false,reason:'not_configured'});
 assert.equal(called,false);
});

test('aviso de e-mail pendente orienta espera e caixa de spam',()=>{
 const sellerArea=readFileSync(new URL('../src/components/SellerArea.tsx',import.meta.url),'utf8');
 assert.match(sellerArea,/Pode levar até 2 minutos para chegar — confira também a caixa de spam/);
 assert.match(sellerArea,/Reenviar e-mail de confirmação/);
});
