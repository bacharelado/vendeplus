export const catalogQuery=`
SELECT l.id,l.title,l.description,l.price_cents AS priceCents,COALESCE(l.category_label,l.category) AS category,l.condition,
       l.image_url AS image,l.video_id AS videoId,l.fulfillment,l.created_at AS createdAt,
       s.display_name AS seller,s.id AS sellerId,d.neighborhood,1 AS canContact,
       (p.avatar_url LIKE 'https://%' AND length(trim(COALESCE(p.full_name,'')))>=5 AND instr(trim(p.full_name),' ')>0 AND length(trim(a.neighborhood))>0 AND length(trim(COALESCE(p.reference_point,'')))>=3 AND p.social_url LIKE 'https://%' AND p.declaration_accepted_at IS NOT NULL) AS profileComplete,
       COALESCE(s.verified_whatsapp=s.whatsapp,0) AS whatsappVerified,'PUBLICADO' AS status
FROM marketplace_listings l
JOIN marketplace_sellers s ON s.id=l.seller_id
LEFT JOIN marketplace_accounts a ON a.id=s.id
LEFT JOIN marketplace_seller_profiles p ON p.seller_id=s.id
LEFT JOIN marketplace_listing_details d ON d.listing_id=l.id
WHERE l.status='published' AND s.status='approved'
ORDER BY l.created_at DESC,l.id DESC
LIMIT 201
`;
