-- 0002_planos_mensagens_senha.sql — planos alimentares (base TACO),
-- histórico de mensagens de WhatsApp e recuperação de senha.
--
-- Convenções (iguais à 0001): IDs UUID em texto; created_at/updated_at
-- ISO 8601 UTC; toda tabela de dados da conta carrega user_id e as
-- consultas do Worker filtram por ele (isolamento por conta).
--
-- Itens do plano guardam um SNAPSHOT do alimento (nome, código TACO e
-- nutrientes por 100 g no momento da inclusão): se a base TACO for
-- atualizada depois, planos já entregues não mudam de valor.
-- Nutriente ausente na TACO (NA/Tr) fica NULL e soma 0 no cálculo.

CREATE TABLE meal_plans (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  patient_id      TEXT NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  goal            TEXT,
  plan_date       TEXT,                   -- "YYYY-MM-DD" (data do plano)
  status          TEXT NOT NULL DEFAULT 'ativo'
                  CHECK (status IN ('ativo', 'arquivado')),
  kcal_goal       REAL,                   -- metas diárias (opcionais)
  protein_goal_g  REAL,
  carbs_goal_g    REAL,
  fat_goal_g      REAL,
  water_goal_ml   INTEGER,
  notes           TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_meal_plans_user_id ON meal_plans (user_id);
CREATE INDEX idx_meal_plans_user_patient ON meal_plans (user_id, patient_id);
CREATE INDEX idx_meal_plans_patient_status ON meal_plans (patient_id, status);

CREATE TABLE meal_plan_meals (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  plan_id     TEXT NOT NULL REFERENCES meal_plans (id) ON DELETE CASCADE,
  name        TEXT NOT NULL,              -- ex.: "Café da manhã"
  meal_time   TEXT,                       -- "HH:MM" ou NULL
  sort_order  INTEGER NOT NULL DEFAULT 0,
  notes       TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_meal_plan_meals_plan ON meal_plan_meals (plan_id, sort_order);
CREATE INDEX idx_meal_plan_meals_user_id ON meal_plan_meals (user_id);

CREATE TABLE meal_plan_items (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  plan_id         TEXT NOT NULL REFERENCES meal_plans (id) ON DELETE CASCADE,
  meal_id         TEXT NOT NULL REFERENCES meal_plan_meals (id) ON DELETE CASCADE,
  taco_code       TEXT,                   -- código do alimento na TACO
  food_name       TEXT NOT NULL,          -- snapshot do nome
  category        TEXT,                   -- snapshot do grupo TACO
  grams           REAL NOT NULL CHECK (grams > 0),
  kcal_100g       REAL,                   -- snapshot por 100 g (NULL = NA/Tr)
  protein_100g    REAL,
  carbs_100g      REAL,
  fat_100g        REAL,
  fiber_100g      REAL,
  sodium_100g_mg  REAL,
  sort_order      INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_meal_plan_items_meal ON meal_plan_items (meal_id, sort_order);
CREATE INDEX idx_meal_plan_items_plan ON meal_plan_items (plan_id);
CREATE INDEX idx_meal_plan_items_user_id ON meal_plan_items (user_id);

-- Histórico de mensagens preparadas para o WhatsApp. O sistema prepara o
-- texto e abre a conversa no WhatsApp da profissional (wa.me); quem envia
-- é ela. O registro guarda o que foi preparado, para consulta depois.
CREATE TABLE message_log (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  patient_id  TEXT NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
  type        TEXT NOT NULL,              -- boas_vindas, lembrete_consulta, ...
  body        TEXT NOT NULL,              -- texto final (já editado, se editou)
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_message_log_user_patient ON message_log (user_id, patient_id, created_at);
CREATE INDEX idx_message_log_user_id ON message_log (user_id);

-- Recuperação de senha: guarda só o SHA-256 (hex) do token enviado por
-- e-mail. Token de uso único, validade curta (1 h), invalidado ao pedir
-- um novo ou ao trocar a senha.
CREATE TABLE password_resets (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TEXT NOT NULL,              -- ISO 8601 UTC
  used_at     TEXT,                       -- preenchido quando o token é usado
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_password_resets_user_id ON password_resets (user_id);

-- Tentativas de recuperação (rate limit por e-mail e por IP), inclusive
-- para e-mails sem conta — a resposta é sempre genérica.
CREATE TABLE password_reset_attempts (
  id          TEXT PRIMARY KEY,
  email       TEXT NOT NULL,              -- normalizado (trim + lowercase)
  ip          TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_reset_attempts_email ON password_reset_attempts (email, created_at);
CREATE INDEX idx_reset_attempts_ip ON password_reset_attempts (ip, created_at);
