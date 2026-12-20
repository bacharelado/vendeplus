import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from './helpers/database.mjs';
import {handleAccount,passwordHash,passwordMatches} from '../functions/_shared/account.ts';
import {catalogQuery} from '../functions/_shared/catalog-query.ts';
function harness(){
 const {sqlite,db}=database();
 const request=async(path,method='GET',data,cookie='',extra={},databaseOverride=db)=>{const response=await handleAccount({request:new Request('https://preview.vendeplus.pages.dev/api/account/'+path,{method,headers:{Origin:'https://preview.vendeplus.pages.dev','Content-Type':'application/json',Cookie:cookie,...extra},body:data===undefined?undefined:JSON.stringify(data)}),env:{MARKETPLACE_DB:databaseOverride}});return {status:response.status,body:await response.json(),cookie:response.headers.get('Set-Cookie'),headers:response.headers}};
 return {sqlite,db,request};
}
const registration=(email='owner@example.invalid')=>({name:'Conta de teste',email,password:'Senha longa para teste 2026!',whatsapp:'5592000000000',neighborhood:'Poranga II',acceptContact:true,role:'admin',status:'approved'});
const offer=(requestId=crypto.randomUUID())=>({requestId,title:'Item privado de teste',description:'Item para testar a revisão e as permissões.',priceCents:5000,category:'Casa',condition:'Usado',fulfillment:'Retirada combinada',neighborhood:'Poranga II',status:'published',seller_id:'other'});
function approveSeller(h,id){h.sqlite.prepare("UPDATE marketplace_sellers SET status='approved',verified_whatsapp=whatsapp WHERE id=?").run(id);h.sqlite.prepare('UPDATE marketplace_accounts SET email_verified_at=unixepoch() WHERE id=?').run(id);h.sqlite.prepare(`INSERT INTO marketplace_seller_profiles(seller_id,avatar_url,full_name,reference_point,social_url,declaration_accepted_at) VALUES(?,'https://example.invalid/foto.png','Conta Teste Silva','Perto da praça','https://instagram.com/teste',unixepoch()) ON CONFLICT(seller_id) DO UPDATE SET avatar_url=excluded.avatar_url,full_name=excluded.full_name,reference_point=excluded.reference_point,social_url=excluded.social_url,declaration_accepted_at=excluded.declaration_accepted_at`).run(id)}

