import assert from 'node:assert/strict';
import {test} from 'node:test';
import {handleAccount} from '../functions/_shared/account.ts';
import {onRequest as uploadPhoto} from '../functions/api/media-upload.ts';
import {database} from './helpers/database.mjs';

const origin='https://vendeplus.test';
const accountEnv=db=>({MARKETPLACE_DB:db});
const headers=(cookie,extra={})=>({
  Origin:origin,
  'Sec-Fetch-Site':'same-origin',
  ...(cookie?{Cookie:cookie}:{}),
  ...extra
});

async function accountRequest(db,path,{method='GET',cookie,data}={}){
  const request=new Request(origin+'/api/account'+path,{
    method,
    headers:headers(cookie,data===undefined?{}:{'Content-Type':'application/json'}),
    ...(data===undefined?{}:{body:JSON.stringify(data)})
  });
  return handleAccount({request,env:accountEnv(db)});
}

async function register(db,identity){
  const response=await accountRequest(db,'/register',{
    method:'POST',
    data:{
      name:'Conta de teste '+identity,
      email:'vendeplus.idor.'+identity.toLowerCase()+'.20261112@example.invalid',
      password:'TestOnly-'+identity+'-2026!',
      neighborhood:'Poranga I',
      whatsapp:identity==='A'?'(92) 99999-9991':'(92) 99999-9992',
      acceptContact:true
    }
  });
  assert.equal(response.status,201);
  db.prepare("UPDATE marketplace_sellers SET status='approved',verified_whatsapp=whatsapp WHERE id=(SELECT id FROM marketplace_accounts WHERE email=?)").bind('vendeplus.idor.'+identity.toLowerCase()+'.20261112@example.invalid').run();
  db.prepare("UPDATE marketplace_accounts SET email_verified_at=unixepoch() WHERE email=?").bind('vendeplus.idor.'+identity.toLowerCase()+'.20261112@example.invalid').run();db.prepare("INSERT INTO marketplace_seller_profiles(seller_id,avatar_url,full_name,reference_point,social_url,declaration_accepted_at) SELECT id,'https://example.invalid/foto.png','Conta Teste Silva','Perto da praça','https://instagram.com/teste',unixepoch() FROM marketplace_accounts WHERE email=?").bind('vendeplus.idor.'+identity.toLowerCase()+'.20261112@example.invalid').run();
  const cookie=response.headers.get('set-cookie')?.split(';',1)[0];
  assert.ok(cookie,'registro deve emitir cookie de sessão');
  return cookie;
}

test('IDOR: outra conta não lista, edita, remove nem envia foto para anúncio alheio',async()=>{
  const {db,sqlite}=database();
  try{
    const cookieA=await register(db,'A');
    const cookieB=await register(db,'B');

    const created=await accountRequest(db,'/listings',{
      method:'POST',
      cookie:cookieA,
      data:{
        title:'Mesa de teste IDOR',
        description:'Anúncio privado para validar o isolamento entre contas.',
        priceCents:12500,
        category:'Casa',
        condition:'Usado',
        fulfillment:'Retirada a combinar',
        neighborhood:'Poranga I',
        requestId:'20261112-1d0a-4000-8000-00000000000a'
      }
    });
    assert.equal(created.status,201);
    const listingId=(await created.json()).id;

    const bListings=await accountRequest(db,'/listings',{cookie:cookieB});
    assert.equal(bListings.status,200);
    assert.deepEqual((await bListings.json()).listings,[]);

    const editByB=await accountRequest(db,'/listings/'+listingId,{
      method:'PATCH',
      cookie:cookieB,
      data:{action:'edit',title:'IDOR-B-NAO-DEVE-APARECER'}
    });
    assert.equal(editByB.status,404);

    const removeByB=await accountRequest(db,'/listings/'+listingId,{
      method:'PATCH',
      cookie:cookieB,
      data:{status:'removed'}
    });
    assert.equal(removeByB.status,404);

    const uploadRequest=new Request(origin+'/api/media-upload?listingId='+listingId,{
      method:'POST',
      headers:headers(cookieB,{'Content-Type':'image/png'}),
      body:new Uint8Array([1,2,3,4])
    });
    const uploadResponse=await uploadPhoto({
      request:uploadRequest,
      env:{MARKETPLACE_DB:db,LISTING_IMAGES:{put:async()=>{},delete:async()=>{}}}
    });
    assert.equal(uploadResponse.status,404);

    const unchanged=sqlite.prepare('SELECT title,status,image_url,seller_id FROM marketplace_listings WHERE id=?').get(listingId);
    assert.equal(unchanged.title,'Mesa de teste IDOR');
    assert.equal(unchanged.image_url,null);
    assert.equal(unchanged.seller_id,(await (await accountRequest(db,'/session',{cookie:cookieA})).json()).account.id);

    const ownerEdit=await accountRequest(db,'/listings/'+listingId,{
      method:'PATCH',
      cookie:cookieA,
      data:{
        action:'edit',
        title:'Mesa de teste IDOR atualizada',
        description:'Alteração permitida somente pela conta proprietária.',
        priceCents:13000,
        category:'Casa',
        condition:'Usado',
        fulfillment:'Retirada a combinar',
        neighborhood:'Poranga I'
      }
    });
    assert.equal(ownerEdit.status,200);

    const final=sqlite.prepare('SELECT title FROM marketplace_listings WHERE id=?').get(listingId);
    assert.equal(final.title,'Mesa de teste IDOR atualizada');
    assert.deepEqual((await (await accountRequest(db,'/listings',{cookie:cookieB})).json()).listings,[]);
  }finally{
    sqlite.close();
  }
});

