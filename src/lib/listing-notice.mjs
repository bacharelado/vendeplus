export function listingNotice(status){
 return ({published:'Anúncio salvo. Ele já aparece para outras pessoas.',pending:'Anúncio salvo e em verificação. Para ele entrar na vitrine, confirme seu e-mail e complete seu perfil (se ainda não confirmou), adicione uma foto e confira preço e descrição: anúncio dentro das regras entra sozinho; o que fugir delas passa pela análise da equipe.',paused:'Alterações salvas. O anúncio continua pausado.',sold:'Alterações salvas. O anúncio continua marcado como vendido.'})[status]||'Alterações salvas. Atualize a lista para conferir o anúncio.';
}

