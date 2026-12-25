import {useCallback,useEffect,useRef,useState} from 'react';
import {ConfirmationController,type ConfirmationOptions,type ConfirmationRequest} from '../lib/confirmation';

function ConfirmationDialog({request,controller,restoreFocusRef}:{
 request:ConfirmationRequest;
 controller:ConfirmationController;
 restoreFocusRef:{current:HTMLElement|null};
}){
 const dialogRef=useRef<HTMLDivElement>(null);
 const cancelRef=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  const dialog=dialogRef.current;
  if(!dialog)return;
  const previousOverflow=document.body.style.overflow;
  document.body.style.overflow='hidden';
  cancelRef.current?.focus({preventScroll:true});
  const onKeyDown=(event:KeyboardEvent)=>{
   if(event.key==='Escape'){
    event.preventDefault();event.stopPropagation();controller.escape();return;
   }
   if(event.key!=='Tab')return;
   const items=Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])')).filter(item=>item.getClientRects().length>0);
   if(!items.length){event.preventDefault();return}
   const first=items[0],last=items[items.length-1];
   if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
   else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
  };
  const keepFocusInside=(event:FocusEvent)=>{
   if(event.target instanceof Node&&!dialog.contains(event.target))cancelRef.current?.focus({preventScroll:true});
  };
  document.addEventListener('keydown',onKeyDown,true);
  document.addEventListener('focusin',keepFocusInside,true);
  return ()=>{
   document.removeEventListener('keydown',onKeyDown,true);
   document.removeEventListener('focusin',keepFocusInside,true);
   document.body.style.overflow=previousOverflow;
   const previous=restoreFocusRef.current;
   restoreFocusRef.current=null;
   if(previous?.isConnected)requestAnimationFrame(()=>previous.focus({preventScroll:true}));
  };
 },[controller,restoreFocusRef]);

 return <div className="confirmation-backdrop" onClick={event=>{if(event.target===event.currentTarget)controller.cancel()}}>
  <div ref={dialogRef} className="confirmation-dialog" role="alertdialog" aria-modal="true" aria-labelledby={'confirmation-title-'+request.id} aria-describedby={'confirmation-message-'+request.id}>
   <h2 id={'confirmation-title-'+request.id}>{request.title}</h2>
   <p id={'confirmation-message-'+request.id}>{request.message}</p>
   <div className="confirmation-actions">
    <button ref={cancelRef} type="button" className="button outline" onClick={()=>controller.cancel()}>{request.cancelLabel}</button>
    <button type="button" className={'button '+(request.destructive?'danger':'primary')} onClick={()=>controller.accept()}>{request.confirmLabel}</button>
   </div>
  </div>
 </div>;
}

export function useConfirmation(){
 const controllerRef=useRef<ConfirmationController|null>(null);
 if(!controllerRef.current)controllerRef.current=new ConfirmationController();
 const controller=controllerRef.current;
 const [request,setRequest]=useState<ConfirmationRequest|null>(controller.current);
 const restoreFocusRef=useRef<HTMLElement|null>(null);
 useEffect(()=>{
  const unsubscribe=controller.subscribe(setRequest);
  return ()=>{unsubscribe();controller.cancel()};
 },[controller]);
 const confirm=useCallback((options:ConfirmationOptions)=>{
  if(!controller.isOpen&&document.activeElement instanceof HTMLElement)restoreFocusRef.current=document.activeElement;
  return controller.ask(options);
 },[controller]);
 return {confirm,dialog:request?<ConfirmationDialog key={request.id} request={request} controller={controller} restoreFocusRef={restoreFocusRef}/>:null};
}
