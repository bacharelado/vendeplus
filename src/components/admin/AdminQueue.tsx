import type {AdminStats} from './types';

// Painel de topo do #admin, em duas partes:
// 1) Fila: só aparece tarefa que existe, uma linha grande por tarefa, a primeira
//    (mais urgente) em verde. A lógica das tarefas não mudou.
// 2) Números do site: cartões grandes em grade (tráfego e catálogo). No PC a
//    grade respira em 3 e 4 colunas; no celular quebra para 1 e 2 colunas.
const fmt=(value:number)=>value.toLocaleString('pt-BR');

function TrafficCard({label,today,total}:{label:string;today:number;total:number}){
 return <article className="admin-stat admin-stat-traffic">
  <h3 className="admin-stat-label">{label}</h3>
  <p className="admin-stat-main"><span className="admin-stat-number">{fmt(today)}</span><span className="admin-stat-unit">hoje</span></p>
  <p className="admin-stat-sub">No total: <strong>{fmt(total)}</strong></p>
 </article>;
}

function CountCard({label,value,note,alert}:{label:string;value:number;note?:string;alert?:boolean}){
 return <article className={'admin-stat admin-stat-count'+(alert?' is-alert':'')}>
  <h3 className="admin-stat-label">{label}</h3>
  <p className="admin-stat-main"><span className="admin-stat-number">{fmt(value)}</span></p>
  {note&&<p className="admin-stat-note">{note}</p>}
 </article>;
}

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
 return <>
  <section className="panel admin-queue" aria-labelledby="admin-queue-title">
   <h2 id="admin-queue-title">O que precisa de você agora</h2>
   {tasks.length?<div className="admin-queue-tasks">
    {tasks.map((task,index)=><button key={task.label} type="button" className={'button admin-task '+(index===0?'primary':'outline')} disabled={busy} onClick={task.go}>
     <span className="admin-task-count">{task.count}</span>
     <span className="admin-task-label">{task.label}</span>
     <span aria-hidden="true">→</span>
    </button>)}
   </div>:<p className="account-notice">Tudo em dia: nenhum vendedor, oferta ou denúncia esperando decisão.</p>}
   <p className="field-help">Ordem da vitrine: primeiro confirmar o WhatsApp do vendedor, depois aprovar. Só entra na vitrine quem está aprovado e com WhatsApp verificado.</p>
  </section>
  {stats&&<section className="admin-stats" aria-labelledby="admin-stats-title">
   <h2 id="admin-stats-title" className="admin-stats-title">Números do site</h2>
   <div className="admin-stats-grid admin-stats-grid-traffic">
    <TrafficCard label="Visitas" today={stats.visitsToday} total={stats.visitsTotal}/>
    <TrafficCard label="Aparelhos únicos" today={stats.devicesToday} total={stats.devicesTotal}/>
    <TrafficCard label="Cliques no WhatsApp" today={stats.contactClicksToday} total={stats.contactClicksTotal}/>
   </div>
   <div className="admin-stats-grid admin-stats-grid-count">
    <CountCard label="Contas" value={stats.sellers}/>
    <CountCard label="Anúncios públicos" value={stats.published}/>
    <CountCard label="Anúncios registrados" value={stats.listings}/>
    <CountCard label="Denúncias abertas" value={stats.reports} alert={stats.reports>0} note={stats.reports>0?'Precisa de atenção':'Nenhuma aberta'}/>
   </div>
  </section>}
 </>;
}
