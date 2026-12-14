type Row=Record<string,unknown>;
type Statement={bind:(...values:unknown[])=>Statement;first:()=>Promise<Row|null>;run:()=>Promise<unknown>};
export type RateLimitDatabase={prepare:(query:string)=>Statement};

async function hashKey(key:string){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
 return [...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}

// Janela fixa persistida em marketplace_rate_limits. A chave (que pode conter
// IP ou e-mail) só é gravada como hash SHA-256, no mesmo formato já usado
// pelas contagens existentes, então linhas antigas continuam válidas.
export async function consumeRateLimit(db:RateLimitDatabase,key:string,limit:number,windowSeconds=900){
 const now=Math.floor(Date.now()/1000);
 const result=await db.prepare('INSERT INTO marketplace_rate_limits(key,attempts,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN expires_at<=? THEN 1 ELSE attempts+1 END,expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END RETURNING attempts,expires_at').bind(await hashKey(key),now+windowSeconds,now,now).first();
 const attempts=Number(result?.attempts),expiresAt=Number(result?.expires_at);
 if(!(attempts<=limit))
  return {allowed:false,attempts,retryAfterSeconds:Math.max(1,(Number.isFinite(expiresAt)?expiresAt:now+windowSeconds)-now)};
 await db.prepare('DELETE FROM marketplace_rate_limits WHERE expires_at < ?').bind(now).run();
 return {allowed:true,attempts,retryAfterSeconds:0};
}
