import {uploadPhoto,type PhotoAttempt} from '../lib/seller-photo';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {PhotoPicker} from './PhotoAssistant';
import {videoIdFromUrl,videoWatchUrl} from '../lib/video.mjs';
import {Button,Field} from './UI';
import {DraftList} from './DraftList';
import {useConfirmation} from './ConfirmationDialog';
import {categories,type Draft} from '../data/marketplace';
import {formatBRL,parseBRL} from '../lib/pricing.mjs';
import {normalizeWhatsapp} from '../lib/phone.mjs';
import {createDraftId,readDrafts,writeDrafts} from '../lib/drafts.mjs';
import {listingNotice} from '../lib/listing-notice.mjs';
import {ROUTES,listingHref,sellerHref,publishDraftHref,publishEditHref} from '../lib/routes.mjs';
import {SUPPORT_WHATSAPP_URL,SUPPORT_WHATSAPP_NUMBER} from '../lib/support.mjs';
import {accountApi} from '../lib/account-api';
import {AdminPanel} from './admin/AdminPanel';

type Account={id:string;name:string;email:string;neighborhood:string;role:'seller'|'admin';status:string;whatsapp?:string;emailVerified?:number;emailVerificationAvailable?:number};
type Offer={id:number;title:string;description:string;priceCents:number|null;status:string;fulfillment:string;category:string;condition:string;neighborhood?:string;seller?:string;whatsapp?:string;sellerStatus?:string;image?:string;photoVersion?:string;contactVerified?:number;videoId?:string|null};
const statuses:Record<string,string>={pending:'Em verificação',published:'Publicado',paused:'Pausado',sold:'Vendido',rejected:'Não aprovado',removed:'Removido'};
export function SellerArea({draft:providedDraft,admin=false,initialPhoto=null,startNew=false,view='area',draftId,editId}:{draft?:Draft;admin?:boolean;initialPhoto?:File|null;startNew?:boolean;view?:'entrar'|'area'|'publicar';draftId?:string;editId?:number}){
 const [draft]=useState<Draft|undefined>(()=>{if(providedDraft)return providedDraft;try{return readDrafts(localStorage).find(item=>item.id===draftId)}catch{return undefined}});
 const {confirm,dialog}=useConfirmation();

 const [selectedPhoto,setSelectedPhoto]=useState<File|null>(initialPhoto);
 const [photoAvailable,setPhotoAvailable]=useState<boolean>();
 useEffect(()=>{let active=true;fetch('/api/media-upload',{cache:'no-store',signal:AbortSignal.timeout(8000)}).then(async response=>{const value=await response.json();if(active)setPhotoAvailable(response.ok&&value.available===true)}).catch(()=>{if(active)setPhotoAvailable(false)});return ()=>{active=false}},[]);
 const [account,setAccount]=useState<Account|null>(null),[loading,setLoading]=useState(true),[register,setRegister]=useState(location.hash===ROUTES.register);
 const [offers,setOffers]=useState<Offer[]>([]),[removedOffers,setRemovedOffers]=useState<Offer[]>([]);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [category,setCategory]=useState<string>(draft&&categories.some(item=>item.name===draft.category)?draft.category:''),[requestId,setRequestId]=useState(createDraftId),[showForm,setShowForm]=useState(view==='publicar'||!!draft||startNew),[editing,setEditing]=useState<Offer|null>(null);
 const [profileName,setProfileName]=useState(''),[bio,setBio]=useState(''),[profileSlug,setProfileSlug]=useState(''),[sellerType,setSellerType]=useState<'person'|'business'>('person'),[businessName,setBusinessName]=useState(''),[fullName,setFullName]=useState(''),[profileNeighborhood,setProfileNeighborhood]=useState(''),[referencePoint,setReferencePoint]=useState(''),[avatarUrl,setAvatarUrl]=useState(''),[socialUrl,setSocialUrl]=useState(''),[declaration,setDeclaration]=useState(false),[profileComplete,setProfileComplete]=useState(false),[profileFeedback,setProfileFeedback]=useState<{kind:'success'|'error';message:string}|null>(null);
 const [contact,setContact]=useState({whatsapp:'',profileContact:false,contactVerified:false,contactCode:''});
 const [lastPublished,setLastPublished]=useState<number|null>(null);
 const [pendingNotice,setPendingNotice]=useState(false);
 const [offerFilter,setOfferFilter]=useState('all'),[offerQuery,setOfferQuery]=useState('');
 const [photoRetry,setPhotoRetry]=useState<PhotoAttempt|null>(null);
 const initializedEdit=useRef<number|undefined>(undefined);
 const [readyAccount,setReadyAccount]=useState<string|null>(null);
 const refresh=async(loadProfile=false)=>{
  const [items,profile]=await Promise.all([accountApi('listings'),loadProfile?accountApi('profile'):Promise.resolve(null)]);
  setOffers(items.listings);setRemovedOffers(items.removedListings||[]);if(profile){setContact({whatsapp:profile.profile.whatsapp||'',profileContact:!!profile.profile.profileContact,contactVerified:!!profile.profile.contactVerified,contactCode:profile.profile.contactCode||''});setProfileName(profile.profile.name);setBio(profile.profile.bio||'');setProfileSlug(profile.profile.slug||'');setSellerType(profile.profile.sellerType==='business'?'business':'person');setBusinessName(profile.profile.businessName||'');setFullName(profile.profile.fullName||'');setProfileNeighborhood(profile.profile.neighborhood||'');setReferencePoint(profile.profile.referencePoint||'');setAvatarUrl(profile.profile.avatarUrl||'');setSocialUrl(profile.profile.socialUrl||'');setDeclaration(!!profile.profile.declarationAcceptedAt);setProfileComplete(!!profile.profile.profileComplete)}
  return items.listings as Offer[];
 };
 useEffect(()=>{let active=true;accountApi('session').then(value=>{if(active)setAccount(value.account)}).catch(reason=>{if(active)setError(reason.message)}).finally(()=>{if(active)setLoading(false)});return ()=>{active=false}},[]);
 useEffect(()=>{if(account&&admin){setReadyAccount(account.id);return}if(account){let active=true;setReadyAccount(null);void refresh(true).catch(reason=>{if(active)setError(reason.message)}).finally(()=>{if(active)setReadyAccount(account.id)});return ()=>{active=false}}},[account,admin]);
 useEffect(()=>{
  if(loading||admin)return;
  if(!account&&(view==='publicar'||view==='area')){
   try{sessionStorage.setItem('vendeplus:after-login',view==='area'?ROUTES.account:draftId?publishDraftHref(draftId):editId?publishEditHref(editId):ROUTES.publish)}catch{}
   location.hash=ROUTES.login;
  }else if(account&&view==='entrar'){
   let target='#area';try{const saved=sessionStorage.getItem('vendeplus:after-login');if(saved&&/^(?:#area|#publicar(?:\?(?:rascunho|anuncio)=[a-zA-Z0-9-]+)?)$/.test(saved))target=saved;sessionStorage.removeItem('vendeplus:after-login')}catch{}
   location.hash=target;
  }
 },[loading,account,admin,view,draftId,editId]);
 useEffect(()=>{
  if(view!=='publicar'||!account||readyAccount!==account.id)return;
  if(draftId&&!draft){setError('Este rascunho não está salvo neste navegador.');setShowForm(false);return}
  if(editId&&initializedEdit.current!==editId){const own=offers.find(offer=>offer.id===editId);if(!own){setError('Anúncio não encontrado na sua conta.');setShowForm(false);return}initializedEdit.current=editId;setEditing(own);setCategory(own.category);setShowForm(true)}
 },[view,account,readyAccount,editId,draftId,draft,offers]);
 const execute=async(fn:()=>Promise<void>)=>{setBusy(true);setError('');setNotice('');setLastPublished(null);setPendingNotice(false);try{await fn()}catch(reason){setError(reason instanceof Error?reason.message:'Não foi possível concluir a solicitação.')}finally{setBusy(false)}};
 const authenticate=(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault();
  const form=event.currentTarget,data=Object.fromEntries(new FormData(form));
  const whatsapp=normalizeWhatsapp(data.whatsapp);
  if(register&&!whatsapp){setError('Informe um WhatsApp brasileiro com DDD.');return}
  void execute(async()=>{const value=await accountApi(register?'register':'login','POST',{...data,...(register?{whatsapp}:{}),acceptContact:data.acceptContact==='on'});form.reset();setReadyAccount(null);setAccount(value.account);setRegister(false);setNotice(register?(value.emailVerification?.sent?'Conta criada. Enviamos o link de confirmação para o seu e-mail. Pode levar até 2 minutos para chegar — confira também a caixa de spam.':'Conta criada. A confirmação de e-mail ficou pendente; você pode reenviar em Minha área.'):'Você entrou na sua conta.')});
 };
 const submit=(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault();
  const form=event.currentTarget,data=Object.fromEntries(new FormData(form));
  const photo=selectedPhoto;
  if(photo&&photoAvailable===undefined){setError('Aguarde um instante enquanto verificamos o envio da foto.');return}
  const videoUrl=String(data.videoUrl||'').trim();
  if(videoUrl&&!videoIdFromUrl(videoUrl)){setError('Insira um link válido do YouTube (vídeo ou Shorts).');return}
  const price=parseBRL(data.price,category==='Serviços');if(!price.ok){setError(price.error);return}
  void execute(async()=>{
   const payload={...data,fulfillment:String(data.fulfillment||'').trim()||(category==='Serviços'?'Atendimento a combinar pelo WhatsApp.':'Retirada ou entrega a combinar pelo WhatsApp.'),priceCents:price.cents,...(editing?{action:'edit'}:{requestId})};
   const result=await accountApi(editing?'listings/'+editing.id:'listings',editing?'PATCH':'POST',payload);
   const id=editing?.id||Number(result.id);
   let draftNotice='';
   if(!editing&&draft){
    try{const saved=readDrafts(localStorage);if(saved.some(item=>item.id===draft.id))writeDrafts(localStorage,saved.filter(item=>item.id!==draft.id))}
    catch{draftNotice=' Não foi possível remover o rascunho deste navegador. Exclua-o em Minha área para evitar publicar novamente.'}
   }
   let photoNotice=photo&&photoAvailable===false?' O envio da foto escolhida está indisponível. Confira a imagem atual em Minha área.':'';
   setPhotoRetry(null);
   if(photo&&photo.size&&photoAvailable){
    const attempt={id,file:photo,operation:crypto.randomUUID(),base:editing?.photoVersion||'original'};
    try{
     photoNotice=await uploadPhoto(attempt);
    }catch(reason){setPhotoRetry(attempt);photoNotice=' Oferta salva. '+(reason instanceof Error?reason.message:'Confira a foto em Minha área.')}
   }
   setRequestId(createDraftId());setShowForm(false);setEditing(null);setSelectedPhoto(null);
   // A foto pode ser a última regra da aprovação automática: o aviso usa
   // o status final da lista atualizada, não o da criação do anúncio.
   let finalStatus=result.status,refreshFailed=false;
   try{const items=await refresh();const current=items.find(offer=>offer.id===id);if(current)finalStatus=current.status}catch{refreshFailed=true}
   setLastPublished(finalStatus==='published'?id:null);setPendingNotice(finalStatus==='pending');
   setNotice(listingNotice(finalStatus)+photoNotice+draftNotice+(refreshFailed?' Não foi possível atualizar sua lista. Consulte Minha área novamente.':''));
  });
 };
 const startAnother=()=>{
  if(editId||draftId){location.hash=ROUTES.publish;return}
  setRequestId(createDraftId());setCategory('');setSelectedPhoto(null);setPhotoRetry(null);setLastPublished(null);setPendingNotice(false);setNotice('');setError('');setShowForm(true);
 };
 const edit=(offer:Offer)=>{location.hash=publishEditHref(offer.id)};
 const update=(offer:Offer,status:string)=>void execute(async()=>{const result=await accountApi('listings/'+offer.id,'PATCH',{status});setPendingNotice(result.status==='pending');await refresh();setNotice(result.warning||(result.status==='pending'?'O anúncio ficou em verificação antes de voltar à vitrine. Confirme o e-mail, complete seu perfil e confira foto, preço e descrição: dentro das regras ele volta sozinho; fora delas, passa pela análise da equipe.':status==='removed'?'Anúncio removido.':'Anúncio atualizado.'))});
 const removeOffer=(offer:Offer)=>void confirm({title:'Remover anúncio?',message:'Remover “'+offer.title+'”?\n\nO anúncio sai da vitrine na hora; a foto fica guardada e dá pra restaurar.',confirmLabel:'Remover',destructive:true}).then(confirmed=>{if(confirmed)update(offer,'removed')});
 const deleteAccount=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();const data=new FormData(event.currentTarget);void confirm({title:'Excluir sua conta?',message:'Excluir sua conta de verdade? Seus anúncios, perfil e fotos serão apagados e não dá para desfazer.',confirmLabel:'Excluir conta',destructive:true}).then(confirmed=>{if(confirmed)void execute(async()=>{const result=await accountApi('delete-account','POST',{password:String(data.get('password')||'')});setAccount(null);setReadyAccount(null);setRegister(false);setOffers([]);setNotice('Sua conta e seus dados foram excluídos.'+(result.warning?' '+result.warning:''))})})};
 const restore=(offer:Offer)=>void execute(async()=>{const result=await accountApi('listings/'+offer.id+'/restore','POST',{});setPendingNotice(result.status==='pending');if(result.status==='published')setLastPublished(offer.id);await refresh();setNotice(result.warning||(result.status==='pending'?'O anúncio voltou para verificação e ainda não foi publicado.':'Anúncio restaurado e publicado na vitrine.'))});
 const saveProfile=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();setProfileFeedback(null);void execute(async()=>{try{const result=await accountApi('profile','PATCH',{name:profileName,bio,slug:profileSlug,sellerType,businessName,fullName,neighborhood:profileNeighborhood,referencePoint,avatarUrl,socialUrl,declaration});await refresh(true);setProfileFeedback({kind:'success',message:result.profileComplete?'Perfil completo ✓. Anúncios dentro das regras publicam sozinhos.':'Perfil salvo, mas ainda incompleto: preencha foto, nome completo, bairro, referência, Instagram/Facebook e o aceite para publicar sozinho.'})}catch(reason){const message=reason instanceof Error?reason.message:'Não foi possível salvar o perfil.';setProfileFeedback({kind:'error',message});throw reason}})};
 const counts={published:offers.filter(item=>item.status==='published').length,paused:offers.filter(item=>item.status==='paused').length,sold:offers.filter(item=>item.status==='sold').length,pending:offers.filter(item=>item.status==='pending').length};
 const visibleOffers=offers.filter(item=>(offerFilter==='all'||item.status===offerFilter)&&item.title.toLocaleLowerCase('pt-BR').includes(offerQuery.trim().toLocaleLowerCase('pt-BR')));
 const filters=[{id:'all',label:'Todos'},{id:'published',label:'Publicados'},{id:'paused',label:'Pausados'},{id:'sold',label:'Vendidos'},{id:'pending',label:'Em análise'},{id:'rejected',label:'Não aprovados'}];
 if(loading||!account&&!admin&&(view==='publicar'||view==='area')||account&&(!admin||account.role==='admin')&&readyAccount!==account.id)return <div className="catalog-loading" role="status">Carregando sua conta…</div>;
 return <section className="account-area">
  <div className="page-heading"><span className="eyebrow">Marketplace VENDE+ ITA · Itacoatiara</span><h1>{admin?'Administração do site.':view==='publicar'?(editId?'Editar anúncio.':'Publicar anúncio.'):view==='area'?'Minha área.':register?'Crie sua conta.':'Entre na sua conta.'}</h1><p>{account?'Olá, '+account.name+'.':register?'Use nome, e-mail, bairro e WhatsApp para criar sua conta. Depois, adicione o produto e publique.':'Entre para publicar e gerenciar seus anúncios. Quem compra não precisa de conta.'}</p></div>
  {error&&<p role="alert" className="form-error">{error}</p>}{notice&&<div role="status" className="account-notice"><p>{notice}</p>{lastPublished&&<a className="text-link" href={listingHref(lastPublished)}>Ver meu anúncio na vitrine →</a>}{pendingNotice&&!profileComplete&&<a className="button primary" href={ROUTES.account}>Completar meu perfil em Minha área →</a>}</div>}
  {photoRetry&&<div className="panel"><p>A foto escolhida continua disponível enquanto esta página estiver aberta.</p><Button disabled={busy} onClick={()=>void execute(async()=>{const warning=await uploadPhoto(photoRetry);setPhotoRetry(null);setNotice('Foto salva no anúncio.'+warning);await refresh()})}>Tentar enviar a foto novamente</Button></div>}
  {view==='publicar'&&<a className="back" href={ROUTES.account}>← Voltar à Minha área</a>}
  {view==='publicar'&&!showForm&&notice&&<Button disabled={busy} onClick={startAnother}>Publicar outro anúncio</Button>}
  {!account?<form className="draft-form panel account-form" onSubmit={authenticate}>
    <div className="auth-switch" aria-label="Escolha como acessar"><Button variant={register?'outline':'primary'} aria-pressed={!register} disabled={busy} onClick={()=>{setRegister(false);setError('')}}>Entrar</Button><Button variant={register?'primary':'outline'} aria-pressed={register} disabled={busy} onClick={()=>{setRegister(true);setError('')}}>Criar conta</Button></div>
    {register&&<p className="auth-purpose">Cadastro é só para quem vende: publicar, editar, pausar ou marcar como vendido. Quem compra não precisa de conta.</p>}
    {register&&<Field label="Seu nome *"><input name="name" required minLength={2} maxLength={80} autoComplete="name"/></Field>}
    <Field label="E-mail *"><input name="email" type="email" required maxLength={254} autoComplete="email"/></Field>
    <label>Senha *<input name="password" type="password" required minLength={8} maxLength={128} autoComplete={register?'new-password':'current-password'} aria-label="Senha" aria-describedby="password-help"/><span id="password-help" className="field-help">Use de 8 a 128 caracteres.</span></label>
    {register&&<><label>Bairro *<input name="neighborhood" type="text" required minLength={1} maxLength={80} placeholder="Ex.: Centro" autoComplete="address-level2"/></label><label>WhatsApp *<input name="whatsapp" type="tel" required maxLength={32} placeholder="(92) 99999-9999" autoComplete="tel"/></label><label className="consent"><input type="checkbox" name="acceptContact" required/>Autorizo que interessados nos meus anúncios publicados abram uma conversa com meu WhatsApp após a confirmação do número.</label></>}
    {register&&<p className="auth-purpose">Campos com * são obrigatórios. Ao criar a conta, você concorda com os <a href={ROUTES.terms}>Termos e privacidade</a>.</p>}
    {!register&&<a className="text-link" href={SUPPORT_WHATSAPP_URL} target="_blank" rel="noopener noreferrer">Precisa de ajuda para entrar? Fale no WhatsApp</a>}
    <Button disabled={busy} type="submit">{busy?'Aguarde…':register?'Criar minha conta':'Entrar na minha conta'}</Button>

   </form>:<>
   {Number(account.emailVerified??1)!==1&&<div className="account-notice" role="status"><p>Confirme seu e-mail para concluir a verificação da conta. Sem isso, seus anúncios não entram na vitrine. Enviamos o link de confirmação para o seu e-mail. Pode levar até 2 minutos para chegar — confira também a caixa de spam.</p><Button variant="outline" disabled={busy} onClick={()=>void execute(async()=>{const result=await accountApi('resend-email-verification','POST',{});setNotice(result.message||'E-mail de confirmação enviado.')})}>Reenviar e-mail de confirmação</Button></div>}
   <div className="account-toolbar"><span>{account.email} · {account.neighborhood}</span><button className="button outline" disabled={busy} onClick={()=>void execute(async()=>{await accountApi('logout','POST',{});setAccount(null);setReadyAccount(null);setRegister(false);setOffers([]);setNotice('Você saiu da conta.')})}>Sair</button></div>
   {!admin&&<div className="account-notice" role="status">{profileComplete?<p>✓ Perfil completo{contact.contactVerified?' · ✓ WhatsApp confirmado':''}. Anúncios dentro das regras entram na vitrine sozinhos.</p>:<p>Complete seu perfil (foto, nome completo, bairro, referência, Instagram/Facebook e aceite) para seus anúncios entrarem na vitrine sozinhos. Confirmar o WhatsApp é opcional e vira um selo de confiança.</p>}</div>}
   {!admin&&view==='area'&&<section className="panel" id="meu-whatsapp"><h2>Meu WhatsApp</h2>
    {!contact.contactVerified&&<><h3>1. Confirmar meu número</h3>{contact.contactCode?<><p>Envie o código <strong>{contact.contactCode}</strong> usando o número cadastrado, para a equipe confirmar que ele é seu.</p><p><a className="button primary" target="_blank" rel="noopener noreferrer" href={'https://wa.me/'+SUPPORT_WHATSAPP_NUMBER+'?text='+encodeURIComponent('Olá! Quero confirmar meu WhatsApp no VENDE+. Meu código é '+contact.contactCode+'.')}>Confirmar com a equipe no WhatsApp</a></p></>:<p>Seu código de confirmação aparece aqui depois que a conta é criada. Se ele não aparecer, fale com a equipe.</p>}<p>Salvar o formulário abaixo <strong>não</strong> confirma o número — a confirmação é só pelo código enviado à equipe.</p></>}
    {contact.contactVerified&&<p>✓ Número confirmado. Interessados podem falar com você pelos seus anúncios publicados.</p>}
    <h3>{contact.contactVerified?'Trocar número ou preferências':'2. Trocar número ou preferências'}</h3>
    <p>Use o formulário abaixo só para trocar o número ou a preferência de contato. Trocar o número aqui não confirma o novo número: depois de salvar, envie o novo código à equipe.</p>
    <form className="draft-form" key={contact.whatsapp+contact.profileContact} onSubmit={event=>{
     event.preventDefault();const data=new FormData(event.currentTarget);void execute(async()=>{await accountApi('contact','PATCH',{whatsapp:data.get('whatsapp'),previousWhatsapp:contact.whatsapp,profileContact:data.has('profileContact'),password:String(data.get('password')||'')});await refresh(true);setNotice('Número e preferências salvos. Se você trocou o número, ele ainda precisa ser confirmado com o código enviado à equipe.')})
    }}><label>WhatsApp com DDD<input type="tel" name="whatsapp" defaultValue={contact.whatsapp} required maxLength={32} autoComplete="tel"/></label>
     <label>Sua senha atual (para trocar o número)<input type="password" name="password" required minLength={8} maxLength={128} autoComplete="current-password"/></label>
     <label className="consent"><input type="checkbox" name="profileContact" defaultChecked={contact.profileContact}/>Permitir contato também pela minha vitrine, mesmo sem anúncios ativos.</label>
     <button className="button outline" disabled={busy}>Salvar número e preferências</button></form></section>}
   {view!=='publicar'&&!admin&&<form className="panel password-form" onSubmit={event=>{event.preventDefault();const form=event.currentTarget,data=new FormData(form);void execute(async()=>{await accountApi('password','POST',{oldPassword:String(data.get('oldPassword')||''),newPassword:String(data.get('newPassword')||'')});form.reset();setNotice('Senha alterada e outras sessões encerradas.')})}}>
     <details><summary>Segurança da conta — alterar minha senha</summary><div className="password-fields"><label>Senha atual<input type="password" name="oldPassword" required minLength={8} maxLength={128} autoComplete="current-password"/></label><label>Nova senha<input type="password" name="newPassword" required minLength={8} maxLength={128} autoComplete="new-password"/></label><button className="button outline" disabled={busy}>Alterar senha</button></div></details>
   </form>}
   {view!=='publicar'&&!admin&&<form className="panel password-form" onSubmit={deleteAccount}>
     <details><summary>Privacidade — excluir minha conta e meus dados</summary><div className="password-fields"><p>Seus dados, suas regras: a exclusão apaga sua conta, sessões, perfil, anúncios e fotos. Não é desativação e não dá para desfazer. Confirme com sua senha.</p><label>Senha atual<input type="password" name="password" required minLength={8} maxLength={128} autoComplete="current-password"/></label><button className="button outline" disabled={busy}>Excluir minha conta</button></div></details>
   </form>}
   {admin&&account.role!=='admin'?<p className="local-note">Acesso restrito à administração.</p>:admin?<AdminPanel account={account} busy={busy} execute={execute} notify={setNotice} reportError={setError}/>:
   <>
    {view==='area'&&<div className="account-toolbar"><a className="button primary" href={ROUTES.publish}>Publicar novo anúncio</a><a className="button outline" href={sellerHref(account.id)}>Meu perfil público</a>{account.role==='admin'&&<a className="button outline" href={ROUTES.admin}>Administração</a>}</div>}

    {view==='publicar'&&showForm&&(!editId||editing)&&<form className="draft-form panel seller-listing-form" onSubmit={submit} key={editing?.id||requestId}>
     <h2>{editing?'Editar anúncio':'Seu anúncio começa aqui'}</h2>
     <p className="seller-form-intro">Preencha apenas o necessário. Você pode editar as informações depois.</p>
     <PhotoPicker currentImage={editing?.image} onFile={setSelectedPhoto} initialPhoto={selectedPhoto} storageAvailable={photoAvailable}/>
     <Field label="Nome do produto ou serviço *"><input name="title" placeholder="Ex.: Mesa de madeira com 4 cadeiras" required minLength={5} maxLength={90} defaultValue={editing?.title||draft?.title}/></Field>
     <div className="form-row">
      <Field label={category==='Serviços'?'Preço (R$) (opcional)':'Preço (R$) *'} hint={category==='Serviços'?'Deixe em branco para combinar um orçamento.':'Informe o valor total do produto.'}><input name="price" placeholder="Ex.: 25,00" inputMode="decimal" required={category!=='Serviços'} maxLength={20} defaultValue={(editing?.priceCents??draft?.priceCents)!=null?((Number(editing?.priceCents??draft?.priceCents)/100).toFixed(2).replace('.',',')):''}/></Field>
      <Field label="Bairro *"><input name="neighborhood" type="text" required minLength={1} maxLength={80} placeholder="Ex.: Centro" defaultValue={editing?.neighborhood||account.neighborhood}/></Field>
     </div>
     <div className="form-row">
      <Field label="Categoria"><select name="category" required value={category} onChange={e=>setCategory(e.target.value)}><option value="" disabled>Selecione uma categoria</option>{categories.map(c=><option key={c.name} value={c.name}>{c.name}</option>)}</select></Field>
      <Field label="Condição *"><select name="condition" aria-label="Condição" required defaultValue={editing?.condition||draft?.condition||''}><option value="" disabled>Selecione o estado</option><option>Novo</option><option>Usado</option><option>Não aplicável</option></select></Field>
     </div>
     <Field label="Vídeo do produto (opcional)" hint="Cole um link público ou não listado do YouTube ou YouTube Shorts. Não é necessário pagar por armazenamento. Anúncios com vídeo novo passam por revisão."><input name="videoUrl" type="url" maxLength={300} placeholder="https://www.youtube.com/shorts/..." inputMode="url" defaultValue={editing?.videoId?videoWatchUrl(editing.videoId)||'':''}/></Field>
     <Field label="Descrição *" hint="Conte o estado, os detalhes e o que está incluído."><textarea name="description" placeholder="Ex.: Mesa usada, bem conservada, com quatro cadeiras." required minLength={10} maxLength={2000} defaultValue={editing?.description||draft?.description}/></Field>
     <Field label={category==='Serviços'?'Atendimento (opcional)':'Entrega ou retirada (opcional)'} hint="Se deixar em branco, vocês combinam pelo WhatsApp."><input name="fulfillment" placeholder={category==='Serviços'?'Ex.: Atendimento remoto ou no local':'Ex.: Retirada no Poranga II'} maxLength={180} defaultValue={editing?.fulfillment||draft?.fulfillment}/></Field>
     <div className="contact-summary"><strong>WhatsApp para receber interessados</strong><span>{contact.whatsapp||account.whatsapp||'O número cadastrado na sua conta'}</span><small>Interessados chamam nesse número pelos anúncios publicados.</small></div>
     <p className="seller-form-disclaimer">Anúncios sinalizados podem precisar de análise. O VENDE+ não recebe pagamentos.</p>
     <div className="publish-actions"><Button type="submit" full disabled={busy}>{busy?'Salvando…':editing?'Salvar alterações':'Publicar anúncio'}</Button></div>
     {editing&&<button type="button" className="button outline" disabled={busy} onClick={()=>{location.hash=ROUTES.account}}>Cancelar edição</button>}
    </form>}
    {view==='area'&&<>
    <section className="seller-dashboard" aria-labelledby="seller-dashboard-title">
      <div className="seller-dashboard-heading"><div><span className="eyebrow">ÁREA DO VENDEDOR</span><h2 id="seller-dashboard-title">Visão geral dos seus anúncios</h2><p>Organize suas ofertas e acompanhe o que está publicado.</p></div><a className="button primary" href={ROUTES.publish}>+ Novo anúncio</a></div>
      <div className="seller-metric-grid" aria-label="Resumo das ofertas">
        <div className="seller-metric"><strong>{counts.published}</strong><span>Publicados</span></div>
        <div className="seller-metric"><strong>{counts.paused}</strong><span>Pausados</span></div>
        <div className="seller-metric"><strong>{counts.sold}</strong><span>Marcados vendidos</span></div>
        <div className="seller-metric"><strong>{counts.pending}</strong><span>Em análise</span></div>
      </div>
      <p className="seller-metric-note">Estes números vêm dos seus anúncios; ainda não medem visualizações, conversas iniciadas ou vendas confirmadas.</p>
      <div className="seller-dashboard-controls">
        <label className="seller-search">Buscar meus anúncios<input type="search" placeholder="Nome do produto ou serviço" value={offerQuery} onChange={event=>setOfferQuery(event.target.value)} maxLength={90}/></label>
        <div className="seller-filter-group" role="group" aria-label="Filtrar anúncios por situação">{filters.map(item=><button type="button" key={item.id} className="seller-filter" aria-pressed={offerFilter===item.id} onClick={()=>setOfferFilter(item.id)}>{item.label}</button>)}</div>
      </div>
      <div className="seller-list-title"><h2>Meus anúncios</h2><span role="status">{visibleOffers.length} {visibleOffers.length===1?'resultado':'resultados'}</span></div>
      {visibleOffers.length?<div className="draft-stack">{visibleOffers.map(offer=><article className="panel account-offer" key={offer.id}>
        <div className="seller-offer-top"><span className="draft-status">{statuses[offer.status]||offer.status}</span><span className="seller-offer-price">{formatBRL(offer.priceCents)}</span></div>
        <h3>{offer.title}</h3>{offer.image?<img className="ai-photo-preview" loading="lazy" src={offer.image} alt={'Foto salva de '+offer.title}/>:<p>Sem foto salva.</p>}<p className="seller-offer-description">{offer.description}</p>
        <div className="seller-offer-meta"><span>{offer.neighborhood||account.neighborhood}</span><span>{offer.category}</span></div>
        <div className="seller-offer-actions">
           {offer.status!=='rejected'&&<a className="text-link" href={publishEditHref(offer.id)}>{offer.image?'Trocar foto':'Adicionar foto'}</a>}
          <button className="button outline" onClick={()=>edit(offer)} disabled={busy}>Editar</button>
          {offer.status==='published'&&<a className="button outline" href={listingHref(offer.id)}>Ver na vitrine</a>}
          {offer.status==='published'&&<button className="button outline" disabled={busy} onClick={()=>update(offer,'paused')}>Pausar</button>}
          {offer.status==='paused'&&<button className="button primary" disabled={busy} onClick={()=>update(offer,'published')}>Reativar</button>}
          {['published','paused'].includes(offer.status)&&<button className="button outline" disabled={busy} onClick={()=>update(offer,'sold')}>Marcar vendido</button>}
          <button className="button outline" disabled={busy} onClick={()=>removeOffer(offer)}>Remover</button>
        </div>
      </article>)}</div>:<div className="panel seller-empty">{offers.length?<><p>Nenhum anúncio corresponde à sua busca ou filtro.</p><button type="button" className="button outline" onClick={()=>{setOfferFilter('all');setOfferQuery('')}}>Limpar filtros</button></>:<>{account.status==='approved'&&profileComplete&&Number(account.emailVerified??1)===1?<p>Você ainda não publicou nenhum anúncio. Seu primeiro anúncio leva poucos minutos e já fica visível para a cidade.</p>:<p>Você ainda não publicou nenhum anúncio. Seu primeiro anúncio leva poucos minutos. Depois de salvar, confirme seu e-mail, complete seu perfil e adicione uma foto: anúncio dentro das regras entra na vitrine sozinho, sem esperar análise.</p>}<a className="button primary" href={ROUTES.publish}>Publicar meu primeiro anúncio</a></>}</div>}
    </section>
    {view==='area'&&!admin&&<section className="panel seller-removed-list"><div className="seller-list-title"><h2>Anúncios removidos</h2><span>{removedOffers.length}</span></div>{removedOffers.length?<div className="draft-stack">{removedOffers.map(offer=><article className="account-offer" key={offer.id}><div className="seller-offer-top"><span className="draft-status">Removido</span><span className="seller-offer-price">{formatBRL(offer.priceCents)}</span></div><h3>{offer.title}</h3><p className="seller-offer-description">{offer.description}</p><button className="button primary" disabled={busy} onClick={()=>restore(offer)}>Restaurar</button></article>)}</div>:<p>Seus anúncios removidos aparecerão aqui e poderão ser restaurados.</p>}</section>}
    <DraftList/>
    <details className="panel profile-settings"><summary>Meu perfil{profileComplete?' ✓ completo':' — complete para publicar sozinho'}</summary><form className="draft-form profile-form" onSubmit={saveProfile}><h2>Editar meu perfil público</h2><label>Nome público<input value={profileName} onChange={e=>setProfileName(e.target.value)} minLength={2} maxLength={80} required/></label><label>@nome da vitrine<input value={profileSlug} onChange={e=>setProfileSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,''))} minLength={3} maxLength={40} placeholder="ex.: joao-eletronicos"/><span className="field-help">Único no VENDE+. Use letras, números e hífen.</span></label><label>Tipo de vendedor<select value={sellerType} onChange={e=>setSellerType(e.target.value as 'person'|'business')}><option value="person">Pessoa</option><option value="business">Loja / negócio</option></select></label>{sellerType==='business'&&<label>Nome da loja ou negócio<input value={businessName} onChange={e=>setBusinessName(e.target.value)} maxLength={80} required/></label>}<label>Nome completo (interno, não aparece na vitrine) *<input value={fullName} onChange={e=>setFullName(e.target.value)} maxLength={120} autoComplete="name" placeholder="Ex.: Maria Silva Souza"/></label><label>Bairro *<input value={profileNeighborhood} onChange={e=>setProfileNeighborhood(e.target.value)} maxLength={80} placeholder="Ex.: Centro"/></label><label>Ponto de referência (interno) *<input value={referencePoint} onChange={e=>setReferencePoint(e.target.value)} maxLength={160} placeholder="Ex.: Perto da praça, rua do mercado"/></label><label>Foto sua ou da loja (link HTTPS da imagem) *<input value={avatarUrl} onChange={e=>setAvatarUrl(e.target.value)} maxLength={500} inputMode="url" placeholder="https://…"/></label><label>Instagram ou Facebook *<input value={socialUrl} onChange={e=>setSocialUrl(e.target.value)} maxLength={500} inputMode="url" placeholder="https://instagram.com/seu-perfil"/></label><label>Sobre você ou seu negócio<textarea value={bio} onChange={e=>setBio(e.target.value)} maxLength={600}/></label><label className="consent"><input type="checkbox" checked={declaration} onChange={e=>setDeclaration(e.target.checked)}/>Declaro que o WhatsApp cadastrado é meu e respondo pelos meus anúncios. *</label><span className="field-help">* Campos do perfil completo: com eles, anúncio dentro das regras publica sozinho, sem esperar a equipe. Nome completo e referência ficam internos.</span>{profileFeedback&&<p role={profileFeedback.kind==='error'?'alert':'status'} className={profileFeedback.kind==='error'?'form-error':'account-notice'}>{profileFeedback.message}</p>}<Button type="submit" disabled={busy}>{busy?'Salvando…':'Salvar perfil'}</Button></form></details></>}
   </>}
  </>}
  {dialog}
 </section>;
}

