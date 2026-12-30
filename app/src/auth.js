// auth.js — senha (PBKDF2-SHA256 via WebCrypto) e sessão por cookie.
//
// Sessão: o cookie carrega um token aleatório de 32 bytes (base64url);
// no banco guardamos só o SHA-256 (hex) dele, com expires_at.
// Cookie: HttpOnly, SameSite=Lax, Path=/, Max-Age de 30 dias.
// O atributo Secure só é incluído quando a requisição é https — em
// produção (Cloudflare) é sempre https; omitir em http permite o
// `wrangler dev --local` funcionar sem o navegador descartar o cookie.

import { HttpError } from './http.js';

// 100 mil iterações de PBKDF2-SHA256 — é o teto que o runtime dos
// Cloudflare Workers aceita em produção (acima disso, deriveBits lança
// erro). O número usado fica gravado junto do hash
// (users.password_iterations), então dá para ajustar no futuro sem
// invalidar senhas antigas — a verificação usa o valor gravado.
export const PBKDF2_ITERATIONS = 100_000;

const SESSION_COOKIE = 'session';
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 dias

const encoder = new TextEncoder();

// ---------- base64 / hex ----------

function bytesToBase64(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToBase64Url(bytes) {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function bytesToHex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Comparação em tempo constante (para hashes de mesmo tamanho).
function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

// ---------- senha ----------

async function deriveKey(password, saltBytes, iterations) {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations },
    keyMaterial,
    256, // 32 bytes
  );
  return new Uint8Array(bits);
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await deriveKey(password, salt, PBKDF2_ITERATIONS);
  return {
    hash: bytesToBase64(hash),
    salt: bytesToBase64(salt),
    iterations: PBKDF2_ITERATIONS,
  };
}

// userRow precisa ter password_hash, password_salt, password_iterations.
export async function verifyPassword(password, userRow) {
  const derived = await deriveKey(
    password,
    base64ToBytes(userRow.password_salt),
    userRow.password_iterations,
  );
  return timingSafeEqual(derived, base64ToBytes(userRow.password_hash));
}

// Roda um PBKDF2 descartável quando o e-mail não existe, para o tempo de
// resposta do login não revelar se a conta existe.
export async function dummyVerify(password) {
  await deriveKey(password, new Uint8Array(16), PBKDF2_ITERATIONS);
}

// ---------- sessão ----------

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return bytesToHex(new Uint8Array(digest));
}

export async function createSession(env, userId) {
  const token = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const tokenHash = await sha256Hex(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_MAX_AGE_SECONDS * 1000);
  await env.DB.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
  )
    .bind(tokenHash, userId, expiresAt.toISOString(), now.toISOString())
    .run();
  return token;
}

export function parseCookies(request) {
  const header = request.headers.get('Cookie') || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    if (name) cookies[name] = part.slice(eq + 1).trim();
  }
  return cookies;
}

function sessionTokenFromRequest(request) {
  const token = parseCookies(request)[SESSION_COOKIE];
  return token ? token : null;
}

// Devolve a linha do usuário da sessão, ou null. Sessão expirada é
// recusada e apagada oportunisticamente.
export async function getSessionUser(request, env) {
  const token = sessionTokenFromRequest(request);
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const row = await env.DB.prepare(
    `SELECT u.id, u.name, u.email, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?`,
  )
    .bind(tokenHash)
    .first();
  if (!row) return null;
  if (row.expires_at <= new Date().toISOString()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?')
      .bind(tokenHash)
      .run();
    return null;
  }
  return { id: row.id, name: row.name, email: row.email };
}

// Igual a getSessionUser, mas lança 401 — para as rotas protegidas.
export async function requireUser(request, env) {
  const user = await getSessionUser(request, env);
  if (!user) throw new HttpError(401, 'Não autenticado.');
  return user;
}

// Token aleatório base64url (sessão e recuperação de senha).
export function randomToken(bytes = 32) {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

// Invalida todas as sessões da conta (ex.: após trocar a senha).
export async function destroyAllSessions(env, userId) {
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();
}

export async function destroySession(request, env) {
  const token = sessionTokenFromRequest(request);
  if (!token) return;
  const tokenHash = await sha256Hex(token);
  await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?')
    .bind(tokenHash)
    .run();
}

// ---------- cookie ----------

function cookieAttributes(request, maxAge) {
  const attrs = [
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${maxAge}`,
  ];
  // Secure só em https (ver comentário no topo do arquivo).
  if (new URL(request.url).protocol === 'https:') attrs.push('Secure');
  return attrs.join('; ');
}

export function sessionCookie(request, token) {
  return `${SESSION_COOKIE}=${token}; ${cookieAttributes(request, SESSION_MAX_AGE_SECONDS)}`;
}

export function clearSessionCookie(request) {
  return `${SESSION_COOKIE}=; ${cookieAttributes(request, 0)}`;
}
