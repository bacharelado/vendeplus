export type ConfirmationOptions={
 title:string;
 message:string;
 confirmLabel?:string;
 cancelLabel?:string;
 destructive?:boolean;
};

export type ConfirmationRequest=Required<ConfirmationOptions>&{id:number};

export class ConfirmationController{
 private currentRequest:ConfirmationRequest|null=null;
 private resolveCurrent:((confirmed:boolean)=>void)|null=null;
 private listeners=new Set<(request:ConfirmationRequest|null)=>void>();
 private sequence=0;

 get current(){return this.currentRequest}
 get isOpen(){return this.resolveCurrent!==null}

 subscribe(listener:(request:ConfirmationRequest|null)=>void){
  this.listeners.add(listener);
  return ()=>{this.listeners.delete(listener)};
 }

 ask(options:ConfirmationOptions):Promise<boolean>{
  if(this.isOpen)return Promise.resolve(false);
  return new Promise(resolve=>{
   this.resolveCurrent=resolve;
   this.currentRequest={
    id:++this.sequence,
    title:options.title,
    message:options.message,
    confirmLabel:options.confirmLabel||'Confirmar',
    cancelLabel:options.cancelLabel||'Cancelar',
    destructive:options.destructive??false,
   };
   this.publish();
  });
 }

 accept(){return this.settle(true)}
 cancel(){return this.settle(false)}
 escape(){return this.cancel()}

 private settle(confirmed:boolean){
  const resolve=this.resolveCurrent;
  if(!resolve)return false;
  this.resolveCurrent=null;
  this.currentRequest=null;
  this.publish();
  resolve(confirmed);
  return true;
 }

 private publish(){for(const listener of this.listeners)listener(this.currentRequest)}
}
