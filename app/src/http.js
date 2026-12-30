// http.js — respostas JSON, erro HTTP e validações compartilhadas.
// Sem framework: só Web APIs (Request/Response).

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders },
  });
}

// Erros da API são sempre {"error": "mensagem em português"}.
export function errorJson(status, message, extraHeaders = {}) {
  return json({ error: message }, status, extraHeaders);
}

// Lê o corpo como objeto JSON. Corpo vazio vira {} (a validação de campos
// obrigatórios responde 400 depois); JSON malformado ou não-objeto é 400.
export async function readJsonBody(request) {
  const text = await request.text();
  if (!text.trim()) return {};
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Corpo da requisição inválido (JSON malformado).');
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpError(400, 'Corpo da requisição inválido (esperado um objeto JSON).');
  }
  return data;
}

export function has(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

// ---------- validações de formato ----------

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email) {
  return typeof email === 'string' && email.length <= 254 && EMAIL_RE.test(email);
}

export function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

// "YYYY-MM-DD" de verdade (rejeita 2026-02-30, por exemplo).
export function isValidDateString(value) {
  if (typeof value !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [, y, mo, d] = m.map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return (
    dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d
  );
}

export function isValidMonthString(value) {
  if (typeof value !== 'string') return false;
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  if (!m) return false;
  const month = Number(m[2]);
  return month >= 1 && month <= 12;
}

// Aceita "YYYY-MM-DDTHH:MM" e também com ":SS" (ou espaço no lugar do T);
// devolve sempre normalizado "YYYY-MM-DDTHH:MM", ou null se inválido.
export function normalizeStartsAt(value) {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!m) return null;
  const [, date, hh, mm, ss] = m;
  if (!isValidDateString(date)) return null;
  if (Number(hh) > 23 || Number(mm) > 59 || (ss !== undefined && Number(ss) > 59)) {
    return null;
  }
  return `${date}T${hh}:${mm}`;
}

// Dia seguinte a "YYYY-MM-DD" (para intervalos [from, to] inclusivos).
export function nextDay(dateString) {
  const [y, mo, d] = dateString.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, d) + 86_400_000).toISOString().slice(0, 10);
}

export function nowIso() {
  return new Date().toISOString();
}

// ---------- validadores de campo (lançam HttpError 400) ----------

// String obrigatória com trim e limites de tamanho.
export function requiredString(value, { min = 1, max, message }) {
  if (typeof value !== 'string') throw new HttpError(400, message);
  const trimmed = value.trim();
  if (trimmed.length < min || (max !== undefined && trimmed.length > max)) {
    throw new HttpError(400, message);
  }
  return trimmed;
}

// String opcional: null/undefined/"" viram null; senão trim + tamanho máximo.
export function optionalString(value, { max, label }) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') {
    throw new HttpError(400, `O campo ${label} deve ser um texto.`);
  }
  const trimmed = value.trim();
  if (trimmed === '') return null;
  if (max !== undefined && trimmed.length > max) {
    throw new HttpError(400, `O campo ${label} excede o tamanho máximo de ${max} caracteres.`);
  }
  return trimmed;
}

export function enumValue(value, allowed, message) {
  if (!allowed.includes(value)) throw new HttpError(400, message);
  return value;
}
