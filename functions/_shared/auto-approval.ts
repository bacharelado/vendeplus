import {moderateOffer} from './moderation.ts';
import type {Database} from './account.ts';

// Aprovação automática de anúncios (decreto do HELIO, 17/12/2026): anúncio
// dentro das regras entra na vitrine sozinho, sem clique do administrador e
// sem aviso a ninguém. O que fugir de qualquer regra continua `pending`,
// exatamente como antes, para a mão do administrador — que também continua
// podendo remover/rejeitar depois.
//
// Regras (todas precisam passar):
// 1. E-mail confirmado E perfil completo (foto, nome completo interno,
//    bairro + referência, Instagram/Facebook e aceite registrado).
//    WhatsApp confirmado virou selo opcional, não porteiro.
// 2. Vendedor não suspenso. Se ainda estiver `pending`, é aprovado junto
//    com o primeiro anúncio que passar nas regras.
// 3. Foto presente no anúncio (a foto entra depois da criação, no upload;
//    por isso a avaliação roda também no upload, na confirmação de
//    e-mail, ao completar o perfil, na edição e ao abrir a lista do vendedor).
// 4. Preço maior que zero e até o teto abaixo. Preço "sob orçamento"
//    (null, só Serviços) e preço acima do teto vão para análise manual.
// 5. Sem vídeo (regra antiga: vídeo sempre passa por revisão).
// 6. Título/descrição sem palavras de golpe ou item restrito
//    (moderateOffer).
// 7. Conta com idade mínima curta OU anúncio anterior já aprovado
//    (published/paused/sold). Vendedor já aprovado pelo administrador
//    dispensa a idade mínima: a confiança já foi dada por uma pessoa.
export const AUTO_APPROVAL_MAX_PRICE_CENTS=500000; // R$ 5.000,00
export const AUTO_APPROVAL_MIN_ACCOUNT_AGE_SECONDS=3600; // 1 hora

export type AutoApprovalInput={
 emailVerified:boolean;
 profileComplete:boolean;
 sellerStatus:string;
 hasPhoto:boolean;
 priceCents:number|null;
 title:string;
 description:string;
 videoId:string|null;
 accountAgeSeconds:number;
 hasApprovedListingBefore:boolean;
};

// Devolve os motivos que seguram o anúncio em `pending` (vazio = aprova).
export function autoApprovalBlockers(input:AutoApprovalInput):string[]{
 const blockers:string[]=[];
 if(input.sellerStatus==='suspended')blockers.push('vendedor_suspenso');
 if(!input.emailVerified)blockers.push('email_nao_confirmado');
 if(!input.profileComplete)blockers.push('perfil_incompleto');
 if(!input.hasPhoto)blockers.push('sem_foto');
 if(input.priceCents===null||!Number.isSafeInteger(input.priceCents)||input.priceCents<=0)blockers.push('preco_ausente');
 else if(input.priceCents>AUTO_APPROVAL_MAX_PRICE_CENTS)blockers.push('preco_acima_do_teto');
 if(input.videoId)blockers.push('com_video');
 if(moderateOffer(input.title,input.description)==='review')blockers.push('conteudo_sinalizado');
 if(input.sellerStatus!=='approved'&&!input.hasApprovedListingBefore&&input.accountAgeSeconds<AUTO_APPROVAL_MIN_ACCOUNT_AGE_SECONDS)blockers.push('conta_muito_nova');
 return blockers;
}

type Row=Record<string,unknown>;

// Avalia os anúncios `pending` de um vendedor e publica os que passarem nas
// regras, aprovando o vendedor junto se ele ainda estiver `pending`.
// Devolve quantos anúncios entraram na vitrine. Nunca avisa ninguém.
export async function autoApprovePendingListings(db:Database,sellerId:unknown):Promise<number>{
 const column=await db.prepare("SELECT name FROM pragma_table_info('marketplace_accounts') WHERE name='email_verified_at'").first();
 const seller=await db.prepare(
  'SELECT s.status,a.created_at AS createdAt,'+
  (column?'COALESCE(a.email_verified_at IS NOT NULL,0)':'1')+' AS emailVerified,'+
  '(p.avatar_url LIKE \'https://%\' AND length(trim(COALESCE(p.full_name,\'\')))>=5 AND instr(trim(p.full_name),\' \')>0 AND length(trim(a.neighborhood))>0 AND length(trim(COALESCE(p.reference_point,\'\')))>=3 AND p.social_url LIKE \'https://%\' AND p.declaration_accepted_at IS NOT NULL) AS profileComplete '+
  'FROM marketplace_sellers s JOIN marketplace_accounts a ON a.id=s.id LEFT JOIN marketplace_seller_profiles p ON p.seller_id=s.id WHERE s.id=?'
 ).bind(sellerId).first();
 if(!seller||seller.status==='suspended')return 0;
 const pending=await db.prepare(
  "SELECT id,title,description,price_cents AS priceCents,video_id AS videoId,image_url AS image FROM marketplace_listings WHERE seller_id=? AND status='pending' ORDER BY created_at,id LIMIT 50"
 ).bind(sellerId).all();
 if(!pending.results.length)return 0;
 const previous=await db.prepare(
  "SELECT count(*) AS total FROM marketplace_listings WHERE seller_id=? AND status IN ('published','paused','sold')"
 ).bind(sellerId).first();
 const now=Math.floor(Date.now()/1000);
 const base={
  emailVerified:Number(seller.emailVerified)===1,
  profileComplete:Number(seller.profileComplete)===1,
  sellerStatus:String(seller.status||'pending'),
  accountAgeSeconds:now-Number(seller.createdAt||now),
  hasApprovedListingBefore:Number(previous?.total||0)>0,
 };
 const eligible=(pending.results as Row[]).filter(listing=>autoApprovalBlockers({
  ...base,
  hasPhoto:typeof listing.image==='string'&&listing.image.length>0,
  priceCents:typeof listing.priceCents==='number'?listing.priceCents:null,
  title:String(listing.title||''),
  description:String(listing.description||''),
  videoId:typeof listing.videoId==='string'?listing.videoId:null,
 }).length===0);
 if(!eligible.length)return 0;
 const statements=eligible.flatMap(listing=>[
  db.prepare("UPDATE marketplace_listings SET status='published' WHERE id=? AND seller_id=? AND status='pending'").bind(listing.id,sellerId),
  db.prepare("INSERT INTO marketplace_listing_events(listing_id,seller_id,event) SELECT ?,?,? WHERE changes()=1").bind(listing.id,sellerId,'auto_published'),
 ]);
 // O vendedor só é aprovado junto se algum anúncio realmente publicar:
 // o UPDATE abaixo roda depois e confere a vitrine, não a intenção.
 statements.push(db.prepare(
  "UPDATE marketplace_sellers SET status='approved' WHERE id=? AND status='pending' AND EXISTS (SELECT 1 FROM marketplace_listings WHERE seller_id=? AND status='published')"
 ).bind(sellerId,sellerId));
 const results=await db.batch(statements);
 let published=0;
 for(let index=0;index<eligible.length;index++){
  if(Number((results[index*2] as {meta?:{changes?:number}})?.meta?.changes)===1)published++;
 }
 return published;
}
