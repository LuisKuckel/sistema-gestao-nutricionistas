-- 0001_init.sql — schema inicial do sistema de gestão para nutricionistas.
--
-- Convenções:
--   * IDs são UUIDs em texto (crypto.randomUUID() no Worker).
--   * Dinheiro é inteiro em centavos (amount_cents).
--   * Datas de calendário (birth_date, due_date) são texto "YYYY-MM-DD".
--   * starts_at é datetime local ingênuo normalizado "YYYY-MM-DDTHH:MM"
--     (sem fuso; ordenação/comparação lexicográfica funciona).
--   * created_at/updated_at/expires_at são ISO 8601 em UTC.
--   * Excluir um paciente exclui suas consultas e pagamentos
--     (ON DELETE CASCADE; o Worker também apaga manualmente em batch,
--     para não depender só da imposição de FK do ambiente).
--   * sessions guarda apenas o SHA-256 (hex) do token do cookie.

CREATE TABLE users (
  id                  TEXT PRIMARY KEY,
  name                TEXT NOT NULL,
  email               TEXT NOT NULL UNIQUE, -- normalizado: trim + lowercase
  password_hash       TEXT NOT NULL,        -- PBKDF2-SHA256, base64
  password_salt       TEXT NOT NULL,        -- 16 bytes aleatórios, base64
  password_iterations INTEGER NOT NULL,     -- guardado p/ poder evoluir
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,              -- SHA-256 hex do token do cookie
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,                 -- ISO 8601 UTC
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_sessions_user_id ON sessions (user_id);
CREATE INDEX idx_sessions_expires_at ON sessions (expires_at);

CREATE TABLE patients (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name              TEXT NOT NULL,
  phone             TEXT,
  email             TEXT,
  birth_date        TEXT,                   -- "YYYY-MM-DD"
  goal              TEXT,
  allergies         TEXT,
  notes             TEXT,
  status            TEXT NOT NULL DEFAULT 'ativo'
                    CHECK (status IN ('ativo', 'inativo')),
  initial_weight_kg REAL,
  current_weight_kg REAL,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_patients_user_id ON patients (user_id);
CREATE INDEX idx_patients_user_name ON patients (user_id, name);

CREATE TABLE appointments (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  patient_id TEXT NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
  starts_at  TEXT NOT NULL,                 -- "YYYY-MM-DDTHH:MM" (local ingênuo)
  type       TEXT NOT NULL DEFAULT 'presencial'
             CHECK (type IN ('presencial', 'online')),
  status     TEXT NOT NULL DEFAULT 'agendada'
             CHECK (status IN ('agendada', 'realizada', 'cancelada')),
  notes      TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_appointments_user_id ON appointments (user_id);
CREATE INDEX idx_appointments_user_starts ON appointments (user_id, starts_at);
CREATE INDEX idx_appointments_patient_id ON appointments (patient_id);

CREATE TABLE payments (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  patient_id   TEXT REFERENCES patients (id) ON DELETE CASCADE, -- pode ser NULL
  description  TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  due_date     TEXT NOT NULL,               -- "YYYY-MM-DD"
  status       TEXT NOT NULL DEFAULT 'pendente'
               CHECK (status IN ('pago', 'pendente')),
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_payments_user_id ON payments (user_id);
CREATE INDEX idx_payments_user_status_due ON payments (user_id, status, due_date);
CREATE INDEX idx_payments_patient_id ON payments (patient_id);
