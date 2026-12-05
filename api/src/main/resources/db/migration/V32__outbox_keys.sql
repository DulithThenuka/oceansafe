CREATE TABLE outbox_keys (
    username text PRIMARY KEY REFERENCES hazard_ship_accounts(username),
    device_key text NOT NULL
);
