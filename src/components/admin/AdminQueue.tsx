import type {AdminStats} from './types';

// Fila no topo: só aparece tarefa que existe, uma linha grande por tarefa,
// a primeira (mais urgente) em verde. Números do site viram uma linha só,
// sem quatro cartões competindo com a decisão.
export function AdminQueue({pendingApproval,whatsappPending,offersCount,reportsCount,stats,busy,onShowSellers,onShowSection}:{
 pendingApproval:number;
 whatsappPending:number;
 offersCount:number;
 reportsCount:number;
 stats:AdminStats|null;
 busy:boolean;
 onShowSellers:(filter:string)=>void;
 onShowSection:(id:string)=>void;
}){
 const tasks=[
  {count:pendingApproval,label:'vendedor(es) pendente(s) de aprovação',go:()=>onShowSellers('acao')},
  {count:whatsappPending,label:'WhatsApp(s) para confirmar',go:()=>onShowSellers('whatsapp')},
  {count:offersCount,label:'oferta(s) em revisão',go:()=>onShowSection('admin-ofertas')},
  {count:reportsCount,label:'denúncia(s) aberta(s)',go:()=>onShowSection('admin-denuncias')},
 ].filter(task=>task.count>0);
 return <section className="panel admin-queue" aria-labelledby="admin-queue-title">
  <h2 id="admin-queue-title">O que precisa de você agora</h2>
  {tasks.length?<div className="admin-queue-tasks">
   {tasks.map((task,index)=><button key={task.label} type="button" className={'button admin-task '+(index===0?'primary':'outline')} disabled={busy} onClick={task.go}>
    <span className="admin-task-count">{task.count}</span>
    <span className="admin-task-label">{task.label}</span>
    <span aria-hidden="true">→</span>
   </button>)}
  </div>:<p className="account-notice">Tudo em dia: nenhum vendedor, oferta ou denúncia esperando decisão.</p>}
  <p className="field-help">Ordem da vitrine: primeiro confirmar o WhatsApp do vendedor, depois aprovar. Só entra na vitrine quem está aprovado e com WhatsApp verificado.</p>
  {stats&&<p className="admin-stats-line">
   <span>Contas <strong>{stats.sellers}</strong></span>
   <span>Anúncios públicos <strong>{stats.published}</strong></span>
   <span>Anúncios registrados <strong>{stats.listings}</strong></span>
   <span>Denúncias abertas <strong>{stats.reports}</strong></span>
  </p>}
  {stats&&<p className="admin-stats-line">
   <span>Visitas hoje <strong>{stats.visitsToday}</strong></span>
   <span>Visitas no total <strong>{stats.visitsTotal}</strong></span>
   <span>Aparelhos únicos hoje <strong>{stats.devicesToday}</strong></span>
   <span>Aparelhos únicos no total <strong>{stats.devicesTotal}</strong></span>
   <span>Cliques no WhatsApp hoje <strong>{stats.contactClicksToday}</strong></span>
   <span>Cliques no WhatsApp no total <strong>{stats.contactClicksTotal}</strong></span>
  </p>}
 </section>;
}
