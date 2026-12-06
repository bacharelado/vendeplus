CREATE TRIGGER IF NOT EXISTS marketplace_listing_active_limit_insert
BEFORE INSERT ON marketplace_listings
WHEN NEW.status NOT IN ('removed','sold')
 AND (SELECT COUNT(*) FROM marketplace_listings
      WHERE seller_id=NEW.seller_id AND status NOT IN ('removed','sold')) >= 50
BEGIN
  SELECT RAISE(ABORT,'seller_listing_limit');
END;

CREATE TRIGGER IF NOT EXISTS marketplace_listing_active_limit_update
BEFORE UPDATE OF seller_id,status ON marketplace_listings
WHEN NEW.status NOT IN ('removed','sold')
 AND (OLD.status IN ('removed','sold') OR NEW.seller_id!=OLD.seller_id)
 AND (SELECT COUNT(*) FROM marketplace_listings
      WHERE seller_id=NEW.seller_id
        AND id!=OLD.id
        AND status NOT IN ('removed','sold')) >= 50
BEGIN
  SELECT RAISE(ABORT,'seller_listing_limit');
END;
