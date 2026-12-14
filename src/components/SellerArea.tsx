import {uploadPhoto,type PhotoAttempt} from '../lib/seller-photo';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {PhotoPicker} from './PhotoAssistant';
import {videoIdFromUrl,videoWatchUrl} from '../lib/video.mjs';
import {Button,Field} from './UI';
import {DraftList} from './DraftList';
import {categories,type Draft} from '../data/marketplace';
import {formatBRL,parseBRL} from '../lib/pricing.mjs';
import {normalizeWhatsapp} from '../lib/phone.mjs';
import {createDraftId,readDrafts,writeDrafts} from '../lib/drafts.mjs';
import {listingNotice} from '../lib/listing-notice.mjs';
import {ROUTES,listingHref,sellerHref,publishDraftHref,publishEditHref} from '../lib/routes.mjs';
import {SUPPORT_WHATSAPP_URL,SUPPORT_WHATSAPP_NUMBER} from '../lib/support.mjs';
import {sellerAdminState,sortSellersForAdmin,adminQueueCounts,sellerWhatsappLink} from '../lib/admin-queue.mjs';

type Account={id:string;name:string;email:string;neighborhood:string;role:'seller'|'admin';status:string;whatsapp?:string};
type Offer={id:number;title:string;description:string;priceCents:number|null;status:string;fulfillment:string;category:string;condition:string;neighborhood?:string;seller?:string;whatsapp?:string;sellerStatus?:string;image?:string;photoVersion?:string;contactVerified?:number;videoId?:string|null};
type Report={id:number;kind:'seller'|'listing';listingId:number|null;reason:string;details:string;title:string;listingStatus:string;createdAt:number;sellerId?:string;decision?:string;resolvedAt?:number;resolvedBy?:string};
type Stats={sellers:number;published:number;reports:number;listings:number};
type AdminSeller={id:string;name:string;email:string;neighborhood:string;role:string;status:string;whatsapp:string;contactVerified:number};
type AdminListing={id:number;title:string;status:string;seller:string};
const statuses:Record<string,string>={pending:'Em verificação',published:'Publicado',paused:'Pausado',sold:'Vendido',rejected:'Não aprovado',removed:'Removido'};
async function api(path:string,method='GET',data?:unknown){
 const response=await fetch('/api/account/'+path,{method,credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json',...(data===undefined?{}:{'Content-Type':'application/json'})},body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(20000)});
 let value;try{value=await response.json()}catch{throw new Error('Não foi possível acessar o servidor.')}
 if(!response.ok)throw new Error(typeof value.error==='string'?value.error:'Não foi possível concluir a solicitação.');
 return value;
}
export function SellerArea({draft:providedDraft,admin=false,initialPhoto=null,startNew=false,view='area',draftId,editId}:{draft?:Draft;admin?:boolean;initialPhoto?:File|null;startNew?:boolean;view?:'entrar'|'area'|'publicar';draftId?:string;editId?:number}){
 const [draft]=useState<Draft|undefined>(()=>{if(providedDraft)return providedDraft;try{return readDrafts(localStorage).find(item=>item.id===draftId)}catch{return undefined}});

 const [selectedPhoto,setSelectedPhoto]=useState<File|null>(initialPhoto);
 const [photoAvailable,setPhotoAvailable]=useState<boolean>();
 useEffect(()=>{let active=true;fetch('/api/media-upload',{cache:'no-store',signal:AbortSignal.timeout(8000)}).then(async response=>{const value=await response.json();if(active)setPhotoAvailable(response.ok&&value.available===true)}).catch(()=>{if(active)setPhotoAvailable(false)});return ()=>{active=false}},[]);
 const [account,setAccount]=useState<Account|null>(null),[loading,setLoading]=useState(true),[register,setRegister]=useState(location.hash===ROUTES.register);
 const [offers,setOffers]=useState<Offer[]>([]),[reports,setReports]=useState<Report[]>([]),[stats,setStats]=useState<Stats|null>(null);
 const [sellers,setSellers]=useState<AdminSeller[]>([]),[allListings,setAllListings]=useState<AdminListing[]>([]);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [category,setCategory]=useState<string>(draft?.category||'Alimentação'),[requestId,setRequestId]=useState(createDraftId),[showForm,setShowForm]=useState(view==='publicar'||!!draft||startNew),[editing,setEditing]=useState<Offer|null>(null);
 const [profileName,setProfileName]=useState(''),[bio,setBio]=useState(''),[profileSlug,setProfileSlug]=useState(''),[sellerType,setSellerType]=useState<'person'|'business'>('person'),[businessName,setBusinessName]=useState(''),[profileFeedback,setProfileFeedback]=useState<{kind:'success'|'error';message:string}|null>(null);
 const [contact,setContact]=useState({whatsapp:'',profileContact:false,contactVerified:false,contactCode:''});
 const [history,setHistory]=useState<Report[]|null>(null);
 const [adminPassword,setAdminPassword]=useState(''),[showAdminPassword,setShowAdminPassword]=useState(false),[sellerFilter,setSellerFilter]=useState('acao'),[sellerQuery,setSellerQuery]=useState('');
 const adminPasswordRef=useRef<HTMLInputElement>(null);
 const askAdminPassword=(action:string)=>{setError('Digite sua senha de administrador para '+action+'. O campo está logo abaixo dos números do painel.');adminPasswordRef.current?.scrollIntoView({behavior:'smooth',block:'center'});window.setTimeout(()=>adminPasswordRef.current?.focus(),350)};
 const [lastPublished,setLastPublished]=useState<number|null>(null);
 const [offerFilter,setOfferFilter]=useState('all'),[offerQuery,setOfferQuery]=useState('');
 const [photoRetry,setPhotoRetry]=useState<PhotoAttempt|null>(null);
 const initializedEdit=useRef<number|undefined>(undefined);
 const [readyAccount,setReadyAccount]=useState<string|null>(null);
 const refresh=async(loadProfile=false)=>{
  if(admin){
   const [pending,queue,overview,people,listingRows]=await Promise.all([api('moderation'),api('admin/reports'),api('admin/stats'),api('admin/sellers'),api('admin/listings')]);
   setOffers(pending.listings);setReports(queue.reports);setStats(overview);setSellers(people.sellers);setAllListings(listingRows.listings);
  }else{
   const [items,profile]=await Promise.all([api('listings'),loadProfile?api('profile'):Promise.resolve(null)]);
   setOffers(items.listings);if(profile){setContact({whatsapp:profile.profile.whatsapp||'',profileContact:!!profile.profile.profileContact,contactVerified:!!profile.profile.contactVerified,contactCode:profile.profile.contactCode||''});setProfileName(profile.profile.name);setBio(profile.profile.bio||'');setProfileSlug(profile.profile.slug||'');setSellerType(profile.profile.sellerType==='business'?'business':'person');setBusinessName(profile.profile.businessName||'')}
  }
 };
 useEffect(()=>{let active=true;api('session').then(value=>{if(active)setAccount(value.account)}).catch(reason=>{if(active)setError(reason.message)}).finally(()=>{if(active)setLoading(false)});return ()=>{active=false}},[]);
 useEffect(()=>{if(account&&(!admin||account.role==='admin')){let active=true;setReadyAccount(null);void refresh(true).catch(reason=>{if(active)setError(reason.message)}).finally(()=>{if(active)setReadyAccount(account.id)});return ()=>{active=false}}},[account,admin]);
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
 const execute=async(fn:()=>Promise<void>)=>{setBusy(true);setError('');setNotice('');setLastPublished(null);try{await fn()}catch(reason){setError(reason instanceof Error?reason.message:'Não foi possível concluir a solicitação.')}finally{setBusy(false)}};
 const authenticate=(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault();
  const form=event.currentTarget,data=Object.fromEntries(new FormData(form));
  const whatsapp=normalizeWhatsapp(data.whatsapp);
  if(register&&!whatsapp){setError('Informe um WhatsApp brasileiro com DDD.');return}
  void execute(async()=>{const value=await api(register?'register':'login','POST',{...data,...(register?{whatsapp}:{}),acceptContact:data.acceptContact==='on'});form.reset();setReadyAccount(null);setAccount(value.account);setRegister(false);setNotice(register?'Conta criada. Você já pode anunciar. Seu contato ainda não foi verificado.':'Você entrou na sua conta.')});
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
   const result=await api(editing?'listings/'+editing.id:'listings',editing?'PATCH':'POST',payload);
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
   setLastPublished(result.status==='published'?id:null);
   const savedNotice=listingNotice(result.status)+photoNotice+draftNotice;
   setNotice(savedNotice);
   try{await refresh()}catch{setNotice(savedNotice+' Não foi possível atualizar sua lista. Consulte Minha área novamente.')}
  });
 };
 const startAnother=()=>{
  if(editId||draftId){location.hash=ROUTES.publish;return}
  setRequestId(createDraftId());setCategory('Alimentação');setSelectedPhoto(null);setPhotoRetry(null);setLastPublished(null);setNotice('');setError('');setShowForm(true);
 };
 const edit=(offer:Offer)=>{location.hash=publishEditHref(offer.id)};
 const update=(offer:Offer,status:string)=>void execute(async()=>{const result=await api('listings/'+offer.id,'PATCH',{status});await refresh();setNotice(result.warning||(result.status==='pending'?'O anúncio foi enviado para análise antes de voltar à vitrine.':status==='removed'?'Anúncio removido.':'Anúncio atualizado.'))});
 const moderate=(offer:Offer,status:string)=>void execute(async()=>{await api('moderation/'+offer.id,'POST',{status});await refresh();setNotice('Decisão registrada.')});
 const reviewReport=(report:Report,decision:'dismissed'|'removed'|'suspended')=>{
  if(decision!=='dismissed'&&!window.confirm(decision==='removed'?'Retirar este anúncio do catálogo?':'Suspender este vendedor e retirar suas ofertas da vitrine?'))return;
  if(decision!=='dismissed'&&!adminPassword){askAdminPassword('suspender ou remover');return}
  void execute(async()=>{const result=await api('admin/reports/'+(report.kind||'listing')+'/'+report.id,'POST',decision==='dismissed'?{decision}:{decision,password:adminPassword});if(decision!=='dismissed')setAdminPassword('');await refresh();setHistory(null);setNotice(result.warning||'Denúncia resolvida.')});
 };
 const saveProfile=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();setProfileFeedback(null);void execute(async()=>{try{await api('profile','PATCH',{name:profileName,bio,slug:profileSlug,sellerType,businessName});await refresh(true);setProfileFeedback({kind:'success',message:'Perfil atualizado com sucesso.'})}catch(reason){const message=reason instanceof Error?reason.message:'Não foi possível salvar o perfil.';setProfileFeedback({kind:'error',message});throw reason}})};
 const counts={published:offers.filter(item=>item.status==='published').length,paused:offers.filter(item=>item.status==='paused').length,sold:offers.filter(item=>item.status==='sold').length,pending:offers.filter(item=>item.status==='pending').length};
 const visibleOffers=offers.filter(item=>(offerFilter==='all'||item.status===offerFilter)&&item.title.toLocaleLowerCase('pt-BR').includes(offerQuery.trim().toLocaleLowerCase('pt-BR')));
 const queueCounts=adminQueueCounts(sellers);
 const visibleSellers=sortSellersForAdmin(sellers).filter(seller=>{const state=sellerAdminState(seller);const matchesFilter=sellerFilter==='todos'||sellerFilter==='acao'&&state.needsAction||sellerFilter==='pendentes'&&seller.status==='pending'||sellerFilter==='whatsapp'&&!state.verified&&seller.status!=='suspended'||sellerFilter==='prontos'&&state.ready||sellerFilter==='suspensos'&&seller.status==='suspended';const q=sellerQuery.trim().toLocaleLowerCase('pt-BR');return matchesFilter&&(!q||[seller.name,seller.email,seller.whatsapp,seller.neighborhood].join(' ').toLocaleLowerCase('pt-BR').includes(q))});
 const scrollToAdmin=(id:string)=>document.getElementById(id)?.scrollIntoView({behavior:'smooth',block:'start'});
 const filters=[{id:'all',label:'Todos'},{id:'published',label:'Publicados'},{id:'paused',label:'Pausados'},{id:'sold',label:'Vendidos'},{id:'pending',label:'Em análise'},{id:'rejected',label:'Não aprovados'}];
 if(loading||!account&&!admin&&(view==='publicar'||view==='area')||account&&(!admin||account.role==='admin')&&readyAccount!==account.id)return <div className="catalog-loading" role="status">Carregando sua conta…</div>;
 return <section className="account-area">
  <div className="page-heading"><span className="eyebrow">Marketplace VENDE+ ITA · Itacoatiara</span><h1>{admin?'Administração do site.':view==='publicar'?(editId?'Editar anúncio.':'Publicar anúncio.'):view==='area'?'Minha área.':register?'Crie sua conta.':'Entre na sua conta.'}</h1><p>{account?'Olá, '+account.name+'.':register?'Use nome, e-mail, bairro e WhatsApp para criar sua conta. Depois, adicione o produto e publique.':'Entre para publicar e gerenciar seus anúncios. Quem compra não precisa de conta.'}</p></div>
  {error&&<p role="alert" className="form-error">{error}</p>}{notice&&<div role="status" className="account-notice"><p>{notice}</p>{lastPublished&&<a className="text-link" href={listingHref(lastPublished)}>Ver meu anúncio na vitrine →</a>}</div>}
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
   <div className="account-toolbar"><span>{account.email} · {account.neighborhood}</span><button className="button outline" disabled={busy} onClick={()=>void execute(async()=>{await api('logout','POST',{});setAccount(null);setReadyAccount(null);setRegister(false);setOffers([]);setNotice('Você saiu da conta.')})}>Sair</button></div>
   {view!=='publicar'&&<form className="panel password-form" onSubmit={event=>{event.preventDefault();const form=event.currentTarget,data=new FormData(form);void execute(async()=>{await api('password','POST',{oldPassword:String(data.get('oldPassword')||''),newPassword:String(data.get('newPassword')||'')});form.reset();setNotice('Senha alterada e outras sessões encerradas.')})}}>
     <details><summary>Segurança da conta — alterar minha senha</summary><div className="password-fields"><label>Senha atual<input type="password" name="oldPassword" required minLength={8} maxLength={128} autoComplete="current-password"/></label><label>Nova senha<input type="password" name="newPassword" required minLength={8} maxLength={128} autoComplete="new-password"/></label><button className="button outline" disabled={busy}>Alterar senha</button></div></details>
   </form>}
   {view!=='publicar'&&!admin&&<form className="panel password-form" onSubmit={event=>{event.preventDefault();const form=event.currentTarget,data=new FormData(form);if(!window.confirm('Excluir sua conta de verdade? Seus anúncios, perfil e fotos serão apagados e não dá para desfazer.'))return;void execute(async()=>{const result=await api('delete-account','POST',{password:String(data.get('password')||'')});setAccount(null);setReadyAccount(null);setRegister(false);setOffers([]);setNotice('Sua conta e seus dados foram excluídos.'+(result.warning?' '+result.warning:''))})}}>
     <details><summary>Privacidade — excluir minha conta e meus dados</summary><div className="password-fields"><p>Seus dados, suas regras: a exclusão apaga sua conta, sessões, perfil, anúncios e fotos. Não é desativação e não dá para desfazer. Confirme com sua senha.</p><label>Senha atual<input type="password" name="password" required minLength={8} maxLength={128} autoComplete="current-password"/></label><button className="button outline" disabled={busy}>Excluir minha conta</button></div></details>
   </form>}
   {admin&&account.role!=='admin'?<p className="local-note">Acesso restrito à administração.</p>:admin?<>
    {stats&&<div className="stat-grid"><div className="stat-card"><strong>{stats.sellers}</strong><span>Contas</span></div><div className="stat-card"><strong>{stats.published}</strong><span>Anúncios públicos</span></div><div className="stat-card"><strong>{stats.listings}</strong><span>Anúncios registrados</span></div><div className="stat-card"><strong>{stats.reports}</strong><span>Denúncias abertas</span></div></div>}
    <div className="panel admin-queue"><h2>O que precisa de você agora</h2>{queueCounts.pendingApproval||queueCounts.whatsappPending||offers.length||reports.length?<div className="admin-queue-actions">
     <button className="button primary" disabled={busy} onClick={()=>{setSellerFilter('acao');scrollToAdmin('admin-vendedores')}}>{queueCounts.pendingApproval} vendedor(es) pendente(s) de aprovação</button>
     <button className="button outline" disabled={busy} onClick={()=>{setSellerFilter('whatsapp');scrollToAdmin('admin-vendedores')}}>{queueCounts.whatsappPending} WhatsApp(s) para confirmar</button>
     <button className="button outline" disabled={busy} onClick={()=>scrollToAdmin('admin-ofertas')}>{offers.length} oferta(s) em revisão</button>
     <button className="button outline" disabled={busy} onClick={()=>scrollToAdmin('admin-denuncias')}>{reports.length} denúncia(s) aberta(s)</button>
    </div>:<p className="account-notice">Tudo em dia: nenhum vendedor, oferta ou denúncia esperando decisão.</p>}
    <p className="field-help">Ordem da vitrine: primeiro confirmar o WhatsApp do vendedor, depois aprovar. Só entra na vitrine quem está aprovado e com WhatsApp verificado.</p></div>
    <div className="panel admin-password"><label>Senha de administrador<input ref={adminPasswordRef} type={showAdminPassword?'text':'password'} value={adminPassword} onChange={event=>setAdminPassword(event.target.value)} autoComplete="current-password" maxLength={128} placeholder="Digite só quando for aprovar, suspender ou remover"/></label>
    <div className="account-toolbar"><span>{adminPassword?'Senha preenchida. Ela é limpa após cada ação e não fica salva.':'Senha vazia. Confirmar WhatsApp e arquivar denúncia não precisam dela.'}</span><button type="button" className="button outline" disabled={busy||!adminPassword} onClick={()=>setShowAdminPassword(value=>!value)}>{showAdminPassword?'Ocultar senha':'Mostrar senha'}</button></div>
    <p className="field-help">Necessária para aprovar ou suspender vendedor, remover anúncio e decidir denúncia com suspensão ou remoção. Sua sessão de administrador dura 12 horas; depois é só entrar de novo.</p></div>
    <h2 id="admin-vendedores">Gestão de vendedores{queueCounts.pendingApproval?' — '+queueCounts.pendingApproval+' pendente(s)':''}</h2>
    <div className="admin-seller-tools"><label>Buscar vendedor<input type="search" value={sellerQuery} onChange={event=>setSellerQuery(event.target.value)} placeholder="Nome, e-mail, WhatsApp ou bairro"/></label>
    <div className="admin-filter-row" role="group" aria-label="Filtrar vendedores">{[{id:'acao',label:'Precisam de ação'},{id:'pendentes',label:'Pendentes'},{id:'whatsapp',label:'Sem WhatsApp verificado'},{id:'prontos',label:'Prontos p/ vitrine'},{id:'suspensos',label:'Suspensos'},{id:'todos',label:'Todos'}].map(item=><button key={item.id} type="button" className={'button '+(sellerFilter===item.id?'primary':'outline')} aria-pressed={sellerFilter===item.id} disabled={busy} onClick={()=>setSellerFilter(item.id)}>{item.label}</button>)}</div></div>
    {visibleSellers.length?<div className="draft-stack">{visibleSellers.map(seller=>{const state=sellerAdminState(seller);const whatsappLink=sellerWhatsappLink(seller);return <article className="panel admin-seller-card" key={seller.id}>
     <div><strong>{seller.name}{seller.id===account.id?' (você)':''}</strong><p>{seller.whatsapp} · {seller.email} · {seller.neighborhood}</p>
     <div className="admin-badges"><span className={'admin-badge '+(state.ready?'ok':seller.status==='suspended'?'danger':'warn')}>{state.statusLabel}</span><span className={'admin-badge '+(state.verified?'ok':'warn')}>{state.whatsappLabel}</span>{state.ready&&<span className="admin-badge ok">Na vitrine</span>}</div>
     <p className="field-help">{state.nextStep}</p></div>
     {seller.status!=='suspended'&&!state.verified&&<form className="admin-code-form" onSubmit={event=>{
      event.preventDefault();const form=event.currentTarget,code=String(new FormData(form).get('code')||'').trim();
      void execute(async()=>{await api('admin/sellers/'+seller.id+'/contact','POST',{whatsapp:seller.whatsapp,code,confirmContact:true});form.reset();await refresh();setNotice('WhatsApp de '+seller.name+' confirmado. Agora aprove o vendedor para entrar na vitrine.')})
     }}><label>Código que {seller.name} enviou<input name="code" required pattern="[a-fA-F0-9]{8}" minLength={8} maxLength={8} placeholder="8 caracteres, ex.: a1b2c3d4" autoComplete="off" autoCapitalize="none" spellCheck={false}/></label>
     <p className="field-help">O código aparece para o vendedor em Minha área → Meu WhatsApp. Confira se ele veio do número {seller.whatsapp}.</p>
     <div className="account-toolbar"><button className="button primary" disabled={busy}>Confirmar WhatsApp</button>{whatsappLink&&<a className="button outline" href={whatsappLink} target="_blank" rel="noopener noreferrer">Pedir o código no WhatsApp</a>}</div></form>}
     <div className="account-toolbar admin-seller-actions">
     {seller.status==='pending'&&<button disabled={busy||!state.verified} className="button primary" title={state.verified?'Aprovar este vendedor':'Confirme o WhatsApp antes de aprovar'} onClick={()=>{if(!adminPassword){askAdminPassword('aprovar '+seller.name);return}if(window.confirm('Aprovar '+seller.name+' para vender no VENDE+?'))void execute(async()=>{await api('admin/sellers/'+seller.id,'POST',{status:'approved',password:adminPassword});setAdminPassword('');await refresh();setNotice(seller.name+' aprovado e pronto para a vitrine.')})}}>{state.verified?'Aprovar vendedor':'Aprovar (após confirmar WhatsApp)'}</button>}
     {seller.id!==account.id&&seller.status!=='pending'&&<button disabled={busy} className={'button '+(seller.status==='suspended'?'outline':'danger')} onClick={()=>{if(!adminPassword){askAdminPassword(seller.status==='suspended'?'reativar '+seller.name:'suspender '+seller.name);return}if(window.confirm(seller.status==='suspended'?'Reativar '+seller.name+'?':'Suspender '+seller.name+' e retirar suas ofertas da vitrine?'))void execute(async()=>{await api('admin/sellers/'+seller.id,'POST',{status:seller.status==='suspended'?'approved':'suspended',password:adminPassword});setAdminPassword('');await refresh();setNotice('Status de '+seller.name+' atualizado.')})}}>{seller.status==='suspended'?'Reativar':'Suspender'}</button>}
     {seller.id!==account.id&&seller.status==='pending'&&<button disabled={busy} className="button danger" onClick={()=>{if(!adminPassword){askAdminPassword('suspender '+seller.name);return}if(window.confirm('Suspender '+seller.name+' e retirar suas ofertas da vitrine?'))void execute(async()=>{await api('admin/sellers/'+seller.id,'POST',{status:'suspended',password:adminPassword});setAdminPassword('');await refresh();setNotice(seller.name+' suspenso.')})}}>Suspender</button>}
     </div>
    </article>})}</div>:<p className="account-notice">{sellers.length?'Nenhum vendedor neste filtro. Troque o filtro ou limpe a busca.':'Nenhum vendedor cadastrado.'}</p>}
    <h2 id="admin-ofertas">Ofertas sinalizadas para revisão{offers.length?' — '+offers.length:''}</h2>
    {offers.length?<div className="draft-stack">{offers.map(offer=><article className="panel account-offer" key={offer.id}><span className="draft-status">Em verificação</span><h3>{offer.title}</h3><p>{offer.description}</p><p>Vendedor: {offer.seller} · {offer.whatsapp} · {offer.contactVerified?'Contato verificado':'Contato não verificado'}{offer.sellerStatus==='suspended'?' · Vendedor suspenso':''}</p>{offer.videoId&&videoWatchUrl(offer.videoId)&&<p><a className="text-link" target="_blank" rel="noopener noreferrer" href={videoWatchUrl(offer.videoId)!}>Assistir ao vídeo antes de decidir</a></p>}{(!offer.contactVerified||offer.sellerStatus==='suspended')&&<p className="field-help">Publicar fica bloqueado até o vendedor estar aprovado, com WhatsApp verificado e não suspenso. Resolva em Gestão de vendedores acima.</p>}<div className="account-toolbar"><button className="button primary" disabled={busy||!offer.contactVerified||offer.sellerStatus==='suspended'} onClick={()=>moderate(offer,'published')}>Publicar</button><button className="button outline" disabled={busy} onClick={()=>moderate(offer,'rejected')}>Rejeitar</button></div></article>)}</div>:<p className="account-notice">Nenhuma oferta sinalizada.</p>}
    <h2 id="admin-denuncias">Denúncias recebidas{reports.length?' — '+reports.length+' aberta(s)':''}</h2>
    {reports.length?<div className="draft-stack">{reports.map(report=><article className="panel" key={report.kind+'-'+report.id}>
     <span className="draft-status">{report.kind==='seller'?'Perfil de vendedor':'Anúncio #'+report.listingId} · {report.reason}</span>
     <h3>{report.title}</h3><p>{report.details||'Sem detalhes adicionais.'}</p>
     <div className="account-toolbar"><button disabled={busy} className="button outline" onClick={()=>reviewReport(report,'dismissed')}>Arquivar denúncia</button>
     {report.kind==='seller'?<button disabled={busy||report.sellerId===account.id} className="button danger" onClick={()=>reviewReport(report,'suspended')}>Suspender vendedor</button>:
     <button disabled={busy} className="button danger" onClick={()=>reviewReport(report,'removed')}>Retirar anúncio</button>}</div></article>)}</div>:<p className="account-notice">Nenhuma denúncia aberta.</p>}
    <button className="button outline" disabled={busy} onClick={()=>history?setHistory(null):void execute(async()=>setHistory((await api('admin/reports?status=closed')).reports))}>{history?'Fechar histórico':'Ver decisões anteriores'}</button>
    {history&&<div className="draft-stack">{history.length?history.map(r=><article className="panel" key={r.kind+'-'+r.id}><strong>{r.title}</strong><p>{r.decision==='suspended'?'Vendedor suspenso':r.decision==='removed'?'Anúncio removido':'Denúncia arquivada'} · {r.resolvedAt?new Date(r.resolvedAt*1000).toLocaleString('pt-BR'):'Data indisponível'}</p><small>Responsável: {sellers.find(person=>person.id===r.resolvedBy)?.name||r.resolvedBy}</small></article>):<p>Nenhuma decisão registrada.</p>}</div>}
    <h2>Administração de anúncios</h2>
    {allListings.length?<div className="draft-stack">{allListings.map(offer=><article className="panel" key={offer.id}><div className="account-toolbar"><div><strong>{offer.title}</strong><p>{offer.seller} · {statuses[offer.status]||offer.status}</p></div><button className="button danger" disabled={busy} onClick={()=>{if(!adminPassword){askAdminPassword('remover o anúncio '+offer.title);return}if(window.confirm('Remover "'+offer.title+'" do catálogo?'))void execute(async()=>{await api('admin/listings/'+offer.id,'POST',{status:'removed',password:adminPassword});setAdminPassword('');await refresh();setNotice('Anúncio "'+offer.title+'" removido.')})}}>Remover</button></div></article>)}</div>:<p className="account-notice">Sem anúncios registrados.</p>}
   </>:<>
    <p className="account-notice">{contact.contactVerified?'WhatsApp confirmado. Interessados podem falar com você pelos seus anúncios publicados.':'Para receber interessados, confirme seu WhatsApp em Minha área.'}</p>
    {view==='area'&&<section className="panel"><h2>Meu WhatsApp</h2>
     {!contact.contactVerified&&contact.contactCode&&<p>Envie o código <strong>{contact.contactCode}</strong> usando o número cadastrado. <a className="text-link" target="_blank" rel="noopener noreferrer" href={'https://wa.me/'+SUPPORT_WHATSAPP_NUMBER+'?text='+encodeURIComponent('Olá! Quero confirmar meu WhatsApp no VENDE+. Meu código é '+contact.contactCode+'.')}>Confirmar com a equipe</a></p>}
     <form className="draft-form" key={contact.whatsapp+contact.profileContact} onSubmit={event=>{
      event.preventDefault();const data=new FormData(event.currentTarget);void execute(async()=>{await api('contact','PATCH',{whatsapp:data.get('whatsapp'),previousWhatsapp:contact.whatsapp,profileContact:data.has('profileContact')});await refresh(true);setNotice('Preferências de WhatsApp salvas.')})
     }}><label>WhatsApp com DDD<input type="tel" name="whatsapp" defaultValue={contact.whatsapp} required maxLength={32} autoComplete="tel"/></label>
      <label className="consent"><input type="checkbox" name="profileContact" defaultChecked={contact.profileContact}/>Permitir contato também pela minha vitrine, mesmo sem anúncios ativos.</label>
      <button className="button outline" disabled={busy}>Salvar WhatsApp</button></form></section>}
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
      <Field label="Categoria"><select name="category" value={category} onChange={e=>setCategory(e.target.value)}>{categories.map(c=><option key={c.name}>{c.name}</option>)}</select></Field>
      <Field label="Condição *"><select name="condition" aria-label="Condição" required defaultValue={editing?.condition||draft?.condition||''}><option value="" disabled>Selecione o estado</option><option>Novo</option><option>Usado</option><option>Não aplicável</option></select></Field>
     </div>
     <Field label="Vídeo do produto (opcional)" hint="Cole um link público ou não listado do YouTube ou YouTube Shorts. Não é necessário pagar por armazenamento. Anúncios com vídeo novo passam por revisão."><input name="videoUrl" type="url" maxLength={300} placeholder="https://www.youtube.com/shorts/..." inputMode="url" defaultValue={editing?.videoId?videoWatchUrl(editing.videoId)||'':''}/></Field>
     <Field label="Descrição *" hint="Conte o estado, os detalhes e o que está incluído."><textarea name="description" placeholder="Ex.: Mesa usada, bem conservada, com quatro cadeiras." required minLength={10} maxLength={2000} defaultValue={editing?.description||draft?.description}/></Field>
     <Field label={category==='Serviços'?'Atendimento (opcional)':'Entrega ou retirada (opcional)'} hint="Se deixar em branco, vocês combinam pelo WhatsApp."><input name="fulfillment" placeholder={category==='Serviços'?'Ex.: Atendimento remoto ou no local':'Ex.: Retirada no Poranga II'} maxLength={180} defaultValue={editing?.fulfillment||draft?.fulfillment}/></Field>
     <div className="contact-summary"><strong>WhatsApp para receber interessados</strong><span>{contact.whatsapp||account.whatsapp||'O número cadastrado na sua conta'}</span><small>O botão fica disponível após a confirmação do número pela equipe.</small></div>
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
          <button className="button outline" disabled={busy} onClick={()=>{if(window.confirm('Remover este anúncio?'))update(offer,'removed')}}>Remover</button>
        </div>
      </article>)}</div>:<div className="panel seller-empty">{offers.length?<><p>Nenhum anúncio corresponde à sua busca ou filtro.</p><button type="button" className="button outline" onClick={()=>{setOfferFilter('all');setOfferQuery('')}}>Limpar filtros</button></>:<><p>Você ainda não publicou nenhum anúncio. Seu primeiro anúncio leva poucos minutos e já fica visível para a cidade.</p><a className="button primary" href={ROUTES.publish}>Publicar meu primeiro anúncio</a></>}</div>}
    </section>
    <DraftList/>
    <details className="panel profile-settings"><summary>Editar meu perfil público</summary><form className="draft-form profile-form" onSubmit={saveProfile}><h2>Editar meu perfil público</h2><label>Nome público<input value={profileName} onChange={e=>setProfileName(e.target.value)} minLength={2} maxLength={80} required/></label><label>@nome da vitrine<input value={profileSlug} onChange={e=>setProfileSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,''))} minLength={3} maxLength={40} placeholder="ex.: joao-eletronicos"/><span className="field-help">Único no VENDE+. Use letras, números e hífen.</span></label><label>Tipo de vendedor<select value={sellerType} onChange={e=>setSellerType(e.target.value as 'person'|'business')}><option value="person">Pessoa</option><option value="business">Loja / negócio</option></select></label>{sellerType==='business'&&<label>Nome da loja ou negócio<input value={businessName} onChange={e=>setBusinessName(e.target.value)} maxLength={80} required/></label>}<label>Sobre você ou seu negócio<textarea value={bio} onChange={e=>setBio(e.target.value)} maxLength={600}/></label>{profileFeedback&&<p role={profileFeedback.kind==='error'?'alert':'status'} className={profileFeedback.kind==='error'?'form-error':'account-notice'}>{profileFeedback.message}</p>}<Button type="submit" disabled={busy}>{busy?'Salvando…':'Salvar perfil'}</Button></form></details></>}
   </>}
  </>}
 </section>;
}
