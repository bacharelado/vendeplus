// Fila de trabalho do painel admin: estado claro e ordem por urgência.
// Publicação automática exige perfil completo; WhatsApp confirmado é selo.
export function sellerAdminState(seller){
 const verified=Number(seller?.contactVerified)===1;
 const profileComplete=Number(seller?.profileComplete)===1;
 const status=String(seller?.status||'pending');
 const ready=status==='approved'&&profileComplete;
 let priority,nextStep;
 if(status==='pending'&&!profileComplete){priority=0;nextStep='Aguardando perfil completo do vendedor (ou aprovação manual).'}
 else if(status==='pending'&&profileComplete){priority=1;nextStep='Perfil completo. Falta só aprovar para entrar na vitrine.'}
 else if(status==='approved'&&!profileComplete){priority=2;nextStep='Aprovado, mas publicação automática aguarda perfil completo.'}
 else if(status==='suspended'){priority=3;nextStep='Suspenso: anúncios fora da vitrine.'}
 else if(ready){priority=4;nextStep='Pronto para a vitrine.'}
 else{priority=5;nextStep='Confira a situação deste vendedor.'}
 return {
  ready,verified,profileComplete,status,priority,nextStep,
  needsAction:priority<=2,
  statusLabel:seller?.role==='admin'?'Administrador':status==='approved'?'Aprovado':status==='suspended'?'Suspenso':'Pendente de aprovação',
  whatsappLabel:verified?'WhatsApp confirmado':'WhatsApp não confirmado',
 };
}
export function sortSellersForAdmin(sellers){
 return [...(sellers||[])].sort((a,b)=>sellerAdminState(a).priority-sellerAdminState(b).priority||String(a.name||'').localeCompare(String(b.name||''),'pt-BR'));
}
export function adminQueueCounts(sellers){
 const list=sellers||[];
 return {
  pendingApproval:list.filter(s=>s.status==='pending').length,
  whatsappPending:list.filter(s=>s.status!=='suspended'&&Number(s.contactVerified)!==1).length,
  readyToApprove:list.filter(s=>s.status==='pending'&&Number(s.profileComplete)===1).length,
  ready:list.filter(s=>sellerAdminState(s).ready).length,
  suspended:list.filter(s=>s.status==='suspended').length,
 };
}
export function sellerWhatsappLink(seller){
 const digits=String(seller?.whatsapp||'').replace(/\D/g,'');
 const full=digits.length===11?'55'+digits:digits;
 if(full.length<12)return '';
 return 'https://wa.me/'+full+'?text='+encodeURIComponent('Olá! Aqui é a equipe do VENDE+. Para ganhar o selo de WhatsApp confirmado, me envie o código de 8 caracteres que aparece em Minha área → Meu WhatsApp.');
}
