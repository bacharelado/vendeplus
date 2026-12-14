// Fila de trabalho do painel admin: estado claro e ordem por urgência.
// Regra da vitrine (A1): só aparece quem está aprovado E com WhatsApp verificado.
export function sellerAdminState(seller){
 const verified=Number(seller?.contactVerified)===1;
 const status=String(seller?.status||'pending');
 const ready=status==='approved'&&verified;
 let priority,nextStep;
 if(status==='pending'&&!verified){priority=0;nextStep='Falta: 1) confirmar o WhatsApp com o código do vendedor; 2) aprovar.'}
 else if(status==='pending'&&verified){priority=1;nextStep='WhatsApp confirmado. Falta só aprovar para entrar na vitrine.'}
 else if(status==='approved'&&!verified){priority=2;nextStep='Aprovado, mas fora da vitrine até confirmar o WhatsApp.'}
 else if(status==='suspended'){priority=3;nextStep='Suspenso: anúncios fora da vitrine.'}
 else if(ready){priority=4;nextStep='Pronto para a vitrine.'}
 else{priority=5;nextStep='Confira a situação deste vendedor.'}
 return {
  ready,verified,status,priority,nextStep,
  needsAction:priority<=2,
  statusLabel:seller?.role==='admin'?'Administrador':status==='approved'?'Aprovado':status==='suspended'?'Suspenso':'Pendente de aprovação',
  whatsappLabel:verified?'WhatsApp verificado':'WhatsApp não verificado',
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
  readyToApprove:list.filter(s=>s.status==='pending'&&Number(s.contactVerified)===1).length,
  ready:list.filter(s=>sellerAdminState(s).ready).length,
  suspended:list.filter(s=>s.status==='suspended').length,
 };
}
export function sellerWhatsappLink(seller){
 const digits=String(seller?.whatsapp||'').replace(/\D/g,'');
 const full=digits.length===11?'55'+digits:digits;
 if(full.length<12)return '';
 return 'https://wa.me/'+full+'?text='+encodeURIComponent('Olá! Aqui é a equipe do VENDE+. Para confirmar seu WhatsApp e liberar sua vitrine, me envie o código de 8 caracteres que aparece em Minha área → Meu WhatsApp.');
}
