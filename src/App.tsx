import {useEffect,useRef,useState,type ReactNode} from 'react';
import {categories,type Listing} from './data/marketplace';
import {SellerArea} from './components/SellerArea';
import {AccountSupport} from './components/AccountSupport';
import {ListingCard} from './components/ListingCard';
import {SellerPublicProfile} from './components/SellerPublicProfile';
import {ReportListing} from './components/ReportListing';
import {Icon} from './components/Icon';
import {ContactLink} from './components/ContactLink';
import {VideoEmbed} from './components/VideoEmbed';
import {filterListings} from './lib/catalog.mjs';
import {formatBRL} from './lib/pricing.mjs';
import {listingDateLabel} from './lib/listing-date.mjs';
import {fetchCatalogPage,fetchListing,type CatalogState} from './lib/api';
import {ROUTES,MOBILE_NAV,readRoute,listingHref,sellerHref} from './lib/routes.mjs';
import {SUPPORT_NOTIFY_URL} from './lib/support.mjs';
import {trackVisit} from './lib/visit.mjs';

function Modal({title,children,onClose}:{title:string;children:ReactNode;onClose:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';ref.current?.showModal();
    const dialog=ref.current;
    return ()=>{dialog?.close();document.body.style.overflow=overflow;if(previous?.isConnected)previous.focus({preventScroll:true})};
  },[]);
  return <dialog ref={ref} className="modal" aria-label={title} onCancel={e=>{e.preventDefault();onClose()}} onKeyDown={e=>{
    if(e.key!=='Tab')return;
    const items=Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input,select,textarea')).filter(el=>el.getClientRects().length>0);
    if(e.shiftKey?document.activeElement===items[0]:document.activeElement===items.at(-1)){e.preventDefault();(e.shiftKey?items.at(-1):items[0])?.focus()}
  }}>
    <div className="dialog-heading"><h2>{title}</h2><button className="icon-button" aria-label="Fechar" onClick={onClose} autoFocus><Icon name="close"/></button></div>{children}
  </dialog>;
}
function Empty({title,children,icon='bag'}:{title:string;children:ReactNode;icon?:string}){
  return <div className="empty-state"><span className="empty-icon"><Icon name={icon}/></span><h2>{title}</h2><div className="empty-copy">{children}</div></div>;
}
export function App(){
  const [route,setRoute]=useState(()=>readRoute(location.hash));
  const [catalog,setCatalog]=useState<CatalogState>({kind:'loading',listings:[]});
  const [refresh,setRefresh]=useState(0);
  const [nextCursor,setNextCursor]=useState<string>();
  const [loadingMore,setLoadingMore]=useState(false);
  const catalogVersion=useRef(0);
  const [detail,setDetail]=useState<{id?:number;kind:'loading'|'ready'|'unavailable';listing?:Listing}>({kind:'loading'});
  const [query,setQuery]=useState('');
  const [category,setCategory]=useState('Todas');
  const [neighborhood,setNeighborhood]=useState('Todos');
  const [sortOrder,setSortOrder]=useState<'recentes'|'menor'|'maior'>('recentes');
  const [notice,setNotice]=useState('');
  const [dialog,setDialog]=useState<{title:string;content:ReactNode}|null>(null);
  const mainRef=useRef<HTMLElement>(null);
  useEffect(()=>{
    const onHash=()=>{setDialog(null);setNotice('');setRoute(readRoute(location.hash));window.scrollTo(0,0);requestAnimationFrame(()=>mainRef.current?.focus({preventScroll:true}))};
    window.addEventListener('hashchange',onHash);return ()=>window.removeEventListener('hashchange',onHash);
  },[]);
  // Uma vez por carregamento da página; nunca bloqueia a vitrine (fire-and-forget).
  useEffect(trackVisit,[]);
  useEffect(()=>{
    if(route.name!=='inicio')return;
    const controller=new AbortController();
    const timer=window.setTimeout(()=>controller.abort(),8000);
    catalogVersion.current++;setNextCursor(undefined);
    setCatalog({kind:'loading',listings:[]});
    let disposed=false;
    fetchCatalogPage(controller.signal).then(page=>{if(!disposed){setCatalog({kind:'ready',listings:page.listings});setNextCursor(page.nextCursor)}}).catch(()=>{if(!disposed)setCatalog({kind:'unavailable',listings:[]})}).finally(()=>clearTimeout(timer));
    return ()=>{disposed=true;controller.abort();clearTimeout(timer)};
  },[refresh,route.name]);
  useEffect(()=>{const titles:Record<string,string>={inicio:'Marketplace VENDE+ — Itacoatiara',entrar:route.recover?'Ajuda para entrar':'Entrar ou cadastrar',area:'Minha área',publicar:route.editId?'Editar anúncio':'Publicar anúncio',admin:'Administração',anuncio:'Detalhes do anúncio',vendedor:'Perfil do vendedor',termos:'Termos e privacidade',historia:'Nossa história'};document.title=`${titles[route.name]||'Página não encontrada'} | VENDE+`},[route.name,route.editId,route.recover]);
  useEffect(()=>{if(route.section)requestAnimationFrame(()=>document.getElementById(route.section!)?.scrollIntoView({block:'start'}))},[route.name,route.section]);
  useEffect(()=>{if(route.name==='anuncio'&&detail.kind==='ready'&&detail.id===route.id&&detail.listing){document.title=`${detail.listing.title} | VENDE+`}},[route.name,route.id,detail]);
  const reset=()=>{setQuery('');setCategory('Todas');setNeighborhood('Todos');setSortOrder('recentes')};
  const browse=()=>{reset();if(route.name!=='inicio')location.hash=ROUTES.catalog;else document.getElementById('ofertas')?.scrollIntoView({behavior:'smooth',block:'start'})};
  const filtered=filterListings(catalog.listings,{query,category,neighborhood,sortOrder});
  const neighborhoodOptions=[...new Set(catalog.listings.map(item=>item.neighborhood).filter((value):value is string=>typeof value==='string'&&!!value.trim()))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const neighborhoodFilterOptions=neighborhood==='Todos'?neighborhoodOptions:[...new Set([neighborhood,...neighborhoodOptions])];
  const browsing=Boolean(query.trim()||category!=='Todas'||neighborhood!=='Todos');
  const isLaunch=catalog.kind==='ready'&&catalog.listings.length===0&&!browsing;
  const sparse=catalog.kind==='ready'&&!browsing&&filtered.length>0&&filtered.length<=2;
  const active=detail.id===route.id&&detail.kind==='ready'?detail.listing:undefined;
  useEffect(()=>{
    if(route.name!=='anuncio'||!route.id)return;
    const id=route.id,controller=new AbortController(),timer=window.setTimeout(()=>controller.abort(),8000);let disposed=false;
    setDetail({id,kind:'loading'});
    fetchListing(id,controller.signal).then(listing=>{if(!disposed)setDetail({id,kind:'ready',listing})}).catch(()=>{if(!disposed)setDetail({id,kind:'unavailable'})}).finally(()=>clearTimeout(timer));
    return ()=>{disposed=true;controller.abort();clearTimeout(timer)};
  },[route.name,route.id,refresh]);
  const more=async()=>{
    if(!nextCursor||loadingMore)return;
    setLoadingMore(true);setNotice('');const version=catalogVersion.current;
    try{const page=await fetchCatalogPage(AbortSignal.timeout(8000),nextCursor);if(version!==catalogVersion.current)return;setCatalog(current=>current.kind==='ready'?{kind:'ready',listings:[...new Map([...current.listings,...page.listings].map(item=>[item.id,item])).values()]}:current);setNextCursor(page.nextCursor)}
    catch{setNotice('Não foi possível carregar mais anúncios. Tente novamente.')}finally{setLoadingMore(false)}
  };
  const share=async(listing:Listing)=>{
    const link=location.origin+location.pathname+listingHref(listing.id);
    let copied=false;try{await navigator.clipboard.writeText(link);copied=true}catch{}
    setDialog({title:copied?'Link copiado':'Compartilhar anúncio',content:<><p>{copied?'Envie o endereço para quem pode se interessar.':'Selecione o endereço abaixo para copiar e enviar.'}</p><label className="share-label">Link do anúncio<input readOnly value={link} onFocus={e=>e.currentTarget.select()}/></label></>});
  };
  useEffect(()=>{const reload=()=>{if(document.visibilityState==='visible'&&['inicio','anuncio'].includes(route.name))setRefresh(value=>value+1)};document.addEventListener('visibilitychange',reload);return ()=>document.removeEventListener('visibilitychange',reload)},[route.name]);
  const catalogContent=()=>catalog.kind==='loading'?<div className="catalog-loading" role="status"><span className="spinner"/>Buscando anúncios…</div>:catalog.kind==='unavailable'?<Empty title="Não foi possível carregar os anúncios"><p>Tente novamente em alguns instantes.</p><button className="button outline" onClick={()=>setRefresh(v=>v+1)}>Tentar novamente</button></Empty>:filtered.length?<div className="product-grid">{filtered.map(item=><ListingCard key={item.id} listing={item}/>)}</div>:browsing?<Empty title="Nenhum anúncio encontrado" icon="search"><p>Experimente outra busca ou explore todas as categorias.</p><button className="button outline" onClick={reset}>Ver todos os anúncios</button></Empty>:<Empty title="Ainda não há anúncios disponíveis" icon="search"><p>A vitrine está começando a ganhar vida. Publique o primeiro anúncio e ajude outras pessoas da cidade a encontrar o que precisam.</p><a className="button primary" href={ROUTES.publish}>Quero ser um dos primeiros</a><a className="button outline" href={SUPPORT_NOTIFY_URL} target="_blank" rel="noopener noreferrer">Quero ser avisado quando tiver anúncio</a><button type="button" className="button outline" onClick={()=>document.getElementById('como-comprar')?.scrollIntoView({behavior:'smooth',block:'start'})}>Ver como funciona</button></Empty>;
  return <div className="app dark">
    <a href="#conteudo" className="skip-link" onClick={e=>{e.preventDefault();mainRef.current?.focus()}}>Pular para o conteúdo</a>
    <header className="topbar buyer-header"><div className="container header-row"><a className="brand" href={ROUTES.home} aria-label="VENDE+ ITA — início">VENDE<span>+</span><small className="brand-region">ITA</small></a><nav aria-label="Menu principal"><a href={ROUTES.home} onClick={e=>{e.preventDefault();browse()}} aria-current={route.name==='inicio'?'page':undefined}>Ver anúncios</a><a href={ROUTES.account} aria-current={route.name==='area'?'page':undefined}>Minha área</a></nav><a href={ROUTES.publish} className="button primary seller-cta"><Icon name="plus"/>Anunciar</a></div></header>
    <main ref={mainRef} id="conteudo" tabIndex={-1} className="container main">
      {notice&&<div className="notice" role="status">{notice}<button className="icon-button" onClick={()=>setNotice('')} aria-label="Fechar aviso"><Icon name="close"/></button></div>}
      {route.name==='inicio'&&<div className="buyer-home marketplace-home">
        <section className="discover-hero" aria-label="Encontre no VENDE+">
          <div className="discover-hero-copy">
            <span className="discover-eyebrow"><Icon name="pin"/> MARKETPLACE VENDE+ · ITACOATIARA</span>
            {isLaunch?<h1>Seja o primeiro a anunciar<span> em Itacoatiara.</span></h1>:<h1>Sua próxima compra começa<span> perto de você.</span></h1>}
            {isLaunch?<p>A vitrine do VENDE+ está começando e ainda não tem anúncios. Publique o seu e receba interessados direto no seu WhatsApp, sem pagar nada para anunciar.</p>:<p>Encontre produtos e serviços anunciados em todos os bairros de Itacoatiara. Explore sem criar conta e converse diretamente com quem anuncia pelo WhatsApp.</p>}
            {catalog.kind==='ready'&&catalog.listings.length>0&&<label className="simple-market-search discover-search">
              <Icon name="search"/>
              <input name="q" type="search" aria-label="Buscar anúncios" placeholder="O que você está procurando?" value={query} onChange={e=>{setQuery(e.target.value);if(e.target.value.trim())setCategory('Todas')}} autoComplete="off"/>
              {query&&<button type="button" aria-label="Limpar busca" title="Limpar busca" onClick={()=>setQuery('')}><Icon name="close"/></button>}
            </label>}
          </div>
          <aside className="discover-hero-panel" aria-label="Por que usar o VENDE+">
            <span className="discover-panel-kicker">COLOQUE SEU NEGÓCIO NA VITRINE LOCAL</span>
            <div className="discover-panel-mark">VENDE<span>+</span></div>
            <div className="discover-panel-list"><span><Icon name="check"/> Anuncie produtos e serviços</span><span><Icon name="message-circle"/> Receba contatos pelo WhatsApp</span><span><Icon name="pin"/> Alcance pessoas de toda a cidade</span></div>
            <a href={ROUTES.publish} className="discover-panel-link">Comece a vender <Icon name="arrow"/></a>
          </aside>
        </section>

        {catalog.kind==='ready'&&catalog.listings.length>0&&<section className="market-categories" aria-labelledby="market-categories-title">
          <div className="market-categories-heading"><h2 id="market-categories-title">Explore por categoria</h2><span>Encontre o que procura mais rápido</span></div>
          <div className="market-chip-row" role="group" aria-label="Categorias dos anúncios">
            <button type="button" className="market-chip" aria-pressed={category==='Todas'} onClick={()=>{setCategory('Todas');document.getElementById('ofertas')?.scrollIntoView({behavior:'smooth',block:'start'})}}><span className="market-chip-symbol">✦</span> Todos</button>
            {categories.map(item=><button type="button" key={item.name} className="market-chip" aria-pressed={category===item.name} onClick={()=>{setCategory(current=>current===item.name?'Todas':item.name);document.getElementById('ofertas')?.scrollIntoView({behavior:'smooth',block:'start'})}}><span className="market-chip-symbol" aria-hidden="true">{item.emoji}</span>{item.name}</button>)}
          </div>
        </section>}

        <section id="ofertas" className="buyer-offers market-offers" aria-label="Anúncios locais">
          <div className="market-offers-heading">
            <div><span className="market-section-kicker">OPORTUNIDADES PERTO DE VOCÊ</span><h2>O que estão anunciando por aqui</h2>{!isLaunch&&<p>Produtos e serviços publicados por vendedores locais.</p>}</div>
            <div className="market-offers-tools">
              {catalog.kind==='ready'&&filtered.length>0&&<span className="simple-market-count" role="status" aria-live="polite">{filtered.length} {filtered.length===1?'anúncio':'anúncios'}</span>}
              {(browsing||sortOrder!=='recentes')&&<button type="button" className="market-reset" onClick={reset}>Ver tudo <Icon name="close"/></button>}
            </div>
          </div>
          {!isLaunch&&<div className="catalog-controls">
            <p className="catalog-context">{query.trim()?<>Resultados para <strong>“{query.trim()}”</strong></>:'Explore as ofertas de Itacoatiara'}{category!=='Todas'&&<> · {category}</>}</p>
            {catalog.listings.length>=6&&<div className="catalog-selects">
              <label><span>Bairro</span><select value={neighborhood} onChange={e=>setNeighborhood(e.target.value)}><option value="Todos">Todos os bairros</option>{neighborhoodFilterOptions.map(name=><option key={name} value={name}>{name}</option>)}</select></label>
              <label><span>Ordenar por</span><select value={sortOrder} onChange={e=>setSortOrder(e.target.value as 'recentes'|'menor'|'maior')}><option value="recentes">Mais recentes</option><option value="menor">Menor preço</option><option value="maior">Maior preço</option></select></label>
            </div>}
          </div>}
          {nextCursor&&<p className="catalog-page-hint">A busca e a ordenação consideram os {catalog.listings.length} anúncios carregados. Use “Ver mais anúncios” para ampliar os resultados.</p>}
          <div className={sparse?'market-showcase market-showcase--sparse'+(filtered.length===1?' market-showcase--single':''):'market-showcase'}>
            {catalogContent()}
            {sparse&&<aside className="market-discovery-aside" aria-label="Anuncie no VENDE+">
              <div className="market-discovery-stamp"><Icon name="plus"/></div>
              <span className="market-section-kicker">TEM ESPAÇO PRA VOCÊ</span>
              <h3>Seu próximo anúncio pode estar aqui.</h3>
              <p>Tem algo para vender ou um serviço para oferecer? Publique seu anúncio e converse diretamente com interessados.</p>
              <a className="button primary" href={ROUTES.publish}><Icon name="plus"/> Criar meu anúncio</a>
            </aside>}
          </div>
          {nextCursor&&catalog.kind==='ready'&&<button className="button outline full" disabled={loadingMore} onClick={()=>void more()}>{loadingMore?'Carregando…':'Ver mais anúncios'}</button>}
        </section>

        <section id="como-comprar" className="market-guide" aria-labelledby="market-guide-title">
          <div className="market-guide-heading"><span className="market-section-kicker">SIMPLES ASSIM</span><h2 id="market-guide-title">Comprar perto de você ficou mais simples.</h2><p>Descubra ofertas locais, fale com quem anunciou e combine os detalhes diretamente. Sem checkout: a negociação acontece entre vocês.</p></div>
          <div className="market-guide-steps">
            <div><span className="market-guide-icon"><Icon name="search"/></span><strong>1. Descubra ofertas</strong><p>Pesquise produtos e serviços anunciados na sua região.</p></div>
            <div><span className="market-guide-icon"><Icon name="message-circle"/></span><strong>2. Converse direto</strong><p>Tire dúvidas com o vendedor pelo WhatsApp.</p></div>
            <div><span className="market-guide-icon"><Icon name="shield"/></span><strong>3. Combine com atenção</strong><p>Confira as condições e acerte pagamento e entrega diretamente.</p></div>
          </div>
        </section>
        <section className="market-seller-callout" aria-label="Comece a vender">
          <div><span className="market-section-kicker">VOCÊ TAMBÉM PODE ANUNCIAR</span><h2>Seu produto merece ser visto.</h2><p>Publique no VENDE+ e facilite o contato com pessoas que procuram ofertas na cidade.</p></div>
          <a className="button primary" href={ROUTES.publish}><Icon name="plus"/> Publicar meu anúncio</a>
        </section>
        <p className="buyer-safety"><Icon name="shield"/>Confira o produto e combine a entrega antes de pagar. O VENDE+ não intermedeia pagamentos.</p>
      </div>}
      {route.name==='anuncio'&&(active?<><a href={ROUTES.catalog} className="back"><Icon name="arrow"/>Voltar às ofertas</a><div className="detail"><div className="detail-media"><span aria-hidden="true">{categories.find(c=>c.name===active.category)?.emoji}</span>{active.image&&<><img className="detail-media-backdrop" src={active.image} alt="" aria-hidden="true" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true}}/><img className="detail-media-photo" src={active.image} alt={active.title} referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true}}/></>}</div><div className="detail-copy"><span className="eyebrow">{active.category} · {active.condition}</span><h1>{active.title}</h1><strong className="big-price">{formatBRL(active.priceCents)}</strong><small className="listing-date">{listingDateLabel(active.createdAt)}</small><span className="detail-location"><Icon name="pin"/>{active.neighborhood||'Poranga e Jacarezinho'}</span><div className="seller-box"><span className="seller-avatar"><Icon name="user"/></span><div><small>Anunciado por</small><a className="text-link" href={active.sellerId?sellerHref(active.sellerId):ROUTES.catalog}><strong>{active.seller}</strong>{(active.profileComplete||active.whatsappVerified)&&<span className="seller-badges">{active.profileComplete&&<span>✓ Perfil completo</span>}{active.whatsappVerified&&<span>✓ WhatsApp confirmado</span>}</span>}</a></div></div>{active.canContact?<ContactLink listing={active}/>:<p className="contact-unavailable">Contato do anunciante indisponível no momento.</p>}<button className="button outline full" onClick={()=>void share(active)}>Compartilhar anúncio</button><ReportListing listingId={active.id}/><h2>Sobre esta oferta</h2><p className="description">{active.description}</p>{active.videoId&&<VideoEmbed videoId={active.videoId} title={active.title}/> }<h2>{active.category==='Serviços'?'Como será o atendimento?':'Como será a entrega?'}</h2><p>{active.category==='Serviços'&&active.fulfillment==='Retirada ou entrega a combinar pelo WhatsApp.'?'Atendimento a combinar pelo WhatsApp.':active.fulfillment}</p><div className="safety-note"><Icon name="shield"/><p>Confira o produto e combine as condições diretamente com quem anuncia. O VENDE+ não recebe nem intermedeia pagamentos.</p></div></div></div></>:detail.id!==route.id||detail.kind==='loading'?<div role="status" className="catalog-loading">Carregando anúncio…</div>:<Empty title={detail.kind==='unavailable'?'Não foi possível carregar esta oferta':'Esta oferta não está disponível'}><p>{detail.kind==='unavailable'?'Tente novamente em alguns instantes.':'Ela pode ter sido encerrada ou retirada do catálogo.'}</p><a className="button primary" href={ROUTES.catalog}>Ver anúncios</a></Empty>)}
      {route.name==='vendedor'&&route.sellerId&&<SellerPublicProfile key={route.sellerId} id={route.sellerId}/>}
      {route.recover&&<AccountSupport/>}
      {!route.recover&&['entrar','area','publicar'].includes(route.name)&&<SellerArea key={route.name+':'+(route.draftId||route.editId||(route.register?'cadastro':''))} view={route.name as 'entrar'|'area'|'publicar'} draftId={route.draftId} editId={route.editId}/>}
      {route.name==='admin'&&<SellerArea admin/>}
      {route.name==='termos'&&<section className="terms-page" aria-labelledby="terms-title">
        <span className="eyebrow">VENDE+ ITA · Itacoatiara</span>
        <h1 id="terms-title">Termos e privacidade</h1>
        <p>O VENDE+ é uma vitrine comunitária de Itacoatiara: moradores e lojas publicam anúncios e a negociação acontece diretamente entre comprador e vendedor, pelo WhatsApp de quem anuncia.</p>
        <h2>O que o VENDE+ não faz</h2>
        <p>O VENDE+ não vende produtos, não recebe pagamentos e não faz entregas. Preço, pagamento e entrega são combinados diretamente entre as partes. Confira o produto e combine as condições antes de pagar.</p>
        <h2>Privacidade: seus dados, suas regras</h2>
        <p>A gente só pede o necessário. Sem CPF, sem cartão, sem pagamento dentro do site. Quem compra não precisa de conta e não deixa dado nenhum aqui.</p>
        <h2>O que coletamos de quem vende</h2>
        <p>Nome, e-mail, bairro e WhatsApp no cadastro; anúncios que você publica (título, descrição, preço, categoria e foto de capa); e, se você preencher, seu perfil público (bio, @nome, nome da loja). A senha nunca é guardada em texto: guardamos só uma versão protegida dela (hash), que nem a equipe consegue ler.</p>
        <h2>Para quê</h2>
        <p>Para você publicar e gerenciar seus anúncios, para compradores entrarem em contato e para manter o site seguro (moderação e prevenção de abuso). Não vendemos seus dados e não usamos para propaganda de terceiros.</p>
        <h2>Seu WhatsApp</h2>
        <p>Seu WhatsApp só aparece nos seus anúncios publicados porque você autorizou no cadastro, para o cliente te chamar direto. Qualquer visitante pode ver esse número no anúncio aprovado — por isso, desconfie de mensagens estranhas e nunca passe código de confirmação para ninguém.</p>
        <h2>Onde os dados ficam</h2>
        <p>Conta e anúncios ficam no banco de dados Cloudflare D1; as fotos dos anúncios ficam no Cloudinary. Vídeo de anúncio é só o link do YouTube que você informar.</p>
        <h2>Por quanto tempo</h2>
        <p>Enquanto sua conta existir. Se você excluir a conta, apagamos conta, sessões, perfil, anúncios e fotos. Registros mínimos de segurança e moderação ligados à sua conta também são apagados ou anonimizados. Cópias de segurança da infraestrutura expiram no ciclo normal do provedor.</p>
        <h2>Seus direitos (LGPD)</h2>
        <p>Você pode pedir acesso, correção e exclusão dos seus dados. A exclusão você faz direto na sua área de vendedor, em “Excluir minha conta”, confirmando com sua senha — é exclusão de verdade, não desativação. Para qualquer outro pedido sobre seus dados, fale com a gente pelo canal de suporte abaixo.</p>
        <h2>Contato sobre privacidade</h2>
        <p>Dúvida ou pedido sobre seus dados (acesso, correção ou exclusão): escreva para o e-mail de privacidade <a href="mailto:heliolima2021@hotmail.com">heliolima2021@hotmail.com</a> ou fale com o Helio pelo Instagram <a href="https://www.instagram.com/ceohelio" target="_blank" rel="noopener noreferrer">@ceohelio</a>. São os canais oficiais do VENDE+ nesta fase.</p>
        <h2>Responsabilidade de quem anuncia</h2>
        <p>Quem anuncia é responsável pelas informações do anúncio e pelo cumprimento do que foi combinado com o comprador. Anúncios podem ser removidos se descumprirem estas regras ou a lei.</p>
        <h2>Segurança</h2>
        <p>Desconfie de preços muito abaixo do mercado, não pague adiantado para desconhecidos e prefira combinar a entrega em local público e movimentado.</p>
        <a href={ROUTES.home} className="button outline">Voltar ao início</a>
      </section>}
      {route.name==='historia'&&<section className="terms-page" aria-labelledby="history-title">
        <span className="eyebrow">VENDE+ ITA · Itacoatiara</span>
        <h1 id="history-title">Nossa história</h1>
        <p><strong>Fundação: noite de 6 de novembro de 2026, em Itacoatiara-AM.</strong></p>
        <p>O VENDE+ nasceu da observação de uma dor cotidiana do comércio local: dezenas de grupos de compra e venda espalhados pelo WhatsApp, com anúncios fragmentados, difíceis de encontrar e dependentes do boca a boca. Na noite de 6 de novembro de 2026, o fundador, Hélio Tavares Lima, identificou essa dor. No dia seguinte, 7 de novembro, começou a construir a solução vibe-codando com o ChatGPT: o repositório foi criado às 14h34 e o primeiro código entrou às 14h37, “estrutura inicial do VENDE+”.</p>
        <p>A proposta: um marketplace comunitário onde quem compra navega sem cadastro e quem vende cria sua conta, publica anúncios e recebe contatos direto no WhatsApp. Sem intermediário de pagamento, sem complexidade desnecessária. O nome diz tudo — VENDE, a atividade; +, ampliar as possibilidades. Slogan desde o início: <strong>“Compre e venda na sua cidade.”</strong></p>
        <p>Começou focado em Poranga I, Poranga II e Jacarezinho. Em 19 de novembro de 2026, a decisão de expandir para todo o município e a região de Itacoatiara deu origem ao VENDE+ ITA. Em dezembro, a equipe ganhou reforço: a Muse (ARTEX AI) entrou para auditar, endurecer a segurança e preparar o sistema para receber os primeiros vendedores reais.</p>
        <p>Regra de produto do fundador: se uma funcionalidade não torna a compra ou a venda mais simples, ela precisa justificar muito bem sua existência.</p>
        <p>VENDE+ — Marketplace de Itacoatiara-AM. Projeto em desenvolvimento, construído a partir de um problema real da cidade.</p>
        <h2>Linha do tempo</h2>
        <p>06/11/2026 dor identificada · 07/11/2026 primeiro código · 13/11/2026 comprador sem cadastro · 19/11/2026 expansão para a cidade · dezembro/2026 segurança e preparação para vendedores reais.</p>
        <a href={ROUTES.home} className="button outline">Voltar ao início</a>
      </section>}
      {route.name==='indisponivel'&&<Empty title="Página não encontrada" icon="search"><p>Continue explorando as oportunidades locais.</p><a href={ROUTES.home} className="button primary">Voltar ao início</a></Empty>}
    </main>
    {route.name!=='admin'&&<footer className="footer"><div className="container footer-grid"><div><a className="brand" href={ROUTES.home}>VENDE<span>+</span></a><p>Compre e venda na sua cidade.</p><span className="footer-location"><Icon name="pin"/>Itacoatiara, Amazonas</span></div><div><h2>VENDE+ ITA</h2><a href={ROUTES.catalog}>Ver anúncios</a><a href={ROUTES.account}>Minha área</a><a href={ROUTES.history}>Nossa história</a><a href={ROUTES.terms}>Termos e privacidade</a><p>Um produto APOCALYPTIC, projeto em desenvolvimento, sem CNPJ.</p></div><div className="footer-contact"><h2>Acompanhe o criador</h2><p>Siga o Helio no Instagram e acompanhe o VENDE+.</p><div className="footer-socials" aria-label="Redes sociais do criador"><a className="footer-social" href="https://www.instagram.com/ceohelio" target="_blank" rel="noopener noreferrer" aria-label="Instagram pessoal de Helio"><Icon name="instagram"/><span>Instagram</span></a></div></div></div><div className="container footer-bottom"><span>© {new Date().getFullYear()} VENDE+ · APOCALYPTIC</span><span>Compre e venda na sua cidade. Negocie com atenção.</span></div></footer>}
    <nav className="mobile-bottom" aria-label="Atalhos para celular">{MOBILE_NAV.map(({id,label,icon,href})=><a key={id} href={href} aria-current={route.name===id?'page':undefined}><Icon name={icon}/>{label}</a>)}</nav>
    {dialog&&<Modal title={dialog.title} onClose={()=>setDialog(null)}>{dialog.content}</Modal>}
  </div>;
}
