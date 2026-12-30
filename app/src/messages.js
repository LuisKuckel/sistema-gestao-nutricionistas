// messages.js — mensagens prontas para o WhatsApp da paciente.
//
// O sistema prepara o texto com dados reais (nome, próxima consulta,
// valor pendente, plano ativo) e abre a conversa no WhatsApp da
// profissional via link wa.me. Quem envia é ela, no aparelho dela —
// não há envio automático pela API do WhatsApp. Cada mensagem
// preparada pode ser registrada no histórico (message_log).

import {
  HttpError,
  json,
  readJsonBody,
  nowIso,
  requiredString,
  enumValue,
} from './http.js';
import { requireUser } from './auth.js';
import { whatsappUrl, normalizeWhatsappNumber } from './plans.js';

export const MESSAGE_TYPES = [
  'boas_vindas',
  'lembrete_consulta',
  'retorno_vencido',
  'plano_novo',
  'cobranca',
  'reativacao',
  'plano_alimentar',
  'personalizada',
];

const TYPE_LABELS = {
  boas_vindas: 'Boas-vindas / primeira semana',
  lembrete_consulta: 'Lembrete de consulta',
  retorno_vencido: 'Retorno vencido',
  plano_novo: 'Plano alimentar novo',
  cobranca: 'Cobrança amigável',
  reativacao: 'Reativação',
  plano_alimentar: 'Envio do plano alimentar',
  personalizada: 'Mensagem personalizada',
};

function firstName(name) {
  return String(name || '').trim().split(/\s+/)[0] || '';
}

