CREATE TABLE vessel_equipment (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    vessel_id uuid NOT NULL REFERENCES vessels(id),
    section text NOT NULL CHECK(section IN ('engine','crew','food','medical','navigation','maintenance')),
    tag varchar(40) NOT NULL CHECK(tag ~ '^[A-Z0-9][A-Z0-9._-]{0,39}$'),
    label varchar(100) NOT NULL CHECK(btrim(label)<>''),
    registered_by text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(vessel_id,tag),
    UNIQUE(vessel_id,id)
);
ALTER TABLE vessel_repairs ADD COLUMN equipment_id uuid,
  ADD CONSTRAINT repair_same_vessel_equipment FOREIGN KEY(vessel_id,equipment_id)
  REFERENCES vessel_equipment(vessel_id,id);
CREATE INDEX repairs_by_equipment ON vessel_repairs(vessel_id,equipment_id)
  WHERE equipment_id IS NOT NULL;