test('uma edição atrasada não desfaz remoção, rejeição ou pausa concorrente',async()=>{
  const {db,sqlite}=database();
  try{
    const cookie=await register(db,'A');
    for(const changedStatus of ['removed','rejected','paused']){
      const data={title:'Anúncio original de teste',description:'Oferta usada somente nesta verificação.',priceCents:1000,category:'Casa',condition:'Usado',fulfillment:'A combinar',neighborhood:'Poranga I',requestId:crypto.randomUUID()};
      const created=await accountRequest(db,'/listings',{method:'POST',cookie,data});
      assert.equal(created.status,201);
      const id=(await created.json()).id;
      const racingDb={...db,async batch(statements){
        sqlite.prepare('UPDATE marketplace_listings SET status=? WHERE id=?').run(changedStatus,id);
        return db.batch(statements);
      }};
      const response=await accountRequest(racingDb,'/listings/'+id,{method:'PATCH',cookie,data:{...data,action:'edit',title:'Edição que deve ser recusada',neighborhood:'Jacarezinho'}});
      assert.equal(response.status,409);
      assert.deepEqual({...sqlite.prepare('SELECT title,status FROM marketplace_listings WHERE id=?').get(id)},{title:data.title,status:changedStatus});
      assert.equal(sqlite.prepare('SELECT neighborhood FROM marketplace_listing_details WHERE listing_id=?').get(id).neighborhood,'Poranga I');
      assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM marketplace_listing_events WHERE listing_id=? AND event='edited'").get(id).n,0);
    }
  }finally{sqlite.close()}
});

test('reativação não publica conteúdo alterado depois da verificação de moderação',async()=>{
 const {db,sqlite}=database();
 try{
  const cookie=await register(db,'A');
  const data={title:'Mesa de madeira pausada',description:'Oferta usada somente nesta verificação.',priceCents:1000,category:'Casa',condition:'Usado',fulfillment:'A combinar',neighborhood:'Poranga I',requestId:crypto.randomUUID()};
  const created=await accountRequest(db,'/listings',{method:'POST',cookie,data});
  assert.equal(created.status,201);const id=(await created.json()).id;
  assert.equal((await accountRequest(db,'/listings/'+id,{method:'PATCH',cookie,data:{status:'paused'}})).status,200);
  const racingDb={...db,prepare(sql){
   const statement=db.prepare(sql);
   if(sql.startsWith('UPDATE marketplace_listings SET status=')){
    const run=statement.run;
    statement.run=async()=>{sqlite.prepare('UPDATE marketplace_listings SET title=? WHERE id=?').run('Documentos falsos para revisão',id);return run()};
   }
   return statement;
  }};
  const response=await accountRequest(racingDb,'/listings/'+id,{method:'PATCH',cookie,data:{status:'published'}});
  assert.equal(response.status,409);
  assert.equal(sqlite.prepare('SELECT status FROM marketplace_listings WHERE id=?').get(id).status,'paused');
 }finally{sqlite.close()}
});
