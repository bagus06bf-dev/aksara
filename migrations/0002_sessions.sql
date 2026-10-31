CREATE TABLE sessions (
 token_hash TEXT PRIMARY KEY NOT NULL,
 user_id TEXT NOT NULL,
 email TEXT NOT NULL,
 expires INTEGER NOT NULL
);
CREATE INDEX sessions_expiry ON sessions(expires);
