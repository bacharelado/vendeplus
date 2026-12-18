import {managedPhotoKey} from '../_shared/photo-cleanup.ts';
import {autoApprovePendingListings} from '../_shared/auto-approval.ts';
import {createHash} from 'node:crypto';
import {session,type Database} from '../_shared/account.ts';
import {cleanPhoto} from '../_shared/image.ts';
import {CloudinaryUploadError,cloudinaryKey,cloudinaryReady,deleteCloudinary,uploadCloudinary,type CloudinaryEnv} from '../_shared/cloudinary.ts';
type Bucket={put:(key:string,body:Uint8Array,metadata:{httpMetadata:{contentType:string}})=>Promise<unknown>;delete:(key:string)=>Promise<unknown>};
type Env=CloudinaryEnv&{MARKETPLACE_DB?:Database;LISTING_IMAGES?:Bucket};
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export async function onRequest({request,env}:{request:Request;env:Env}){
 if(request.method==='GET'){
  const available=!!env.MARKETPLACE_DB&&(!!env.LISTING_IMAGES||cloudinaryReady(env));
  if(new URL(request.url).searchParams.get('check')==='preview'){
   return json({available,checks:{
    database:!!env.MARKETPLACE_DB,
    cloudNameFormat:/^[a-z0-9_-]{1,100}$/i.test(env.CLOUDINARY_CLOUD_NAME?.trim()||''),
    apiKeyFormat:/^[0-9]+$/.test(env.CLOUDINARY_API_KEY?.trim()||''),
    apiSecretPresent:!!env.CLOUDINARY_API_SECRET?.trim()
   }});
  }
  return json({available});
 }
 if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'GET, POST'}});
 if(!env.MARKETPLACE_DB&&request.method==='POST')return json({error:'O banco de dados está indisponível.'},503);
 if(!env.MARKETPLACE_DB||(!env.LISTING_IMAGES&&!cloudinaryReady(env)))return json({error:'Não foi possível salvar fotos agora. Tente mais tarde.'},503);
 const origin=new URL(request.url).origin;
 if(request.headers.get('Origin')!==origin||request.headers.get('Sec-Fetch-Site')==='cross-site')return json({error:'Abra o site novamente e tente enviar a foto.'},403);
 if(request.headers.get('Content-Type')!=='image/png')return json({error:'Escolha a foto novamente pelo formulário.'},415);
 if(Number(request.headers.get('Content-Length')||0)>3145728)return json({error:'Foto muito grande. Escolha uma imagem menor.'},413);
 const id=Number(new URL(request.url).searchParams.get('listingId'));
 if(!Number.isSafeInteger(id)||id<=0)return json({error:'Anúncio inválido.'},400);
 const db=env.MARKETPLACE_DB,bucket=env.LISTING_IMAGES,useCloudinary=cloudinaryReady(env);
 let phase='session';
 const requestId=crypto.randomUUID();
 const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
 const operation=request.headers.get('X-Photo-Request'),base=request.headers.get('X-Previous-Photo');
 if((operation!==null&&!uuid.test(operation))||(base!==null&&base!=='original'&&!uuid.test(base)))return json({error:'Identificador de foto inválido.'},400);

 const remove=async(key:string)=>{if(cloudinaryKey(key))await deleteCloudinary(env,key);else if(bucket)await bucket.delete(key);else throw new Error('Armazenamento anterior indisponível.')};
 try{
  const user=await session(db,request);
  if(!user)return json({error:'Entre na sua conta para enviar a foto.'},401);
  phase='listing_lookup';
  const listing=await db.prepare("SELECT id,image_url AS image,photo_request_id AS version FROM marketplace_listings WHERE id=? AND seller_id=? AND status NOT IN ('removed','rejected')").bind(id,user.id).first();
  if(!listing)return json({error:'Anúncio não encontrado.'},404);
  if(operation&&operation===listing.version)return json({ok:true,image:listing.image});
  if(base!==null&&base!==(listing.version||'original'))return json({error:'A foto foi alterada. Confira a imagem atual antes de trocar.',code:'LISTING_CHANGED'},409);
  phase='rate_limit';
  const now=Math.floor(Date.now()/1000),rateKey=createHash('sha256').update('upload:'+user.id).digest('hex');
  const quota=await db.prepare('INSERT INTO marketplace_rate_limits(key,attempts,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN expires_at<=? THEN 1 ELSE attempts+1 END,expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END RETURNING attempts').bind(rateKey,now+900,now,now).first();
  if(Number(quota?.attempts)>10)return json({error:'Você enviou muitas fotos. Aguarde 15 minutos e tente novamente.'},429);
  const reader=request.body?.getReader();if(!reader)return json({error:'Escolha uma foto.'},400);
  const chunks:Uint8Array[]=[];let size=0;
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>3145728){await reader.cancel();return json({error:'Foto muito grande. Escolha uma imagem menor.'},413)}chunks.push(value)}
  const data=new Uint8Array(size);let offset=0;for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.length}
  phase='image_validation';
  let imageData:Uint8Array;try{imageData=cleanPhoto(data)}catch{return json({error:'Não foi possível abrir esta foto. Escolha outra imagem.'},415)}
  if(useCloudinary){
   const allowed=async(label:string,limit:number,ttl:number)=>{
    const key=createHash('sha256').update('cloudinary:'+label).digest('hex');
    const result=await db.prepare('INSERT INTO marketplace_rate_limits(key,attempts,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN expires_at<=? THEN 1 ELSE attempts+1 END,expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END RETURNING attempts').bind(key,now+ttl,now,now).first();
    return Number(result?.attempts)<=limit;
   };
   if(!await allowed('global',200,2592000)||!await allowed('seller:'+user.id,15,2592000))return json({error:'Limite de fotos do piloto atingido. Contate a administração.'},429);
  }
  phase='provider_upload';
  const key=(useCloudinary?'c-':'')+crypto.randomUUID()+'.png',image=new URL('/api/media/'+key,request.url).href;
  if(useCloudinary)await uploadCloudinary(env,key,imageData);
  else await bucket!.put(key,imageData,{httpMetadata:{contentType:'image/png'}});
  // Compare the previous image as well as ownership: concurrent edits must not
  // overwrite one another and leave an unreferenced object behind.
  phase='database_update';
  let changed=false;
  try{
   const result=await db.prepare("UPDATE marketplace_listings SET image_url=?,photo_request_id=? WHERE id=? AND seller_id=? AND image_url IS ? AND status NOT IN ('removed','rejected')").bind(image,operation||requestId,id,user.id,listing.image??null).run();
   changed=!!result.meta.changes;
  }catch{
   // Best-effort cleanup must never turn a failed DB confirmation into an
   // unhandled exception or imply the image was attached to the listing.
   try{
    const referenced=await db.prepare('SELECT id FROM marketplace_listings WHERE image_url=?').bind(image).first();
    if(!referenced)await remove(key);
   }catch(cleanupError){
    console.error('VENDEPLUS_PHOTO_ORPHAN_CLEANUP_FAILED',{requestId,phase:'database_update',kind:cleanupError instanceof Error?cleanupError.name:'Unknown'});
   }
   return json({error:'Não foi possível confirmar a foto. Confira seu anúncio antes de tentar novamente.'},503);
  }
  if(!changed){
   try{await remove(key)}catch(cleanupError){
    console.error('VENDEPLUS_PHOTO_ORPHAN_CLEANUP_FAILED',{requestId,phase:'concurrent_update',kind:cleanupError instanceof Error?cleanupError.name:'Unknown'});
   }
   return json({error:'O anúncio mudou. Atualize a página e tente novamente.',code:'LISTING_CHANGED'},409);
  }
  // Foto presente é uma das regras da aprovação automática: anúncio
  // pendente dentro das regras entra na vitrine agora, sem clique do admin.
  phase='auto_approval';
  let listingStatus:string|undefined;
  try{
   await autoApprovePendingListings(db,user.id);
   const current=await db.prepare('SELECT status FROM marketplace_listings WHERE id=? AND seller_id=?').bind(id,user.id).first();
   if(typeof current?.status==='string')listingStatus=current.status;
  }catch{console.error('VENDEPLUS_AUTO_APPROVAL_PENDING',{listingId:id})}
  phase='prior_image_cleanup';
  const previous=managedPhotoKey(listing.image,origin);
  if(previous){
   const referenced=await db.prepare('SELECT id FROM marketplace_listings WHERE image_url=?').bind(listing.image).first();
   if(!referenced){try{await remove(previous)}catch{return json({ok:true,image,status:listingStatus,warning:'Foto salva. A limpeza da foto anterior está pendente.'})}}
  }
  return json({ok:true,image,status:listingStatus});
 }catch(error){
  const kind=error instanceof Error&&['TimeoutError','AbortError','TypeError'].includes(error.name)?error.name:'UnhandledError';
  console.error('VENDEPLUS_PHOTO_UPLOAD_FAILURE',{requestId,phase,kind,...(error instanceof CloudinaryUploadError?{providerStatus:error.httpStatus,providerCategory:error.category}:{})});
  return json({error:'Não foi possível salvar a foto. Tente novamente.',code:'PHOTO_UPLOAD_FAILED',requestId},503);
 }
}

