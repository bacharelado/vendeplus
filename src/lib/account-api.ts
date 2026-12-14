// Chamada única para /api/account/* (área do vendedor e painel admin).
// Mesma semântica que vivia dentro de SellerArea.tsx: JSON, same-origin,
// sem cache, timeout de 20s e erro com a mensagem do servidor.
export async function accountApi(path:string,method='GET',data?:unknown){
 const response=await fetch('/api/account/'+path,{method,credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json',...(data===undefined?{}:{'Content-Type':'application/json'})},body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(20000)});
 let value;try{value=await response.json()}catch{throw new Error('Não foi possível acessar o servidor.')}
 if(!response.ok)throw new Error(typeof value.error==='string'?value.error:'Não foi possível concluir a solicitação.');
 return value;
}
