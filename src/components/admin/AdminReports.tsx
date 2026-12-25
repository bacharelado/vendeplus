import {useState} from 'react';
import {accountApi} from '../../lib/account-api';
import {adminListingRemovalConfirmation} from '../../lib/admin-listing-removal';
import {useConfirmation} from '../ConfirmationDialog';
import type {AdminActions,AdminReport,AdminSeller} from './types';

// Denúncias: arquivar é a decisão segura (primário verde); suspender ou
// retirar é o caminho destrutivo, em contorno vermelho e com senha (M4).
export function AdminReports({reports,sellers,accountId,actions}:{
 reports:AdminReport[];
 sellers:AdminSeller[];
 accountId:string;
 actions:AdminActions;
}){
 const [history,setHistory]=useState<AdminReport[]|null>(null);
 const {confirm,dialog}=useConfirmation();
 const {busy,execute,refresh,notify,password,clearPassword,askPassword}=actions;

 const review=async(report:AdminReport,decision:'dismissed'|'removed'|'suspended')=>{
  if(decision==='removed'&&!await confirm(adminListingRemovalConfirmation({title:report.title,seller:sellers.find(person=>person.id===report.sellerId)?.name||'vendedor não identificado'})))return;
  if(decision==='suspended'&&!await confirm({title:'Suspender vendedor?',message:'Suspender este vendedor e retirar suas ofertas da vitrine?',confirmLabel:'Suspender',destructive:true}))return;
  if(decision!=='dismissed'&&!password){askPassword('suspender ou remover');return}
  execute(async()=>{
   const result=await accountApi('admin/reports/'+(report.kind||'listing')+'/'+report.id,'POST',decision==='dismissed'?{decision}:{decision,password});
   if(decision!=='dismissed')clearPassword();
   await refresh();
   setHistory(null);
   notify(result.warning||'Denúncia resolvida.');
  });
 };

 return <><section className="admin-section" id="admin-denuncias" aria-labelledby="admin-denuncias-title">
  <div className="admin-section-head">
   <h2 id="admin-denuncias-title">Denúncias recebidas</h2>
   {reports.length>0&&<span className="admin-count-pill">{reports.length} aberta(s)</span>}
  </div>
  <p className="admin-section-purpose">Arquive o que não procede; suspenda ou retire só com motivo confirmado.</p>
  {reports.length?<div className="draft-stack">{reports.map(report=><article className="panel admin-report-card" key={report.kind+'-'+report.id}>
   <span className="draft-status">{report.kind==='seller'?'Perfil de vendedor':'Anúncio #'+report.listingId} · {report.reason}</span>
   <h3>{report.title}</h3>
   <p>{report.details||'Sem detalhes adicionais.'}</p>
   <div className="admin-decision admin-decision-row">
    <button disabled={busy} className="button primary" onClick={()=>review(report,'dismissed')}>Arquivar denúncia</button>
    {report.kind==='seller'
     ?<button disabled={busy||report.sellerId===accountId} className="button danger-outline" onClick={()=>review(report,'suspended')}>Suspender vendedor</button>
     :<button disabled={busy} className="button danger-outline" onClick={()=>review(report,'removed')}>Retirar anúncio</button>}
   </div>
  </article>)}</div>:<p className="account-notice">Nenhuma denúncia aberta.</p>}
  <button className="button outline admin-history-toggle" disabled={busy} onClick={()=>history?setHistory(null):execute(async()=>setHistory((await accountApi('admin/reports?status=closed')).reports))}>{history?'Fechar histórico':'Ver decisões anteriores'}</button>
  {history&&<div className="draft-stack admin-history">{history.length?history.map(r=><article className="panel" key={r.kind+'-'+r.id}>
   <strong>{r.title}</strong>
   <p>{r.decision==='suspended'?'Vendedor suspenso':r.decision==='removed'?'Anúncio removido':'Denúncia arquivada'} · {r.resolvedAt?new Date(r.resolvedAt*1000).toLocaleString('pt-BR'):'Data indisponível'}</p>
   <small>Responsável: {sellers.find(person=>person.id===r.resolvedBy)?.name||r.resolvedBy}</small>
  </article>):<p>Nenhuma decisão registrada.</p>}</div>}
 </section>{dialog}</>;
}
