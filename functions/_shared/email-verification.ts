// Verificação de e-mail (M5) via Brevo — plano gratuito, sem SDK.
// A chave vive só em variável secreta da Cloudflare (BREVO_API_KEY) e nunca
// é commitada. Sem chave/remetente configurados, o envio degrada para
// "pendente" sem quebrar o cadastro; o estado fica visível no admin/log.
export type EmailEnv={
 BREVO_API_KEY?:string;
 EMAIL_FROM?:string;
 EMAIL_FROM_NAME?:string;
 APP_ORIGIN?:string;
};
export type EmailSendResult={sent:boolean;configured:boolean;reason?:string};

export function emailConfigured(env:EmailEnv){
 return Boolean(env.BREVO_API_KEY?.trim()&&env.EMAIL_FROM?.trim());
}
function escapeHtml(value:string){
 return value.replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch] as string));
}
function appOrigin(env:EmailEnv,requestOrigin:string){
 const configured=env.APP_ORIGIN?.trim();
 if(configured){
  try{const url=new URL(configured);if(url.protocol==='https:'&&!url.username&&!url.password)return url.origin}catch{}
  console.error('VENDEPLUS_EMAIL_APP_ORIGIN_INVALID');
 }
 return requestOrigin;
}
export async function sendVerificationEmail(
 env:EmailEnv,
 input:{to:string;name:string;token:string;requestOrigin:string},
 fetchImpl:typeof fetch=fetch
):Promise<EmailSendResult>{
 if(!emailConfigured(env)){
  console.error('VENDEPLUS_EMAIL_NOT_CONFIGURED',{pendingVerification:true});
  return {sent:false,configured:false,reason:'not_configured'};
 }
 const link=`${appOrigin(env,input.requestOrigin)}/api/account/verify-email?token=${encodeURIComponent(input.token)}`;
 const name=escapeHtml(input.name||'vendedor');
 try{
  const response=await fetchImpl('https://api.brevo.com/v3/smtp/email',{
   method:'POST',
   headers:{'api-key':env.BREVO_API_KEY!.trim(),'Content-Type':'application/json',Accept:'application/json'},
   body:JSON.stringify({
    sender:{email:env.EMAIL_FROM!.trim(),name:(env.EMAIL_FROM_NAME?.trim()||'VENDE+ ITA')},
    to:[{email:input.to,name:input.name}],
    subject:'Confirme seu e-mail no VENDE+ ITA',
    htmlContent:`<p>Olá, ${name}.</p><p>Confirme seu e-mail para concluir a verificação da sua conta de vendedor no VENDE+ ITA.</p><p><a href="${link}">Confirmar meu e-mail</a></p><p>O link vale por 48 horas e só pode ser usado uma vez. Se você não criou esta conta, ignore esta mensagem.</p>`,
    textContent:`Olá, ${input.name||'vendedor'}.\n\nConfirme seu e-mail no VENDE+ ITA abrindo este link (vale por 48 horas, uso único):\n${link}\n\nSe você não criou esta conta, ignore esta mensagem.`
   }),
   signal:AbortSignal.timeout(8000)
  });
  if(!response.ok){
   console.error('VENDEPLUS_EMAIL_SEND_FAILED',{status:response.status});
   return {sent:false,configured:true,reason:'provider_error'};
  }
  return {sent:true,configured:true};
 }catch{
  console.error('VENDEPLUS_EMAIL_SEND_FAILED',{status:'network'});
  return {sent:false,configured:true,reason:'network_error'};
 }
}
