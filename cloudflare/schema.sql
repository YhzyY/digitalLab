CREATE TABLE IF NOT EXISTS ilab_students (
  student_key TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  credentials TEXT NOT NULL,
  attempt TEXT NOT NULL,
  lease TEXT,
  lease_until INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS ilab_sessions (
  digest TEXT PRIMARY KEY,
  student_key TEXT NOT NULL REFERENCES ilab_students(student_key),
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ilab_sessions_expiry ON ilab_sessions(expires_at);
CREATE TABLE IF NOT EXISTS ilab_history (
  origin_id TEXT PRIMARY KEY,
  student_key TEXT NOT NULL REFERENCES ilab_students(student_key),
  attempt TEXT NOT NULL
);
