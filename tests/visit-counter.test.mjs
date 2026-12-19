import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from './helpers/database.mjs';
import {onRequest as visit} from '../functions/api/visit.ts';
import {onRequest as contact} from '../functions/api/contact.ts';
import {handleAccount} from '../functions/_shared/account.ts';

const origin='https://preview.vendeplus.pages.dev';
const today=()=>Math.floor(Date.now()/1000/86400);
const UA='Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';
const deviceA='11111111-1111-4111-8111-111111111111';
const deviceB='22222222-2222-4222-8222-222222222222';

function fixture(t){
 const {db,sqlite}=database();t.after(()=>sqlite.close());
 const ping=(deviceId,extra={})=>visit({
  request:new Request(origin+'/api/visit',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','User-Agent':UA,...extra},body:JSON.stringify({deviceId})}),
  env:{MARKETPLACE_DB:db}
 });
 return {sqlite,db,ping};
}

test('visita registrada soma no total do dia e grava só o hash do aparelho',async t=>{
 const h=fixture(t);
 const response=await h.ping(deviceA);
 assert.equal(response.status,200);
 const day=today();
 assert.equal(h.sqlite.prepare('SELECT visits FROM marketplace_visit_stats WHERE day=?').get(day).visits,1);
 const row=h.sqlite.prepare('SELECT device_hash FROM marketplace_visit_devices WHERE day=?').get(day);
 assert.match(row.device_hash,/^[a-f0-9]{64}$/);
 assert.notEqual(row.device_hash,deviceA);
});

test('mesmo aparelho no mesmo dia soma visitas de novo mas não duplica o único',async t=>{
 const h=fixture(t);
 await h.ping(deviceA);await h.ping(deviceA);await h.ping(deviceB);
 const day=today();
 assert.equal(h.sqlite.prepare('SELECT visits FROM marketplace_visit_stats WHERE day=?').get(day).visits,3);
 assert.equal(h.sqlite.prepare('SELECT COUNT(*) AS n FROM marketplace_visit_devices WHERE day=?').get(day).n,2);
 // No dia seguinte o mesmo aparelho volta a contar como único daquele dia.
 h.sqlite.exec('UPDATE marketplace_visit_devices SET day=day-1 WHERE device_hash IN (SELECT device_hash FROM marketplace_visit_devices)');
 await h.ping(deviceA);
 assert.equal(h.sqlite.prepare('SELECT COUNT(*) AS n FROM marketplace_visit_devices WHERE day=?').get(day).n,1);
});

test('robô conhecido pelo User-Agent não é contado, mas a chamada responde normalmente',async t=>{
 const h=fixture(t);
 const response=await h.ping(deviceA,{'User-Agent':'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'});
 assert.equal(response.status,200);
 assert.equal(h.sqlite.prepare('SELECT COUNT(*) AS n FROM marketplace_visit_stats').get().n,0);
 assert.equal(h.sqlite.prepare('SELECT COUNT(*) AS n FROM marketplace_visit_devices').get().n,0);
});

test('identificador fora do padrão, método errado e origem cruzada não contam e não travam',async t=>{
 const h=fixture(t);
 assert.equal((await h.ping('curto')).status,400);
 assert.equal((await h.ping(null)).status,400);
 assert.equal((await visit({request:new Request(origin+'/api/visit',{method:'GET'}),env:{MARKETPLACE_DB:h.db}})).status,405);
 assert.equal((await visit({request:new Request(origin+'/api/visit',{method:'POST',headers:{Origin:'https://evil.test','Content-Type':'application/json'},body:JSON.stringify({deviceId:deviceA})}),env:{MARKETPLACE_DB:h.db}})).status,403);
 assert.equal(h.sqlite.prepare('SELECT COUNT(*) AS n FROM marketplace_visit_stats').get().n,0);
 // Banco indisponível também não pode quebrar a página: resposta sempre ok.
 assert.equal((await visit({request:new Request(origin+'/api/visit',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','User-Agent':UA},body:JSON.stringify({deviceId:deviceA})}),env:{}})).status,200);
});

test('rajada do mesmo aparelho para de contar, mas a resposta continua ok',async t=>{
 const h=fixture(t);
 for(let i=0;i<40;i++)assert.equal((await h.ping(deviceA)).status,200);
 const day=today(),afterLimit=h.sqlite.prepare('SELECT visits FROM marketplace_visit_stats WHERE day=?').get(day).visits;
 assert.equal((await h.ping(deviceA)).status,200);
 assert.equal(h.sqlite.prepare('SELECT visits FROM marketplace_visit_stats WHERE day=?').get(day).visits,afterLimit,'limite de rajada barra sem derrubar a resposta');
});

function accountHarness(){
 const {sqlite,db}=database();
 const request=async(path,method='GET',data,cookie='')=>{
  const response=await handleAccount({request:new Request('https://preview.vendeplus.pages.dev/api/account/'+path,{method,headers:{Origin:'https://preview.vendeplus.pages.dev','Content-Type':'application/json',Cookie:cookie},body:data===undefined?undefined:JSON.stringify(data)}),env:{MARKETPLACE_DB:db}});
  return {status:response.status,body:await response.json(),cookie:response.headers.get('Set-Cookie')};
 };
 return {sqlite,db,request};
}
const registration=(email='owner@example.invalid')=>({name:'Conta de teste',email,password:'Senha longa para teste 2026!',whatsapp:'5592000000000',neighborhood:'Poranga II',acceptContact:true,role:'admin',status:'approved'});

test('painel admin mostra os números de visita; vendedor comum não acessa',async()=>{
 const h=accountHarness();
 const admin=await h.request('register','POST',registration('lider@example.invalid'));
 const seller=await h.request('register','POST',registration('vendedor@example.invalid'));
 h.sqlite.prepare("UPDATE marketplace_accounts SET role='admin' WHERE id=?").run(admin.body.account.id);
 await visit({request:new Request(origin+'/api/visit',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','User-Agent':UA},body:JSON.stringify({deviceId:deviceA})}),env:{MARKETPLACE_DB:h.db}});
 await visit({request:new Request(origin+'/api/visit',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','User-Agent':UA},body:JSON.stringify({deviceId:deviceB})}),env:{MARKETPLACE_DB:h.db}});
 assert.equal((await h.request('admin/stats','GET',undefined,seller.cookie)).status,403);
 const dashboard=await h.request('admin/stats','GET',undefined,admin.cookie);
 assert.equal(dashboard.status,200);
 assert.equal(dashboard.body.visitsToday,2);
 assert.equal(dashboard.body.visitsTotal,2);
 assert.equal(dashboard.body.devicesToday,2);
 assert.equal(dashboard.body.devicesTotal,2);
 assert.equal(dashboard.body.contactClicksToday,0);
 assert.equal(dashboard.body.contactClicksTotal,0);
});

test('clique no botão de contato do WhatsApp soma no contador do dia (item opcional)',async t=>{
 const {db,sqlite}=database();t.after(()=>sqlite.close());
 const sellerId='33333333-3333-4333-8333-333333333333';
 sqlite.prepare("INSERT INTO marketplace_sellers(id,display_name,whatsapp,verified_whatsapp,status,profile_contact) VALUES (?,?,?,?,'approved',1)").run(sellerId,'Loja Teste','5592999991234','5592999991234');
 const open=()=>contact({request:new Request(origin+'/api/contact?seller='+sellerId),env:{MARKETPLACE_DB:db}});
 assert.equal((await open()).status,302);
 assert.equal((await open()).status,302);
 const day=today();
 assert.equal(sqlite.prepare('SELECT clicks FROM marketplace_contact_clicks WHERE day=?').get(day).clicks,2);
});
