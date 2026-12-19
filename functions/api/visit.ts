import type {Database} from '../_shared/account.ts';
import {readJson,RequestFailure as Failure} from '../_shared/http.ts';
import {consumeRateLimit} from '../_shared/rate-limit.ts';
import {createHash} from 'node:crypto';

type Context={request:Request;env:{MARKETPLACE_DB?:Database}};
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const reply=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers});

// Filtro simples contra robôs óbvios pelo User-Agent declarado. Não pega
// bots que escondem ou falsificam o User-Agent (ex.: headless browser se
// passando por Chrome comum) — limitação aceita e documentada no resumo.
const BOT_USER_AGENT=/bot|spider|crawl|slurp|facebookexternalhit|whatsapp|telegrambot|discordbot|pingdom|uptimerobot|lighthouse|ahrefsbot|semrushbot|mj12bot|petalbot|bytespider|headlesschrome/i;

// Visitante = identificador aleatório gerado e guardado no navegador do
// comprador (não é IP, e-mail ou qualquer dado pessoal). Aqui só chega esse
// ID; é transformado em hash SHA-256 antes de ser gravado, então nem o
// identificador original fica no banco. Como o ID já nasce aleatório (alta
// entropia), não precisa de sal: não há nada reversível para proteger além
// de evitar reaproveitar a mesma string como estava.
export async function onRequest({request,env}:Context){
 if(request.method!=='POST')return new Response(null,{status:405,headers:{...headers,Allow:'POST'}});
 if(!env.MARKETPLACE_DB)return reply({ok:true}); // contador indisponível nunca é erro pro visitante
 const db=env.MARKETPLACE_DB;
 try{
  const data=await readJson(request,512);
  const deviceId=typeof data.deviceId==='string'?data.deviceId:'';
  if(!/^[A-Za-z0-9_-]{16,128}$/.test(deviceId))throw new Failure('Identificador inválido.');
  const userAgent=request.headers.get('User-Agent')||'';
  if(userAgent.trim()&&!BOT_USER_AGENT.test(userAgent)){
   const deviceHash=createHash('sha256').update(deviceId).digest('hex');
   // Mesmo limite de janela fixa já usado no resto do projeto; generoso
   // o bastante pra uso normal (várias abas/recargas), barra só rajada.
   const quota=await consumeRateLimit(db,'visit:'+deviceHash,40);
   if(quota.allowed){
    const day=Math.floor(Date.now()/1000/86400);
    await db.batch([
     db.prepare('INSERT INTO marketplace_visit_stats(day,visits) VALUES (?,1) ON CONFLICT(day) DO UPDATE SET visits=visits+1').bind(day),
     db.prepare('INSERT OR IGNORE INTO marketplace_visit_devices(device_hash,day) VALUES (?,?)').bind(deviceHash,day)
    ]);
   }
  }
  return reply({ok:true});
 }catch(error){
  return error instanceof Failure?reply({error:error.message},error.status):reply({ok:true});
 }
}
