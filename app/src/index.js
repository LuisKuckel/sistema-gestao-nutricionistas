// index.js — Worker do sistema de gestão para nutricionistas.
//
// Serve os assets estáticos de app/public (binding ASSETS) e trata
// /api/* antes de cair nos assets (ver run_worker_first no wrangler.toml;
// aqui, qualquer caminho fora de /api/ é repassado ao ASSETS).
//
// Contrato da API:
//   * Erros: JSON {"error": "mensagem em português"}.
//   * Dinheiro em centavos (inteiro). Datas "YYYY-MM-DD" ou null;
//     startsAt "YYYY-MM-DDTHH:MM" (local ingênuo); createdAt/updatedAt ISO UTC.
//   * Auth por cookie de sessão (ver auth.js). Rotas protegidas filtram
//     por user_id da sessão; registro de outro usuário responde 404.
//   * PUT aceita atualização parcial: só os campos presentes no corpo mudam
//     (enviar o objeto completo também funciona; null limpa o campo).

import {
  HttpError,
  json,
  errorJson,
  readJsonBody,
  has,
  isValidEmail,
  normalizeEmail,
  isValidDateString,
  isValidMonthString,
  normalizeStartsAt,
  nextDay,
  nowIso,
  requiredString,
  optionalString,
  enumValue,
} from './http.js';
import {
  hashPassword,
  verifyPassword,
  dummyVerify,
  createSession,
  getSessionUser,
  requireUser,
  destroySession,
  sessionCookie,
  clearSessionCookie,
} from './auth.js';
import {
  searchFoods,
  listMealPlans,
  createMealPlan,
  getMealPlan,
  updateMealPlan,
  deleteMealPlan,
  duplicateMealPlan,
  shareMealPlanText,
} from './plans.js';
import { messageTemplates, logMessage, listMessages } from './messages.js';
import { forgotPassword, resetPassword } from './password-reset.js';

// ---------------------------------------------------------------------------
// Mapeadores linha do banco (snake_case) -> API (camelCase)
// ---------------------------------------------------------------------------

function publicUser(row) {
  return { id: row.id, name: row.name, email: row.email };
}