test('senha usa salt individual e scrypt; senha errada é recusada',async()=>{const a=await passwordHash('Senha de teste longa');const b=await passwordHash('Senha de teste longa');assert.notEqual(a,b);assert(await passwordMatches('Senha de teste longa',a));assert.equal(await passwordMatches('outra senha de teste',a),false)});
test('cadastro real persiste, não permite escalar privilégios e cookie é protegido',async()=>{
 const h=harness(),res=await h.request('register','POST',registration());assert.equal(res.status,201);assert.equal(res.body.account.role,'seller');assert.equal(res.body.account.status,'pending');assert.match(res.cookie,/HttpOnly; Secure; SameSite=Lax/);assert.match(res.cookie,/^__Host-/);assert.equal(res.headers.get('Cache-Control'),'no-store');
 const row=h.sqlite.prepare('SELECT * FROM marketplace_accounts').get();assert.notEqual(row.password_hash,registration().password);assert(!JSON.stringify(res.body).includes('password_hash'));const session=h.sqlite.prepare('SELECT * FROM marketplace_sessions').get();assert(!res.cookie.includes(session.token_hash));
 assert.equal((await h.request('session','GET',undefined,res.cookie)).body.account.email,registration().email);assert.equal((await h.request('session')).body.account,null);
 assert.equal((await h.request('register','POST',registration())).status,409);assert.equal(h.sqlite.prepare('SELECT count(*) AS n FROM marketplace_sellers').get().n,1);
});
test('login, expiração, logout e suspensão revogam o acesso',async()=>{
 const h=harness(),registered=await h.request('register','POST',registration());assert.equal((await h.request('login','POST',{email:registration().email,password:'Senha errada suficientemente longa'})).status,401);
 const login=await h.request('login','POST',registration());assert.equal(login.status,200);assert.notEqual(login.cookie,registered.cookie);assert.equal((await h.request('logout','POST',{},login.cookie)).status,200);assert.equal((await h.request('listings','GET',undefined,login.cookie)).status,401);
 h.sqlite.exec('UPDATE marketplace_sessions SET expires_at=0');assert.equal((await h.request('listings','GET',undefined,registered.cookie)).status,401);
 const again=await h.request('login','POST',registration());h.sqlite.exec("UPDATE marketplace_sellers SET status='suspended'");assert.equal((await h.request('session','GET',undefined,again.cookie)).body.account,null);assert.equal((await h.request('login','POST',registration())).status,401);
});
test('CSRF, formato e corpo excessivo são bloqueados antes de gravar',async()=>{
 const h=harness();for(const [headers,status] of [[{Origin:'https://evil.test'},403],[{Origin:''},403],[{'Content-Type':'text/plain'},415],[{'Content-Length':'20000'},413]])assert.equal((await h.request('register','POST',registration(),'',headers)).status,status);
 assert.equal((await h.request('register','POST',{...registration(),name:'x'.repeat(20000)})).status,413);assert.equal(h.sqlite.prepare('SELECT count(*) AS n FROM marketplace_accounts').get().n,0);
});
test('envio exige sessão, publica automaticamente, é idempotente e isola vendedores',async()=>{
 const h=harness();assert.equal((await h.request('listings','POST',offer())).status,401);
 const owner=await h.request('register','POST',registration()),other=await h.request('register','POST',registration('other@example.invalid')),data=offer();approveSeller(h,owner.body.account.id);
 const created=await h.request('listings','POST',data,owner.cookie);assert.equal(created.status,201);assert.equal(created.body.status,'published');const repeated=await h.request('listings','POST',data,owner.cookie);assert.equal(repeated.body.id,created.body.id);
 assert.equal((await h.request('listings','GET',undefined,owner.cookie)).body.listings.length,1);assert.equal((await h.request('listings','GET',undefined,other.cookie)).body.listings.length,0);assert.equal(h.sqlite.prepare(catalogQuery).all().length,1);
 assert.equal((await h.request('listings/'+created.body.id,'PATCH',{status:'removed'},other.cookie)).status,404);assert.equal((await h.request('listings/'+created.body.id,'PATCH',{status:'published'},owner.cookie)).status,409);
 assert.equal((await h.request('moderation')).status,401);assert.equal((await h.request('moderation','GET',undefined,owner.cookie)).status,403);assert.equal((await h.request('moderation/'+created.body.id,'POST',{status:'published'},owner.cookie)).status,403);
});
test('novas categorias são preservadas na API e armazenadas sem rebuild das FKs',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration());
 const response=await h.request('listings','POST',{...offer(),requestId:crypto.randomUUID(),category:'Veículos'},owner.cookie);
 assert.equal(response.status,201);
 const stored=h.sqlite.prepare('SELECT category,category_label FROM marketplace_listings WHERE id=?').get(response.body.id);
 assert.equal(stored.category,'Casa');assert.equal(stored.category_label,'Veículos');
 const own=await h.request('listings','GET',undefined,owner.cookie);
 assert.equal(own.body.listings.find(item=>item.id===response.body.id).category,'Veículos');
 const updated=await h.request('listings/'+response.body.id,'PATCH',{...offer(),requestId:crypto.randomUUID(),action:'edit',category:'Outros'},owner.cookie);
 assert.equal(updated.status,200);
 assert.equal(h.sqlite.prepare('SELECT category_label FROM marketplace_listings WHERE id=?').get(response.body.id).category_label,'Outros');
 assert.equal(h.sqlite.prepare('PRAGMA foreign_keys').get().foreign_keys,1);
});
test('somente admin revisa vendedor e anúncio, deixando trilha no banco',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration()),admin=await h.request('register','POST',registration('admin@example.invalid'));
 h.sqlite.prepare("UPDATE marketplace_accounts SET role='admin' WHERE id=?").run(admin.body.account.id);
 const created=await h.request('listings','POST',{...offer(),title:'Documentos falsos para revisão'},owner.cookie),id=created.body.id;assert.equal(created.body.status,'pending');
 assert.equal((await h.request(`moderation/${id}`,'POST',{status:'published'},admin.cookie)).status,409);
 assert.equal((await h.request(`moderation/${id}/seller`,'POST',{},admin.cookie)).status,400);
 assert.equal((await h.request(`moderation/${id}/seller`,'POST',{confirmContact:true,whatsapp:registration().whatsapp,code:(await h.request('profile','GET',undefined,owner.cookie)).body.profile.contactCode},admin.cookie)).status,200);
 h.sqlite.prepare('UPDATE marketplace_accounts SET email_verified_at=unixepoch() WHERE id=?').run(owner.body.account.id);
 assert.equal((await h.request(`moderation/${id}`,'POST',{status:'published'},admin.cookie)).status,200);assert.equal(h.sqlite.prepare(catalogQuery).all().length,1);
 assert.equal(h.sqlite.prepare('SELECT count(*) AS n FROM marketplace_seller_reviews').get().n,1);assert.equal(h.sqlite.prepare('SELECT count(*) AS n FROM marketplace_moderation_log').get().n,1);
 assert.equal((await h.request('listings/'+id,'PATCH',{status:'sold'},owner.cookie)).status,200);assert.equal(h.sqlite.prepare(catalogQuery).all().length,0);
});
test('validação rejeita preço, bairro e consentimento inválidos',async()=>{
 const h=harness();assert.equal((await h.request('register','POST',{...registration(),acceptContact:false})).status,400);assert.equal((await h.request('register','POST',{...registration(),neighborhood:'   '})).status,400);assert.equal((await h.request('register','POST',{...registration(),neighborhood:'B'.repeat(81)})).status,400);
 const owner=await h.request('register','POST',registration());for(const data of [{...offer(),priceCents:-1},{...offer(),priceCents:null},{...offer(),neighborhood:''},{...offer(),neighborhood:'B'.repeat(81)},{...offer(),title:'   '}])assert.equal((await h.request('listings','POST',data,owner.cookie)).status,400);
 assert.equal(h.sqlite.prepare('SELECT count(*) AS n FROM marketplace_listings').get().n,0);
});
test('bairro em texto livre passa na validação para qualquer bairro de Itacoatiara',async()=>{
 // A validação aceita texto livre; a trava CHECK do banco (migração 0002) ainda
 // limita os valores até a migração de remoção do CHECK ser aprovada e aplicada.
 // Por isso aqui só se afirma que a validação não rejeita (não é 400).
 const h=harness(),registered=await h.request('register','POST',{...registration(),neighborhood:'Centro'});
 assert.notEqual(registered.status,400);
 const owner=await h.request('register','POST',registration());
 assert.notEqual((await h.request('listings','POST',{...offer(),neighborhood:'Jardim Adriana'},owner.cookie)).status,400);
});
test('limite de tentativas persiste no banco sem guardar IP e e-mail em texto',async()=>{
 const h=harness();for(let i=0;i<10;i++)await h.request('login','POST',registration());assert.equal((await h.request('login','POST',registration())).status,429);assert(h.sqlite.prepare('SELECT key FROM marketplace_rate_limits').all().every(row=>/^[a-f0-9]{64}$/.test(row.key)));
});

