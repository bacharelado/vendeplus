import type {Listing} from '../data/marketplace';
import {formatBRL} from '../lib/pricing.mjs';
import {Icon} from './Icon';
import {ContactLink} from './ContactLink';
import {listingHref} from '../lib/routes.mjs';
import {listingDateLabel} from '../lib/listing-date.mjs';
export function ListingCard({listing}:{listing:Listing}){
 return <article className="listing-card">
  <a className="listing-main" href={listingHref(listing.id)} aria-label={'Ver anúncio: '+listing.title}>
   <div className="listing-image"><span className="listing-placeholder" aria-hidden="true"><Icon name="bag"/></span>{listing.image&&<><img className="listing-image-backdrop" src={listing.image} alt="" aria-hidden="true" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true}}/><img className="listing-image-photo" src={listing.image} alt={listing.title} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true}}/></>}<span className="condition-badge">{listing.condition}</span>{listing.videoId&&<span className="listing-video-label" aria-label="Este anúncio inclui vídeo">▶ Vídeo</span>}</div>
   <div className="listing-body"><span className="listing-category">{listing.category}</span><h3>{listing.title}</h3><strong className="price">{formatBRL(listing.priceCents)}</strong><span className="listing-location"><Icon name="pin"/>{listing.neighborhood||'Poranga e Jacarezinho'}</span><small>{listing.seller}</small><small className="listing-date">{listingDateLabel(listing.createdAt)}</small>{(listing.profileComplete||listing.whatsappVerified)&&<span className="seller-badges">{listing.profileComplete&&<span title="O vendedor preencheu as informações necessárias no perfil.">✓ Perfil completo</span>}{listing.whatsappVerified&&<span title="O vendedor confirmou que este número de WhatsApp é dele.">✓ WhatsApp confirmado</span>}</span>}<span className="listing-action">Ver detalhes<Icon name="arrow"/></span></div>
  </a>
  {listing.canContact&&<div className="listing-contact"><ContactLink listing={listing}/></div>}
 </article>;
}
