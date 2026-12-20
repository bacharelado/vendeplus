import {readJson,RequestFailure} from '../../_shared/http.ts';
import {reportFields,reporterForToday} from '../../_shared/report-intake.ts';

type Row=Record<string,unknown>;
type Statement={bind:(...args:unknown[])=>Statement;first:()=>Promise<Row|null>;all:()=>Promise<{results:Row[]}>;run:()=>Promise<{meta:{changes:number}}>} ;
type DB={prepare:(sql:string)=>Statement};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const slug=/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])?$/;
export async function onRequest({request,env}:{request:Request;env:{MARKETPLACE_DB?:DB}}){
 if(!['GET','POST'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, POST'}});
 if(!env.MARKETPLACE_DB)return json({error:'Indisponível'},503);
 const raw=new URL(request.url).pathname.replace(/^\/api\/sellers\//,'').replace(/\/$/,'');
 const report=/^([^/]+)\/report$/.exec(raw);
 const key=(report?.[1]||raw).toLowerCase();
 if((report?'POST':'GET')!==request.method)return new Response(null,{status:405,headers:{Allow:report?'POST':'GET'}});
 if(!uuid.test(key)&&!slug.test(key))return json({error:'Perfil inválido'},400);
 try{
  const db=env.MARKETPLACE_DB;
  const input=report?reportFields(await readJson(request,2048),'seller'):null;
  const seller=await db.prepare(`SELECT s.id,s.display_name AS name,a.neighborhood,a.created_at AS createdAt,
    COALESCE(p.bio,'') AS bio,p.slug,COALESCE(p.seller_type,'person') AS sellerType,
    COALESCE(p.business_name,'') AS businessName,p.avatar_url AS avatarUrl,p.cover_url AS coverUrl,p.social_url AS socialUrl,
    (s.profile_contact=1) AS canContact,(p.avatar_url LIKE 'https://%' AND length(trim(COALESCE(p.full_name,'')))>=5 AND instr(trim(p.full_name),' ')>0 AND length(trim(a.neighborhood))>0 AND length(trim(COALESCE(p.reference_point,'')))>=3 AND p.social_url LIKE 'https://%' AND p.declaration_accepted_at IS NOT NULL) AS profileComplete,
    COALESCE(s.verified_whatsapp=s.whatsapp,0) AS whatsappVerified
    FROM marketplace_sellers s JOIN marketplace_accounts a ON a.id=s.id
    LEFT JOIN marketplace_seller_profiles p ON p.seller_id=s.id
    WHERE (s.id=? OR lower(p.slug)=?) AND s.status='approved' LIMIT 1`).bind(key,key).first();
  if(!seller)return json({error:'Perfil indisponível'},404);

  if(input){
   const reporter=await reporterForToday(db,request);
   const result=await db.prepare(`INSERT INTO marketplace_seller_reports(seller_id,reporter_hash,reason,details)
     VALUES (?,?,?,?) ON CONFLICT(seller_id,reporter_hash) DO NOTHING`).bind(seller.id,reporter,input.reason,input.details).run();
   return result.meta.changes?json({ok:true},201):json({error:'Esta denúncia já foi recebida hoje.'},409);
  }
  const listings=await db.prepare(`SELECT l.id,l.title,l.price_cents AS priceCents,COALESCE(l.category_label,l.category) AS category,l.condition,l.image_url AS image,l.video_id AS videoId,l.description,l.fulfillment,l.created_at AS createdAt,
    s.display_name AS seller,s.id AS sellerId,d.neighborhood,1 AS canContact,
    (p.avatar_url LIKE 'https://%' AND length(trim(COALESCE(p.full_name,'')))>=5 AND instr(trim(p.full_name),' ')>0 AND length(trim(a.neighborhood))>0 AND length(trim(COALESCE(p.reference_point,'')))>=3 AND p.social_url LIKE 'https://%' AND p.declaration_accepted_at IS NOT NULL) AS profileComplete,COALESCE(s.verified_whatsapp=s.whatsapp,0) AS whatsappVerified,'PUBLICADO' AS status
    FROM marketplace_listings l JOIN marketplace_sellers s ON s.id=l.seller_id
    JOIN marketplace_accounts a ON a.id=s.id
    LEFT JOIN marketplace_seller_profiles p ON p.seller_id=s.id
    LEFT JOIN marketplace_listing_details d ON d.listing_id=l.id
    WHERE l.seller_id=? AND l.status='published' AND s.status='approved'
    ORDER BY l.created_at DESC, l.id DESC`).bind(seller.id).all();
  return json({seller:{...seller,canContact:!!seller.canContact,profileComplete:!!seller.profileComplete,whatsappVerified:!!seller.whatsappVerified,activeListings:listings.results.length},listings:listings.results.map(row=>({...row,canContact:!!row.canContact,profileComplete:!!row.profileComplete,whatsappVerified:!!row.whatsappVerified}))});
 }catch(error){return error instanceof RequestFailure?json({error:error.message},error.status):json({error:'Perfil indisponível'},503)}
}
