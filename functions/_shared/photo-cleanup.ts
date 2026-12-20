import {cloudinaryKey,deleteCloudinary,readCloudinary,type CloudinaryEnv} from './cloudinary.ts';
import type {Database} from './account.ts';
export type PhotoEnv=CloudinaryEnv&{LISTING_IMAGES?:{delete:(key:string)=>Promise<unknown>;get?:(key:string)=>Promise<unknown|null>;head?:(key:string)=>Promise<unknown|null>}};
export function managedPhotoKey(image:unknown,origin:string){
 if(typeof image!=='string')return null;
 try{
  const url=new URL(image),site=new URL(origin);
  // Immutable Pages preview hostnames share the preview binding only.
  const preview=(host:string)=>/^[-a-z0-9]+\.vendeplus\.pages\.dev$/.test(host);
  if(url.origin!==origin&&!(url.protocol==='https:'&&!url.port&&preview(url.hostname)&&preview(site.hostname)))return null;
  if(url.username||url.password||url.search||url.hash)return null;
  return /^\/api\/media\/((?:c-)?[a-f0-9-]{36}\.(?:png|webp))$/.exec(url.pathname)?.[1]||null;
 }catch{return null}
}
export async function removeListingPhoto(db:Database,env:PhotoEnv,image:unknown,origin:string,id:number){
 const key=managedPhotoKey(image,origin);
 if(!key)return;
 // Do not remove an asset still referenced by any other listing.
 if(await db.prepare('SELECT id FROM marketplace_listings WHERE substr(image_url,-length(?))=? AND id!=?').bind('/'+key,'/'+key,id).first())return;
 // Profile avatars can share the listing upload URL. Keep those files too.
 if(await db.prepare('SELECT seller_id FROM marketplace_seller_profiles WHERE substr(avatar_url,-length(?))=?').bind('/'+key,'/'+key).first())return;
 if(cloudinaryKey(key))await deleteCloudinary(env,key);
 else if(env.LISTING_IMAGES)await env.LISTING_IMAGES.delete(key);
 else throw Error('Armazenamento da foto indisponível.');
}

export async function listingPhotoAvailable(env:PhotoEnv,image:unknown,origin:string){
 const key=managedPhotoKey(image,origin);
 if(!key)return true;
 if(cloudinaryKey(key)){
  const response=await readCloudinary(env,key,'HEAD');
  if(response.status===404)return false;
  if(!response.ok)throw Error('Não foi possível verificar a foto.');
  return true;
 }
 if(!env.LISTING_IMAGES)throw Error('Armazenamento da foto indisponível.');
 const object=env.LISTING_IMAGES.head?await env.LISTING_IMAGES.head(key):await env.LISTING_IMAGES.get?.(key);
 return object!==null&&object!==undefined;
}
