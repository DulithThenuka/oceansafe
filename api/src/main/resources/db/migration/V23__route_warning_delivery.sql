ALTER TABLE warning_deliveries
    ALTER COLUMN recipient_fix_at DROP NOT NULL,
    ADD COLUMN route_voyage_id uuid REFERENCES voyages(id),
    ADD COLUMN route_version integer,
    ADD COLUMN route_start integer,
    ADD COLUMN route_end integer,
    ADD CONSTRAINT warning_delivery_basis CHECK (
        (recipient_fix_at IS NOT NULL AND route_voyage_id IS NULL AND route_version IS NULL
         AND route_start IS NULL AND route_end IS NULL)
        OR (recipient_fix_at IS NULL AND route_voyage_id IS NOT NULL AND route_version IS NOT NULL
            AND route_start IS NOT NULL AND route_end IS NOT NULL AND route_start >= 1
            AND route_end = route_start + 1 AND distance_nm BETWEEN 0 AND 25)
    );
