// Migração de vídeo restrita ao D1 de Preview. Produção nunca é alvo deste script.
const ACCOUNT_ID='3466eb459952187515061f97996a9a17';
const PROJECT='vendeplus';
const REF='refs/heads/feat/seller-dashboard-video-20261116';
if(process.env.GITHUB_REF!==REF)throw Error('Ação bloqueada: branch não autorizada.');
const token=process.env.CLOUDFLARE_API_TOKEN;
if(!token||/[\\r\\n]/.test(token))throw Error('CLOUDFLARE_API_TOKEN indisponível.');
const base='https://api.cloudflare.com/client/v4/accounts/'+ACCOUNT_ID;
async function api(path,method='GET',body){
 const response=await fetch(base+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
  ...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',signal:AbortSignal.timeout(30000)});
 const data=await response.json();
 if(!response.ok||data.success!==true)throw Error('Cloudflare recusou '+method+' '+path.split('?')[0]+' (HTTP '+response.status+')');
 return data.result;
}
function assert(condition,message){if(!condition)throw Error(message)}
async function query(id,sql){
 const result=await api('/d1/database/'+id+'/query','POST',{sql});
 assert(Array.isArray(result)&&result.length>0&&result.every(x=>x.success===true),'Consulta ou alteração de D1 não confirmada.');
 return result[0].results||[];
}
async function inspect(id){
 const fields=(await query(id,"SELECT name FROM pragma_table_info('marketplace_listings')")).map(x=>x.name);
 assert(fields.includes('id')&&fields.includes('seller_id')&&fields.includes('status'),'Tabela de anúncios ausente ou não reconhecida.');
 const count=(await query(id,"SELECT count(*) AS total FROM marketplace_listings"))[0]?.total;
 assert(Number.isSafeInteger(Number(count)),'Não foi possível contar anúncios.');
 return {hasVideo:fields.includes('video_id'),total:Number(count)};
}
const project=await api('/pages/projects/'+PROJECT);
assert(project.name===PROJECT&&project.production_branch==='main','Projeto inesperado.');
const id=project.deployment_configs?.preview?.d1_databases?.MARKETPLACE_DB?.id;
assert(typeof id==='string'&&id.length>5,'D1 de Preview ausente. Nenhuma alteração realizada.');
const db=await api('/d1/database/'+id);
assert(db.uuid===id&&db.name==='vendeplus-preview','D1 não corresponde exatamente ao banco vendeplus-preview. Nenhuma alteração realizada.');
const before=await inspect(id);
const bookmark=await api('/d1/database/'+id+'/time_travel/bookmark');
assert(typeof bookmark?.bookmark==='string'&&bookmark.bookmark.length>10,'Sem ponto de recuperação do Preview. Migração bloqueada.');
console.log(JSON.stringify({environment:'preview',step:'preflight',listingCount:before.total,alreadyMigrated:before.hasVideo}));
if(!before.hasVideo)await query(id,"ALTER TABLE marketplace_listings ADD COLUMN video_id TEXT CHECK(video_id IS NULL OR (length(video_id)=11 AND video_id NOT GLOB '*[^A-Za-z0-9_-]*'))");
const after=await inspect(id);
assert(after.hasVideo&&after.total===before.total,'Falha de verificação de estrutura/contagem do Preview.');
const integrity=await query(id,'PRAGMA quick_check');
assert(integrity.length===1&&Object.values(integrity[0]).includes('ok'),'PRAGMA quick_check falhou.');
const foreign=await query(id,'PRAGMA foreign_key_check');
assert(foreign.length===0,'PRAGMA foreign_key_check falhou.');
console.log(JSON.stringify({environment:'preview',step:'verified',listingCount:after.total,migrated:true}));
