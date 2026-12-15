-- 定期スポーツ活動：参加申し込み・出欠・集金管理（Cloudflare D1 / SQLite）
-- すべて IF NOT EXISTS。既存サイトのデータには触れない（専用DB・sports_ 接頭辞）。

CREATE TABLE IF NOT EXISTS sports_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT    NOT NULL,
  event_date  TEXT    NOT NULL,                       -- YYYY-MM-DD (JST)
  start_time  TEXT    NOT NULL,                       -- HH:MM
  end_time    TEXT    NOT NULL,                       -- HH:MM
  location    TEXT    NOT NULL,
  fee         INTEGER NOT NULL CHECK (fee >= 0 AND fee <= 100000),
  capacity    INTEGER CHECK (capacity IS NULL OR (capacity >= 1 AND capacity <= 1000)),
  deadline_at TEXT,                                   -- YYYY-MM-DDTHH:MM (JST)
  note        TEXT    NOT NULL DEFAULT '',
  status      TEXT    NOT NULL DEFAULT 'draft'
              CHECK (status IN ('draft','open','closed','cancelled','finished')),
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sports_events_date ON sports_events (event_date, start_time);

CREATE TABLE IF NOT EXISTS sports_registrations (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id        INTEGER NOT NULL REFERENCES sports_events (id),
  name            TEXT    NOT NULL,
  name_key        TEXT    NOT NULL,                   -- 重複判定用に正規化した名前
  party_size      INTEGER NOT NULL CHECK (party_size >= 1 AND party_size <= 50),   -- 申込人数
  attended_count  INTEGER CHECK (attended_count IS NULL OR (attended_count >= 0 AND attended_count <= 50)), -- 実際の参加人数 (NULL=未確認)
  source          TEXT    NOT NULL CHECK (source IN ('prereg','walkin')),          -- 事前申込 / 当日追加
  created_via     TEXT    NOT NULL CHECK (created_via IN ('web','admin')),
  status          TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  cancelled_by    TEXT,                               -- participant / admin
  paid_amount     INTEGER NOT NULL DEFAULT 0 CHECK (paid_amount >= 0 AND paid_amount <= 10000000), -- 実際に受け取った現金
  waived          INTEGER NOT NULL DEFAULT 0 CHECK (waived IN (0,1)),              -- 支払い不要
  edit_token_hash TEXT,                               -- 本人用変更URLのトークン(SHA-256)
  request_id      TEXT,                               -- 二重送信防止
  note            TEXT    NOT NULL DEFAULT '',
  created_at      TEXT    NOT NULL,
  updated_at      TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sports_reg_event ON sports_registrations (event_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sports_reg_request
  ON sports_registrations (event_id, request_id) WHERE request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_sports_reg_token
  ON sports_registrations (edit_token_hash) WHERE edit_token_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS sports_expenses (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id     INTEGER REFERENCES sports_events (id),  -- NULL=開催に紐づかない支出
  expense_date TEXT    NOT NULL,
  title        TEXT    NOT NULL,
  amount       INTEGER NOT NULL CHECK (amount >= 0 AND amount <= 10000000),
  note         TEXT    NOT NULL DEFAULT '',
  created_at   TEXT    NOT NULL,
  updated_at   TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sports_expenses_event ON sports_expenses (event_id);
CREATE INDEX IF NOT EXISTS idx_sports_expenses_date  ON sports_expenses (expense_date);

CREATE TABLE IF NOT EXISTS sports_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 出欠・入金・設定などの変更履歴（削除しない）
CREATE TABLE IF NOT EXISTS sports_audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  at          TEXT    NOT NULL,
  actor       TEXT    NOT NULL,                       -- admin / participant / system
  action      TEXT    NOT NULL,
  entity_type TEXT    NOT NULL,
  entity_id   INTEGER,
  event_id    INTEGER,
  summary     TEXT    NOT NULL,
  before_json TEXT,
  after_json  TEXT
);
CREATE INDEX IF NOT EXISTS idx_sports_audit_at    ON sports_audit_log (id DESC);
CREATE INDEX IF NOT EXISTS idx_sports_audit_event ON sports_audit_log (event_id);

CREATE TABLE IF NOT EXISTS sports_admin_sessions (
  token_hash   TEXT PRIMARY KEY,
  created_at   INTEGER NOT NULL,                      -- epoch ms
  last_seen_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sports_login_attempts (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT    NOT NULL,
  at      INTEGER NOT NULL                            -- epoch sec（失敗のみ記録）
);
CREATE INDEX IF NOT EXISTS idx_sports_login_attempts ON sports_login_attempts (ip_hash, at);

CREATE TABLE IF NOT EXISTS sports_rate_limits (
  key        TEXT    NOT NULL,
  bucket     INTEGER NOT NULL,
  count      INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,                        -- epoch sec
  PRIMARY KEY (key, bucket)
);
