import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from './helpers/database.mjs';
import {onRequest as contact} from '../functions/api/contact.ts';

const origin='https://preview.vendeplus.pages.dev',phone='5592999991234';
const sellerId='11111111-1111-4111-8111-111111111111';
function fixture(t){
 const {db,sqlite}=database();t.after(()=>sqlite.close());
 sqlite.prepare("INSERT INTO marketplace_sellers(id,display_name,whatsapp,verified_whatsapp,status,profile_contact) VALUES (?,?,?,?,'approved',1)").run(sellerId,'Loja Teste',phone,phone);
 sqlite.prepare("INSERT INTO marketplace_listings(id,seller_id,title,description,price_cents,category,condition,fulfillment,status) VALUES (1,?,'Mesa do bairro','Mesa usada no bairro',2500,'Casa','Usado','Retirada','published')").run(sellerId);
 const open=(path,ip)=>contact({request:new Request(origin+path,{headers:ip?{'CF-Connecting-IP':ip}:{}}),env:{MARKETPLACE_DB:db}});
 return {sqlite,open};
}

test('uso normal abre o WhatsApp e rajada do mesmo IP recebe 429 com Retry-After',async t=>{
 const h=fixture(t),ip='192.0.2.10';
 // Anúncio e vitrine dividem o mesmo limite por IP: 30 aberturas em 15 min.
 for(let i=0;i<30;i++){
  const response=await h.open(i%2?'/api/contact?seller='+sellerId:'/api/contact?listing=1',ip);
  assert.equal(response.status,302);
  assert.equal(new URL(response.headers.get('Location')).pathname,'/'+phone);
 }
 const blocked=await h.open('/api/contact?listing=1',ip);
 assert.equal(blocked.status,429);
 assert.equal(blocked.headers.get('Location'),null);
 const retryAfter=Number(blocked.headers.get('Retry-After'));
 assert.ok(retryAfter>=1&&retryAfter<=900);
 assert.match(await blocked.text(),/Muitos contatos abertos em pouco tempo/);
 // Outro IP (outro comprador) não é afetado pelo bloqueio.
 assert.equal((await h.open('/api/contact?listing=1','192.0.2.11')).status,302);
 // O IP nunca é gravado em texto: só o hash SHA-256 da chave.
 const keys=h.sqlite.prepare('SELECT key FROM marketplace_rate_limits').all().map(row=>row.key);
 assert.ok(keys.length>0&&keys.every(key=>/^[a-f0-9]{64}$/.test(key)&&!key.includes(ip)));
 // Passada a janela, o mesmo IP volta a abrir contato normalmente.
 h.sqlite.exec('UPDATE marketplace_rate_limits SET expires_at=0');
 assert.equal((await h.open('/api/contact?listing=1',ip)).status,302);
});

test('sondagem de IDs inexistentes consome o limite e parâmetro inválido não',async t=>{
 const h=fixture(t);
 for(let i=0;i<35;i++)assert.equal((await h.open('/api/contact?listing=abc','192.0.2.20')).status,400);
 assert.equal((await h.open('/api/contact?listing=1','192.0.2.20')).status,302);
 // Coleta em massa costuma sondar IDs: os 404 também contam para o limite.
 for(let i=0;i<30;i++)assert.equal((await h.open('/api/contact?listing=999','192.0.2.21')).status,404);
 assert.equal((await h.open('/api/contact?listing=1','192.0.2.21')).status,429);
});
