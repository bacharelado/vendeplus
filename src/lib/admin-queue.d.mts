export type AdminSellerLike={name?:string;role?:string;status?:string;whatsapp?:string;contactVerified?:number;profileComplete?:number};
export type SellerAdminState={ready:boolean;verified:boolean;profileComplete:boolean;status:string;priority:number;nextStep:string;needsAction:boolean;statusLabel:string;whatsappLabel:string};
export function sellerAdminState(seller:AdminSellerLike):SellerAdminState;
export function sortSellersForAdmin<T extends AdminSellerLike>(sellers:T[]):T[];
export function adminQueueCounts(sellers:AdminSellerLike[]):{pendingApproval:number;whatsappPending:number;readyToApprove:number;ready:number;suspended:number};
export function sellerWhatsappLink(seller:AdminSellerLike):string;