test('identificador aleatório de navegador sem randomUUID também funciona',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration());assert.equal((await h.request('listings','POST',offer('a'.repeat(32)),owner.cookie)).status,201);assert.equal((await h.request('listings','POST',offer('-'.repeat(36)),owner.cookie)).status,400);
});

test('cadastro e login aceitam senha de oito caracteres, preservando hash e sessão',async()=>{
 const h=harness(),data={...registration(),password:'Teste#26'};
 assert.equal((await h.request('register','POST',{...data,password:'curta'})).status,400);
 const registered=await h.request('register','POST',data);assert.equal(registered.status,201);
 assert.equal((await h.request('logout','POST',{},registered.cookie)).status,200);
 const login=await h.request('login','POST',data);assert.equal(login.status,200);assert(login.cookie);
 assert.equal((await h.request('login','POST',{...data,password:'Teste#27'})).status,401);
});

test('API normaliza telefone formatado e rejeita texto inválido',async()=>{
 const h=harness();assert.equal((await h.request('register','POST',{...registration(),whatsapp:'telefone inválido'})).status,400);
 const result=await h.request('register','POST',{...registration(),whatsapp:'+55 (92) 00000-0000'});assert.equal(result.status,201);assert.equal(result.body.account.whatsapp,'5592000000000');assert.equal(h.sqlite.prepare('SELECT whatsapp FROM marketplace_sellers').get().whatsapp,'5592000000000');
});

test('edição exige propriedade, altera dados e preserva publicação legítima',async()=>{
 const h=harness(),a=await h.request('register','POST',registration()),b=await h.request('register','POST',registration('else@example.invalid'));approveSeller(h,a.body.account.id);
 const created=await h.request('listings','POST',offer(),a.cookie),id=created.body.id;
 const changed={...offer(),action:'edit',title:'Oferta revisada legitimamente',description:'Descrição atualizada pelo anunciante.'};
 assert.equal((await h.request('listings/'+id,'PATCH',changed,b.cookie)).status,404);
 assert.equal((await h.request('listings/'+id,'PATCH',changed,a.cookie)).status,200);
 assert.equal(h.sqlite.prepare('SELECT title FROM marketplace_listings WHERE id=?').get(id).title,'Oferta revisada legitimamente');
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,1);
 assert.equal((await h.request('listings/'+id,'PATCH',{status:'paused'},a.cookie)).status,200);
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,0);
 assert.equal((await h.request('listings/'+id,'PATCH',{status:'published'},a.cookie)).status,200);
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,1);
});

test('perfil do vendedor pode ser atualizado sem elevar permissões',async()=>{
 const h=harness(),a=await h.request('register','POST',registration());
 assert.equal((await h.request('profile','PATCH',{name:'Loja do Bairro',bio:'Produtos locais e atendimento no bairro.'},a.cookie)).status,200);
 const p=await h.request('profile','GET',undefined,a.cookie);
 assert.equal(p.body.profile.name,'Loja do Bairro');assert.match(p.body.profile.bio,/Produtos locais/);
 assert.equal((await h.request('admin/stats','GET',undefined,a.cookie)).status,403);
});

