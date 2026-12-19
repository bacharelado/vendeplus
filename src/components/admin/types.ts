// Tipos e contrato de ações do painel admin.
// As seções recebem AdminActions e não conhecem o SellerArea: quem executa,
// avisa e recarrega é o AdminPanel (senha/reauth M4 mora lá).
export type AdminStats={sellers:number;published:number;reports:number;listings:number;visitsToday:number;visitsTotal:number;devicesToday:number;devicesTotal:number;contactClicksToday:number;contactClicksTotal:number};
export type AdminSeller={id:string;name:string;email:string;neighborhood:string;role:string;status:string;whatsapp:string;contactVerified:number;profileComplete?:number;emailVerified?:number};
export type AdminListing={id:number;title:string;status:string;seller:string};
export type AdminOffer={id:number;title:string;description:string;status:string;seller?:string;whatsapp?:string;sellerStatus?:string;contactVerified?:number;videoId?:string|null};
export type AdminAutoPublished={eventId:number;listingId:number;publishedAt:number;title:string;priceCents:number|null;category:string;status:string;seller:string;neighborhood?:string|null};
export type AdminReport={id:number;kind:'seller'|'listing';listingId:number|null;reason:string;details:string;title:string;listingStatus:string;createdAt:number;sellerId?:string;decision?:string;resolvedAt?:number;resolvedBy?:string};

export type AdminActions={
 busy:boolean;
 execute:(fn:()=>Promise<void>)=>void;
 refresh:()=>Promise<void>;
 notify:(message:string)=>void;
 password:string;
 clearPassword:()=>void;
 askPassword:(action:string)=>void;
};

export const listingStatusLabels:Record<string,string>={pending:'Em verificação',published:'Publicado',paused:'Pausado',sold:'Vendido',rejected:'Não aprovado',removed:'Removido'};
