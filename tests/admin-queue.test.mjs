import test from 'node:test';
import assert from 'node:assert/strict';
import {sellerAdminState,sortSellersForAdmin,adminQueueCounts,sellerWhatsappLink} from '../src/lib/admin-queue.mjs';

test('estado do vendedor deixa claro o próximo passo',()=>{
 assert.equal(sellerAdminState({status:'pending',profileComplete:0}).nextStep,'Aguardando perfil completo do vendedor (ou aprovação manual).');
 assert.equal(sellerAdminState({status:'pending',profileComplete:1}).statusLabel,'Pendente de aprovação');
 assert.equal(sellerAdminState({status:'approved',profileComplete:1}).ready,true);
 assert.equal(sellerAdminState({status:'approved',profileComplete:0}).ready,false);
 assert.equal(sellerAdminState({status:'suspended',contactVerified:1}).statusLabel,'Suspenso');
});
test('fila ordena quem precisa de ação primeiro',()=>{
 const sorted=sortSellersForAdmin([
  {name:'Pronto',status:'approved',profileComplete:1},
  {name:'Aprovar',status:'pending',profileComplete:1},
  {name:'Codigo',status:'pending',profileComplete:0},
  {name:'Suspenso',status:'suspended',contactVerified:1},
 ]);
 assert.deepEqual(sorted.map(s=>s.name),['Codigo','Aprovar','Suspenso','Pronto']);
});
test('contagens da fila e link de WhatsApp do vendedor',()=>{
 const sellers=[{status:'pending',contactVerified:0,profileComplete:0,whatsapp:'(92) 98166-0000'},{status:'pending',contactVerified:1,profileComplete:1},{status:'approved',contactVerified:1,profileComplete:1}];
 assert.deepEqual(adminQueueCounts(sellers),{pendingApproval:2,whatsappPending:1,readyToApprove:1,ready:1,suspended:0});
 assert.match(sellerWhatsappLink(sellers[0]),/^https:\/\/wa\.me\/5592981660000\?text=/);
 assert.equal(sellerWhatsappLink({whatsapp:'123'}),'');
});
