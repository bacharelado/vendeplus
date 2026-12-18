import {formatBRL} from '../../lib/pricing.mjs';
import {listingStatusLabels,type AdminAutoPublished} from './types';

// Conferência depois da automação: estes anúncios entraram pelas regras,
// sem clique do administrador. A lista é só leitura — remover continua em
// Administração de anúncios, com senha.
export function AdminAutoPublishedListings({events}:{events:AdminAutoPublished[]}){
 return <section className="admin-section" id="admin-publicados-sozinhos" aria-labelledby="admin-publicados-sozinhos-title">
  <div className="admin-section-head">
   <h2 id="admin-publicados-sozinhos-title">Publicados sozinhos</h2>
   {events.length>0&&<span className="admin-count-pill">{events.length}</span>}
  </div>
  <p className="admin-section-purpose">Entraram pelas regras da aprovação automática, sem revisão sua. Confira quando quiser; nada aqui pede decisão.</p>
  {events.length?<div className="draft-stack">{events.map(event=><article className="panel admin-auto-published-row" key={event.eventId}>
   <div>
    <strong>{event.title}</strong>
    <p>{event.seller}{event.neighborhood?' · '+event.neighborhood:''} · {event.category} · {formatBRL(event.priceCents)}</p>
    <p>Publicado sozinho em {new Date(event.publishedAt*1000).toLocaleString('pt-BR')} · situação atual: {listingStatusLabels[event.status]||event.status}</p>
   </div>
   <span className="admin-badge ok">Automático</span>
  </article>)}</div>:<p className="account-notice">Nenhum anúncio publicado sozinho ainda.</p>}
 </section>;
}
