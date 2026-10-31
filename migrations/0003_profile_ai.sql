CREATE TABLE writer_profiles (
 owner TEXT PRIMARY KEY NOT NULL,
 display_name TEXT NOT NULL DEFAULT 'Ruang Penulis',
 pen_name TEXT NOT NULL DEFAULT '',
 bio TEXT NOT NULL DEFAULT '',
 instructions TEXT NOT NULL DEFAULT '',
 revision INTEGER NOT NULL DEFAULT 1,
 updated TEXT NOT NULL
);
CREATE TABLE ai_requests (
 id TEXT PRIMARY KEY NOT NULL,
 owner TEXT NOT NULL,
 created INTEGER NOT NULL
);
CREATE INDEX ai_requests_owner_time ON ai_requests(owner,created);