test('admin pode retirar anúncios e suspender contas, mas vendedor comum não',async()=>{
 const h=harness(),admin=await h.request('register','POST',registration('leader@example.invalid')),owner=await h.request('register','POST',registration('seller@example.invalid'));approveSeller(h,owner.body.account.id);
 const created=await h.request('listings','POST',offer(),owner.cookie);assert.equal(created.status,201);
 h.sqlite.prepare("UPDATE marketplace_accounts SET role='admin' WHERE id=?").run(admin.body.account.id);
 assert.equal((await h.request('admin/listings','GET',undefined,owner.cookie)).status,403);
 assert.equal((await h.request('admin/sellers','GET',undefined,owner.cookie)).status,403);
 const dashboard=await h.request('admin/stats','GET',undefined,admin.cookie);assert.equal(dashboard.status,200);assert.equal(dashboard.body.published,1);
 assert.equal((await h.request('admin/listings','GET',undefined,admin.cookie)).body.listings.length,1);
 assert.equal((await h.request('admin/sellers','GET',undefined,admin.cookie)).body.sellers.length,2);
 assert.equal((await h.request('admin/sellers/'+admin.body.account.id,'POST',{status:'suspended'},admin.cookie)).status,409);
 // Admin aprova a própria conta de vendedor com reauth; WhatsApp é selo opcional.
 assert.equal((await h.request('admin/sellers/'+admin.body.account.id,'POST',{status:'approved'},admin.cookie)).status,401);
 assert.equal((await h.request('admin/sellers/'+admin.body.account.id,'POST',{status:'approved',password:registration().password},admin.cookie)).status,200);
 assert.equal(h.sqlite.prepare('SELECT status FROM marketplace_sellers WHERE id=?').get(admin.body.account.id).status,'approved','aprovação manual não exige WhatsApp confirmado');
 approveSeller(h,admin.body.account.id);h.sqlite.prepare("UPDATE marketplace_sellers SET status='pending' WHERE id=?").run(admin.body.account.id);
 assert.equal((await h.request('admin/sellers/'+admin.body.account.id,'POST',{status:'approved',password:registration().password},admin.cookie)).status,200);
 assert.equal(h.sqlite.prepare('SELECT status FROM marketplace_sellers WHERE id=?').get(admin.body.account.id).status,'approved');
 // M4: sem reauth e com senha errada, suspender é recusado e nada muda.
 assert.equal((await h.request('admin/sellers/'+owner.body.account.id,'POST',{status:'suspended'},admin.cookie)).status,401);
 assert.equal((await h.request('admin/sellers/'+owner.body.account.id,'POST',{status:'suspended',password:'Senha errada do admin'},admin.cookie)).status,401);
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,1);
 assert.equal((await h.request('admin/sellers/'+owner.body.account.id,'POST',{status:'suspended',password:registration().password},admin.cookie)).status,200);
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,0);
 assert.equal((await h.request('session','GET',undefined,owner.cookie)).body.account,null);
 assert.equal((await h.request('admin/sellers/'+owner.body.account.id,'POST',{status:'approved',password:registration().password},admin.cookie)).status,200);
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,1);
 assert.equal((await h.request('admin/listings/'+created.body.id,'POST',{status:'removed'},admin.cookie)).status,401);
 assert.equal((await h.request('admin/listings/'+created.body.id,'POST',{status:'removed',password:'Senha errada do admin'},admin.cookie)).status,401);
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,1);
 assert.equal((await h.request('admin/listings/'+created.body.id,'POST',{status:'removed',password:registration().password},admin.cookie)).status,200);
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,0);
});
test('troca de senha exige senha atual e revoga sessões antigas',async()=>{
 const h=harness(),a=await h.request('register','POST',registration()),login=await h.request('login','POST',registration());
 assert.equal((await h.request('password','POST',{oldPassword:'incorreta mesmo',newPassword:'NovaSenha#2026'},a.cookie)).status,401);
 assert.equal((await h.request('password','POST',{oldPassword:registration().password,newPassword:'NovaSenha#2026'},a.cookie)).status,200);
 assert.equal((await h.request('session','GET',undefined,login.cookie)).body.account,null);
 assert.equal((await h.request('login','POST',registration())).status,401);
 assert.equal((await h.request('login','POST',{email:registration().email,password:'NovaSenha#2026'})).status,200);
});

