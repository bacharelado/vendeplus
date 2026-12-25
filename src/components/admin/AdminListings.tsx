import {accountApi} from '../../lib/account-api';
import {adminListingRemovalConfirmation} from '../../lib/admin-listing-removal';
import {useConfirmation} from '../ConfirmationDialog';
import {videoWatchUrl} from '../../lib/video.mjs';
import {listingStatusLabels,type AdminActions,type AdminListing,type AdminOffer} from './types';

// Ofertas em revisão: uma decisão por cartão (Publicar é o primário,
// Rejeitar é o secundário). A lista de todos os anúncios, que só serve
// para remover, fica fechada no fim da página (AdminAllListings).
export function AdminListings({offers,actions}:{offers:AdminOffer[];actions:AdminActions}){
 const {busy,execute,refresh,notify}=actions;
 const moderate=(offer:AdminOffer,status:string)=>execute(async()=>{
  await accountApi('moderation/'+offer.id,'POST',{status});
  await refresh();
  notify('Decisão registrada.');
 });
 return <section className="admin-section" id="admin-ofertas" aria-labelledby="admin-ofertas-title">
  <div className="admin-section-head">
   <h2 id="admin-ofertas-title">Ofertas sinalizadas para revisão</h2>
   {offers.length>0&&<span className="admin-count-pill">{offers.length}</span>}
  </div>
  <p className="admin-section-purpose">Decida se a oferta entra na vitrine.</p>
  {offers.length?<div className="draft-stack">{offers.map(offer=>{
   const blocked=!offer.contactVerified||offer.sellerStatus==='suspended';
   const videoUrl=offer.videoId?videoWatchUrl(offer.videoId):null;
   return <article className="panel admin-offer-card" key={offer.id}>
    <span className="draft-status">Em verificação</span>
    <h3>{offer.title}</h3>
    <p>{offer.description}</p>
    <p className="admin-contact">Vendedor: {offer.seller} · {offer.whatsapp} · {offer.contactVerified?'Contato verificado':'Contato não verificado'}{offer.sellerStatus==='suspended'?' · Vendedor suspenso':''}</p>
    {videoUrl&&<p><a className="text-link" target="_blank" rel="noopener noreferrer" href={videoUrl}>Assistir ao vídeo antes de decidir</a></p>}
    {blocked&&<p className="admin-next-step">Publicar fica bloqueado até o vendedor estar aprovado, com WhatsApp verificado e não suspenso. Resolva em Gestão de vendedores acima.</p>}
    <div className="admin-decision admin-decision-row">
     <button className="button primary" disabled={busy||blocked} onClick={()=>moderate(offer,'published')}>Publicar</button>
     <button className="button outline" disabled={busy} onClick={()=>moderate(offer,'rejected')}>Rejeitar</button>
    </div>
   </article>;
  })}</div>:<p className="account-notice">Nenhuma oferta sinalizada.</p>}
 </section>;
}

export function AdminAllListings({listings,actions}:{listings:AdminListing[];actions:AdminActions}){
 const {busy,execute,refresh,notify,password,clearPassword,askPassword}=actions;
 const {confirm,dialog}=useConfirmation();
 const remove=async(offer:AdminListing)=>{
  if(!await confirm(adminListingRemovalConfirmation(offer)))return;
  if(!password){askPassword('remover o anúncio '+offer.title);return}
  execute(async()=>{await accountApi('admin/listings/'+offer.id,'POST',{status:'removed',password});clearPassword();await refresh();notify('Anúncio "'+offer.title+'" removido.')});
 };
 return <><section className="admin-section" id="admin-anuncios" aria-labelledby="admin-anuncios-title">
  <details className="panel admin-all-listings">
   <summary id="admin-anuncios-title">Administração de anúncios{listings.length?' ('+listings.length+')':''} — remover do catálogo</summary>
   {listings.length?<div className="draft-stack admin-all-listings-list">{listings.map(offer=><article className="admin-listing-row" key={offer.id}>
    <div><strong>{offer.title}</strong><p>{offer.seller} · {listingStatusLabels[offer.status]||offer.status}</p></div>
    <button className="button danger-outline" disabled={busy} onClick={()=>remove(offer)}>Remover</button>
   </article>)}</div>:<p className="account-notice">Sem anúncios registrados.</p>}
  </details>
 </section>{dialog}</>;
}

export function AdminRemovedListings({listings,actions}:{listings:AdminListing[];actions:AdminActions}){
 const {busy,execute,refresh,notify}=actions;
 const restore=(offer:AdminListing)=>execute(async()=>{
  const result=await accountApi('admin/listings/'+offer.id+'/restore','POST',{});
  await refresh();
  notify(result.warning||(result.status==='published'?'Anúncio restaurado e publicado.':'Anúncio restaurado para edição.'));
 });
 return <section className="admin-section" id="admin-anuncios-removidos" aria-labelledby="admin-anuncios-removidos-title">
  <div className="admin-section-head">
   <h2 id="admin-anuncios-removidos-title">Anúncios removidos</h2>
   {listings.length>0&&<span className="admin-count-pill">{listings.length}</span>}
  </div>
  <p className="admin-section-purpose">Anúncios fora da vitrine. Restaurar mantém a foto guardada e aplica as regras atuais de publicação.</p>
  {listings.length?<div className="draft-stack admin-all-listings-list">{listings.map(offer=><article className="admin-listing-row" key={offer.id}>
   <div><strong>{offer.title}</strong><p>Vendedor: {offer.seller}</p></div>
   <button className="button primary" disabled={busy} onClick={()=>restore(offer)}>Restaurar</button>
  </article>)}</div>:<p className="account-notice">Nenhum anúncio removido.</p>}
 </section>;
}
