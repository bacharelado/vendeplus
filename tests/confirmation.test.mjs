import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ConfirmationController} from '../src/lib/confirmation.ts';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('confirmation opens with the requested title and message; cancel resolves without approval',async()=>{
 const controller=new ConfirmationController();
 const opened=[];
 controller.subscribe(request=>opened.push(request));
 let actions=0;
 const result=controller.ask({title:'Excluir rascunho?',message:'Excluir “Mesa” deste navegador?',confirmLabel:'Excluir',destructive:true}).then(confirmed=>{if(confirmed)actions++});
 assert.equal(controller.isOpen,true);
 assert.equal(opened[0].title,'Excluir rascunho?');
 assert.equal(opened[0].message,'Excluir “Mesa” deste navegador?');
 assert.equal(opened[0].confirmLabel,'Excluir');
 assert.equal(opened[0].destructive,true);
 assert.equal(controller.cancel(),true);
 await result;
 assert.equal(actions,0);
 assert.equal(controller.current,null);
});

test('confirm can settle only once and starts the action once',async()=>{
 const controller=new ConfirmationController();
 let actions=0;
 const result=controller.ask({title:'Aprovar?',message:'Aprovar Ana?'}).then(confirmed=>{if(confirmed)actions++});
 assert.equal(controller.accept(),true);
 assert.equal(controller.accept(),false);
 await result;
 assert.equal(actions,1);
});

test('Escape cancels an open confirmation and the dialog markup traps focus accessibly',async()=>{
 const controller=new ConfirmationController();
 const result=controller.ask({title:'Remover?',message:'Remover anúncio?'});
 assert.equal(controller.escape(),true);
 assert.equal(await result,false);
 assert.equal(controller.escape(),false);
 const component=read('src/components/ConfirmationDialog.tsx');
 assert.match(component,/role="alertdialog"/);
 assert.match(component,/aria-modal="true"/);
 assert.match(component,/aria-labelledby=/);
 assert.match(component,/aria-describedby=/);
 assert.match(component,/event\.key==='Escape'/);
 assert.match(component,/event\.key!=='Tab'/);
 assert.match(component,/addEventListener\('focusin'/);
 assert.match(component,/event\.target===event\.currentTarget/);
 assert.match(component,/cancelRef\.current\?\.focus/);
 const css=read('src/styles/app.css');
 assert.match(css,/\.confirmation-actions \.button\{[^}]*min-height:54px/);
});