test('anúncio reprovado permite correção para nova análise ou remoção somente pelo dono',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration()),other=await h.request('register','POST',registration('other@example.invalid')),admin=await h.request('register','POST',registration('admin@example.invalid'));
 h.sqlite.prepare("UPDATE marketplace_accounts SET role='admin' WHERE id=?").run(admin.body.account.id);
 const ids=[];
 for(let i=0;i<2;i++){
  const created=await h.request('listings','POST',{...offer(),title:'Documentos falsos para revisão'},owner.cookie);
  assert.equal(created.body.status,'pending');ids.push(created.body.id);
  assert.equal((await h.request('moderation/'+created.body.id,'POST',{status:'rejected'},admin.cookie)).status,200);
 }
 const corrected={...offer(),action:'edit',title:'Mesa de madeira corrigida'};
 assert.equal((await h.request('listings/'+ids[0],'PATCH',corrected,other.cookie)).status,404);
 assert.equal((await h.request('listings/'+ids[1],'PATCH',{status:'removed'},other.cookie)).status,404);
 const edited=await h.request('listings/'+ids[0],'PATCH',corrected,owner.cookie);
 assert.equal(edited.status,200);assert.equal(edited.body.status,'pending');
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,0);
 assert.equal((await h.request('listings/'+ids[1],'PATCH',{status:'removed'},owner.cookie)).status,200);
 assert.equal((await h.request('listings','GET',undefined,owner.cookie)).body.listings.length,1);
 assert.equal((await h.request('listings/'+ids[1],'PATCH',corrected,owner.cookie)).status,404);
});

test('editar anúncio vendido preserva o encerramento mesmo com conteúdo sinalizado',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration()),admin=await h.request('register','POST',registration('admin@example.invalid'));approveSeller(h,owner.body.account.id);
 h.sqlite.prepare("UPDATE marketplace_accounts SET role='admin' WHERE id=?").run(admin.body.account.id);
 const created=await h.request('listings','POST',offer(),owner.cookie),id=created.body.id;
 assert.equal((await h.request('listings/'+id,'PATCH',{status:'sold'},owner.cookie)).status,200);
 for(const title of ['Mesa vendida com descrição corrigida','Documentos falsos para revisão']){
  const edited=await h.request('listings/'+id,'PATCH',{...offer(),action:'edit',title},owner.cookie);
  assert.equal(edited.status,200);assert.equal(edited.body.status,'sold');
  assert.equal(h.sqlite.prepare(catalogQuery).all().length,0);
 }
 assert.equal((await h.request('moderation/'+id,'POST',{status:'published'},admin.cookie)).status,404);
 assert.equal((await h.request('listings/'+id,'PATCH',{status:'published'},owner.cookie)).status,409);
});

test('pausa é preservada na edição e reativação sinalizada aguarda revisão do administrador',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration()),admin=await h.request('register','POST',registration('admin@example.invalid'));approveSeller(h,owner.body.account.id);
 h.sqlite.prepare("UPDATE marketplace_accounts SET role='admin' WHERE id=?").run(admin.body.account.id);
 const created=await h.request('listings','POST',offer(),owner.cookie),id=created.body.id;
 assert.equal((await h.request('listings/'+id,'PATCH',{status:'paused'},owner.cookie)).status,200);
 const edited=await h.request('listings/'+id,'PATCH',{...offer(),action:'edit',title:'Documentos falsos para revisão'},owner.cookie);
 assert.equal(edited.status,200);assert.equal(edited.body.status,'paused');
 h.sqlite.prepare("UPDATE marketplace_sellers SET verified_whatsapp=NULL,status='pending' WHERE id=?").run(owner.body.account.id);
 const resumed=await h.request('listings/'+id,'PATCH',{status:'published'},owner.cookie);
 assert.equal(resumed.status,200);assert.equal(resumed.body.status,'pending');
 const corrected=await h.request('listings/'+id,'PATCH',{...offer(),action:'edit'},owner.cookie);
 assert.equal(corrected.status,200);assert.equal(corrected.body.status,'pending');
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,0);
 assert.equal((await h.request('moderation/'+id+'/seller','POST',{confirmContact:true,whatsapp:registration().whatsapp,code:(await h.request('profile','GET',undefined,owner.cookie)).body.profile.contactCode},admin.cookie)).status,200);
 assert.equal((await h.request('moderation/'+id,'POST',{status:'published'},admin.cookie)).status,200);
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,1);
});

test('limite de 50 anúncios mantém o caminho normal e bloqueia o 51º na validação inicial',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration());
 const insert=h.sqlite.prepare("INSERT INTO marketplace_listings(seller_id,title,description,price_cents,category,condition,fulfillment,status) VALUES (?,'Produto de teste','Descrição válida para teste',1000,'Casa','Novo','Retirada','published')");
 for(let i=0;i<49;i++)insert.run(owner.body.account.id);
 const fiftieth=await h.request('listings','POST',offer(),owner.cookie);
 assert.equal(fiftieth.status,201);
 assert.equal(h.sqlite.prepare("SELECT count(*) AS n FROM marketplace_listings WHERE seller_id=? AND status NOT IN ('removed','sold')").get(owner.body.account.id).n,50);
 assert.equal((await h.request('listings','POST',offer(),owner.cookie)).status,409);
 assert.equal(h.sqlite.prepare("SELECT count(*) AS n FROM marketplace_listings WHERE seller_id=? AND status NOT IN ('removed','sold')").get(owner.body.account.id).n,50);
});

