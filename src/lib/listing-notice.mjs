export function listingNotice(status){
 return ({published:'Anúncio salvo. Ele já aparece para outras pessoas.',pending:'Anúncio salvo e em verificação. Para ele entrar na vitrine, confirme seu WhatsApp (se ainda não confirmou) e aguarde a análise da equipe — geralmente no mesmo dia.',paused:'Alterações salvas. O anúncio continua pausado.',sold:'Alterações salvas. O anúncio continua marcado como vendido.'})[status]||'Alterações salvas. Atualize a lista para conferir o anúncio.';
}
