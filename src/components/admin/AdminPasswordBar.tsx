import {useState,type RefObject} from 'react';

// Barra de senha compacta e fixa (sticky) logo abaixo da fila: uma linha,
// estado visível e a explicação guardada em "Quando a senha é pedida?".
// A senha continua limpa após cada ação e não fica salva (M4 intacto).
export function AdminPasswordBar({password,onChange,inputRef,busy}:{
 password:string;
 onChange:(value:string)=>void;
 inputRef:RefObject<HTMLInputElement|null>;
 busy:boolean;
}){
 const [show,setShow]=useState(false);
 return <div className="panel admin-password">
  <div className="admin-password-row">
   <label>Senha de administrador
    <input ref={inputRef} type={show?'text':'password'} value={password} onChange={event=>onChange(event.target.value)} autoComplete="current-password" maxLength={128} placeholder="Digite só quando for aprovar, suspender ou remover"/>
   </label>
   <button type="button" className="button outline" disabled={busy||!password} onClick={()=>setShow(value=>!value)}>{show?'Ocultar senha':'Mostrar senha'}</button>
  </div>
  <p className="admin-password-status" role="status">{password?'Senha preenchida. Ela é limpa após cada ação e não fica salva.':'Senha vazia. Confirmar WhatsApp e arquivar denúncia não precisam dela.'}</p>
  <details className="admin-password-help">
   <summary>Quando a senha é pedida?</summary>
   <p className="field-help">Necessária para aprovar ou suspender vendedor, remover anúncio e decidir denúncia com suspensão ou remoção. Sua sessão de administrador dura 12 horas; depois é só entrar de novo.</p>
  </details>
 </div>;
}