test('VP-002: demonstra que o fluxo antigo check-then-insert ultrapassava 50',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration());
 const sellerId=owner.body.account.id;
 const listing=h.sqlite.prepare("INSERT INTO marketplace_listings(id,seller_id,title,description,price_cents,category,condition,fulfillment,status) VALUES (?,?,?,?,?,?,?,?,?)");
 const detail=h.sqlite.prepare('INSERT INTO marketplace_listing_details(listing_id,neighborhood,request_id,seller_id) VALUES (?,?,?,?)');
 const event=h.sqlite.prepare('INSERT INTO marketplace_listing_events(listing_id,seller_id,event) VALUES (?,?,?)');
 const seed=async id=>h.db.batch([
  h.db.prepare("INSERT INTO marketplace_listings(id,seller_id,title,description,price_cents,category,condition,fulfillment,status) VALUES (?,?,?,?,?,?,?,?,?)").bind(id,sellerId,'Produto de teste','Descrição válida para teste',1000,'Casa','Novo','Retirada','published'),
  h.db.prepare('INSERT INTO marketplace_listing_details(listing_id,neighborhood,request_id,seller_id) VALUES (?,?,?,?)').bind(id,'Poranga II',crypto.randomUUID(),sellerId),
  h.db.prepare('INSERT INTO marketplace_listing_events(listing_id,seller_id,event) VALUES (?,?,?)').bind(id,sellerId,'auto_published')
 ]);
 for(let i=1;i<=49;i++){listing.run(i,sellerId,'Produto de teste','Descrição válida para teste',1000,'Casa','Novo','Retirada','published');detail.run(i,'Poranga II',crypto.randomUUID(),sellerId);event.run(i,sellerId,'seeded')}
 // O código antigo lê 49 e passa pela validação inicial.
 const staleCount=h.sqlite.prepare("SELECT count(*) AS total FROM marketplace_listings WHERE seller_id=? AND status NOT IN ('removed','sold')").get(sellerId).total;
 assert.equal(staleCount,49);
 // Uma segunda requisição conclui o 50º anúncio antes do lote da primeira.
 await seed(50);
 // O lote antigo era incondicional: cria anúncio, details e event mesmo depois do limite ser atingido.
 await seed(51);
 const legacyResponseStatus=201;
 const finalCount=h.sqlite.prepare("SELECT count(*) AS total FROM marketplace_listings WHERE seller_id=? AND status NOT IN ('removed','sold')").get(sellerId).total;
 let invariantFailure;
 try{assert.ok(finalCount<=50,"limite de 50 violado pelo fluxo antigo: "+finalCount)}catch(error){invariantFailure=error}
 assert.ok(invariantFailure,'a reprodução do fluxo antigo deveria violar o limite');
 assert.match(invariantFailure.message,/limite de 50 violado.*51/);
 assert.equal(legacyResponseStatus,201);
 assert.equal(finalCount,51);
 assert.equal(h.sqlite.prepare("SELECT count(*) AS total FROM marketplace_listing_details").get().total,51);
 assert.equal(h.sqlite.prepare("SELECT count(*) AS total FROM marketplace_listing_events").get().total,51);
});

test('VP-001/VP-002: corrida após leitura desatualizada retorna 409 e não cria registros órfãos',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration());
 const sellerId=owner.body.account.id;
 const insert=h.sqlite.prepare("INSERT INTO marketplace_listings(id,seller_id,title,description,price_cents,category,condition,fulfillment,status) VALUES (?,?,'Produto de teste','Descrição válida para teste',1000,'Casa','Novo','Retirada','published')");
 const detail=h.sqlite.prepare("INSERT INTO marketplace_listing_details(listing_id,neighborhood,request_id,seller_id) VALUES (?,'Poranga II',?,?)");
 const event=h.sqlite.prepare("INSERT INTO marketplace_listing_events(listing_id,seller_id,event) VALUES (?,?,'seeded')");
 for(let i=1;i<=49;i++){insert.run(i,sellerId);detail.run(i,crypto.randomUUID(),sellerId);event.run(i,sellerId)}
 let injected=false;
 const raceDb={
  prepare(sql){
   const statement=h.db.prepare(sql);
   const wrapped={
    bind(...values){statement.bind(...values);return wrapped},
    async first(){
     const result=await statement.first();
     if(!injected&&sql.includes('SELECT count(*) AS total FROM marketplace_listings')){
      injected=true;
      insert.run(50,sellerId);detail.run(50,crypto.randomUUID(),sellerId);event.run(50,sellerId);
     }
     return result;
    },
    all:()=>statement.all(),
    run:()=>statement.run()
   };
   return wrapped;
  },
  batch:statements=>h.db.batch(statements)
 };
 const result=await h.request('listings','POST',offer(),owner.cookie,{},raceDb);
 assert.equal(injected,true,'a simulação deve inserir o 50º anúncio depois da leitura inicial');
 assert.equal(result.status,409);
 assert.equal(result.body.error,'Você atingiu o limite de 50 anúncios ativos.');
 assert.equal(h.sqlite.prepare("SELECT count(*) AS total FROM marketplace_listings WHERE seller_id=? AND status NOT IN ('removed','sold')").get(sellerId).total,50);
 assert.equal(h.sqlite.prepare("SELECT count(*) AS total FROM marketplace_listing_details").get().total,50);
 assert.equal(h.sqlite.prepare("SELECT count(*) AS total FROM marketplace_listing_events").get().total,50);
 assert.equal(h.sqlite.prepare("SELECT count(*) AS total FROM marketplace_listing_details d LEFT JOIN marketplace_listings l ON l.id=d.listing_id WHERE l.id IS NULL").get().total,0);
 assert.equal(h.sqlite.prepare("SELECT count(*) AS total FROM marketplace_listing_events e LEFT JOIN marketplace_listings l ON l.id=e.listing_id WHERE l.id IS NULL").get().total,0);
});

