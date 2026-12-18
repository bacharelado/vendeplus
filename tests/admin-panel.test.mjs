import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('admin mora em AdminPanel próprio, fora do SellerArea',()=>{
 const seller=read('src/components/SellerArea.tsx');
 assert.match(seller,/import \{AdminPanel\} from '\.\/admin\/AdminPanel'/);
 assert.match(seller,/<AdminPanel /);
 assert.doesNotMatch(seller,/Gestão de vendedores|admin\/sellers|admin\/reports|admin\/listings/);
 const panel=read('src/components/admin/AdminPanel.tsx');
 for(const section of ['AdminQueue','AdminPasswordBar','AdminSellers','AdminListings','AdminAutoPublishedListings','AdminReports','AdminAllListings'])
  assert.match(panel,new RegExp(section),section);
 // Fila no topo, senha logo depois, uma tarefa por seção na ordem do trabalho.
 const order=['<AdminQueue','<AdminPasswordBar','<AdminSellers','<AdminListings','<AdminAutoPublishedListings','<AdminReports','<AdminAllListings']
  .map(token=>panel.indexOf(token));
 assert.deepEqual(order,[...order].sort((a,b)=>a-b));
 assert.ok(order.every(index=>index>=0));
});

test('mesmas chamadas admin e reauth M4 nas seções',()=>{
 const panel=read('src/components/admin/AdminPanel.tsx');
 for(const path of ["accountApi('moderation')","accountApi('admin/reports')","accountApi('admin/stats')","accountApi('admin/sellers')","accountApi('admin/listings')","accountApi('admin/auto-published')"])
  assert.ok(panel.includes(path),path);
 const sellers=read('src/components/admin/AdminSellers.tsx');
 assert.match(sellers,/admin\/sellers\/'\+seller\.id\+'\/contact/);
 assert.match(sellers,/\{status:'approved',password\}/);
 assert.match(sellers,/\{status:'suspended',password\}/);
 assert.match(sellers,/Aprovar vendedor/);
 assert.match(read('src/components/admin/AdminListings.tsx'),/moderation\/'\+offer\.id/);
 assert.match(read('src/components/admin/AdminListings.tsx'),/admin\/listings\/'\+offer\.id.*\{status:'removed',password\}/);
 assert.match(read('src/components/admin/AdminReports.tsx'),/admin\/reports\/'\+/);
 assert.match(read('src/components/admin/AdminReports.tsx'),/\{decision,password\}/);
 // Senha limpa após cada ação destrutiva/aprovação.
 for(const file of ['AdminSellers','AdminListings','AdminReports'])
  assert.match(read('src/components/admin/'+file+'.tsx'),/clearPassword\(\)/,file);
});

test('CSS do admin em arquivo próprio, botões grandes no celular',()=>{
 const css=read('src/styles/admin.css');
 assert.match(css,/\.admin-panel \.button\{min-height:52px/);
 assert.match(css,/\.admin-password\{position:sticky/);
 assert.match(css,/@media\(max-width:760px\)/);
 assert.match(read('src/main.tsx'),/import '\.\/styles\/admin\.css'/);
 assert.doesNotMatch(read('src/styles/app.css'),/\.admin-queue|\.admin-password\{/);
 // Foto sem corte da PR #56 continua no app.css.
 assert.match(read('src/styles/app.css'),/\.listing-image-photo,\.detail-media-photo\{[^}]*object-fit:contain/);
});

test('publicados sozinhos é conferência somente leitura no painel',()=>{
 const component=read('src/components/admin/AdminAutoPublishedListings.tsx');
 assert.match(component,/Publicados sozinhos/);
 assert.match(component,/Entraram pelas regras da aprovação automática, sem revisão sua/);
 assert.doesNotMatch(component,/accountApi|password|Remover|Publicar|Rejeitar/);
});