function patientFromRow(row) {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    birthDate: row.birth_date,
    goal: row.goal,
    allergies: row.allergies,
    notes: row.notes,
    status: row.status,
    initialWeightKg: row.initial_weight_kg,
    currentWeightKg: row.current_weight_kg,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function appointmentFromRow(row) {
  const appointment = {
    id: row.id,
    patientId: row.patient_id,
    startsAt: row.starts_at,
    type: row.type,
    status: row.status,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (row.patient_name !== undefined) appointment.patientName = row.patient_name;
  return appointment;
}

function paymentFromRow(row) {
  const payment = {
    id: row.id,
    patientId: row.patient_id,
    description: row.description,
    amountCents: row.amount_cents,
    dueDate: row.due_date,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (row.patient_name !== undefined) payment.patientName = row.patient_name;
  return payment;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

async function register(request, env) {
  const body = await readJsonBody(request);
  const name = requiredString(body.name, {
    min: 2,
    max: 120,
    message: 'Informe um nome válido (2 a 120 caracteres).',
  });
  if (typeof body.email !== 'string' || !isValidEmail(body.email.trim())) {
    throw new HttpError(400, 'Informe um e-mail válido.');
  }
  const email = normalizeEmail(body.email);
  if (
    typeof body.password !== 'string' ||
    body.password.length < 8 ||
    body.password.length > 128
  ) {
    throw new HttpError(400, 'A senha deve ter entre 8 e 128 caracteres.');
  }

  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?')
    .bind(email)
    .first();
  if (existing) throw new HttpError(409, 'Já existe uma conta com este e-mail.');

  const { hash, salt, iterations } = await hashPassword(body.password);
  const user = { id: crypto.randomUUID(), name, email };
  const now = nowIso();
  try {
    await env.DB.prepare(
      `INSERT INTO users (id, name, email, password_hash, password_salt,
                          password_iterations, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(user.id, name, email, hash, salt, iterations, now, now)
      .run();
  } catch (err) {
    // Corrida entre o SELECT acima e o INSERT: o UNIQUE do banco decide.
    if (String(err && err.message).includes('UNIQUE')) {
      throw new HttpError(409, 'Já existe uma conta com este e-mail.');
    }
    throw err;
  }

  const token = await createSession(env, user.id);
  return json({ user }, 201, { 'Set-Cookie': sessionCookie(request, token) });
}

async function login(request, env) {
  const body = await readJsonBody(request);
  const email =
    typeof body.email === 'string' ? normalizeEmail(body.email) : '';
  const password = typeof body.password === 'string' ? body.password : '';

  const row = email
    ? await env.DB.prepare(
        `SELECT id, name, email, password_hash, password_salt, password_iterations
           FROM users WHERE email = ?`,
      )
        .bind(email)
        .first()
    : null;

  // Erro genérico (e tempo de resposta parecido) para e-mail inexistente
  // e senha errada: não revela se a conta existe.
  if (!row) {
    await dummyVerify(password);
    throw new HttpError(401, 'E-mail ou senha incorretos.');
  }
  if (!(await verifyPassword(password, row))) {
    throw new HttpError(401, 'E-mail ou senha incorretos.');
  }

  const token = await createSession(env, row.id);
  return json({ user: publicUser(row) }, 200, {
    'Set-Cookie': sessionCookie(request, token),
  });
}

async function logout(request, env) {
  await destroySession(request, env);
  return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie(request) });
}

async function me(request, env) {
  const user = await getSessionUser(request, env);
  if (!user) throw new HttpError(401, 'Não autenticado.');
  return json({ user: publicUser(user) });
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

async function dashboard(request, env) {
  const user = await requireUser(request, env);
  const url = new URL(request.url);
  const todayUtc = nowIso().slice(0, 10);
  const date = url.searchParams.get('date') || todayUtc;
  const month = url.searchParams.get('month') || todayUtc.slice(0, 7);
  if (!isValidDateString(date)) {
    throw new HttpError(400, 'Parâmetro date inválido (esperado YYYY-MM-DD).');
  }
  if (!isValidMonthString(month)) {
    throw new HttpError(400, 'Parâmetro month inválido (esperado YYYY-MM).');
  }

  const [active, today, upcoming, receivable, received, pending] =
    await env.DB.batch([
      env.DB.prepare(
        "SELECT COUNT(*) AS n FROM patients WHERE user_id = ? AND status = 'ativo'",
      ).bind(user.id),
      // Consultas do dia que não foram canceladas (agendadas + realizadas).
      env.DB.prepare(
        `SELECT COUNT(*) AS n FROM appointments
          WHERE user_id = ? AND status != 'cancelada'
            AND starts_at >= ? AND starts_at < ?`,
      ).bind(user.id, `${date}T00:00`, `${nextDay(date)}T00:00`),
      env.DB.prepare(
        `SELECT a.*, p.name AS patient_name
           FROM appointments a
           JOIN patients p ON p.id = a.patient_id
          WHERE a.user_id = ? AND a.status = 'agendada' AND a.starts_at >= ?
          ORDER BY a.starts_at ASC
          LIMIT 5`,
      ).bind(user.id, `${date}T00:00`),
      env.DB.prepare(
        `SELECT COALESCE(SUM(amount_cents), 0) AS total FROM payments
          WHERE user_id = ? AND status = 'pendente'`,
      ).bind(user.id),
      env.DB.prepare(
        `SELECT COALESCE(SUM(amount_cents), 0) AS total FROM payments
          WHERE user_id = ? AND status = 'pago' AND substr(due_date, 1, 7) = ?`,
      ).bind(user.id, month),
      env.DB.prepare(
        `SELECT COUNT(*) AS n FROM payments
          WHERE user_id = ? AND status = 'pendente'`,
      ).bind(user.id),
    ]);

  return json({
    activePatients: active.results[0].n,
    appointmentsToday: today.results[0].n,
    upcomingAppointments: upcoming.results.map(appointmentFromRow),
    receivableCents: receivable.results[0].total,
    receivedMonthCents: received.results[0].total,
    pendingPayments: pending.results[0].n,
  });
}

// ---------------------------------------------------------------------------
// Pacientes
// ---------------------------------------------------------------------------

const PATIENT_COLUMNS =
  'id, user_id, name, phone, email, birth_date, goal, allergies, notes, status, ' +
  'initial_weight_kg, current_weight_kg, created_at, updated_at';

function parseWeight(value, label) {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'string' ? Number(value) : value;
  if (typeof num !== 'number' || !Number.isFinite(num) || num < 20 || num > 500) {
    throw new HttpError(400, `O campo ${label} deve ser um peso entre 20 e 500 kg.`);
  }
  return num;
}

// Valida o corpo e devolve os campos em snake_case prontos para o SQL.
// partial=true (PUT): só valida/devolve o que veio no corpo.
function parsePatientInput(body, partial) {
  const out = {};
  const include = (key) => !partial || has(body, key);

  if (include('name')) {
    out.name = requiredString(body.name, {
      min: 2,
      max: 160,
      message: 'Informe o nome do paciente (2 a 160 caracteres).',
    });
  }
  if (include('phone')) out.phone = optionalString(body.phone, { max: 30, label: 'telefone' });
  if (include('email')) {
    const email = optionalString(body.email, { max: 254, label: 'e-mail' });
    if (email !== null && !isValidEmail(email)) {
      throw new HttpError(400, 'Informe um e-mail válido para o paciente.');
    }
    out.email = email === null ? null : normalizeEmail(email);
  }
  if (include('birthDate')) {
    const birthDate = optionalString(body.birthDate, { max: 10, label: 'data de nascimento' });
    if (birthDate !== null && !isValidDateString(birthDate)) {
      throw new HttpError(400, 'Data de nascimento inválida (esperado YYYY-MM-DD).');
    }
    out.birth_date = birthDate;
  }
  if (include('goal')) out.goal = optionalString(body.goal, { max: 200, label: 'objetivo' });
  if (include('allergies')) {
    out.allergies = optionalString(body.allergies, { max: 500, label: 'alergias' });
  }
  if (include('notes')) out.notes = optionalString(body.notes, { max: 2000, label: 'observações' });
  if (include('status')) {
    out.status =
      body.status === undefined && !partial
        ? 'ativo'
        : enumValue(body.status, ['ativo', 'inativo'], 'Status do paciente inválido.');
  }
  if (include('initialWeightKg')) out.initial_weight_kg = parseWeight(body.initialWeightKg, 'peso inicial');
  if (include('currentWeightKg')) out.current_weight_kg = parseWeight(body.currentWeightKg, 'peso atual');
  return out;
}

async function getOwnPatient(env, userId, patientId) {
  const row = await env.DB.prepare(
    `SELECT ${PATIENT_COLUMNS} FROM patients WHERE id = ? AND user_id = ?`,
  )
    .bind(patientId, userId)
    .first();
  if (!row) throw new HttpError(404, 'Paciente não encontrado.');
  return row;
}

async function listPatients(request, env) {
  const user = await requireUser(request, env);
  const q = (new URL(request.url).searchParams.get('q') || '').trim();
  let stmt;
  if (q) {
    // Escapa curingas do LIKE para a busca ser literal.
    const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    stmt = env.DB.prepare(
      `SELECT ${PATIENT_COLUMNS} FROM patients
        WHERE user_id = ?
          AND (name LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\')
        ORDER BY name COLLATE NOCASE ASC`,
    ).bind(user.id, pattern, pattern, pattern);
  } else {
    stmt = env.DB.prepare(
      `SELECT ${PATIENT_COLUMNS} FROM patients
        WHERE user_id = ? ORDER BY name COLLATE NOCASE ASC`,
    ).bind(user.id);
  }
  const { results } = await stmt.all();
  return json({ patients: results.map(patientFromRow) });
}

async function createPatient(request, env) {
  const user = await requireUser(request, env);
  const fields = parsePatientInput(await readJsonBody(request), false);
  const now = nowIso();
  const row = {
    id: crypto.randomUUID(),
    user_id: user.id,
    phone: null,
    email: null,
    birth_date: null,
    goal: null,
    allergies: null,
    notes: null,
    initial_weight_kg: null,
    current_weight_kg: null,
    ...fields,
    created_at: now,
    updated_at: now,
  };
  await env.DB.prepare(
    `INSERT INTO patients (id, user_id, name, phone, email, birth_date, goal,
                           allergies, notes, status, initial_weight_kg,
                           current_weight_kg, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      row.id, row.user_id, row.name, row.phone, row.email, row.birth_date,
      row.goal, row.allergies, row.notes, row.status, row.initial_weight_kg,
      row.current_weight_kg, row.created_at, row.updated_at,
    )
    .run();
  return json({ patient: patientFromRow(row) }, 201);
}

async function getPatient(request, env, id) {
  const user = await requireUser(request, env);
  const row = await getOwnPatient(env, user.id, id);
  return json({ patient: patientFromRow(row) });
}

async function updatePatient(request, env, id) {
  const user = await requireUser(request, env);
  await getOwnPatient(env, user.id, id); // 404 se não existe ou é de outro usuário
  const fields = parsePatientInput(await readJsonBody(request), true);
  const now = nowIso();
  const assignments = Object.keys(fields).map((col) => `${col} = ?`);
  assignments.push('updated_at = ?');
  await env.DB.prepare(
    `UPDATE patients SET ${assignments.join(', ')} WHERE id = ? AND user_id = ?`,
  )
    .bind(...Object.values(fields), now, id, user.id)
    .run();
  const row = await getOwnPatient(env, user.id, id);
  return json({ patient: patientFromRow(row) });
}

async function deletePatient(request, env, id) {
  const user = await requireUser(request, env);
  await getOwnPatient(env, user.id, id);
  // Excluir o paciente exclui consultas e pagamentos dele. O schema tem
  // ON DELETE CASCADE, mas apagamos manualmente em batch para garantir
  // o comportamento mesmo se a imposição de FK estiver desligada.
  await env.DB.batch([
    env.DB.prepare('DELETE FROM appointments WHERE patient_id = ? AND user_id = ?')
      .bind(id, user.id),
    env.DB.prepare('DELETE FROM payments WHERE patient_id = ? AND user_id = ?')
      .bind(id, user.id),
    env.DB.prepare(
      `DELETE FROM meal_plan_items WHERE user_id = ? AND plan_id IN
         (SELECT id FROM meal_plans WHERE patient_id = ? AND user_id = ?)`,
    ).bind(user.id, id, user.id),
    env.DB.prepare(
      `DELETE FROM meal_plan_meals WHERE user_id = ? AND plan_id IN
         (SELECT id FROM meal_plans WHERE patient_id = ? AND user_id = ?)`,
    ).bind(user.id, id, user.id),
    env.DB.prepare('DELETE FROM meal_plans WHERE patient_id = ? AND user_id = ?')
      .bind(id, user.id),
    env.DB.prepare('DELETE FROM message_log WHERE patient_id = ? AND user_id = ?')
      .bind(id, user.id),
    env.DB.prepare('DELETE FROM patients WHERE id = ? AND user_id = ?')
      .bind(id, user.id),
  ]);
  return json({ ok: true });
}

// ---------------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------------

const APPOINTMENT_SELECT =
  'SELECT a.*, p.name AS patient_name FROM appointments a ' +
  'JOIN patients p ON p.id = a.patient_id';

async function assertOwnPatientId(env, userId, patientId) {
  if (typeof patientId !== 'string' || patientId === '') {
    throw new HttpError(400, 'Informe o paciente da consulta.');
  }
  const row = await env.DB.prepare(
    'SELECT id FROM patients WHERE id = ? AND user_id = ?',
  )
    .bind(patientId, userId)
    .first();
  if (!row) throw new HttpError(404, 'Paciente não encontrado.');
  return patientId;
}

function parseAppointmentInput(body, partial) {
  const out = {};
  const include = (key) => !partial || has(body, key);

  if (include('startsAt')) {
    const startsAt = normalizeStartsAt(body.startsAt);
    if (!startsAt) {
      throw new HttpError(400, 'Informe uma data e hora válidas para a consulta.');
    }
    out.starts_at = startsAt;
  }
  if (include('type')) {
    out.type =
      body.type === undefined && !partial
        ? 'presencial'
        : enumValue(body.type, ['presencial', 'online'], 'Tipo de consulta inválido.');
  }
  if (has(body, 'status')) {
    out.status = enumValue(
      body.status,
      ['agendada', 'realizada', 'cancelada'],
      'Status de consulta inválido.',
    );
  }
  if (include('notes')) {
    out.notes = optionalString(body.notes, { max: 2000, label: 'observações' });
  }
  return out;
}

async function listAppointments(request, env) {
  const user = await requireUser(request, env);
  const params = new URL(request.url).searchParams;
  const from = params.get('from');
  const to = params.get('to');
  const status = params.get('status');

  const conditions = ['a.user_id = ?'];
  const binds = [user.id];
  if (from) {
    if (!isValidDateString(from)) {
      throw new HttpError(400, 'Parâmetro from inválido (esperado YYYY-MM-DD).');
    }
    conditions.push('a.starts_at >= ?');
    binds.push(`${from}T00:00`);
  }
  if (to) {
    if (!isValidDateString(to)) {
      throw new HttpError(400, 'Parâmetro to inválido (esperado YYYY-MM-DD).');
    }
    conditions.push('a.starts_at < ?');
    binds.push(`${nextDay(to)}T00:00`);
  }
  if (status) {
    enumValue(status, ['agendada', 'realizada', 'cancelada'], 'Status de consulta inválido.');
    conditions.push('a.status = ?');
    binds.push(status);
  }

  const { results } = await env.DB.prepare(
    `${APPOINTMENT_SELECT} WHERE ${conditions.join(' AND ')} ORDER BY a.starts_at ASC`,
  )
    .bind(...binds)
    .all();
  return json({ appointments: results.map(appointmentFromRow) });
}

async function createAppointment(request, env) {
  const user = await requireUser(request, env);
  const body = await readJsonBody(request);
  const patientId = await assertOwnPatientId(env, user.id, body.patientId);
  const fields = parseAppointmentInput(body, false);
  const now = nowIso();
  const row = {
    id: crypto.randomUUID(),
    user_id: user.id,
    patient_id: patientId,
    status: 'agendada',
    notes: null,
    ...fields,
    created_at: now,
    updated_at: now,
  };
  await env.DB.prepare(
    `INSERT INTO appointments (id, user_id, patient_id, starts_at, type, status,
                               notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      row.id, row.user_id, row.patient_id, row.starts_at, row.type, row.status,
      row.notes, row.created_at, row.updated_at,
    )
    .run();
  const created = await env.DB.prepare(`${APPOINTMENT_SELECT} WHERE a.id = ?`)
    .bind(row.id)
    .first();
  return json({ appointment: appointmentFromRow(created) }, 201);
}

async function getOwnAppointment(env, userId, id) {
  const row = await env.DB.prepare(
    `${APPOINTMENT_SELECT} WHERE a.id = ? AND a.user_id = ?`,
  )
    .bind(id, userId)
    .first();
  if (!row) throw new HttpError(404, 'Consulta não encontrada.');
  return row;
}

async function updateAppointment(request, env, id) {
  const user = await requireUser(request, env);
  await getOwnAppointment(env, user.id, id);
  const body = await readJsonBody(request);
  const fields = parseAppointmentInput(body, true);
  if (has(body, 'patientId')) {
    fields.patient_id = await assertOwnPatientId(env, user.id, body.patientId);
  }
  const now = nowIso();
  const assignments = Object.keys(fields).map((col) => `${col} = ?`);
  assignments.push('updated_at = ?');
  await env.DB.prepare(
    `UPDATE appointments SET ${assignments.join(', ')} WHERE id = ? AND user_id = ?`,
  )
    .bind(...Object.values(fields), now, id, user.id)
    .run();
  const row = await getOwnAppointment(env, user.id, id);
  return json({ appointment: appointmentFromRow(row) });
}

async function deleteAppointment(request, env, id) {
  const user = await requireUser(request, env);
  await getOwnAppointment(env, user.id, id);
  await env.DB.prepare('DELETE FROM appointments WHERE id = ? AND user_id = ?')
    .bind(id, user.id)
    .run();
  return json({ ok: true });
}

// ---------------------------------------------------------------------------
// Financeiro (pagamentos)
// ---------------------------------------------------------------------------

const PAYMENT_SELECT =
  'SELECT pay.*, p.name AS patient_name FROM payments pay ' +
  'LEFT JOIN patients p ON p.id = pay.patient_id';

function parsePaymentInput(body, partial) {
  const out = {};
  const include = (key) => !partial || has(body, key);

  if (include('description')) {
    out.description = requiredString(body.description, {
      min: 2,
      max: 200,
      message: 'Informe uma descrição válida (2 a 200 caracteres).',
    });
  }
  if (include('amountCents')) {
    const amount = body.amountCents;
    if (
      typeof amount !== 'number' ||
      !Number.isInteger(amount) ||
      amount <= 0 ||
      amount > 100_000_000
    ) {
      throw new HttpError(400, 'Informe um valor válido (em centavos, maior que zero).');
    }
    out.amount_cents = amount;
  }
  if (include('dueDate')) {
    if (!isValidDateString(body.dueDate)) {
      throw new HttpError(400, 'Informe uma data de vencimento válida (YYYY-MM-DD).');
    }
    out.due_date = body.dueDate;
  }
  if (include('status')) {
    out.status =
      body.status === undefined && !partial
        ? 'pendente'
        : enumValue(body.status, ['pago', 'pendente'], 'Status de pagamento inválido.');
  }
  return out;
}

// patientId de pagamento pode ser null (lançamento avulso); se vier um id,
// precisa ser paciente do próprio usuário.
async function parsePaymentPatientId(env, userId, value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Paciente inválido.');
  }
  const row = await env.DB.prepare(
    'SELECT id FROM patients WHERE id = ? AND user_id = ?',
  )
    .bind(value, userId)
    .first();
  if (!row) throw new HttpError(404, 'Paciente não encontrado.');
  return value;
}

async function listPayments(request, env) {
  const user = await requireUser(request, env);
  const status = new URL(request.url).searchParams.get('status');
  const conditions = ['pay.user_id = ?'];
  const binds = [user.id];
  if (status) {
    enumValue(status, ['pago', 'pendente'], 'Status de pagamento inválido.');
    conditions.push('pay.status = ?');
    binds.push(status);
  }
  const { results } = await env.DB.prepare(
    `${PAYMENT_SELECT} WHERE ${conditions.join(' AND ')}
      ORDER BY pay.due_date DESC, pay.created_at DESC`,
  )
    .bind(...binds)
    .all();
  return json({ payments: results.map(paymentFromRow) });
}

async function createPayment(request, env) {
  const user = await requireUser(request, env);
  const body = await readJsonBody(request);
  const patientId = await parsePaymentPatientId(env, user.id, body.patientId);
  const fields = parsePaymentInput(body, false);
  const now = nowIso();
  const row = {
    id: crypto.randomUUID(),
    user_id: user.id,
    patient_id: patientId,
    ...fields,
    created_at: now,
    updated_at: now,
  };
  await env.DB.prepare(
    `INSERT INTO payments (id, user_id, patient_id, description, amount_cents,
                           due_date, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      row.id, row.user_id, row.patient_id, row.description, row.amount_cents,
      row.due_date, row.status, row.created_at, row.updated_at,
    )
    .run();
  const created = await env.DB.prepare(`${PAYMENT_SELECT} WHERE pay.id = ?`)
    .bind(row.id)
    .first();
  return json({ payment: paymentFromRow(created) }, 201);
}

async function getOwnPayment(env, userId, id) {
  const row = await env.DB.prepare(
    `${PAYMENT_SELECT} WHERE pay.id = ? AND pay.user_id = ?`,
  )
    .bind(id, userId)
    .first();
  if (!row) throw new HttpError(404, 'Pagamento não encontrado.');
  return row;
}

async function updatePayment(request, env, id) {
  const user = await requireUser(request, env);
  await getOwnPayment(env, user.id, id);
  const body = await readJsonBody(request);
  const fields = parsePaymentInput(body, true);
  if (has(body, 'patientId')) {
    fields.patient_id = await parsePaymentPatientId(env, user.id, body.patientId);
  }
  const now = nowIso();
  const assignments = Object.keys(fields).map((col) => `${col} = ?`);
  assignments.push('updated_at = ?');
  await env.DB.prepare(
    `UPDATE payments SET ${assignments.join(', ')} WHERE id = ? AND user_id = ?`,
  )
    .bind(...Object.values(fields), now, id, user.id)
    .run();
  const row = await getOwnPayment(env, user.id, id);
  return json({ payment: paymentFromRow(row) });
}

async function deletePayment(request, env, id) {
  const user = await requireUser(request, env);
  await getOwnPayment(env, user.id, id);
  await env.DB.prepare('DELETE FROM payments WHERE id = ? AND user_id = ?')
    .bind(id, user.id)
    .run();
  return json({ ok: true });
}

// ---------------------------------------------------------------------------
// Roteador
// ---------------------------------------------------------------------------

const ROUTES = [
  { method: 'POST', pattern: /^\/api\/auth\/register$/, handler: register },
  { method: 'POST', pattern: /^\/api\/auth\/login$/, handler: login },
  { method: 'POST', pattern: /^\/api\/auth\/logout$/, handler: logout },
  { method: 'GET', pattern: /^\/api\/auth\/me$/, handler: me },
  { method: 'GET', pattern: /^\/api\/dashboard$/, handler: dashboard },
  { method: 'GET', pattern: /^\/api\/patients$/, handler: listPatients },
  { method: 'POST', pattern: /^\/api\/patients$/, handler: createPatient },
  { method: 'GET', pattern: /^\/api\/patients\/([^/]+)$/, handler: getPatient },
  { method: 'PUT', pattern: /^\/api\/patients\/([^/]+)$/, handler: updatePatient },
  { method: 'DELETE', pattern: /^\/api\/patients\/([^/]+)$/, handler: deletePatient },
  { method: 'GET', pattern: /^\/api\/appointments$/, handler: listAppointments },
  { method: 'POST', pattern: /^\/api\/appointments$/, handler: createAppointment },
  { method: 'PUT', pattern: /^\/api\/appointments\/([^/]+)$/, handler: updateAppointment },
  { method: 'DELETE', pattern: /^\/api\/appointments\/([^/]+)$/, handler: deleteAppointment },
  { method: 'GET', pattern: /^\/api\/payments$/, handler: listPayments },
  { method: 'POST', pattern: /^\/api\/payments$/, handler: createPayment },
  { method: 'PUT', pattern: /^\/api\/payments\/([^/]+)$/, handler: updatePayment },
  { method: 'DELETE', pattern: /^\/api\/payments\/([^/]+)$/, handler: deletePayment },
  { method: 'POST', pattern: /^\/api\/auth\/forgot-password$/, handler: forgotPassword },
  { method: 'POST', pattern: /^\/api\/auth\/reset-password$/, handler: resetPassword },
  { method: 'GET', pattern: /^\/api\/foods$/, handler: searchFoods },
  { method: 'GET', pattern: /^\/api\/meal-plans$/, handler: listMealPlans },
  { method: 'POST', pattern: /^\/api\/meal-plans$/, handler: createMealPlan },
  { method: 'GET', pattern: /^\/api\/meal-plans\/([^/]+)$/, handler: getMealPlan },
  { method: 'PUT', pattern: /^\/api\/meal-plans\/([^/]+)$/, handler: updateMealPlan },
  { method: 'DELETE', pattern: /^\/api\/meal-plans\/([^/]+)$/, handler: deleteMealPlan },
  { method: 'POST', pattern: /^\/api\/meal-plans\/([^/]+)\/duplicate$/, handler: duplicateMealPlan },
  { method: 'GET', pattern: /^\/api\/meal-plans\/([^/]+)\/share-text$/, handler: shareMealPlanText },
  { method: 'GET', pattern: /^\/api\/messages\/templates$/, handler: messageTemplates },
  { method: 'GET', pattern: /^\/api\/messages$/, handler: listMessages },
  { method: 'POST', pattern: /^\/api\/messages\/log$/, handler: logMessage },
];

async function handleApi(request, env, pathname) {
  const pathMatches = [];
  for (const route of ROUTES) {
    const match = route.pattern.exec(pathname);
    if (match) pathMatches.push({ route, match });
  }
  if (pathMatches.length === 0) {
    return errorJson(404, 'Rota não encontrada.');
  }
  const found = pathMatches.find(({ route }) => route.method === request.method);
  if (!found) {
    const allow = [...new Set(pathMatches.map(({ route }) => route.method))].join(', ');
    return errorJson(405, 'Método não permitido.', { Allow: allow });
  }
  const id = found.match[1] ? decodeURIComponent(found.match[1]) : undefined;
  return found.route.handler(request, env, id);
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      // Tolera barra final: /api/patients/ == /api/patients
      const pathname =
        url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;

      if (pathname === '/api' || pathname.startsWith('/api/')) {
        return await handleApi(request, env, pathname);
      }
      // Fora de /api/: assets estáticos (SPA) de app/public.
      if (env.ASSETS) return env.ASSETS.fetch(request);
      return errorJson(404, 'Não encontrado.');
    } catch (err) {
      if (err instanceof HttpError) return errorJson(err.status, err.message);
      console.error('Erro inesperado:', err);
      return errorJson(500, 'Erro interno do servidor.');
    }
  },
};