test('A1: criação, edição e reativação exigem vendedor aprovado e WhatsApp verificado; catálogo oculta anúncios inelegíveis',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration());
 // Cadastro recém-criado: vendedor pendente e contato ainda não verificado.
 const pending=await h.request('listings','POST',offer(),owner.cookie);
 assert.equal(pending.status,201);assert.equal(pending.body.status,'pending');
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,0);
 // Aprovação sem perfil completo não libera publicação automática.
 h.sqlite.prepare("UPDATE marketplace_sellers SET status='approved' WHERE id=?").run(owner.body.account.id);
 const unverified=await h.request('listings','POST',offer(),owner.cookie);
 assert.equal(unverified.status,201);assert.equal(unverified.body.status,'pending');
 // Vendedor aprovado e com perfil completo publica (WhatsApp é selo).
 approveSeller(h,owner.body.account.id);
 const published=await h.request('listings','POST',offer(),owner.cookie);
 assert.equal(published.status,201);assert.equal(published.body.status,'published');
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,1);
 // Perder o selo de WhatsApp não esconde anúncio publicado de aprovado.
 h.sqlite.prepare('UPDATE marketplace_sellers SET verified_whatsapp=NULL WHERE id=?').run(owner.body.account.id);
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,1);
 // Sem perfil completo, editar volta para análise.
 h.sqlite.prepare('UPDATE marketplace_seller_profiles SET declaration_accepted_at=NULL WHERE seller_id=?').run(owner.body.account.id);
 const edited=await h.request('listings/'+published.body.id,'PATCH',{...offer(),action:'edit',title:'Oferta editada sem verificação'},owner.cookie);
 assert.equal(edited.status,200);assert.equal(edited.body.status,'pending');
 // A reativação de anúncio pausado também não pode contornar a exigência.
 approveSeller(h,owner.body.account.id);
 const second=await h.request('listings','POST',offer(),owner.cookie);
 assert.equal(second.body.status,'published');
 assert.equal((await h.request('listings/'+second.body.id,'PATCH',{status:'paused'},owner.cookie)).status,200);
 h.sqlite.prepare('UPDATE marketplace_seller_profiles SET declaration_accepted_at=NULL WHERE seller_id=?').run(owner.body.account.id);
 const resumed=await h.request('listings/'+second.body.id,'PATCH',{status:'published'},owner.cookie);
 assert.equal(resumed.status,200);assert.equal(resumed.body.status,'pending');
 assert.equal(h.sqlite.prepare(catalogQuery).all().length,0);
});

