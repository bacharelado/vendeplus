import {useEffect,useRef,useState} from 'react';
import {accountApi} from '../../lib/account-api';
import {adminQueueCounts} from '../../lib/admin-queue.mjs';
import {AdminQueue} from './AdminQueue';
import {AdminPasswordBar} from './AdminPasswordBar';
import {AdminSellers} from './AdminSellers';
import {AdminListings,AdminAllListings,AdminRemovedListings} from './AdminListings';
import {AdminAutoPublishedListings} from './AdminAutoPublishedListings';
import {AdminReports} from './AdminReports';
import type {AdminActions,AdminAutoPublished,AdminListing,AdminOffer,AdminReport,AdminSeller,AdminStats} from './types';

// Painel admin em uma tela, na ordem do trabalho:
// fila → senha (fixa) → vendedores → ofertas → publicados sozinhos →
// denúncias → anúncios.
// Dono do estado e das chamadas admin; SellerArea só entrega conta,
// executor de ações e os avisos (erro/notice) da página.
export function AdminPanel({account,busy,execute,notify,reportError}:{
 account:{id:string;name:string};
 busy:boolean;
 execute:(fn:()=>Promise<void>)=>void;
 notify:(message:string)=>void;
 reportError:(message:string)=>void;
}){
 const [offers,setOffers]=useState<AdminOffer[]>([]);
 const [reports,setReports]=useState<AdminReport[]>([]);
 const [stats,setStats]=useState<AdminStats|null>(null);
 const [sellers,setSellers]=useState<AdminSeller[]>([]);
 const [listings,setListings]=useState<AdminListing[]>([]);
 const [removedListings,setRemovedListings]=useState<AdminListing[]>([]);
 const [autoPublished,setAutoPublished]=useState<AdminAutoPublished[]>([]);
 const [loading,setLoading]=useState(true);
 const [loadFailed,setLoadFailed]=useState(false);
 const [password,setPassword]=useState('');
 const [sellerFilter,setSellerFilter]=useState('acao');
 const passwordRef=useRef<HTMLInputElement>(null);

 // Chamadas admin em paralelo, incluindo a conferência dos automáticos.
 const refresh=async()=>{
  const [pending,queue,overview,people,listingRows,automatic,removedRows]=await Promise.all([
   accountApi('moderation'),
   accountApi('admin/reports'),
   accountApi('admin/stats'),
   accountApi('admin/sellers'),
   accountApi('admin/listings'),
   accountApi('admin/auto-published'),
   accountApi('admin/removed-listings'),
  ]);
  setOffers(pending.listings);setReports(queue.reports);setStats(overview);setSellers(people.sellers);setListings(listingRows.listings);setAutoPublished(automatic.events);setRemovedListings(removedRows.listings);
 };
 const load=()=>{
  setLoading(true);setLoadFailed(false);
  refresh()
   .catch(reason=>{setLoadFailed(true);reportError(reason instanceof Error?reason.message:'Não foi possível carregar o painel.')})
   .finally(()=>setLoading(false));
 };
 useEffect(load,[]);

 const askPassword=(action:string)=>{
  reportError('Digite sua senha de administrador para '+action+'. O campo está na barra de senha do painel, logo abaixo da fila.');
  passwordRef.current?.scrollIntoView({behavior:'smooth',block:'center'});
  window.setTimeout(()=>passwordRef.current?.focus(),350);
 };
 const scrollToSection=(id:string)=>document.getElementById(id)?.scrollIntoView({behavior:'smooth',block:'start'});
 const showSellers=(filter:string)=>{setSellerFilter(filter);scrollToSection('admin-vendedores')};

 const actions:AdminActions={
  busy,
  execute,
  refresh,
  notify,
  password,
  clearPassword:()=>setPassword(''),
  askPassword,
 };
 const counts=adminQueueCounts(sellers);

 if(loading)return <div className="catalog-loading" role="status">Carregando o painel…</div>;
 if(loadFailed)return <div className="panel admin-load-error">
  <p>Não foi possível carregar os dados do painel.</p>
  <button type="button" className="button primary" disabled={busy} onClick={load}>Tentar carregar de novo</button>
 </div>;

 return <div className="admin-panel">
  <AdminQueue
   pendingApproval={counts.pendingApproval}
   whatsappPending={counts.whatsappPending}
   offersCount={offers.length}
   reportsCount={reports.length}
   stats={stats}
   busy={busy}
   onShowSellers={showSellers}
   onShowSection={scrollToSection}
  />
  <AdminPasswordBar password={password} onChange={setPassword} inputRef={passwordRef} busy={busy}/>
  <AdminSellers sellers={sellers} accountId={account.id} filter={sellerFilter} onFilterChange={setSellerFilter} actions={actions}/>
  <AdminListings offers={offers} actions={actions}/>
  <AdminAutoPublishedListings events={autoPublished}/>
  <AdminReports reports={reports} sellers={sellers} accountId={account.id} actions={actions}/>
  <AdminAllListings listings={listings} actions={actions}/>
  <AdminRemovedListings listings={removedListings} actions={actions}/>
 </div>;
}
