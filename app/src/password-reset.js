// password-reset.js — recuperação de senha por e-mail.
//
// Fluxo: "Esqueci minha senha" -> e-mail com link (token de uso único,
// validade de 1 hora, guardado só como hash SHA-256) -> tela de
// redefinir senha -> sessões existentes invalidadas.
//
// A resposta do pedido é SEMPRE genérica: não revela se a conta existe.
// O token nunca volta pela API — só vai no e-mail (ou, em dev local com
// DEV_MODE=true, no log do Worker, para dar para testar sem e-mail).
//
// Envio via Resend (plano gratuito), configurado por segredos:
//   RESEND_API_KEY  chave da API do Resend
//   EMAIL_FROM      remetente (ex.: "Sistema de Gestão <contato@seudominio.com.br>")
// Sem RESEND_API_KEY em produção, o pedido responde genérico do mesmo
// jeito e nada é enviado (falha segura, sem vazar token).

import {
  HttpError,
  json,
  readJsonBody,
  isValidEmail,
  normalizeEmail,
  nowIso,
} from './http.js';
import { hashPassword, sha256Hex, randomToken, destroyAllSessions } from './auth.js';

const TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hora
const GENERIC_MESSAGE =
  'Se existir uma conta com este e-mail, enviamos um link para redefinir a senha. ' +
  'Confira sua caixa de entrada (e a pasta de spam). O link vale por 1 hora.';

function isDevMode(env) {
  return env.DEV_MODE === 'true' || env.APP_ENV === 'development';
}

async function sendResetEmail(env, { to, name, resetUrl }) {
  const apiKey = env.RESEND_API_KEY;
  if (!apiKey) {
    if (isDevMode(env)) {
      // Só em desenvolvimento local: o link vai para o log do Worker.
      console.log(`[dev] Link de recuperação de senha para ${to}: ${resetUrl}`);
      return { sent: false, devLogged: true };
    }
    console.error('RESEND_API_KEY não configurada: e-mail de recuperação não enviado.');
    return { sent: false, devLogged: false };
  }

  const from = env.EMAIL_FROM || 'Sistema de Gestão <onboarding@resend.dev>';
  const firstName = String(name || '').trim().split(/\s+/)[0] || '';
  const subject = 'Redefinir sua senha — Sistema de Gestão para Nutricionistas';
  const text =
    `Oi${firstName ? `, ${firstName}` : ''}!\n\n` +
    'Recebemos um pedido para redefinir a senha da sua conta no sistema de gestão.\n\n' +
    `Para criar uma senha nova, abra este link (vale por 1 hora):\n${resetUrl}\n\n` +
    'Se você não pediu isso, pode ignorar este e-mail — sua senha continua a mesma.';
  const html =
    `<p>Oi${firstName ? `, ${firstName}` : ''}!</p>` +
    '<p>Recebemos um pedido para redefinir a senha da sua conta no sistema de gestão.</p>' +
    `<p><a href="${resetUrl}">Clique aqui para criar uma senha nova</a> (o link vale por 1 hora).</p>` +
    '<p>Se você não pediu isso, pode ignorar este e-mail — sua senha continua a mesma.</p>';

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from, to: [to], subject, text, html }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    console.error(`Resend recusou o e-mail (${res.status}): ${detail.slice(0, 300)}`);
    return { sent: false, devLogged: false };
  }
  return { sent: true, devLogged: false };
}

// POST /api/auth/forgot-password { email }
export async function forgotPassword(request, env) {
  const body = await readJsonBody(request);
  const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const now = new Date();
  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000).toISOString();

  // Rate limit básico: no máximo 5 pedidos/hora por e-mail e 20/hora por
  // IP. Acima disso, responde genérico igual e simplesmente não envia.
  let limited = false;
  if (email && isValidEmail(email)) {
    const [byEmail, byIp] = await env.DB.batch([
      env.DB.prepare(
        'SELECT COUNT(*) AS n FROM password_reset_attempts WHERE email = ? AND created_at >= ?',
      ).bind(email, hourAgo),
      env.DB.prepare(
        'SELECT COUNT(*) AS n FROM password_reset_attempts WHERE ip = ? AND created_at >= ?',
      ).bind(ip, hourAgo),
    ]);
    limited = byEmail.results[0].n >= 5 || byIp.results[0].n >= 20;
    await env.DB.prepare(
      'INSERT INTO password_reset_attempts (id, email, ip, created_at) VALUES (?, ?, ?, ?)',
    ).bind(crypto.randomUUID(), email, ip, now.toISOString()).run();
  }

  if (!limited && email && isValidEmail(email)) {
    const user = await env.DB.prepare('SELECT id, name, email FROM users WHERE email = ?')
      .bind(email)
      .first();
    if (user) {
      // Pedir um link novo invalida os anteriores ainda não usados.
      await env.DB.prepare(
        'DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL',
      ).bind(user.id).run();
      const token = randomToken(32);
      const tokenHash = await sha256Hex(token);
      await env.DB.prepare(
        `INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      ).bind(
        crypto.randomUUID(),
        user.id,
        tokenHash,
        new Date(now.getTime() + TOKEN_TTL_MS).toISOString(),
        now.toISOString(),
      ).run();
      const origin = new URL(request.url).origin;
      const resetUrl = `${origin}/#/redefinir-senha?token=${encodeURIComponent(token)}`;
      try {
        await sendResetEmail(env, { to: user.email, name: user.name, resetUrl });
      } catch (err) {
        // Falha de envio nunca muda a resposta (genérica) nem vaza o token.
        console.error('Erro ao enviar e-mail de recuperação:', err);
      }
    }
  }

  return json({ ok: true, message: GENERIC_MESSAGE });
}

// POST /api/auth/reset-password { token, password }
export async function resetPassword(request, env) {
  const body = await readJsonBody(request);
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 8 || password.length > 128) {
    throw new HttpError(400, 'A senha deve ter entre 8 e 128 caracteres.');
  }
  if (!token) {
    throw new HttpError(400, 'Link inválido ou expirado. Peça um novo link de recuperação.');
  }

  const tokenHash = await sha256Hex(token);
  const row = await env.DB.prepare(
    `SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?`,
  ).bind(tokenHash).first();
  if (!row || row.used_at || row.expires_at <= nowIso()) {
    throw new HttpError(400, 'Link inválido ou expirado. Peça um novo link de recuperação.');
  }

  const { hash, salt, iterations } = await hashPassword(password);
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE users SET password_hash = ?, password_salt = ?, password_iterations = ?,
                        updated_at = ?
        WHERE id = ?`,
    ).bind(hash, salt, iterations, now, row.user_id),
    env.DB.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?')
      .bind(now, row.id),
    // Qualquer outro link pendente da conta morre junto.
    env.DB.prepare('DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL')
      .bind(row.user_id),
  ]);
  // Trocar a senha derruba todas as sessões abertas da conta.
  await destroyAllSessions(env, row.user_id);

  return json({
    ok: true,
    message: 'Senha redefinida. Entre com a senha nova.',
  });
}
