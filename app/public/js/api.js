"use strict";
/* Cliente da API do sistema de gestão + helpers de formatação.
   Base: mesma origem. Sessão via cookie (credentials: "same-origin"). */

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function api(path, options) {
  const opts = options || {};
  let res;
  try {
    res = await fetch(path, {
      method: opts.method || "GET",
      credentials: "same-origin",
      headers: opts.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch (e) {
    throw new ApiError("Não foi possível conectar. Verifique sua internet e tente de novo.", 0);
  }
  let data = null;
  const text = await res.text();
  if (text) {
    try { data = JSON.parse(text); } catch (e) { data = null; }
  }
  if (!res.ok) {
    const msg = (data && data.error) || "Algo deu errado. Tente novamente.";
    throw new ApiError(msg, res.status);
  }
  return data || {};
}

const API = {
  register: (body) => api("/api/auth/register", { method: "POST", body }),
  login: (body) => api("/api/auth/login", { method: "POST", body }),
  logout: () => api("/api/auth/logout", { method: "POST", body: {} }),
  me: () => api("/api/auth/me"),
  dashboard: (date, month) =>
    api("/api/dashboard?date=" + encodeURIComponent(date) + "&month=" + encodeURIComponent(month)),
  patients: (q) => api("/api/patients" + (q ? "?q=" + encodeURIComponent(q) : "")),
  patient: (id) => api("/api/patients/" + encodeURIComponent(id)),
  createPatient: (body) => api("/api/patients", { method: "POST", body }),
  updatePatient: (id, body) => api("/api/patients/" + encodeURIComponent(id), { method: "PUT", body }),
  deletePatient: (id) => api("/api/patients/" + encodeURIComponent(id), { method: "DELETE" }),
  appointments: (from, to) =>
    api("/api/appointments?from=" + encodeURIComponent(from) + "&to=" + encodeURIComponent(to)),
  createAppointment: (body) => api("/api/appointments", { method: "POST", body }),
  updateAppointment: (id, body) =>
    api("/api/appointments/" + encodeURIComponent(id), { method: "PUT", body }),
  deleteAppointment: (id) => api("/api/appointments/" + encodeURIComponent(id), { method: "DELETE" }),
  payments: (status) => api("/api/payments" + (status ? "?status=" + encodeURIComponent(status) : "")),
  createPayment: (body) => api("/api/payments", { method: "POST", body }),
  updatePayment: (id, body) => api("/api/payments/" + encodeURIComponent(id), { method: "PUT", body }),
  deletePayment: (id) => api("/api/payments/" + encodeURIComponent(id), { method: "DELETE" }),
  forgotPassword: (body) => api("/api/auth/forgot-password", { method: "POST", body }),
  resetPassword: (body) => api("/api/auth/reset-password", { method: "POST", body }),
  foods: (q) => api("/api/foods?limit=30" + (q ? "&q=" + encodeURIComponent(q) : "")),
  mealPlans: (patientId, status) => {
    const params = new URLSearchParams();
    if (patientId) params.set("patientId", patientId);
    if (status) params.set("status", status);
    const qs = params.toString();
    return api("/api/meal-plans" + (qs ? "?" + qs : ""));
  },
  mealPlan: (id) => api("/api/meal-plans/" + encodeURIComponent(id)),
  createMealPlan: (body) => api("/api/meal-plans", { method: "POST", body }),
  updateMealPlan: (id, body) => api("/api/meal-plans/" + encodeURIComponent(id), { method: "PUT", body }),
  deleteMealPlan: (id) => api("/api/meal-plans/" + encodeURIComponent(id), { method: "DELETE" }),
  duplicateMealPlan: (id) => api("/api/meal-plans/" + encodeURIComponent(id) + "/duplicate", { method: "POST", body: {} }),
  shareMealPlanText: (id) => api("/api/meal-plans/" + encodeURIComponent(id) + "/share-text"),
  messageTemplates: (patientId) => api("/api/messages/templates?patientId=" + encodeURIComponent(patientId)),
  messages: (patientId) => api("/api/messages?patientId=" + encodeURIComponent(patientId)),
  logMessage: (body) => api("/api/messages/log", { method: "POST", body }),
};

/* ---------- Helpers ---------- */

/* Escapa texto do usuário antes de inserir em HTML. Use SEMPRE. */
function esc(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = parts[0][0] || "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

function firstName(name) {
  return String(name || "").trim().split(/\s+/)[0] || "";
}

/* Centavos -> "R$ 1.250,00" */
function formatMoney(cents) {
  const n = Number(cents) || 0;
  return (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/* "150" | "150,50" | "1.250,00" | "150.50" -> centavos (inteiro) ou null se inválido. */
function parseMoneyToCents(raw) {
  if (raw == null) return null;
  let s = String(raw).trim().replace(/^R\$\s*/i, "").replace(/\s/g, "");
  if (!s) return null;
  if (!/^-?[\d.,]+$/.test(s)) return null;
  const negative = s.startsWith("-");
  s = s.replace(/^-/, "");
  let intPart, fracPart = "";
  if (s.includes(",")) {
    const bits = s.split(",");
    if (bits.length !== 2) return null;
    intPart = bits[0].replace(/\./g, "");
    fracPart = bits[1];
  } else if (s.includes(".")) {
    const bits = s.split(".");
    const last = bits[bits.length - 1];
    if (bits.length === 2 && last.length <= 2) {
      intPart = bits[0];
      fracPart = last;
    } else {
      intPart = bits.join("");
    }
  } else {
    intPart = s;
  }
  if (!/^\d+$/.test(intPart || "0")) return null;
  if (fracPart && !/^\d{1,2}$/.test(fracPart)) return null;
  const cents = parseInt(intPart || "0", 10) * 100 + parseInt((fracPart + "00").slice(0, 2) || "0", 10);
  return negative ? -cents : cents;
}

/* Centavos -> texto para preencher o input de valor ("150,50"). */
function centsToInput(cents) {
  const n = Number(cents) || 0;
  return (n / 100).toFixed(2).replace(".", ",");
}

function pad2(n) { return String(n).padStart(2, "0"); }

/* Data local de hoje: "YYYY-MM-DD" (sem deslocamento de fuso). */
function todayLocal() {
  const d = new Date();
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
}
function monthLocal() {
  const d = new Date();
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1);
}
function addDaysLocal(dateStr, days) {
  const p = dateStr.split("-").map(Number);
  const d = new Date(p[0], p[1] - 1, p[2] + days);
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
}

/* "YYYY-MM-DD" -> "30/12/2026" (parse manual, sem fuso). */
function formatDate(dateStr) {
  if (!dateStr) return "—";
  const p = String(dateStr).slice(0, 10).split("-");
  if (p.length !== 3) return String(dateStr);
  return p[2] + "/" + p[1] + "/" + p[0];
}

const WEEKDAYS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/* "YYYY-MM-DDTHH:MM" -> { dateLabel, timeLabel, weekday } sem fuso. */
function formatDateTime(startsAt) {
  const s = String(startsAt || "");
  const datePart = s.slice(0, 10);
  const timePart = s.slice(11, 16);
  const p = datePart.split("-").map(Number);
  let weekday = "";
  if (p.length === 3 && p.every((n) => !isNaN(n))) {
    weekday = WEEKDAYS[new Date(p[0], p[1] - 1, p[2]).getDay()];
  }
  const today = todayLocal();
  const tomorrow = addDaysLocal(today, 1);
  let dayLabel = formatDate(datePart);
  if (datePart === today) dayLabel = "Hoje";
  else if (datePart === tomorrow) dayLabel = "Amanhã";
  return { dateLabel: dayLabel, fullDate: formatDate(datePart), timeLabel: timePart || "", weekday };
}

function ageFromBirthDate(birthDate) {
  if (!birthDate) return null;
  const p = String(birthDate).slice(0, 10).split("-").map(Number);
  if (p.length !== 3 || p.some((n) => isNaN(n))) return null;
  const now = new Date();
  let age = now.getFullYear() - p[0];
  const m = now.getMonth() + 1 - p[1];
  if (m < 0 || (m === 0 && now.getDate() < p[2])) age--;
  return age >= 0 && age < 130 ? age : null;
}

function formatKg(value) {
  if (value == null || value === "") return "—";
  const n = Number(value);
  if (isNaN(n)) return "—";
  return n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " kg";
}

/* Aceita "72", "72,5", "72.5" -> número ou null (vazio). undefined = inválido. */
function parseKg(raw) {
  const s = String(raw == null ? "" : raw).trim().replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  if (isNaN(n) || n <= 0 || n > 500) return undefined;
  return Math.round(n * 10) / 10;
}

function whatsappLink(phone, text) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  let full;
  if (digits.startsWith("55") && digits.length >= 12) full = digits;
  else if (digits.length === 10 || digits.length === 11) full = "55" + digits;
  else return null;
  return "https://wa.me/" + full + (text ? "?text=" + encodeURIComponent(text) : "");
}

/* Número no padrão brasileiro: 128 -> "128", 32.04 -> "32,0" (digits=1). */
function fmtNum(value, digits) {
  if (value == null || value === "" || isNaN(Number(value))) return "—";
  const d = digits || 0;
  return Number(value).toLocaleString("pt-BR", {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
}

/* Remove acentos e baixa a caixa (busca e comparação de alergias). */
function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

async function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
  document.body.removeChild(ta);
  return ok;
}
