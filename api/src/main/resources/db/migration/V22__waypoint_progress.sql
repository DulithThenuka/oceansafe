ALTER TABLE voyages ADD COLUMN reached_waypoint integer NOT NULL DEFAULT 0
    CHECK(reached_waypoint BETWEEN 0 AND 100);