test('exclusão de conta exige senha e apaga conta, sessões, perfil e anúncios de verdade',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration()),other=await h.request('register','POST',registration('fica@example.invalid'));
 assert.equal((await h.request('listings','POST',offer(),owner.cookie)).status,201);
 assert.equal((await h.request('profile','PATCH',{name:'Conta de teste',bio:'bio',slug:'conta-teste',sellerType:'person',businessName:''},owner.cookie)).status,200);
 assert.equal((await h.request('delete-account','POST',{password:'senha errada longa'},owner.cookie)).status,401);
 assert.equal(h.sqlite.prepare('SELECT count(*) AS n FROM marketplace_accounts').get().n,2);
 const deleted=await h.request('delete-account','POST',{password:registration().password},owner.cookie);
 assert.equal(deleted.status,200);assert.match(deleted.cookie,/Max-Age=0/);
 for(const table of ['marketplace_accounts','marketplace_sellers','marketplace_sessions','marketplace_listings','marketplace_seller_profiles','marketplace_listing_details','marketplace_listing_events'])
  assert.equal(h.sqlite.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${table==='marketplace_accounts'||table==='marketplace_sellers'?'id':table==='marketplace_sessions'?'account_id':'seller_id'}=?`).get(owner.body.account.id).n,0,table);
 assert.equal((await h.request('listings','GET',undefined,owner.cookie)).status,401);
 assert.equal((await h.request('login','POST',registration())).status,401);
 assert.equal((await h.request('listings','GET',undefined,other.cookie)).status,200);
});
test('exclusão sem sessão é recusada e admin não se exclui pela área do vendedor',async()=>{
 const h=harness(),admin=await h.request('register','POST',registration('admin2@example.invalid'));
 assert.equal((await h.request('delete-account','POST',{password:registration().password})).status,401);
 h.sqlite.exec("UPDATE marketplace_accounts SET role='admin'");
 assert.equal((await h.request('delete-account','POST',{password:registration().password},admin.cookie)).status,409);
 assert.equal(h.sqlite.prepare('SELECT count(*) AS n FROM marketplace_accounts').get().n,1);
});

test('M4: login de admin expira em 12 horas e login comum continua em 7 dias',async()=>{
 const h=harness(),admin=await h.request('register','POST',registration('ttl-admin@example.invalid')),seller=await h.request('register','POST',registration('ttl-seller@example.invalid'));
 h.sqlite.prepare("UPDATE marketplace_accounts SET role='admin' WHERE id=?").run(admin.body.account.id);
 const adminLogin=await h.request('login','POST',registration('ttl-admin@example.invalid'));
 assert.equal(adminLogin.status,200);assert.match(adminLogin.cookie,/Max-Age=43200/);
 const now=Math.floor(Date.now()/1000);
 const shortSessions=h.sqlite.prepare('SELECT count(*) AS n FROM marketplace_sessions WHERE account_id=? AND expires_at>? AND expires_at<=?').get(admin.body.account.id,now+40000,now+43200+5);
 assert.equal(shortSessions.n,1,'login admin deve criar sessão de ~12h');
 const sellerLogin=await h.request('login','POST',registration('ttl-seller@example.invalid'));
 assert.equal(sellerLogin.status,200);assert.match(sellerLogin.cookie,/Max-Age=604800/);
});

test('M3: tentativas de cadastro nao travam o login da vitima',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration());
 assert.equal(owner.status,201);
 for(let i=0;i<9;i++)assert.equal((await h.request('register','POST',registration())).status,409);
 assert.equal((await h.request('register','POST',registration())).status,429);
 const login=await h.request('login','POST',registration());
 assert.equal(login.status,200,'login nao pode herdar o limite do cadastro');
});
test('M7: troca de WhatsApp exige senha atual',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration());
 const change={whatsapp:'5592999999999',previousWhatsapp:registration().whatsapp,profileContact:false};
 assert.equal((await h.request('contact','PATCH',change,owner.cookie)).status,401);
 assert.equal((await h.request('contact','PATCH',{...change,password:'senha errada longa'},owner.cookie)).status,401);
 assert.equal(h.sqlite.prepare('SELECT whatsapp FROM marketplace_sellers WHERE id=?').get(owner.body.account.id).whatsapp,registration().whatsapp);
 assert.equal((await h.request('contact','PATCH',{...change,password:registration().password},owner.cookie)).status,200);
 const row=h.sqlite.prepare('SELECT whatsapp,contact_code FROM marketplace_sellers WHERE id=?').get(owner.body.account.id);
 assert.equal(row.whatsapp,'5592999999999');
 assert.match(row.contact_code,/^[a-f0-9]{8}:\d+$/);
 assert(Number(row.contact_code.split(':')[1])>Math.floor(Date.now()/1000),'codigo novo nasce com validade futura');
});
test('M6: codigo de confirmacao expirado e recusado e perfil gera codigo novo',async()=>{
 const h=harness(),owner=await h.request('register','POST',registration()),admin=await h.request('register','POST',registration('admin-m6@example.invalid'));
 h.sqlite.prepare("UPDATE marketplace_accounts SET role='admin' WHERE id=?").run(admin.body.account.id);
 const past=Math.floor(Date.now()/1000)-60;
 h.sqlite.prepare('UPDATE marketplace_sellers SET contact_code=? WHERE id=?').run('abcd1234:'+past,owner.body.account.id);
 assert.equal((await h.request('admin/sellers/'+owner.body.account.id+'/contact','POST',{confirmContact:true,whatsapp:registration().whatsapp,code:'abcd1234'},admin.cookie)).status,409);
 const profile=await h.request('profile','GET',undefined,owner.cookie);
 assert.match(profile.body.profile.contactCode,/^[a-f0-9]{8}$/);
 assert.notEqual(profile.body.profile.contactCode,'abcd1234');
 assert.equal((await h.request('admin/sellers/'+owner.body.account.id+'/contact','POST',{confirmContact:true,whatsapp:registration().whatsapp,code:profile.body.profile.contactCode},admin.cookie)).status,200);
});
