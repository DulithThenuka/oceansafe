INSERT INTO harbors(name) VALUES ('Galle'), ('Mirissa'), ('Negombo'), ('Trincomalee');
INSERT INTO vessels(registration_number,vessel_name,vessel_type,home_harbor_id,status)
SELECT number, vessel, kind, harbors.id, state FROM (VALUES
 ('DEMO-041','Southern Star','FISHING_BOAT','Galle','ACTIVE'),
 ('DEMO-042','Reef Surveyor','RESEARCH','Trincomalee','ACTIVE'),
 ('DEMO-043','Harbor Sentinel','PATROL','Negombo','MAINTENANCE'),
 ('DEMO-044','Silver Tide','FISHING_BOAT','Mirissa','ACTIVE')
) AS fleet(number,vessel,kind,harbor,state) JOIN harbors ON harbors.name = fleet.harbor;
