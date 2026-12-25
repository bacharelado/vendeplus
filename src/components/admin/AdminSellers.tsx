import {useState} from 'react';
import {accountApi} from '../../lib/account-api';
import {sellerAdminState,sortSellersForAdmin,sellerWhatsappLink} from '../../lib/admin-queue.mjs';
import {useConfirmation} from '../ConfirmationDialog';
import type {AdminActions,AdminSeller} from './types';

const FILTERS=[
 {id:'acao',label:'Precisam de ação'},
 {id:'pendentes',label:'Pendentes'},
 {id:'whatsapp',label:'Sem WhatsApp verificado'},
 {id:'prontos',label:'Prontos p/ vitrine'},
 {id:'suspensos',label:'Suspensos'},
 {id:'todos',label:'Todos'},
];

// Uma tarefa por cartão: o próximo passo em destaque e um botão primário
// (confirmar WhatsApp OU aprovar OU reativar). Suspender sai da frente e
// mora em "Outras ações", para não competir com a decisão principal.
export function AdminSellers({sellers,accountId,filter,onFilterChange,actions}:{
 sellers:AdminSeller[];
 accountId:string;
 filter:string;
 onFilterChange:(filter:string)=>void;
 actions:AdminActions;
}){
 const [query,setQuery]=useState('');
 const {confirm,dialog}=useConfirmation();
 const {busy,execute,refresh,notify,password,clearPassword,askPassword}=actions;
 const pendingCount=sellers.filter(seller=>seller.status==='pending').length;
 const visible=sortSellersForAdmin(sellers).filter(seller=>{
  const state=sellerAdminState(seller);
  const matchesFilter=filter==='todos'||filter==='acao'&&state.needsAction||filter==='pendentes'&&seller.status==='pending'||filter==='whatsapp'&&!state.verified&&seller.status!=='suspended'||filter==='prontos'&&state.ready||filter==='suspensos'&&seller.status==='suspended';
  const q=query.trim().toLocaleLowerCase('pt-BR');
  return matchesFilter&&(!q||[seller.name,seller.email,seller.whatsapp,seller.neighborhood].join(' ').toLocaleLowerCase('pt-BR').includes(q));
 });

 const approve=(seller:AdminSeller)=>{
  if(!password){askPassword('aprovar '+seller.name);return}
  void confirm({title:'Aprovar vendedor?',message:'Aprovar '+seller.name+' para vender no VENDE+?',confirmLabel:'Aprovar'}).then(confirmed=>{
   if(confirmed)execute(async()=>{await accountApi('admin/sellers/'+seller.id,'POST',{status:'approved',password});clearPassword();await refresh();notify(seller.name+' aprovado e pronto para a vitrine.')});
  });
 };
 const suspend=(seller:AdminSeller)=>{
  if(!password){askPassword('suspender '+seller.name);return}
  void confirm({title:'Suspender vendedor?',message:'Suspender '+seller.name+' e retirar suas ofertas da vitrine?',confirmLabel:'Suspender',destructive:true}).then(confirmed=>{
   if(confirmed)execute(async()=>{await accountApi('admin/sellers/'+seller.id,'POST',{status:'suspended',password});clearPassword();await refresh();notify(seller.status==='pending'?seller.name+' suspenso.':'Status de '+seller.name+' atualizado.')});
  });
 };
 const reactivate=(seller:AdminSeller)=>{
  if(!password){askPassword('reativar '+seller.name);return}
  void confirm({title:'Reativar vendedor?',message:'Reativar '+seller.name+'?',confirmLabel:'Reativar'}).then(confirmed=>{
   if(confirmed)execute(async()=>{await accountApi('admin/sellers/'+seller.id,'POST',{status:'approved',password});clearPassword();await refresh();notify('Status de '+seller.name+' atualizado.')});
  });
 };

 return <><section className="admin-section" id="admin-vendedores" aria-labelledby="admin-vendedores-title">
  <div className="admin-section-head">
   <h2 id="admin-vendedores-title">Gestão de vendedores</h2>
   {pendingCount>0&&<span className="admin-count-pill">{pendingCount} pendente(s)</span>}
  </div>
  <p className="admin-section-purpose">Confirme o WhatsApp e aprove quem pode vender. Um passo de cada vez, na ordem do cartão.</p>
  <div className="admin-seller-tools">
   <label>Buscar vendedor<input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Nome, e-mail, WhatsApp ou bairro"/></label>
   <label>Filtrar vendedores
    <select value={filter} onChange={event=>onFilterChange(event.target.value)} disabled={busy}>
     {FILTERS.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
    </select>
   </label>
  </div>
  {visible.length?<div className="draft-stack">{visible.map(seller=>{
   const state=sellerAdminState(seller);
   const whatsappLink=sellerWhatsappLink(seller);
   const canSuspend=seller.id!==accountId&&seller.status!=='suspended';
   return <article className="panel admin-seller-card" key={seller.id}>
    <div className="admin-seller-head">
     <strong>{seller.name}{seller.id===accountId?' (você)':''}</strong>
     <div className="admin-badges">
      <span className={'admin-badge '+(state.ready?'ok':seller.status==='suspended'?'danger':'warn')}>{state.statusLabel}</span>
      <span className={'admin-badge '+(state.verified?'ok':'warn')}>{state.whatsappLabel}</span>
      <span className={'admin-badge '+(Number(seller.emailVerified??1)===1?'ok':'warn')}>{Number(seller.emailVerified??1)===1?'E-mail confirmado':'E-mail pendente'}</span>
      {state.ready&&<span className="admin-badge ok">Na vitrine</span>}
     </div>
     <p className="admin-next-step">{state.nextStep}</p>
     <p className="admin-contact">{seller.whatsapp} · {seller.email} · {seller.neighborhood}</p>
    </div>

    {seller.status!=='suspended'&&!state.verified&&<form className="admin-code-form" onSubmit={event=>{
     event.preventDefault();
     const form=event.currentTarget,code=String(new FormData(form).get('code')||'').trim();
     execute(async()=>{await accountApi('admin/sellers/'+seller.id+'/contact','POST',{whatsapp:seller.whatsapp,code,confirmContact:true});form.reset();await refresh();notify('WhatsApp de '+seller.name+' confirmado. Agora aprove o vendedor para entrar na vitrine.')});
    }}>
     <label>Código que {seller.name} enviou<input name="code" required pattern="[a-fA-F0-9]{8}" minLength={8} maxLength={8} placeholder="8 caracteres, ex.: a1b2c3d4" autoComplete="off" autoCapitalize="none" spellCheck={false}/></label>
     <p className="field-help">O código aparece para o vendedor em Minha área → Meu WhatsApp. Confira se ele veio do número {seller.whatsapp}.</p>
     <div className="admin-decision">
      <button className="button primary" disabled={busy}>Confirmar WhatsApp</button>
      {whatsappLink&&<a className="button outline" href={whatsappLink} target="_blank" rel="noopener noreferrer">Pedir o código no WhatsApp</a>}
     </div>
    </form>}

    {seller.status==='pending'&&state.verified&&<div className="admin-decision">
     <button disabled={busy} className="button primary" title="Aprovar este vendedor" onClick={()=>approve(seller)}>Aprovar vendedor</button>
    </div>}

    {seller.status==='suspended'&&seller.id!==accountId&&<div className="admin-decision">
     <button disabled={busy} className="button primary" onClick={()=>reactivate(seller)}>Reativar</button>
    </div>}

    {canSuspend&&<details className="admin-other-actions">
     <summary>Outras ações</summary>
     <button disabled={busy} className="button danger-outline" onClick={()=>suspend(seller)}>Suspender</button>
    </details>}
   </article>;
  })}</div>:<p className="account-notice">{sellers.length?'Nenhum vendedor neste filtro. Troque o filtro ou limpe a busca.':'Nenhum vendedor cadastrado.'}</p>}
 </section>{dialog}</>;
}
