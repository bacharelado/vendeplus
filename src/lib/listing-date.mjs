export function listingDateLabel(createdAt, now=Date.now()){
  if(!Number.isFinite(createdAt)||createdAt<=0)return '';
  const date=new Date(createdAt*1000),today=new Date(now);
  const start=Date.UTC(today.getFullYear(),today.getMonth(),today.getDate());
  const day=Date.UTC(date.getFullYear(),date.getMonth(),date.getDate());
  const days=Math.max(0,Math.floor((start-day)/86400000));
  if(days===0)return 'Anunciado hoje';
  if(days===1)return 'Anunciado ontem';
  return `Anunciado há ${days} dias`;
}
