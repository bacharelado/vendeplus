// Contador de visitas (privacidade/LGPD): o "aparelho único" é um ID
// aleatório gerado no próprio navegador do comprador e guardado em
// localStorage — nunca IP, e-mail, telefone ou qualquer dado pessoal. Se o
// navegador bloquear armazenamento (modo privado, por exemplo) ou o envio
// falhar, a vitrine carrega normalmente: contagem é best-effort e nunca
// trava a página (fire-and-forget).
const STORAGE_KEY='vendeplus-device';
const ID_PATTERN=/^[A-Za-z0-9_-]{16,128}$/;

function randomId(){
 if(typeof crypto.randomUUID==='function')return crypto.randomUUID();
 return Array.from(crypto.getRandomValues(new Uint8Array(16))).map(byte=>byte.toString(16).padStart(2,'0')).join('');
}
function deviceId(){
 try{
  const existing=localStorage.getItem(STORAGE_KEY);
  if(existing&&ID_PATTERN.test(existing))return existing;
  const id=randomId();
  localStorage.setItem(STORAGE_KEY,id);
  return id;
 }catch{return ''}
}
export function trackVisit(){
 const id=deviceId();
 if(!id)return;
 try{
  const body=JSON.stringify({deviceId:id});
  if(navigator.sendBeacon?.('/api/visit',new Blob([body],{type:'application/json'})))return;
  fetch('/api/visit',{method:'POST',headers:{'Content-Type':'application/json'},body,keepalive:true,cache:'no-store'}).catch(()=>{});
 }catch{}
}
