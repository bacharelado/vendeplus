export function moderateOffer(title:string,description:string):'review'|'allow'{
 const normalized=(title+' '+description).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
 // Itens restritos e frases clássicas de golpe (pagamento antes de ver o
 // produto, lucro garantido, cartão de terceiro). Sinalizar não bloqueia:
 // o anúncio fica `pending` para análise manual.
 const restricted=/(?:arma de fogo|munic(?:ao|oes)|documentos? falsos?|contas? bancarias? para venda|cigarros? eletronicos?|drogas? ilicitas?|pagamento (?:antecipado|adiantado)|pix (?:antes|antecipado)|deposito antecipado|transferencia antecipada|pague antes|sinal para reservar|cart(?:ao|oes) clonados?|dinheiro facil|lucro garantido|renda garantida|emprestimo (?:sem consulta|garantido))/;
 return restricted.test(normalized)?'review':'allow';
}

