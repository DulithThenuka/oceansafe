ALTER TABLE voyage_assistance ADD COLUMN bandage_boxes integer
    CHECK (bandage_boxes IS NULL OR (category='Medical supplies' AND bandage_boxes>0));
CREATE TABLE bandage_batches (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code varchar(80) NOT NULL,
    expiry date NOT NULL,
    UNIQUE(code,expiry)
);
CREATE TABLE bandage_counts (
    vessel_id uuid NOT NULL REFERENCES vessels(id),
    batch_id uuid NOT NULL REFERENCES bandage_batches(id),
    boxes bigint NOT NULL CHECK(boxes>=0),
    PRIMARY KEY(vessel_id,batch_id)
);
ALTER TABLE assistance_dispatch ADD COLUMN batch_id uuid REFERENCES bandage_batches(id);
CREATE INDEX dispatch_bandage_batches ON assistance_dispatch(support_id,batch_id) WHERE batch_id IS NOT NULL;

CREATE VIEW bandage_inventory AS
SELECT c.vessel_id,b.id AS batch_id,b.code,b.expiry,c.boxes,r.reserved,
    greatest(0,c.boxes-r.reserved) AS available,
    b.expiry-(current_timestamp AT TIME ZONE 'Asia/Colombo')::date AS days_left
FROM bandage_counts c JOIN bandage_batches b ON b.id=c.batch_id
CROSS JOIN LATERAL (SELECT coalesce(sum(a.bandage_boxes),0) AS reserved
    FROM assistance_dispatch d JOIN voyage_assistance a ON a.id=d.request_id
    WHERE d.support_id=c.vessel_id AND d.batch_id=c.batch_id AND d.state IN ('Assigned','Underway')) r;

-- Receipt retries preserve the first confirmation and credit the batch exactly once.
CREATE FUNCTION receive_bandage_boxes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO bandage_counts(vessel_id,batch_id,boxes)
    SELECT t.vessel_id,d.batch_id,NEW.bandage_boxes FROM assistance_dispatch d
    JOIN voyages t ON t.id=NEW.voyage_id
    WHERE d.request_id=NEW.id AND d.state='Handed over' AND d.batch_id IS NOT NULL
    ON CONFLICT(vessel_id,batch_id) DO UPDATE SET boxes=bandage_counts.boxes+excluded.boxes;
    RETURN NEW;
END $$;
CREATE TRIGGER credit_bandages AFTER UPDATE OF confirmed_at ON voyage_assistance FOR EACH ROW
WHEN (OLD.confirmed_at IS NULL AND NEW.confirmed_at IS NOT NULL AND NEW.bandage_boxes IS NOT NULL)
EXECUTE FUNCTION receive_bandage_boxes();