function formatMoney(cents) {
  return (Number(cents || 0) / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function formatDateTimeBr(startsAt) {
  if (!startsAt) return null;
  const [date, time] = String(startsAt).split('T');
  const [y, m, d] = date.split('-');
  return { date: `${d}/${m}/${y}`, time: (time || '').slice(0, 5) };
}

async function getOwnPatient(env, userId, patientId) {
  if (typeof patientId !== 'string' || patientId === '') {
    throw new HttpError(400, 'Informe a paciente.');
  }
  const row = await env.DB.prepare(
    'SELECT id, name, phone, goal, status FROM patients WHERE id = ? AND user_id = ?',
  ).bind(patientId, userId).first();
  if (!row) throw new HttpError(404, 'Paciente não encontrada.');
  return row;
}

async function messageContext(env, user, patient) {
  const today = nowIso().slice(0, 10);
  const [nextAppt, lastAppt, pending, activePlan] = await env.DB.batch([
    env.DB.prepare(
      `SELECT starts_at, type FROM appointments
        WHERE user_id = ? AND patient_id = ? AND status = 'agendada' AND starts_at >= ?
        ORDER BY starts_at ASC LIMIT 1`,
    ).bind(user.id, patient.id, `${today}T00:00`),
    env.DB.prepare(
      `SELECT starts_at FROM appointments
        WHERE user_id = ? AND patient_id = ? AND status = 'realizada'
        ORDER BY starts_at DESC LIMIT 1`,
    ).bind(user.id, patient.id),
    env.DB.prepare(
      `SELECT COALESCE(SUM(amount_cents), 0) AS total, COUNT(*) AS n,
              MIN(due_date) AS oldest_due
         FROM payments
        WHERE user_id = ? AND patient_id = ? AND status = 'pendente'`,
    ).bind(user.id, patient.id),
    env.DB.prepare(
      `SELECT id, title FROM meal_plans
        WHERE user_id = ? AND patient_id = ? AND status = 'ativo'
        ORDER BY COALESCE(plan_date, substr(created_at, 1, 10)) DESC, created_at DESC
        LIMIT 1`,
    ).bind(user.id, patient.id),
  ]);
  return {
    patient: {
      id: patient.id,
      name: patient.name,
      firstName: firstName(patient.name),
      phone: patient.phone,
      hasWhatsapp: Boolean(normalizeWhatsappNumber(patient.phone)),
    },
    professionalName: user.name,
    nextAppointment: nextAppt.results[0] || null,
    lastAppointment: lastAppt.results[0] || null,
    pending: pending.results[0],
    activePlan: activePlan.results[0] || null,
  };
}

function buildTemplates(ctx) {
  const nome = ctx.patient.firstName;
  const nutri = firstName(ctx.professionalName);
  const assinatura = `\n\n— ${ctx.professionalName}`;
  const next = ctx.nextAppointment ? formatDateTimeBr(ctx.nextAppointment.starts_at) : null;
  const last = ctx.lastAppointment ? formatDateTimeBr(ctx.lastAppointment.starts_at) : null;
  const pendingTotal = ctx.pending ? ctx.pending.total : 0;

  const templates = [
    {
      type: 'boas_vindas',
      label: TYPE_LABELS.boas_vindas,
      text:
        `Oi, ${nome}! Aqui é a ${nutri}. Que bom ter você no acompanhamento! ` +
        'Nesta primeira semana, o mais importante é se adaptar ao plano sem pressa e me contar como foi: ' +
        'alguma refeição foi difícil de seguir? Me conta por aqui que a gente ajusta o que precisar.' +
        assinatura,
    },
    {
      type: 'lembrete_consulta',
      label: TYPE_LABELS.lembrete_consulta,
      text: next
        ? `Oi, ${nome}! Passando para lembrar da nossa consulta no dia ${next.date} às ${next.time}` +
          `${ctx.nextAppointment.type === 'online' ? ' (online)' : ' (presencial)'}. ` +
          'Se precisar remarcar, me avisa por aqui, tá? Te espero!' + assinatura
        : `Oi, ${nome}! Passando para combinarmos sua próxima consulta. ` +
          'Qual dia e horário funcionam melhor para você esta semana?' + assinatura,
    },
    {
      type: 'retorno_vencido',
      label: TYPE_LABELS.retorno_vencido,
      text:
        `Oi, ${nome}! Senti sua falta por aqui` +
        (last ? ` — nossa última consulta foi em ${last.date}` : '') +
        '. Como você tem se sentido com o plano? Vamos agendar seu retorno para ajustarmos tudo e você não perder o ritmo?' +
        assinatura,
    },
    {
      type: 'plano_novo',
      label: TYPE_LABELS.plano_novo,
      text:
        `Oi, ${nome}! Seu plano alimentar novo está pronto` +
        (ctx.activePlan ? ` (${ctx.activePlan.title})` : '') +
        '. Montei pensando na sua rotina e no seu objetivo. Dá uma olhada com calma e me conta se alguma refeição não combina com o seu dia a dia, que eu ajusto.' +
        assinatura,
    },
    {
      type: 'cobranca',
      label: TYPE_LABELS.cobranca,
      text: pendingTotal > 0
        ? `Oi, ${nome}! Tudo bem? Passando só para lembrar do valor em aberto de ${formatMoney(pendingTotal)} ` +
          'do seu acompanhamento. Se já pagou, desconsidera esta mensagem, tá? ' +
          'E se precisar de outra forma de pagamento ou de um prazo, me fala por aqui que a gente resolve.' +
          assinatura
        : `Oi, ${nome}! Tudo bem? Passando para falar sobre o pagamento do seu acompanhamento. ` +
          'Quando puder, me chama por aqui que combinamos a melhor forma para você.' + assinatura,
    },
    {
      type: 'reativacao',
      label: TYPE_LABELS.reativacao,
      text:
        `Oi, ${nome}! Faz um tempo que a gente não se fala e lembrei de você. ` +
        'Como anda sua alimentação? Se quiser retomar o acompanhamento, eu preparo um plano novo para o seu momento atual. ' +
        'Sem compromisso — me conta como você está?' + assinatura,
    },
  ];
  return templates;
}

// GET /api/messages/templates?patientId=...
export async function messageTemplates(request, env) {
  const user = await requireUser(request, env);
  const patientId = new URL(request.url).searchParams.get('patientId');
  const patient = await getOwnPatient(env, user.id, patientId);
  const ctx = await messageContext(env, user, patient);
  return json({
    patient: ctx.patient,
    templates: buildTemplates(ctx),
    notice:
      'O sistema prepara o texto e abre a conversa no seu WhatsApp. Quem envia é você, no seu aparelho.',
  });
}

// POST /api/messages/log { patientId, type, body } — registra no histórico
// e devolve o link wa.me pronto (ou null se não houver telefone válido).
export async function logMessage(request, env) {
  const user = await requireUser(request, env);
  const body = await readJsonBody(request);
  const patient = await getOwnPatient(env, user.id, body.patientId);
  const type = enumValue(body.type || 'personalizada', MESSAGE_TYPES, 'Tipo de mensagem inválido.');
  const text = requiredString(body.body, {
    min: 1,
    max: 8000,
    message: 'Escreva a mensagem antes de enviar.',
  });
  const now = nowIso();
  const id = crypto.randomUUID();
  await env.DB.prepare(
    'INSERT INTO message_log (id, user_id, patient_id, type, body, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).bind(id, user.id, patient.id, type, text, now).run();
  const url = whatsappUrl(patient.phone, text);
  return json(
    {
      message: { id, patientId: patient.id, type, body: text, createdAt: now },
      whatsappUrl: url,
      warning: url
        ? null
        : 'Esta paciente não tem um telefone válido cadastrado. Cadastre o WhatsApp na ficha dela ou copie o texto e envie manualmente.',
    },
    201,
  );
}

// GET /api/messages?patientId=... — histórico da paciente
export async function listMessages(request, env) {
  const user = await requireUser(request, env);
  const patientId = new URL(request.url).searchParams.get('patientId');
  const patient = await getOwnPatient(env, user.id, patientId);
  const { results } = await env.DB.prepare(
    `SELECT id, patient_id, type, body, created_at FROM message_log
      WHERE user_id = ? AND patient_id = ?
      ORDER BY created_at DESC LIMIT 50`,
  ).bind(user.id, patient.id).all();
  return json({
    messages: results.map((row) => ({
      id: row.id,
      patientId: row.patient_id,
      type: row.type,
      typeLabel: TYPE_LABELS[row.type] || row.type,
      body: row.body,
      createdAt: row.created_at,
    })),
  });
}
