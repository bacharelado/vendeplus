import {changeContact,confirmContact} from './seller-contact.ts';
import {reportQueue,decideReport} from './report-review.ts';
import {normalizeWhatsapp} from '../../src/lib/phone.mjs';
import {videoIdFromUrl} from '../../src/lib/video.mjs';
import {randomBytes,scrypt,timingSafeEqual,createHash} from 'node:crypto';
import {handlePasswordReset} from './password-reset.ts';
import {moderateOffer} from './moderation.ts';
import {autoApprovePendingListings,AUTO_APPROVAL_MAX_PRICE_CENTS} from './auto-approval.ts';
import {listingPhotoAvailable,managedPhotoKey,removeListingPhoto,type PhotoEnv} from './photo-cleanup.ts';
import {readJson,RequestFailure as Failure} from './http.ts';
import {consumeRateLimit} from './rate-limit.ts';
import {emailConfigured,sendVerificationEmail,type EmailEnv} from './email-verification.ts';

type Row=Record<string,unknown>;
type Statement={bind:(...values:unknown[])=>Statement;first:()=>Promise<Row|null>;all:()=>Promise<{results:Row[]}>;run:()=>Promise<{meta:{changes:number}}>};
export type Database={prepare:(query:string)=>Statement;batch:(statements:Statement[])=>Promise<unknown[]>};
type Context={request:Request;env:PhotoEnv&EmailEnv&{MARKETPLACE_DB?:Database};waitUntil?:(task:Promise<unknown>)=>void};
const reservedSlugs=new Set(['admin','api','area','catalogo','entrar','inicio','publicar','suporte','vendeplus','vendedor']);
const categories=['Alimentação','Moda','Eletrônicos','Casa','Beleza','Serviços','Veículos','Esporte e lazer','Outros'];
const legacyCategories=['Alimentação','Moda','Eletrônicos','Casa','Beleza','Serviços'];
function validNeighborhood(value:unknown){if(typeof value!=='string'||!value.trim()||value.trim().length>80)return '';return value.trim()}
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
function listingVideo(data:Row){
 const raw=data.videoUrl===undefined?'':data.videoUrl;
 if(typeof raw!=='string'||raw.length>300)throw new Failure('Link de vídeo inválido.');
 if(!raw.trim())return null;
 const id=videoIdFromUrl(raw);
 if(!id)throw new Failure('Use um link HTTPS válido de vídeo do YouTube.');
 return id;
}
const derive=(password:string,salt:string)=>new Promise<Buffer>((resolve,reject)=>scrypt(password,salt,32,{N:16384,r:8,p:5,maxmem:32*1024*1024},(error,key)=>error?reject(error):resolve(key)));
export async function passwordHash(password:string){const salt=randomBytes(16).toString('hex');return `scrypt-16384-8-5$${salt}$${(await derive(password,salt)).toString('hex')}`}
export async function passwordMatches(password:string,encoded:string){const [algorithm,salt,key]=encoded.split('$');if(algorithm!=='scrypt-16384-8-5'||!salt||!key||!/^[a-f0-9]{64}$/.test(key))return false;return timingSafeEqual(await derive(password,salt),Buffer.from(key,'hex'))}
// M4: sessão comum de 7 dias; sessão de administrador de 12 horas (vale a partir do próximo login, sem expulsar a sessão atual).
const SESSION_TTL_SECONDS=604800;
const ADMIN_SESSION_TTL_SECONDS=43200;
const cookie=(token:string,maxAge=SESSION_TTL_SECONDS)=>`__Host-vendeplus=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
const tokenFrom=(request:Request)=>{const value=request.headers.get('Cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-vendeplus='))?.split('=')[1];return value&&/^[a-f0-9]{64}$/.test(value)?value:''};
const reply=(data:unknown,status=200,extra:Record<string,string>={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra}});
function text(value:unknown,min:number,max:number){if(typeof value!=='string'||value.trim().length<min||value.trim().length>max)throw new Failure('Preencha os campos com informações válidas.');return value.trim()}
async function rate(db:Database,key:string,limit:number){
 const result=await consumeRateLimit(db,key,limit);
 if(!result.allowed)throw new Failure('Muitas tentativas. Aguarde 15 minutos e tente novamente.',429);
}
// M4 (reauth): cookie roubado sozinho não suspende vendedor nem remove anúncio.
// Ações admin destrutivas/sensíveis exigem a senha atual do administrador no corpo,
// com limite de tentativas. Não é MFA: quem tiver cookie + senha continua entrando.
async function requireAdminReauth(db:Database,account:Row,data:Row){
 const password=typeof data.password==='string'?data.password:'';
 if(password.length<8||password.length>128)throw new Failure('Confirme sua senha de administrador para continuar.',401);
 await rate(db,'admin-reauth:'+account.id,10);
 const row=await db.prepare('SELECT password_hash FROM marketplace_accounts WHERE id=?').bind(account.id).first();
 if(!row||!await passwordMatches(password,String(row.password_hash)))throw new Failure('Senha de administrador incorreta.',401);
}
// M5: a migration 0009 é preparada e só entra com aprovação. Antes dela, o
// código degrada: contas legadas contam como confirmadas e nada quebra.
const emailSchemaCache=new WeakMap<object,Promise<boolean>>();
function emailSchema(db:Database){
 let cached=emailSchemaCache.get(db);
 if(!cached){
  cached=(async()=>{
   const column=await db.prepare("SELECT name FROM pragma_table_info('marketplace_accounts') WHERE name='email_verified_at'").first();
   const table=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='marketplace_email_verifications'").first();
   return Boolean(column&&table);
  })().catch(()=>false);
  emailSchemaCache.set(db,cached);
 }
 return cached;
}
const accountFields=(schema:boolean)=>'a.id,a.email,a.neighborhood,a.role,s.display_name AS name,s.status,s.whatsapp,COALESCE(s.verified_whatsapp=s.whatsapp,0) AS contactVerified,(p.avatar_url LIKE \'https://%\' AND length(trim(COALESCE(p.full_name,\'\')))>=5 AND instr(trim(p.full_name),\' \')>0 AND length(trim(a.neighborhood))>0 AND length(trim(COALESCE(p.reference_point,\'\')))>=3 AND p.social_url LIKE \'https://%\' AND p.declaration_accepted_at IS NOT NULL) AS profileComplete,'+(schema?'COALESCE(a.email_verified_at IS NOT NULL,0)':'1')+' AS emailVerified,'+(schema?'1':'0')+' AS emailVerificationAvailable';
// Publicação direta exige vendedor aprovado, perfil completo e e-mail
// confirmado. WhatsApp confirmado é selo opcional, não porteiro.
function sellerCanPublish(account:Row){return account.status==='approved'&&Number(account.profileComplete)===1&&Number(account.emailVerified??1)===1}
async function restoreRemovedListing(db:Database,env:PhotoEnv,origin:string,id:number,listing:Row,event:'admin_restored'|'seller_restored'){
 const hasPhoto=typeof listing.image==='string'&&listing.image.length>0;
 const photoAvailable=hasPhoto&&await listingPhotoAvailable(env,listing.image,origin);
 const schema=await emailSchema(db);
 const seller=await db.prepare("SELECT s.status,(p.avatar_url LIKE 'https://%' AND length(trim(COALESCE(p.full_name,'')))>=5 AND instr(trim(p.full_name),' ')>0 AND length(trim(a.neighborhood))>0 AND length(trim(COALESCE(p.reference_point,'')))>=3 AND p.social_url LIKE 'https://%' AND p.declaration_accepted_at IS NOT NULL) AS profileComplete,"+(schema?"COALESCE(a.email_verified_at IS NOT NULL,0)":"1")+" AS emailVerified FROM marketplace_accounts a JOIN marketplace_sellers s ON s.id=a.id LEFT JOIN marketplace_seller_profiles p ON p.seller_id=s.id WHERE a.id=?").bind(listing.sellerId).first();
 const canPublish=!!seller&&sellerCanPublish(seller)&&photoAvailable&&!listing.videoId&&moderateOffer(String(listing.title),String(listing.description))!=='review'&&!(typeof listing.priceCents==='number'&&listing.priceCents>AUTO_APPROVAL_MAX_PRICE_CENTS);
 const status=canPublish?'published':'pending';
 const [updated]=await db.batch([
  db.prepare("UPDATE marketplace_listings SET status=?,image_url=CASE WHEN ?=1 THEN image_url ELSE NULL END WHERE id=? AND status='removed'").bind(status,photoAvailable?1:0,id),
  db.prepare("INSERT INTO marketplace_listing_events(listing_id,seller_id,event) SELECT ?,seller_id,? FROM marketplace_listings WHERE id=? AND changes()=1").bind(id,event,id)
 ]);
 if(Number((updated as {meta?:{changes?:number}})?.meta?.changes)!==1)throw new Failure('O anúncio mudou. Atualize a lista.',409);
 const warning=!photoAvailable?'Foto perdida, peça reenvio ao vendedor. O anúncio voltou para edição e precisa de uma nova foto antes de ser publicado.':status==='pending'?'Anúncio restaurado para edição e verificação; ainda não foi publicado.':undefined;
 return {status,...(warning?{warning}:{})};
}
export async function session(db:Database,request:Request){
 const token=tokenFrom(request);if(!token)return null;
 const schema=await emailSchema(db);
 return db.prepare(`SELECT ${accountFields(schema)} FROM marketplace_sessions t JOIN marketplace_accounts a ON a.id=t.account_id JOIN marketplace_sellers s ON s.id=a.id LEFT JOIN marketplace_seller_profiles p ON p.seller_id=s.id WHERE t.token_hash=? AND t.expires_at>unixepoch() AND s.status!='suspended'`).bind(hash(token)).first();
}
const EMAIL_TOKEN_TTL_SECONDS=172800;
async function issueEmailVerification(db:Database,env:EmailEnv,request:Request,accountId:string,email:string,name:string){
 const token=randomBytes(32).toString('hex');
 await db.batch([
  db.prepare('UPDATE marketplace_email_verifications SET used_at=unixepoch() WHERE account_id=? AND used_at IS NULL').bind(accountId),
  db.prepare('INSERT INTO marketplace_email_verifications(token_hash,account_id,email,expires_at) VALUES (?,?,?,unixepoch()+?)').bind(hash(token),accountId,email,EMAIL_TOKEN_TTL_SECONDS)
 ]);
 return sendVerificationEmail(env,{to:email,name,token,requestOrigin:new URL(request.url).origin});
}
function verificationPage(title:string,message:string,token=''){
 const form=token?`<form method="post" action="/api/account/verify-email"><input type="hidden" name="token" value="${token}"><button type="submit" style="background:#128c4a;color:#fff;border:0;border-radius:10px;padding:14px 22px;font-size:17px;font-weight:700">Confirmar meu e-mail</button></form>`:'<p><a href="/#area">Ir para Minha área</a></p>';
 return new Response(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} — VENDE+ ITA</title></head><body style="font-family:system-ui,sans-serif;margin:0;padding:32px 20px;background:#f4fbf6;color:#17301f"><main style="max-width:520px;margin:auto;background:#fff;border-radius:16px;padding:28px"><h1 style="font-size:24px">${title}</h1><p style="line-height:1.55">${message}</p>${form}</main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'"}});
}
function sessionStatement(db:Database,id:string,token:string,ttlSeconds=SESSION_TTL_SECONDS){return db.prepare('INSERT INTO marketplace_sessions(token_hash,account_id,expires_at) VALUES (?,?,unixepoch()+?)').bind(hash(token),id,ttlSeconds)}
function listingData(data:Row){
 const title=text(data.title,5,90),description=text(data.description,10,2000),fulfillment=text(data.fulfillment,1,180);
 if(typeof data.category!=='string'||!categories.includes(data.category)||typeof data.condition!=='string'||!['Novo','Usado','Não aplicável'].includes(data.condition)||!validNeighborhood(data.neighborhood))throw new Failure('Categoria, condição ou bairro inválido.');
 if(data.priceCents!==null&&(!Number.isSafeInteger(data.priceCents)||Number(data.priceCents)<=0||Number(data.priceCents)>100000000)||data.priceCents===null&&data.category!=='Serviços')throw new Failure('Informe um preço válido.');
 const category=String(data.category),storedCategory=legacyCategories.includes(category)?category:'Casa';
 const categoryLabel=legacyCategories.includes(category)?null:category;
 return [title,description,data.priceCents,storedCategory,data.condition,fulfillment,categoryLabel];
}
export async function handleAccount(context:Context){
 const {request,env}=context;
 const path=new URL(request.url).pathname.replace(/\/$/,'').replace('/api/account','');
 if(path==='/password-reset'||path.startsWith('/password-reset/'))return handlePasswordReset({request,path});
 if(!env.MARKETPLACE_DB)return reply({error:'Serviço temporariamente indisponível.'},503);
 const db=env.MARKETPLACE_DB;
 if(path==='/verify-email'){
  // GET só mostra a confirmação (scanner de e-mail não consome o token);
  // quem confirma é o POST do botão, uso único, validade de 48 horas.
  if(!(await emailSchema(db)))return verificationPage('Verificação indisponível','A confirmação automática de e-mail ainda não foi ativada. Fale com o suporte se precisar.');
  if(request.method==='GET'){
   const token=new URL(request.url).searchParams.get('token')||'';
   if(!/^[a-f0-9]{64}$/.test(token))return verificationPage('Link inválido','Este link de confirmação não é válido. Entre na sua conta e peça um novo e-mail.');
   return verificationPage('Confirme seu e-mail','Toque no botão para confirmar o e-mail da sua conta de vendedor no VENDE+ ITA.',token);
  }
  if(request.method==='POST'){
   try{
    await rate(db,`email-verify-ip:${request.headers.get('CF-Connecting-IP')||'unknown'}`,20);
    const form=await request.formData();
    const token=String(form.get('token')||'');
    if(!/^[a-f0-9]{64}$/.test(token))throw new Failure('Link inválido.',400);
    const row=await db.prepare('SELECT v.account_id AS accountId,v.email FROM marketplace_email_verifications v JOIN marketplace_accounts a ON a.id=v.account_id WHERE v.token_hash=? AND v.used_at IS NULL AND v.expires_at>unixepoch() AND a.email=v.email').bind(hash(token)).first();
    if(!row)throw new Failure('Link inválido ou vencido.',400);
    await db.batch([
     db.prepare('UPDATE marketplace_accounts SET email_verified_at=COALESCE(email_verified_at,unixepoch()) WHERE id=?').bind(row.accountId),
     db.prepare('UPDATE marketplace_email_verifications SET used_at=unixepoch() WHERE account_id=? AND used_at IS NULL').bind(row.accountId)
    ]);
    // E-mail confirmado pode ser a última regra que faltava: anúncio
    // pendente dentro das regras entra na vitrine sozinho.
    try{await autoApprovePendingListings(db,row.accountId)}catch{console.error('VENDEPLUS_AUTO_APPROVAL_PENDING',{accountId:row.accountId})}
    return verificationPage('E-mail confirmado','Pronto: seu e-mail está confirmado. Se o seu WhatsApp já estiver confirmado e o anúncio tiver foto e preço dentro das regras, ele entra na vitrine automaticamente. Senão, confirme o WhatsApp em Minha área.');
   }catch(error){
    if(error instanceof Failure&&error.status===429)return verificationPage('Muitas tentativas','Aguarde alguns minutos e tente de novo pelo link do e-mail.');
    return verificationPage('Link inválido ou vencido','Este link não funciona mais. Entre na sua conta, em Minha área, e peça um novo e-mail de confirmação.');
   }
  }
  return verificationPage('Método não permitido','Abra o link recebido no seu e-mail.');
 }
 try{
  if(!['GET','POST','PATCH'].includes(request.method))return reply({error:'Método não permitido.'},405,{Allow:'GET, POST, PATCH'});
  const data=request.method==='GET'?{}:await readJson(request);
  if(path==='/session'&&request.method==='GET')return reply({account:await session(db,request)});
  if((path==='/register'||path==='/login')&&request.method==='POST'){
   const email=text(data.email,5,254).toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Failure('Informe um e-mail válido.');
   const password=typeof data.password==='string'?data.password:'';if(password.length<8||password.length>128)throw new Failure('Use uma senha entre 8 e 128 caracteres.');
   await rate(db,`auth-ip:${path}:${request.headers.get('CF-Connecting-IP')||'unknown'}`,20);
   await rate(db,`auth-email:${path}:${email}`,10);
   const token=randomBytes(32).toString('hex');
   if(path==='/register'){
    const name=text(data.name,2,80),whatsapp=normalizeWhatsapp(data.whatsapp),neighborhood=validNeighborhood(data.neighborhood);
    if(!whatsapp||!neighborhood||data.acceptContact!==true)throw new Failure('Informe o bairro, um WhatsApp brasileiro com DDD e autorize sua divulgação nos anúncios aprovados.');
    const encoded=await passwordHash(password),id=crypto.randomUUID();
    try{await db.batch([db.prepare('INSERT INTO marketplace_sellers(id,display_name,whatsapp,contact_code) VALUES (?,?,?,lower(hex(randomblob(4)))||char(58)||(unixepoch()+604800))').bind(id,name,whatsapp),db.prepare('INSERT INTO marketplace_accounts(id,email,password_hash,neighborhood) VALUES (?,?,?,?)').bind(id,email,encoded,neighborhood),sessionStatement(db,id,token)])}
    catch(error){if(await db.prepare('SELECT id FROM marketplace_accounts WHERE email=?').bind(email).first())throw new Failure('Não foi possível cadastrar com esse e-mail. Tente entrar na sua conta.',409);throw error}
    const schema=await emailSchema(db);
    // Legado entra confirmado pelo DEFAULT 1 da migration 0009; cadastro novo
    // nasce pendente: zera a confirmação logo após o insert, antes da resposta.
    if(schema)await db.prepare('UPDATE marketplace_accounts SET email_verified_at=NULL WHERE id=?').bind(id).run();
    let emailVerification:{required:boolean;sent:boolean;configured:boolean}={required:schema,sent:false,configured:emailConfigured(env)};
    if(schema){
     try{const sent=await issueEmailVerification(db,env,request,id,email,name);emailVerification={required:true,sent:sent.sent,configured:sent.configured}}
     catch{console.error('VENDEPLUS_EMAIL_VERIFICATION_PENDING',{accountId:id})}
    }else console.error('VENDEPLUS_EMAIL_MIGRATION_PENDING',{accountId:id});
    return reply({account:await db.prepare(`SELECT ${accountFields(schema)} FROM marketplace_accounts a JOIN marketplace_sellers s ON s.id=a.id LEFT JOIN marketplace_seller_profiles p ON p.seller_id=s.id WHERE a.id=?`).bind(id).first(),emailVerification},201,{'Set-Cookie':cookie(token)});
   }
   const credentials=await db.prepare('SELECT a.id,a.password_hash,a.role,s.status FROM marketplace_accounts a JOIN marketplace_sellers s ON s.id=a.id WHERE a.email=?').bind(email).first();
   const dummy='scrypt-16384-8-5$00000000000000000000000000000000$'+'0'.repeat(64);
   const valid=await passwordMatches(password,String(credentials?.password_hash||dummy));
   if(!valid||!credentials||credentials.status==='suspended')throw new Failure('E-mail ou senha inválidos.',401);
   const ttlSeconds=credentials.role==='admin'?ADMIN_SESSION_TTL_SECONDS:SESSION_TTL_SECONDS;
   await db.batch([db.prepare('DELETE FROM marketplace_sessions WHERE account_id=? AND (expires_at<=unixepoch() OR token_hash NOT IN (SELECT token_hash FROM marketplace_sessions WHERE account_id=? ORDER BY expires_at DESC LIMIT 4))').bind(credentials.id,credentials.id),sessionStatement(db,String(credentials.id),token,ttlSeconds)]);
   return reply({account:await session(db,new Request(request.url,{headers:{Cookie:`__Host-vendeplus=${token}`}}))},200,{'Set-Cookie':cookie(token,ttlSeconds)});
  }
  if(path==='/logout'&&request.method==='POST'){await db.prepare('DELETE FROM marketplace_sessions WHERE token_hash=?').bind(hash(tokenFrom(request))).run();return reply({ok:true},200,{'Set-Cookie':cookie('',0)})}
  const account=await session(db,request);if(!account)throw new Failure('Entre na sua conta para continuar.',401);
  if(path==='/resend-email-verification'&&request.method==='POST'){
   if(Number(account.emailVerified)===1)return reply({ok:true,alreadyVerified:true,sent:false,configured:emailConfigured(env)});
   if(!(await emailSchema(db)))return reply({ok:false,configured:false,message:'A confirmação automática de e-mail ainda não foi ativada.'},503);
   await rate(db,'email-resend:'+account.id,3);
   const sent=await issueEmailVerification(db,env,request,String(account.id),String(account.email),String(account.name||''));
   return reply({ok:sent.sent,sent:sent.sent,configured:sent.configured,message:sent.sent?'E-mail de confirmação enviado. Confira sua caixa de entrada e o spam.':'O envio de e-mail ainda não está configurado. Sua conta ficou registrada como pendente.'},sent.sent?200:503);
  }
  if(path==='/listings'&&request.method==='GET'){
   // Abrir a própria lista reavalia os pendentes (idade da conta, foto,
   // confirmações): quem passou nas regras já aparece publicado.
   try{await autoApprovePendingListings(db,account.id)}catch{console.error('VENDEPLUS_AUTO_APPROVAL_PENDING',{accountId:account.id})}
   const [result,removed]=await Promise.all([
    db.prepare('SELECT l.id,l.title,l.description,l.price_cents AS priceCents,COALESCE(l.category_label,l.category) AS category,l.condition,l.fulfillment,l.status,l.video_id AS videoId,l.image_url AS storedImage,l.photo_request_id AS photoVersion,d.neighborhood FROM marketplace_listings l LEFT JOIN marketplace_listing_details d ON d.listing_id=l.id WHERE l.seller_id=? AND l.status!=\'removed\' ORDER BY l.created_at DESC,l.id DESC LIMIT 200').bind(account.id).all(),
    db.prepare("SELECT id,title,description,price_cents AS priceCents,category,condition,fulfillment,status,video_id AS videoId FROM marketplace_listings WHERE seller_id=? AND status='removed' ORDER BY created_at DESC,id DESC LIMIT 200").bind(account.id).all()
   ]);
   return reply({listings:result.results.map(({storedImage,...offer})=>({...offer,image:managedPhotoKey(storedImage,new URL(request.url).origin)?'/api/media/owner-'+offer.id+'?v='+(offer.photoVersion||'original'):storedImage||null})),removedListings:removed.results});
  }
  const ownRestore=/^\/listings\/([1-9]\d*)\/restore$/.exec(path);
  if(ownRestore&&request.method==='POST'){
   const id=Number(ownRestore[1]);if(!Number.isSafeInteger(id))throw new Failure('Anúncio inválido.');
   const listing=await db.prepare("SELECT seller_id AS sellerId,title,description,price_cents AS priceCents,video_id AS videoId,image_url AS image FROM marketplace_listings WHERE id=? AND seller_id=? AND status='removed'").bind(id,account.id).first();
   if(!listing)throw new Failure('Anúncio removido não encontrado.',404);
   return reply({ok:true,...await restoreRemovedListing(db,env,new URL(request.url).origin,id,listing,'seller_restored')});
  }
  const ownPhoto=/^\/listings\/([1-9]\d*)\/photo$/.exec(path);
  if(ownPhoto&&request.method==='GET'){
   const photo=await db.prepare("SELECT photo_request_id AS photoVersion FROM marketplace_listings WHERE id=? AND seller_id=? AND status!='removed'").bind(Number(ownPhoto[1]),account.id).first();
   if(!photo)throw new Failure('Anúncio não encontrado.',404);
   return reply(photo);
  }
  if(path==='/listings'&&request.method==='POST'){
   const values=listingData(data),videoId=listingVideo(data),requestId=text(data.requestId,32,36);if(!/^(?:[a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(requestId))throw new Failure('Identificador da solicitação inválido.');
   const previous=await db.prepare('SELECT l.id,l.status FROM marketplace_listings l JOIN marketplace_listing_details d ON d.listing_id=l.id WHERE d.seller_id=? AND d.request_id=?').bind(account.id,requestId).first();if(previous)return reply({id:previous.id,status:previous.status});
   await rate(db,`listing:${account.id}`,10);
   const count=await db.prepare("SELECT count(*) AS total FROM marketplace_listings WHERE seller_id=? AND status NOT IN ('removed','sold')").bind(account.id).first();if(Number(count?.total)>=50)throw new Failure('Você atingiu o limite de 50 anúncios ativos.',409);
   const id=Number.parseInt(randomBytes(6).toString('hex'),16);
   const status=!sellerCanPublish(account)||videoId||moderateOffer(String(values[0]),String(values[1]))==='review'||(typeof values[2]==='number'&&values[2]>AUTO_APPROVAL_MAX_PRICE_CENTS)?'pending':'published';
   const results=await db.batch([
    db.prepare("INSERT INTO marketplace_listings(id,seller_id,title,description,price_cents,category,condition,fulfillment,video_id,status,category_label) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM marketplace_listings WHERE seller_id=? AND status NOT IN ('removed','sold')) < 50").bind(id,account.id,...values.slice(0,6),videoId,status,values[6],account.id),
    db.prepare('INSERT INTO marketplace_listing_details(listing_id,neighborhood,request_id,seller_id) SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM marketplace_listings WHERE id=? AND seller_id=?)').bind(id,validNeighborhood(data.neighborhood),requestId,account.id,id,account.id),
    db.prepare("INSERT INTO marketplace_listing_events(listing_id,seller_id,event) SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM marketplace_listings WHERE id=? AND seller_id=?)").bind(id,account.id,status==='published'?'auto_published':'flagged_for_review',id,account.id)
   ]);
   if(Number((results[0] as {meta?:{changes?:number}})?.meta?.changes)!==1)throw new Failure('Você atingiu o limite de 50 anúncios ativos.',409);
   return reply({id,status},201);
  }
  if(path==='/profile'&&request.method==='GET'){
   await db.prepare("UPDATE marketplace_sellers SET contact_code=lower(hex(randomblob(4)))||char(58)||(unixepoch()+604800) WHERE id=? AND verified_whatsapp IS NOT whatsapp AND (contact_code IS NULL OR instr(contact_code,':')=0 OR CAST(substr(contact_code,10) AS INTEGER)<=unixepoch())").bind(account.id).run();
   const profile=await db.prepare("SELECT s.display_name AS name,s.whatsapp,substr(s.contact_code,1,8) AS contactCode,s.profile_contact AS profileContact,COALESCE(s.verified_whatsapp=s.whatsapp,0) AS contactVerified,a.neighborhood,COALESCE(p.bio,'') AS bio,p.slug,COALESCE(p.seller_type,'person') AS sellerType,COALESCE(p.business_name,'') AS businessName,p.avatar_url AS avatarUrl,p.cover_url AS coverUrl,COALESCE(p.full_name,'') AS fullName,COALESCE(p.reference_point,'') AS referencePoint,p.social_url AS socialUrl,p.declaration_accepted_at AS declarationAcceptedAt,(p.avatar_url LIKE 'https://%' AND length(trim(COALESCE(p.full_name,'')))>=5 AND instr(trim(p.full_name),' ')>0 AND length(trim(a.neighborhood))>0 AND length(trim(COALESCE(p.reference_point,'')))>=3 AND p.social_url LIKE 'https://%' AND p.declaration_accepted_at IS NOT NULL) AS profileComplete FROM marketplace_sellers s JOIN marketplace_accounts a ON a.id=s.id LEFT JOIN marketplace_seller_profiles p ON p.seller_id=s.id WHERE s.id=?").bind(account.id).first();
   return reply({profile});
  }
  if(path==='/contact'&&request.method==='PATCH'){
   const password=typeof data.password==='string'?data.password:'';
   if(password.length<8||password.length>128)throw new Failure('Confirme sua senha para trocar o WhatsApp.',401);
   await rate(db,'contact:'+account.id,8);
   const row=await db.prepare('SELECT password_hash FROM marketplace_accounts WHERE id=?').bind(account.id).first();
   if(!row||!await passwordMatches(password,String(row.password_hash)))throw new Failure('Confirme sua senha para trocar o WhatsApp.',401);
   await changeContact(db,account.id,data);
   return reply({ok:true});
  }
  if(path==='/profile'&&request.method==='PATCH'){
   const name=text(data.name,2,80),bio=typeof data.bio==='string'?data.bio.trim():'',sellerType=data.sellerType==='business'?'business':'person';
   const businessName=typeof data.businessName==='string'?data.businessName.trim():'';
   const slug=typeof data.slug==='string'?data.slug.trim().toLowerCase():'';
   const fullName=typeof data.fullName==='string'?data.fullName.trim().replace(/\s+/g,' '):'';
   const referencePoint=typeof data.referencePoint==='string'?data.referencePoint.trim():'';
   const neighborhood=data.neighborhood===undefined?String(account.neighborhood||''):validNeighborhood(data.neighborhood);
   const avatarUrl=typeof data.avatarUrl==='string'&&data.avatarUrl.trim()?data.avatarUrl.trim():null;
   const socialUrl=typeof data.socialUrl==='string'&&data.socialUrl.trim()?data.socialUrl.trim():null;
   const declaration=data.declaration===true;
   if(bio.length>600||businessName.length>80||fullName.length>120||referencePoint.length>160)throw new Failure('Perfil muito longo.');
   if(fullName&&(fullName.length<5||!fullName.includes(' ')))throw new Failure('Informe seu nome completo (nome e sobrenome). Ele fica interno, não aparece na vitrine.');
   if(!neighborhood)throw new Failure('Informe seu bairro.');
   for(const [url,label] of [[avatarUrl,'foto'],[socialUrl,'rede social']] as const){
    if(url){let parsed:URL;try{parsed=new URL(url)}catch{throw new Failure('Link de '+label+' inválido.')}
     if(parsed.protocol!=='https:'||url.length>500)throw new Failure('Use um link HTTPS válido de '+label+'.')}}
   if(socialUrl&&!/(^|\.)(instagram\.com|facebook\.com)$/i.test(new URL(socialUrl).hostname))throw new Failure('Informe seu Instagram ou Facebook (link instagram.com ou facebook.com).');
   if(slug&&(!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])?$/.test(slug)||reservedSlugs.has(slug)))throw new Failure('Escolha um @nome com 3 a 40 caracteres, letras, números ou hífen.');
   if(sellerType==='business'&&!businessName)throw new Failure('Informe o nome da loja ou negócio.');
   if(slug){const owner=await db.prepare('SELECT seller_id FROM marketplace_seller_profiles WHERE lower(slug)=? AND seller_id!=?').bind(slug,account.id).first();if(owner)throw new Failure('Este @nome já está em uso.',409)}
   const ip=(request.headers.get('CF-Connecting-IP')||request.headers.get('X-Forwarded-For')?.split(',')[0]||'').trim().slice(0,64)||null;
   await db.batch([
    db.prepare('UPDATE marketplace_sellers SET display_name=? WHERE id=?').bind(name,account.id),
    db.prepare('UPDATE marketplace_accounts SET neighborhood=? WHERE id=?').bind(neighborhood,account.id),
    db.prepare(`INSERT INTO marketplace_seller_profiles(seller_id,bio,slug,seller_type,business_name,avatar_url,full_name,reference_point,social_url,declaration_accepted_at,declaration_ip)
      VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(seller_id) DO UPDATE SET bio=excluded.bio,slug=excluded.slug,seller_type=excluded.seller_type,
      business_name=excluded.business_name,avatar_url=excluded.avatar_url,full_name=excluded.full_name,reference_point=excluded.reference_point,
      social_url=excluded.social_url,declaration_accepted_at=excluded.declaration_accepted_at,declaration_ip=excluded.declaration_ip`)
     .bind(account.id,bio,slug||null,sellerType,businessName,avatarUrl,fullName,referencePoint,socialUrl,declaration?Math.floor(Date.now()/1000):null,declaration?ip:null)]);
   // Completou o perfil: pendentes dentro das regras publicam sozinhos.
   let autoPublished=0;try{autoPublished=await autoApprovePendingListings(db,account.id)}catch{console.error('VENDEPLUS_AUTO_APPROVAL_PENDING',{accountId:account.id})}
   const profileComplete=Boolean(avatarUrl&&fullName&&neighborhood&&referencePoint.length>=3&&socialUrl&&declaration);
   return reply({ok:true,profileComplete,autoPublished});
  }
  const own=/^\/listings\/(\d+)$/.exec(path);
  if(own&&request.method==='PATCH'){
   const id=Number(own[1]);if(!Number.isSafeInteger(id)||id<=0)throw new Failure('Anúncio inválido.');
   const current=await db.prepare("SELECT status,image_url AS image,title,description,video_id AS videoId FROM marketplace_listings WHERE id=? AND seller_id=?").bind(id,account.id).first();
   if(!current||current.status==='removed')throw new Failure('Anúncio não encontrado.',404);
   if(data.action==='edit'){
    const values=listingData(data),videoId=data.videoUrl===undefined?(typeof current.videoId==='string'?current.videoId:null):listingVideo(data);
    // Editing cannot reopen a sold/paused listing or bypass an existing review.
    const status=['sold','paused'].includes(String(current.status))?String(current.status):
     (['pending','rejected'].includes(String(current.status))||!sellerCanPublish(account)||(videoId!==current.videoId&&!!videoId)||moderateOffer(String(values[0]),String(values[1]))==='review'||(typeof values[2]==='number'&&values[2]>AUTO_APPROVAL_MAX_PRICE_CENTS)?'pending':'published');
    // A concurrent removal/moderation decision must not be undone by a stale edit.
    const results=await db.batch([
     db.prepare('UPDATE marketplace_listings SET title=?,description=?,price_cents=?,category=?,condition=?,fulfillment=?,video_id=?,status=?,category_label=? WHERE id=? AND seller_id=? AND status=?').bind(...values.slice(0,6),videoId,status,values[6],id,account.id,current.status),
     db.prepare('UPDATE marketplace_listing_details SET neighborhood=? WHERE listing_id=? AND seller_id=? AND changes()=1').bind(validNeighborhood(data.neighborhood),id,account.id),
     db.prepare('INSERT INTO marketplace_listing_events(listing_id,seller_id,event) SELECT ?,?,? WHERE changes()=1').bind(id,account.id,'edited')
    ]);
    if(Number((results[0] as {meta?:{changes?:number}})?.meta?.changes)!==1)throw new Failure('O anúncio mudou. Atualize a página antes de editar.',409);
    // Editar pode corrigir o que segurava o anúncio (preço, descrição):
    // pendente dentro das regras entra na vitrine sem clique do admin.
    // Rejeitado continua rejeitado: a reavaliação só olha `pending`.
    if(status==='pending'&&['pending','published'].includes(String(current.status))){
     try{await autoApprovePendingListings(db,account.id)}catch{console.error('VENDEPLUS_AUTO_APPROVAL_PENDING',{accountId:account.id})}
     const current=await db.prepare('SELECT status FROM marketplace_listings WHERE id=? AND seller_id=?').bind(id,account.id).first();
     return reply({ok:true,status:typeof current?.status==='string'?current.status:status});
    }
    return reply({ok:true,status});
   }
   if(!['paused','sold','removed','published'].includes(String(data.status)))throw new Failure('Ação inválida.');
   if(data.status==='published'&&current.status!=='paused')throw new Failure('Somente anúncios pausados podem ser reativados.',409);
   if(data.status==='paused'&&current.status!=='published')throw new Failure('Somente anúncios publicados podem ser pausados.',409);
   if(data.status==='sold'&&!['published','paused'].includes(String(current.status)))throw new Failure('O anúncio não pode ser marcado como vendido.',409);
   const priceRow=await db.prepare('SELECT price_cents AS priceCents FROM marketplace_listings WHERE id=? AND seller_id=?').bind(id,account.id).first();
   const status=data.status==='published'&&(!sellerCanPublish(account)||!!current.videoId||moderateOffer(String(current.title),String(current.description))==='review'||(typeof priceRow?.priceCents==='number'&&priceRow.priceCents>AUTO_APPROVAL_MAX_PRICE_CENTS))?'pending':String(data.status);
   const result=await db.prepare('UPDATE marketplace_listings SET status=? WHERE id=? AND seller_id=? AND status=? AND title=? AND description=?').bind(status,id,account.id,current.status,current.title,current.description).run();if(!result.meta.changes)throw new Failure('O anúncio mudou. Atualize.',409);
   await db.prepare('INSERT INTO marketplace_listing_events(listing_id,seller_id,event) VALUES (?,?,?)').bind(id,account.id,status).run();
   return reply({ok:true,status});
  }
  if(path==='/password'&&request.method==='POST'){
    const oldPassword=typeof data.oldPassword==='string'?data.oldPassword:'',newPassword=typeof data.newPassword==='string'?data.newPassword:'';
    if(newPassword.length<8||newPassword.length>128)throw new Failure('Nova senha deve ter entre 8 e 128 caracteres.');
    if(oldPassword.length<8||oldPassword.length>128)throw new Failure('Senha atual incorreta.',401);
    await rate(db,'password:'+account.id,8);
    const row=await db.prepare('SELECT password_hash FROM marketplace_accounts WHERE id=?').bind(account.id).first();
    if(!row||!await passwordMatches(oldPassword,String(row.password_hash)))throw new Failure('Senha atual incorreta.',401);
    const next=await passwordHash(newPassword);
    const resetTable=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='marketplace_password_resets'").first();
    await db.batch([
      db.prepare('UPDATE marketplace_accounts SET password_hash=? WHERE id=?').bind(next,account.id),
      db.prepare('DELETE FROM marketplace_sessions WHERE account_id=? AND token_hash!=?').bind(account.id,hash(tokenFrom(request))),
      ...(resetTable?[db.prepare('UPDATE marketplace_password_resets SET used_at=unixepoch() WHERE account_id=?').bind(account.id)]:[])
    ]);
    return reply({ok:true});
  }
  if(path==='/delete-account'&&request.method==='POST'){
   // Exclusão de verdade (LGPD): exige senha, apaga conta e vínculos. Nada de desativar fingindo apagar.
   if(account.role==='admin')throw new Failure('Conta de administração não pode ser excluída por aqui. Fale com o suporte.',409);
   const password=typeof data.password==='string'?data.password:'';
   if(password.length<8||password.length>128)throw new Failure('Senha incorreta.',401);
   await rate(db,'delete-account:'+account.id,5);
   const row=await db.prepare('SELECT password_hash FROM marketplace_accounts WHERE id=?').bind(account.id).first();
   if(!row||!await passwordMatches(password,String(row.password_hash)))throw new Failure('Senha incorreta.',401);
   const photos=(await db.prepare('SELECT id,image_url AS image FROM marketplace_listings WHERE seller_id=? AND image_url IS NOT NULL').bind(account.id).all()).results;
   const profile=await db.prepare('SELECT avatar_url AS avatar,cover_url AS cover FROM marketplace_seller_profiles WHERE seller_id=?').bind(account.id).first();
   const resetTable=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='marketplace_password_resets'").first();
   const verificationSchema=await emailSchema(db);
   await db.batch([
    db.prepare('DELETE FROM marketplace_reports WHERE listing_id IN (SELECT id FROM marketplace_listings WHERE seller_id=?)').bind(account.id),
    db.prepare('DELETE FROM marketplace_seller_reports WHERE seller_id=?').bind(account.id),
    db.prepare('DELETE FROM marketplace_moderation_log WHERE listing_id IN (SELECT id FROM marketplace_listings WHERE seller_id=?)').bind(account.id),
    db.prepare('DELETE FROM marketplace_seller_reviews WHERE seller_id=?').bind(account.id),
    db.prepare('DELETE FROM marketplace_listing_events WHERE seller_id=?').bind(account.id),
    db.prepare('DELETE FROM marketplace_listing_details WHERE seller_id=?').bind(account.id),
    db.prepare('DELETE FROM marketplace_listings WHERE seller_id=?').bind(account.id),
    db.prepare('DELETE FROM marketplace_seller_profiles WHERE seller_id=?').bind(account.id),
    ...(resetTable?[db.prepare('DELETE FROM marketplace_password_resets WHERE account_id=?').bind(account.id)]:[]),
    ...(verificationSchema?[db.prepare('DELETE FROM marketplace_email_verifications WHERE account_id=?').bind(account.id)]:[]),
    db.prepare('DELETE FROM marketplace_sessions WHERE account_id=?').bind(account.id),
    db.prepare('DELETE FROM marketplace_accounts WHERE id=?').bind(account.id),
    db.prepare('DELETE FROM marketplace_sellers WHERE id=?').bind(account.id)
   ]);
   let photoWarning='';
   for(const photo of photos){try{await removeListingPhoto(db,env,photo.image,new URL(request.url).origin,Number(photo.id))}catch{console.error('VENDEPLUS_PHOTO_CLEANUP_PENDING',{listingId:photo.id});photoWarning=' Conta excluída. A limpeza de alguma foto ficou pendente e será concluída pela equipe.'}}
   for(const image of [profile?.avatar,profile?.cover]){if(image){try{await removeListingPhoto(db,env,image,new URL(request.url).origin,0)}catch{photoWarning=' Conta excluída. A limpeza de alguma foto ficou pendente e será concluída pela equipe.'}}}
   return reply({ok:true,...(photoWarning?{warning:photoWarning.trim()}:{})},200,{'Set-Cookie':cookie('',0)});
  }
  if(path==='/admin/sellers'&&request.method==='GET'){
    if(account.role!=='admin')throw new Failure('Acesso restrito.',403);
    const schema=await emailSchema(db);
    const items=await db.prepare("SELECT a.id,a.email,a.neighborhood,a.role,a.created_at AS createdAt,s.display_name AS name,s.status,s.whatsapp,COALESCE(s.verified_whatsapp=s.whatsapp,0) AS contactVerified,(p.avatar_url LIKE 'https://%' AND length(trim(COALESCE(p.full_name,'')))>=5 AND instr(trim(p.full_name),' ')>0 AND length(trim(a.neighborhood))>0 AND length(trim(COALESCE(p.reference_point,'')))>=3 AND p.social_url LIKE 'https://%' AND p.declaration_accepted_at IS NOT NULL) AS profileComplete,"+(schema?"COALESCE(a.email_verified_at IS NOT NULL,0)":"1")+" AS emailVerified FROM marketplace_accounts a JOIN marketplace_sellers s ON s.id=a.id LEFT JOIN marketplace_seller_profiles p ON p.seller_id=s.id ORDER BY a.created_at DESC LIMIT 200").all();
    return reply({sellers:items.results,emailVerification:{available:schema,configured:emailConfigured(env)}});
  }
  if(path==='/admin/listings'&&request.method==='GET'){
    if(account.role!=='admin')throw new Failure('Acesso restrito.',403);
    const items=await db.prepare("SELECT l.id,l.title,l.status,l.created_at AS createdAt,s.display_name AS seller FROM marketplace_listings l JOIN marketplace_sellers s ON s.id=l.seller_id WHERE l.status!='removed' ORDER BY l.created_at DESC LIMIT 200").all();
    return reply({listings:items.results});
  }
  if(path==='/admin/removed-listings'&&request.method==='GET'){
    if(account.role!=='admin')throw new Failure('Acesso restrito.',403);
    const items=await db.prepare("SELECT l.id,l.title,l.status,l.created_at AS createdAt,s.display_name AS seller FROM marketplace_listings l JOIN marketplace_sellers s ON s.id=l.seller_id WHERE l.status='removed' ORDER BY l.created_at DESC LIMIT 200").all();
    return reply({listings:items.results});
  }
  if(path==='/admin/auto-published'&&request.method==='GET'){
    if(account.role!=='admin')throw new Failure('Acesso restrito.',403);
    // Conferência pós-automação: só o evento e dados públicos do anúncio.
    // Nada de e-mail ou WhatsApp nesta lista.
    const items=await db.prepare("SELECT e.id AS eventId,e.listing_id AS listingId,e.created_at AS publishedAt,l.title,l.price_cents AS priceCents,COALESCE(l.category_label,l.category) AS category,l.status,s.display_name AS seller,d.neighborhood FROM marketplace_listing_events e JOIN marketplace_listings l ON l.id=e.listing_id JOIN marketplace_sellers s ON s.id=e.seller_id LEFT JOIN marketplace_listing_details d ON d.listing_id=l.id WHERE e.event='auto_published' ORDER BY e.created_at DESC,e.id DESC LIMIT 100").all();
    return reply({events:items.results});
  }
  const adminRestore=/^\/admin\/listings\/(\d+)\/restore$/.exec(path);
  if(adminRestore&&request.method==='POST'){
    if(account.role!=='admin')throw new Failure('Acesso restrito.',403);
    const id=Number(adminRestore[1]);
    const listing=await db.prepare("SELECT l.seller_id AS sellerId,l.title,l.description,l.price_cents AS priceCents,l.video_id AS videoId,l.image_url AS image FROM marketplace_listings l WHERE l.id=? AND l.status='removed'").bind(id).first();
    if(!listing)throw new Failure('Anúncio removido não encontrado.',404);
    return reply({ok:true,...await restoreRemovedListing(db,env,new URL(request.url).origin,id,listing,'admin_restored')});
  }
  const adminListing=/^\/admin\/listings\/(\d+)$/.exec(path);
  if(adminListing&&request.method==='POST'){
    if(account.role!=='admin')throw new Failure('Acesso restrito.',403);
    const id=Number(adminListing[1]);
    if(data.status!=='removed')throw new Failure('Ação inválida.');
    await requireAdminReauth(db,account,data);
    const listing=await db.prepare("SELECT seller_id FROM marketplace_listings WHERE id=? AND status!='removed'").bind(id).first();
    if(!listing)throw new Failure('Anúncio não encontrado.',404);
    await db.batch([
      db.prepare("UPDATE marketplace_listings SET status='removed' WHERE id=? AND status!='removed'").bind(id),
      db.prepare("INSERT INTO marketplace_listing_events(listing_id,seller_id,event) SELECT ?,?,? WHERE changes()=1").bind(id,listing.seller_id,'admin_removed')
    ]);
    return reply({ok:true});
  }
  if(path==='/admin/stats'&&request.method==='GET'){
    if(account.role!=='admin')throw new Failure('Acesso restrito.',403);
    const sellers=await db.prepare('SELECT COUNT(*) AS total FROM marketplace_accounts').first();
    const published=await db.prepare("SELECT COUNT(*) AS total FROM marketplace_listings l JOIN marketplace_sellers s ON s.id=l.seller_id WHERE l.status='published' AND s.status='approved'").first();
    const reports=await db.prepare("SELECT (SELECT COUNT(*) FROM marketplace_reports WHERE status='open')+(SELECT COUNT(*) FROM marketplace_seller_reports WHERE status='open') AS total").first();
    const listings=await db.prepare("SELECT COUNT(*) AS total FROM marketplace_listings WHERE status!='removed'").first();
    // Contador de visitas (M-contador): dia é o mesmo corte usado em todo o
    // projeto (unixepoch()/86400), não um fuso horário local.
    const day=Math.floor(Date.now()/1000/86400);
    const visitsToday=await db.prepare('SELECT visits AS total FROM marketplace_visit_stats WHERE day=?').bind(day).first();
    const visitsTotal=await db.prepare('SELECT COALESCE(SUM(visits),0) AS total FROM marketplace_visit_stats').first();
    const devicesToday=await db.prepare('SELECT COUNT(*) AS total FROM marketplace_visit_devices WHERE day=?').bind(day).first();
    const devicesTotal=await db.prepare('SELECT COUNT(DISTINCT device_hash) AS total FROM marketplace_visit_devices').first();
    const contactsToday=await db.prepare('SELECT clicks AS total FROM marketplace_contact_clicks WHERE day=?').bind(day).first();
    const contactsTotal=await db.prepare('SELECT COALESCE(SUM(clicks),0) AS total FROM marketplace_contact_clicks').first();
    return reply({
      sellers:Number(sellers?.total||0),published:Number(published?.total||0),reports:Number(reports?.total||0),listings:Number(listings?.total||0),
      visitsToday:Number(visitsToday?.total||0),visitsTotal:Number(visitsTotal?.total||0),
      devicesToday:Number(devicesToday?.total||0),devicesTotal:Number(devicesTotal?.total||0),
      contactClicksToday:Number(contactsToday?.total||0),contactClicksTotal:Number(contactsTotal?.total||0)
    });
  }
  if(path==='/admin/reports'&&request.method==='GET'){
    if(account.role!=='admin')throw new Failure('Acesso restrito.',403);
    const status=new URL(request.url).searchParams.get('status')||'open';
    if(status!=='open'&&status!=='closed')throw new Failure('Fila inválida.');
    return reply({reports:await reportQueue(db,status)});
  }
  const reportReview=/^\/admin\/reports\/(?:(seller|listing)\/)?(\d+)$/.exec(path);
  if(reportReview&&request.method==='POST'){
    if(account.role!=='admin')throw new Failure('Acesso restrito.',403);
    if(data.decision==='suspended'||data.decision==='removed')await requireAdminReauth(db,account,data);
    await decideReport(db,account.id,Number(reportReview[2]),reportReview[1]==='seller'?'seller':'listing',data.decision);
    return reply({ok:true});
  }
  const verifySeller=/^\/admin\/sellers\/([a-f0-9-]{36})\/contact$/.exec(path);
  if(verifySeller&&request.method==='POST'){
    if(account.role!=='admin')throw new Failure('Acesso restrito.',403);
    await rate(db,'confirm:'+account.id,20);
    await confirmContact(db,account.id,verifySeller[1],data);
    return reply({ok:true});
  }
  const adminSeller=/^\/admin\/sellers\/([a-f0-9-]{36})$/.exec(path);
  if(adminSeller&&request.method==='POST'){
    if(account.role!=='admin')throw new Failure('Acesso restrito.',403);
    if(!['suspended','approved'].includes(String(data.status)))throw new Failure('Status inválido.');
    // O admin pode aprovar a própria conta de vendedor (com reauth), mas
    // nunca suspender a si mesmo. WhatsApp confirmado não é mais porteiro.
    if(adminSeller[1]===account.id&&data.status==='suspended')throw new Failure('Não é permitido bloquear a própria conta.',409);
    await requireAdminReauth(db,account,data);
    const [update]=await db.batch([
      db.prepare('UPDATE marketplace_sellers SET status=? WHERE id=?').bind(data.status,adminSeller[1]),
      ...(data.status==='suspended'?[db.prepare('DELETE FROM marketplace_sessions WHERE account_id=?').bind(adminSeller[1])]:[])
    ]);
    if(!(update as {meta:{changes:number}}).meta.changes)throw new Failure('Vendedor não encontrado.',404);
    if(data.status==='approved'){try{await autoApprovePendingListings(db,adminSeller[1])}catch{console.error('VENDEPLUS_AUTO_APPROVAL_PENDING',{accountId:adminSeller[1]})}}
    return reply({ok:true});
  }
  if(path.startsWith('/moderation')){
   if(account.role!=='admin')throw new Failure('Acesso restrito à administração.',403);
   if(path==='/moderation'&&request.method==='GET')return reply({listings:(await db.prepare("SELECT l.id,l.title,l.description,l.video_id AS videoId,l.price_cents AS priceCents,COALESCE(l.category_label,l.category) AS category,l.condition,l.fulfillment,s.display_name AS seller,s.whatsapp,s.status AS sellerStatus,COALESCE(s.verified_whatsapp=s.whatsapp,0) AS contactVerified FROM marketplace_listings l JOIN marketplace_sellers s ON s.id=l.seller_id WHERE l.status='pending' ORDER BY l.created_at LIMIT 100").all()).results});
   const sellerReview=/^\/moderation\/(\d+)\/seller$/.exec(path);
   if(sellerReview&&request.method==='POST'){
    if(data.confirmContact!==true)throw new Failure('Confirme a revisão do cadastro e a propriedade do WhatsApp.');
    const listing=await db.prepare("SELECT seller_id FROM marketplace_listings WHERE id=? AND status='pending'").bind(Number(sellerReview[1])).first();if(!listing)throw new Failure('Anúncio não encontrado.',404);
    await rate(db,'confirm:'+account.id,20);
    await confirmContact(db,account.id,listing.seller_id,data);
    return reply({ok:true});
   }
   const target=/^\/moderation\/(\d+)$/.exec(path);
   if(target&&request.method==='POST'){
    if(!['published','rejected'].includes(String(data.status)))throw new Failure('Decisão inválida.');
    const id=Number(target[1]);
    const listing=await db.prepare("SELECT seller_id FROM marketplace_listings WHERE id=? AND status='pending'").bind(id).first();if(!listing)throw new Failure('Anúncio pendente não encontrado.',404);
    const schema=await emailSchema(db);
    const emailGate=schema?" AND EXISTS (SELECT 1 FROM marketplace_accounts a WHERE a.id=marketplace_listings.seller_id AND a.email_verified_at IS NOT NULL)":"";
    const [updated]=await db.batch([
     db.prepare("UPDATE marketplace_listings SET status=? WHERE id=? AND status='pending' AND (?='rejected' OR (EXISTS (SELECT 1 FROM marketplace_sellers s WHERE s.id=marketplace_listings.seller_id AND s.status='approved')"+emailGate+"))").bind(data.status,id,data.status),
     db.prepare("INSERT INTO marketplace_moderation_log(admin_id,listing_id,action) SELECT ?,?,? WHERE changes()=1").bind(account.id,id,data.status)
    ]);
    if(!(updated as {meta:{changes:number}}).meta.changes)throw new Failure('Confira o e-mail e a situação atual do anúncio.',409);
    return reply({ok:true});
   }
  }
  return reply({error:'Recurso não encontrado.'},404);
 }catch(error){return error instanceof Failure?reply({error:error.message},error.status):reply({error:'Serviço temporariamente indisponível. Tente novamente.'},503)}
}

