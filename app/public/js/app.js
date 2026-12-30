"use strict";
/* Sistema de gestão para nutricionistas — frontend (SPA por hash, sem framework).
   Todos os dados vêm da API (js/api.js). Nenhum dado fictício. */

const $app = document.getElementById("app");
const $toast = document.getElementById("toast");
const $modalRoot = document.getElementById("modal-root");

const state = {
  user: null,
  patientsCache: null,      // lista completa p/ selects
  appointmentsCache: null,  // última lista da agenda (p/ editar)
  paymentsCache: null,      // última lista do financeiro (p/ editar)
  paymentFilter: "",        // "" | "pendente" | "pago"
  renderSeq: 0,             // evita corrida entre navegações
};

/* ---------- Ícones (SVG inline) ---------- */
const ICONS = {
  leaf: '<svg viewBox="0 0 64 64" width="26" height="26" aria-hidden="true"><path d="M32 52c0-15 2-26 15-34-1 17-4 28-15 34zm0 0c0-11-2-18-12-24 1 13 4 20 12 24z" fill="currentColor"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.2 3.4-5 6.5-5s5.7 1.8 6.5 5"/><path d="M16 5.2a3.5 3.5 0 0 1 0 5.9M17.8 15.3c2 .6 3.3 2.1 3.7 4.7"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16.5 15h.01"/></svg>',
  logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3"/><path d="m16 17 5-5-5-5M21 12H9"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2.5 20h19L12 3z"/><path d="M12 10v4M12 17.5h.01"/></svg>',
  chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4.5 12.5 5 5 10-11"/></svg>',
  video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="13" height="12" rx="3"/><path d="m15.5 10.5 6-3.5v10l-6-3.5"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-5.6-7-11a7 7 0 1 1 14 0c0 5.4-7 11-7 11z"/><circle cx="12" cy="10" r="2.6"/></svg>',
  apple: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 7c0-2 1.2-3.6 3.2-4.2.2 2.2-1 4-3.2 4.2z"/><path d="M12 7.5c-1.2-1-2.8-1.4-4.4-.8C5.2 7.6 4 10.2 4.6 13c.6 3.4 2.8 7.5 5 7.5 1 0 1.5-.5 2.4-.5s1.4.5 2.4.5c2.2 0 4.4-4.1 5-7.5.6-2.8-.6-5.4-3-6.3-1.6-.6-3.2-.2-4.4.8z"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.4A8.5 8.5 0 1 1 21 11.5z"/></svg>',
};

/* ---------- Feedback ---------- */
let toastTimer = null;
function toast(message, isError) {
  $toast.textContent = message;
  $toast.className = "toast" + (isError ? " error" : "");
  $toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $toast.hidden = true; }, isError ? 5200 : 3600);
}

function confirmDialog({ title, message, confirmLabel, danger }) {
  return new Promise((resolve) => {
    $modalRoot.innerHTML =
      '<div class="modal-backdrop"><div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="modal-title">' +
      '<h2 id="modal-title">' + esc(title) + "</h2><p>" + esc(message) + "</p>" +
      '<div class="actions">' +
      '<button type="button" class="btn" data-act="cancel">Voltar</button>' +
      '<button type="button" class="btn ' + (danger ? "btn-danger" : "btn-primary") + '" data-act="ok">' +
      esc(confirmLabel || "Confirmar") + "</button></div></div></div>";
    const backdrop = $modalRoot.firstElementChild;
    const okBtn = backdrop.querySelector('[data-act="ok"]');
    const cancelBtn = backdrop.querySelector('[data-act="cancel"]');
    function close(result) {
      $modalRoot.innerHTML = "";
      document.removeEventListener("keydown", onKey);
      resolve(result);
    }
    function onKey(e) { if (e.key === "Escape") close(false); }
    document.addEventListener("keydown", onKey);
    cancelBtn.addEventListener("click", () => close(false));
    okBtn.addEventListener("click", () => close(true));
    backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(false); });
    cancelBtn.focus();
  });
}

/* Erro de API: 401 em área logada = sessão caiu -> volta pro login. */
function handleApiError(err, fallbackMessage) {
  if (err && err.status === 401 && state.user) {
    state.user = null;
    state.patientsCache = null;
    toast("Sua sessão expirou. Entre novamente.", true);
    location.hash = "#/login";
    return true;
  }
  toast((err && err.message) || fallbackMessage || "Algo deu errado. Tente novamente.", true);
  return false;
}

function errorBoxHtml(message) {
  return '<div class="error-box"><strong>Não foi possível carregar.</strong><br>' + esc(message) +
    '<br><button type="button" class="btn btn-sm" data-retry>Tentar de novo</button></div>';
}
function bindRetry(root) {
  const btn = root.querySelector("[data-retry]");
  if (btn) btn.addEventListener("click", () => render());
}
function loadingHtml(text) {
  return '<div class="loading" role="status">' + esc(text || "Carregando…") + "</div>";
}

/* ---------- Navegação / rotas ---------- */
function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, "");
  const parts = raw.split("/").filter(Boolean).map(decodeURIComponent);
  return parts;
}
function navigate(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

const NAV = [
  { route: "painel", label: "Painel", icon: ICONS.home },
  { route: "pacientes", label: "Pacientes", icon: ICONS.users },
  { route: "planos", label: "Planos", icon: ICONS.apple },
  { route: "agenda", label: "Agenda", icon: ICONS.calendar },
  { route: "mensagens", label: "Mensagens", icon: ICONS.chat },
  { route: "financeiro", label: "Financeiro", icon: ICONS.wallet },
];

function shellHtml(activeRoute, contentHtml) {
  const user = state.user;
  const navLinks = NAV.map((item) =>
    '<a href="#/' + item.route + '"' + (item.route === activeRoute ? ' class="active" aria-current="page"' : "") +
    ">" + item.icon + "<span>" + item.label + "</span></a>"
  ).join("");
  return (
    '<div class="mobile-top"><div class="logo">' + ICONS.leaf + '</div>' +
    '<div class="who"><b>' + esc(user.name) + "</b><span>Sistema de gestão</span></div>" +
    '<button type="button" class="btn-logout" data-logout>' + ICONS.logout + "Sair</button></div>" +
    '<div class="layout">' +
    '<aside class="sidebar">' +
    '<div class="brand"><div class="logo">' + ICONS.leaf + "</div><div><b>Sistema de Gestão</b><span>para nutricionistas</span></div></div>" +
    '<nav class="nav" aria-label="Navegação principal">' + navLinks + "</nav>" +
    '<div class="side-foot"><div class="user-chip"><div class="avatar" aria-hidden="true">' + esc(initials(user.name)) + "</div>" +
    "<div><b>" + esc(user.name) + "</b><span>" + esc(user.email) + "</span></div></div>" +
    '<button type="button" class="btn-logout" data-logout>' + ICONS.logout + "Sair</button></div>" +
    "</aside>" +
    '<main id="view">' + contentHtml + "</main>" +
    "</div>" +
    '<nav class="bottom-nav" aria-label="Navegação principal">' + navLinks + "</nav>"
  );
}

function bindShell() {
  $app.querySelectorAll("[data-logout]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try { await API.logout(); } catch (e) { /* sai mesmo se a rede falhar */ }
      state.user = null;
      state.patientsCache = null;
      state.appointmentsCache = null;
      state.paymentsCache = null;
      toast("Você saiu. Até logo!");
      location.hash = "#/login";
      render();
    });
  });
}

function setView(activeRoute, contentHtml) {
  $app.innerHTML = shellHtml(activeRoute, contentHtml);
  bindShell();
  return document.getElementById("view");
}

/* ---------- Login / Cadastro ---------- */
function authView(mode) {
  const isRegister = mode === "cadastro";
  $app.innerHTML =
    '<div class="auth"><div class="auth-card">' +
    '<div class="auth-brand"><div class="logo">' + ICONS.leaf + "</div>" +
    "<div><b>Sistema de Gestão</b><span>para nutricionistas</span></div></div>" +
    "<h1>" + (isRegister ? "Crie sua conta" : "Que bom te ver de novo") + "</h1>" +
    '<p class="sub">' + (isRegister
      ? "Organize pacientes, consultas e financeiro em um só lugar. Leva menos de um minuto."
      : "Entre para ver seus pacientes, sua agenda e seu financeiro.") + "</p>" +
    '<form class="form" id="auth-form" novalidate>' +
    (isRegister
      ? '<div class="field"><label for="f-name">Seu nome</label>' +
        '<input id="f-name" name="name" type="text" autocomplete="name" placeholder="Ex.: Ana Souza" required></div>'
      : "") +
    '<div class="field"><label for="f-email">E-mail</label>' +
    '<input id="f-email" name="email" type="email" autocomplete="email" inputmode="email" placeholder="voce@exemplo.com" required></div>' +
    '<div class="field"><label for="f-password">Senha</label>' +
    '<input id="f-password" name="password" type="password" autocomplete="' +
    (isRegister ? "new-password" : "current-password") + '" placeholder="Sua senha" required>' +
    (isRegister ? '<p class="hint">Use pelo menos 8 caracteres.</p>' : "") + "</div>" +
    '<div class="form-error" id="auth-error" role="alert" hidden></div>' +
    '<button type="submit" class="btn btn-primary btn-block" id="auth-submit">' +
    (isRegister ? "Criar conta e entrar" : "Entrar") + "</button>" +
    "</form>" +
    (isRegister ? "" :
      '<p class="auth-switch"><button type="button" id="auth-forgot">Esqueci minha senha</button></p>') +
    '<p class="auth-switch">' + (isRegister
      ? 'Já tem conta? <button type="button" id="auth-switch">Entrar</button>'
      : 'Ainda não tem conta? <button type="button" id="auth-switch">Criar conta</button>') + "</p>" +
    "</div></div>";

  document.getElementById("auth-switch").addEventListener("click", () => {
    location.hash = isRegister ? "#/login" : "#/cadastro";
  });
  const forgotBtn = document.getElementById("auth-forgot");
  if (forgotBtn) {
    forgotBtn.addEventListener("click", () => { location.hash = "#/esqueci-senha"; });
  }

  const form = document.getElementById("auth-form");
  const errorEl = document.getElementById("auth-error");
  const submitBtn = document.getElementById("auth-submit");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorEl.hidden = true;
    const email = form.email.value.trim();
    const password = form.password.value;
    const name = isRegister ? form.name.value.trim() : "";
    let validation = "";
    if (isRegister && name.length < 2) validation = "Informe seu nome.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) validation = "Informe um e-mail válido.";
    else if (!password) validation = "Informe sua senha.";
    else if (isRegister && password.length < 8) validation = "A senha precisa ter pelo menos 8 caracteres.";
    if (validation) {
      errorEl.textContent = validation;
      errorEl.hidden = false;
      return;
    }
    submitBtn.disabled = true;
    submitBtn.textContent = isRegister ? "Criando sua conta…" : "Entrando…";
    try {
      const data = isRegister
        ? await API.register({ name, email, password })
        : await API.login({ email, password });
      state.user = data.user;
      toast(isRegister ? "Conta criada. Bem-vinda ao seu sistema de gestão!" : "Bem-vinda de volta, " + firstName(state.user.name) + "!");
      location.hash = "#/painel";
      render();
    } catch (err) {
      errorEl.textContent = err.message || "Algo deu errado. Tente novamente.";
      errorEl.hidden = false;
      submitBtn.disabled = false;
      submitBtn.textContent = isRegister ? "Criar conta e entrar" : "Entrar";
    }
  });
  const firstInput = form.querySelector("input");
  if (firstInput) firstInput.focus();
}

/* ---------- Recuperação de senha ---------- */
function authCardHtml(title, sub, innerHtml) {
  return (
    '<div class="auth"><div class="auth-card">' +
    '<div class="auth-brand"><div class="logo">' + ICONS.leaf + "</div>" +
    "<div><b>Sistema de Gestão</b><span>para nutricionistas</span></div></div>" +
    "<h1>" + esc(title) + '</h1><p class="sub">' + esc(sub) + "</p>" +
    innerHtml + "</div></div>"
  );
}

function forgotPasswordView() {
  $app.innerHTML = authCardHtml(
    "Esqueci minha senha",
    "Informe o e-mail da sua conta. Se ela existir, enviamos um link para você criar uma senha nova (vale por 1 hora).",
    '<form class="form" id="forgot-form" novalidate>' +
    '<div class="field"><label for="f-email">E-mail</label>' +
    '<input id="f-email" name="email" type="email" autocomplete="email" inputmode="email" placeholder="voce@exemplo.com" required></div>' +
    '<div class="form-error" id="forgot-error" role="alert" hidden></div>' +
    '<div class="form-success" id="forgot-success" role="status" hidden></div>' +
    '<button type="submit" class="btn btn-primary btn-block" id="forgot-submit">Enviar link de recuperação</button>' +
    "</form>" +
    '<p class="auth-switch">Lembrou a senha? <button type="button" id="forgot-back">Entrar</button></p>'
  );
  document.getElementById("forgot-back").addEventListener("click", () => {
    location.hash = "#/login";
  });
  const form = document.getElementById("forgot-form");
  const errorEl = document.getElementById("forgot-error");
  const successEl = document.getElementById("forgot-success");
  const submitBtn = document.getElementById("forgot-submit");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorEl.hidden = true;
    successEl.hidden = true;
    const email = form.email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errorEl.textContent = "Informe um e-mail válido.";
      errorEl.hidden = false;
      return;
    }
    submitBtn.disabled = true;
    submitBtn.textContent = "Enviando…";
    try {
      const data = await API.forgotPassword({ email });
      successEl.textContent = data.message ||
        "Se existir uma conta com este e-mail, enviamos um link para redefinir a senha.";
      successEl.hidden = false;
      submitBtn.textContent = "Link solicitado";
    } catch (err) {
      errorEl.textContent = err.message || "Algo deu errado. Tente novamente.";
      errorEl.hidden = false;
      submitBtn.disabled = false;
      submitBtn.textContent = "Enviar link de recuperação";
    }
  });
  form.email.focus();
}

function resetPasswordView(token) {
  $app.innerHTML = authCardHtml(
    "Criar senha nova",
    "Escolha uma senha nova para a sua conta. Ao salvar, você entra com ela na tela de login e as sessões abertas são encerradas.",
    '<form class="form" id="reset-form" novalidate>' +
    '<div class="field"><label for="f-password">Senha nova</label>' +
    '<input id="f-password" name="password" type="password" autocomplete="new-password" placeholder="Sua senha nova" required>' +
    '<p class="hint">Use pelo menos 8 caracteres.</p></div>' +
    '<div class="field"><label for="f-confirm">Repita a senha nova</label>' +
    '<input id="f-confirm" name="confirm" type="password" autocomplete="new-password" placeholder="Repita a senha" required></div>' +
    '<div class="form-error" id="reset-error" role="alert" hidden></div>' +
    '<button type="submit" class="btn btn-primary btn-block" id="reset-submit">Salvar senha nova</button>' +
    "</form>" +
    '<p class="auth-switch">O link expirou? <button type="button" id="reset-again">Pedir um novo link</button></p>'
  );
  document.getElementById("reset-again").addEventListener("click", () => {
    location.hash = "#/esqueci-senha";
  });
  const form = document.getElementById("reset-form");
  const errorEl = document.getElementById("reset-error");
  const submitBtn = document.getElementById("reset-submit");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorEl.hidden = true;
    const password = form.password.value;
    const confirm = form.confirm.value;
    let validation = "";
    if (!token) validation = "Link inválido ou expirado. Peça um novo link de recuperação.";
    else if (password.length < 8) validation = "A senha precisa ter pelo menos 8 caracteres.";
    else if (password !== confirm) validation = "As senhas não conferem. Confira e tente de novo.";
    if (validation) {
      errorEl.textContent = validation;
      errorEl.hidden = false;
      return;
    }
    submitBtn.disabled = true;
    submitBtn.textContent = "Salvando…";
    try {
      await API.resetPassword({ token, password });
      toast("Senha redefinida. Entre com a senha nova.");
      location.hash = "#/login";
      render();
    } catch (err) {
      errorEl.textContent = err.message || "Algo deu errado. Tente novamente.";
      errorEl.hidden = false;
      submitBtn.disabled = false;
      submitBtn.textContent = "Salvar senha nova";
    }
  });
  form.password.focus();
}

/* ---------- Painel ---------- */
function appointmentRowHtml(appt, showDate, actionsHtml) {
  const dt = formatDateTime(appt.startsAt);
  const typeTag = appt.type === "online"
    ? '<span class="tag tag-blue">' + ICONS.video + "Online</span>"
    : '<span class="tag tag-gray">' + ICONS.pin + "Presencial</span>";
  const statusTag = appt.status === "realizada"
    ? '<span class="tag tag-green">Realizada</span>'
    : appt.status === "cancelada"
      ? '<span class="tag tag-red">Cancelada</span>'
      : "";
  return (
    '<div class="row' + (appt.status !== "agendada" ? " dim" : "") + '">' +
    '<div class="time">' + esc(dt.timeLabel) + (showDate ? "<small>" + esc(dt.dateLabel) + "</small>" : "") + "</div>" +
    '<div class="grow"><b>' + esc(appt.patientName || "Paciente") + "</b>" +
    '<p class="meta">' + esc(dt.weekday) + ", " + esc(dt.fullDate) +
    (appt.notes ? " · " + esc(appt.notes) : "") + "</p></div>" +
    typeTag + statusTag + (actionsHtml || "") + "</div>"
  );
}

async function dashboardView(seq) {
  const view = setView("painel", loadingHtml("Carregando seu painel…"));
  let data;
  try {
    data = await API.dashboard(todayLocal(), monthLocal());
  } catch (err) {
    if (seq !== state.renderSeq) return;
    if (handleApiError(err)) return;
    view.innerHTML = '<div class="page-head"><div><h1>Painel</h1></div></div>' + errorBoxHtml(err.message);
    bindRetry(view);
    return;
  }
  if (seq !== state.renderSeq) return;

  const now = new Date();
  const greeting = now.getHours() < 12 ? "Bom dia" : now.getHours() < 18 ? "Boa tarde" : "Boa noite";
  const upcoming = data.upcomingAppointments || [];
  const isFirstAccess = !data.activePatients && !upcoming.length && !data.receivedMonthCents && !data.receivableCents;

  view.innerHTML =
    '<section class="hero"><div><h1>' + greeting + ", " + esc(firstName(state.user.name)) + "!</h1>" +
    "<p>" + (isFirstAccess
      ? "Seu sistema de gestão está pronto. Comece cadastrando sua primeira paciente e agendando a primeira consulta."
      : "Aqui está o resumo do seu consultório hoje: pacientes, consultas e financeiro em um só lugar.") + "</p></div>" +
    '<div class="date-chip"><b>' + now.getDate() + "</b><span>" +
    esc(WEEKDAYS[now.getDay()]) + " · " + esc(MONTHS[now.getMonth()]) + "</span></div></section>" +
    '<div class="quick-actions">' +
    '<a class="btn btn-primary" href="#/pacientes/novo">' + ICONS.plus + "Novo paciente</a>" +
    '<a class="btn" href="#/agenda/nova">' + ICONS.calendar + "Nova consulta</a>" +
    '<a class="btn" href="#/planos/novo">' + ICONS.apple + "Novo plano</a>" +
    '<a class="btn" href="#/mensagens">' + ICONS.chat + "Mensagem pronta</a>" +
    '<a class="btn" href="#/financeiro/novo">' + ICONS.wallet + "Novo lançamento</a></div>" +
    '<section class="stats" aria-label="Resumo">' +
    '<div class="stat"><small>Pacientes ativos</small><b>' + esc(data.activePatients || 0) + "</b><span>em acompanhamento</span></div>" +
    '<div class="stat"><small>Consultas hoje</small><b>' + esc(data.appointmentsToday || 0) + "</b><span>na agenda de hoje</span></div>" +
    '<div class="stat"><small>Recebido no mês</small><b>' + esc(formatMoney(data.receivedMonthCents)) + "</b><span>pagamentos confirmados</span></div>" +
    '<div class="stat"><small>A receber</small><b>' + esc(formatMoney(data.receivableCents)) + "</b><span>" +
    esc(data.pendingPayments || 0) + (data.pendingPayments === 1 ? " pagamento pendente" : " pagamentos pendentes") + "</span></div>" +
    "</section>" +
    '<section class="card"><div class="card-head"><div><h2>Próximas consultas</h2>' +
    '<p class="sub">Suas próximas consultas agendadas.</p></div><div class="spacer"></div>' +
    '<a class="btn btn-soft btn-sm" href="#/agenda">Ver agenda</a></div>' +
    (upcoming.length
      ? upcoming.map((a) => appointmentRowHtml(a, true)).join("")
      : '<div class="empty"><b>Nenhuma consulta agendada</b>Quando você agendar uma consulta, ela aparece aqui.' +
        '<br><a class="btn btn-primary" href="#/agenda/nova">' + ICONS.plus + "Agendar consulta</a></div>") +
    "</section>";
}

/* ---------- Pacientes ---------- */
function patientTagsHtml(p) {
  let tags = p.status === "inativo"
    ? '<span class="tag tag-gray">Inativo</span>'
    : '<span class="tag tag-green">Ativo</span>';
  if (p.allergies && String(p.allergies).trim()) {
    tags += ' <span class="tag tag-red">' + ICONS.alert + "Alergia</span>";
  }
  return tags;
}

async function patientsView(seq) {
  const view = setView("pacientes",
    '<div class="page-head"><div><h1>Pacientes</h1>' +
    '<p class="sub">Todas as suas pacientes em um só lugar.</p></div><div class="spacer"></div>' +
    '<a class="btn btn-primary" href="#/pacientes/novo">' + ICONS.plus + "Novo paciente</a></div>" +
    '<label class="field" style="display:block"><span style="position:absolute;left:-9999px">Buscar paciente</span>' +
    '<input class="search" id="patient-search" type="search" placeholder="Buscar por nome…" autocomplete="off"></label>' +
    '<div id="patient-list">' + loadingHtml("Carregando pacientes…") + "</div>");

  const listEl = document.getElementById("patient-list");
  const searchEl = document.getElementById("patient-search");
  let searchSeq = 0;

  async function load(q) {
    const mySeq = ++searchSeq;
    try {
      const data = await API.patients(q);
      if (seq !== state.renderSeq || mySeq !== searchSeq) return;
      const patients = data.patients || [];
      if (!q) state.patientsCache = patients;
      if (!patients.length) {
        listEl.innerHTML = q
          ? '<div class="card"><div class="empty"><b>Nenhuma paciente encontrada</b>Nada para “' + esc(q) + '”. Tente outro nome.</div></div>'
          : '<div class="card"><div class="empty"><b>Nenhuma paciente ainda</b>Cadastre sua primeira paciente para começar a organizar o consultório.' +
            '<br><a class="btn btn-primary" href="#/pacientes/novo">' + ICONS.plus + "Cadastrar paciente</a></div></div>";
        return;
      }
      listEl.innerHTML = patients.map((p) =>
        '<a class="patient-link" href="#/pacientes/' + encodeURIComponent(p.id) + '">' +
        '<div class="avatar" aria-hidden="true">' + esc(initials(p.name)) + "</div>" +
        '<div class="grow"><b>' + esc(p.name) + "</b>" +
        '<p class="meta">' + esc(p.goal || "Sem objetivo cadastrado") +
        (p.phone ? " · " + esc(p.phone) : "") + "</p></div>" +
        "<div>" + patientTagsHtml(p) + "</div>" +
        '<span class="chev">' + ICONS.chev + "</span></a>"
      ).join("");
    } catch (err) {
      if (seq !== state.renderSeq || mySeq !== searchSeq) return;
      if (handleApiError(err)) return;
      listEl.innerHTML = errorBoxHtml(err.message);
      bindRetry(listEl);
    }
  }

  let debounce = null;
  searchEl.addEventListener("input", () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => load(searchEl.value.trim()), 300);
  });
  load("");
}

function detailItem(label, value) {
  if (value == null || String(value).trim() === "") return "";
  return '<div class="item"><small>' + esc(label) + "</small><p>" + esc(value) + "</p></div>";
}

async function patientDetailView(seq, id) {
  const view = setView("pacientes", loadingHtml("Carregando ficha da paciente…"));
  let patient;
  try {
    const data = await API.patient(id);
    patient = data.patient;
  } catch (err) {
    if (seq !== state.renderSeq) return;
    if (handleApiError(err)) return;
    view.innerHTML = '<a class="back-link" href="#/pacientes">' + ICONS.back + "Pacientes</a>" +
      errorBoxHtml(err.status === 404 ? "Paciente não encontrada. Ela pode ter sido excluída." : err.message);
    bindRetry(view);
    return;
  }
  if (seq !== state.renderSeq) return;

  const age = ageFromBirthDate(patient.birthDate);
  const wa = whatsappLink(patient.phone);
  const weightDiff = (patient.initialWeightKg != null && patient.currentWeightKg != null)
    ? Number(patient.currentWeightKg) - Number(patient.initialWeightKg)
    : null;

  view.innerHTML =
    '<a class="back-link" href="#/pacientes">' + ICONS.back + "Pacientes</a>" +
    '<div class="page-head"><div class="avatar" style="width:52px;height:52px;border-radius:16px;font-size:17px" aria-hidden="true">' +
    esc(initials(patient.name)) + "</div>" +
    "<div><h1>" + esc(patient.name) + '</h1><p class="sub">' +
    esc(patient.goal || "Sem objetivo cadastrado") + "</p></div>" +
    '<div class="spacer"></div><div>' + patientTagsHtml(patient) + "</div></div>" +
    (patient.allergies && String(patient.allergies).trim()
      ? '<div class="alert" role="alert">' + ICONS.alert + "<span><strong>Alergias:</strong> " + esc(patient.allergies) + "</span></div>"
      : "") +
    '<section class="card"><h2>Resumo</h2><div class="detail-grid">' +
    '<div class="box"><small>Peso inicial</small><b>' + esc(formatKg(patient.initialWeightKg)) + "</b></div>" +
    '<div class="box"><small>Peso atual</small><b>' + esc(formatKg(patient.currentWeightKg)) + "</b>" +
    (weightDiff != null && weightDiff !== 0
      ? "<span>" + (weightDiff < 0 ? "−" : "+") + esc(Math.abs(weightDiff).toLocaleString("pt-BR", { maximumFractionDigits: 1 })) + " kg desde o início</span>"
      : "") + "</div>" +
    '<div class="box"><small>Idade</small><b>' + (age != null ? esc(age) + " anos" : "—") + "</b>" +
    (patient.birthDate ? "<span>nasc. " + esc(formatDate(patient.birthDate)) + "</span>" : "") + "</div>" +
    "</div>" +
    '<div class="detail-list">' +
    detailItem("Telefone / WhatsApp", patient.phone) +
    detailItem("E-mail", patient.email) +
    detailItem("Objetivo", patient.goal) +
    detailItem("Observações", patient.notes) +
    "</div>" +
    '<div class="form-actions" style="margin-top:18px">' +
    (wa ? '<a class="btn btn-soft" href="' + esc(wa) + '" target="_blank" rel="noopener">Chamar no WhatsApp</a>' : "") +
    '<a class="btn" href="#/mensagens?paciente=' + encodeURIComponent(patient.id) + '">' + ICONS.chat + "Mensagem pronta</a>" +
    '<a class="btn" href="#/planos/novo?paciente=' + encodeURIComponent(patient.id) + '">' + ICONS.apple + "Novo plano</a>" +
    '<a class="btn" href="#/agenda/nova?paciente=' + encodeURIComponent(patient.id) + '">' + ICONS.calendar + "Agendar consulta</a>" +
    '<a class="btn btn-primary" href="#/pacientes/' + encodeURIComponent(patient.id) + '/editar">Editar ficha</a>' +
    "</div></section>" +
    '<section class="card"><h2>Excluir paciente</h2>' +
    '<p class="sub">Ao excluir, as consultas e os pagamentos desta paciente também são excluídos. Não dá para desfazer.</p>' +
    '<div class="form-actions" style="margin-top:14px">' +
    '<button type="button" class="btn btn-danger-soft" id="delete-patient">Excluir paciente</button></div></section>';

  document.getElementById("delete-patient").addEventListener("click", async (e) => {
    const ok = await confirmDialog({
      title: "Excluir " + patient.name + "?",
      message: "A ficha, as consultas e os pagamentos desta paciente serão excluídos de vez. Não dá para desfazer.",
      confirmLabel: "Sim, excluir tudo",
      danger: true,
    });
    if (!ok) return;
    e.currentTarget.disabled = true;
    try {
      await API.deletePatient(patient.id);
      state.patientsCache = null;
      toast("Paciente excluída.");
      location.hash = "#/pacientes";
    } catch (err) {
      e.currentTarget.disabled = false;
      handleApiError(err, "Não foi possível excluir a paciente.");
    }
  });
}

function patientFormHtml(patient) {
  const p = patient || {};
  const val = (v) => esc(v == null ? "" : v);
  return (
    '<form class="form" id="patient-form" novalidate>' +
    '<div class="field"><label for="pf-name">Nome da paciente *</label>' +
    '<input id="pf-name" name="name" type="text" autocomplete="off" placeholder="Nome completo" value="' + val(p.name) + '" required></div>' +
    '<div class="form-row">' +
    '<div class="field"><label for="pf-phone">Telefone / WhatsApp</label>' +
    '<input id="pf-phone" name="phone" type="tel" inputmode="tel" autocomplete="off" placeholder="(11) 99999-9999" value="' + val(p.phone) + '"></div>' +
    '<div class="field"><label for="pf-email">E-mail</label>' +
    '<input id="pf-email" name="email" type="email" inputmode="email" autocomplete="off" placeholder="paciente@exemplo.com" value="' + val(p.email) + '"></div>' +
    "</div>" +
    '<div class="form-row">' +
    '<div class="field"><label for="pf-birth">Data de nascimento</label>' +
    '<input id="pf-birth" name="birthDate" type="date" value="' + val(p.birthDate ? String(p.birthDate).slice(0, 10) : "") + '"></div>' +
    '<div class="field"><label for="pf-status">Status</label>' +
    '<select id="pf-status" name="status">' +
    '<option value="ativo"' + (p.status !== "inativo" ? " selected" : "") + ">Ativo — em acompanhamento</option>" +
    '<option value="inativo"' + (p.status === "inativo" ? " selected" : "") + ">Inativo</option>" +
    "</select></div></div>" +
    '<div class="field"><label for="pf-goal">Objetivo</label>' +
    '<input id="pf-goal" name="goal" type="text" autocomplete="off" placeholder="Ex.: Emagrecimento, ganho de massa, reeducação alimentar" value="' + val(p.goal) + '"></div>' +
    '<div class="field"><label for="pf-allergies">Alergias e restrições</label>' +
    '<input id="pf-allergies" name="allergies" type="text" autocomplete="off" placeholder="Ex.: Lactose, glúten, amendoim" value="' + val(p.allergies) + '">' +
    '<p class="hint">Se preencher, um alerta aparece na lista e na ficha da paciente.</p></div>' +
    '<div class="form-row">' +
    '<div class="field"><label for="pf-initial-weight">Peso inicial (kg)</label>' +
    '<input id="pf-initial-weight" name="initialWeightKg" type="text" inputmode="decimal" autocomplete="off" placeholder="Ex.: 72,5" value="' +
    val(p.initialWeightKg != null ? String(p.initialWeightKg).replace(".", ",") : "") + '"></div>' +
    '<div class="field"><label for="pf-current-weight">Peso atual (kg)</label>' +
    '<input id="pf-current-weight" name="currentWeightKg" type="text" inputmode="decimal" autocomplete="off" placeholder="Ex.: 69,8" value="' +
    val(p.currentWeightKg != null ? String(p.currentWeightKg).replace(".", ",") : "") + '"></div>' +
    "</div>" +
    '<div class="field"><label for="pf-notes">Observações</label>' +
    '<textarea id="pf-notes" name="notes" placeholder="Histórico, preferências, rotina, o que for importante lembrar…">' + val(p.notes) + "</textarea></div>" +
    '<div class="form-error" id="patient-error" role="alert" hidden></div>' +
    '<div class="form-actions">' +
    '<a class="btn" href="' + (patient ? "#/pacientes/" + encodeURIComponent(patient.id) : "#/pacientes") + '">Cancelar</a>' +
    '<button type="submit" class="btn btn-primary" id="patient-submit">' +
    (patient ? "Salvar alterações" : "Cadastrar paciente") + "</button></div></form>"
  );
}

async function patientFormView(seq, id) {
  const isEdit = Boolean(id);
  const view = setView("pacientes", loadingHtml(isEdit ? "Carregando ficha…" : "Preparando formulário…"));
  let patient = null;
  if (isEdit) {
    try {
      patient = (await API.patient(id)).patient;
    } catch (err) {
      if (seq !== state.renderSeq) return;
      if (handleApiError(err)) return;
      view.innerHTML = '<a class="back-link" href="#/pacientes">' + ICONS.back + "Pacientes</a>" + errorBoxHtml(err.message);
      bindRetry(view);
      return;
    }
    if (seq !== state.renderSeq) return;
  }
  view.innerHTML =
    '<a class="back-link" href="' + (isEdit ? "#/pacientes/" + encodeURIComponent(id) : "#/pacientes") + '">' +
    ICONS.back + (isEdit ? "Voltar para a ficha" : "Pacientes") + "</a>" +
    '<div class="page-head"><div><h1>' + (isEdit ? "Editar paciente" : "Novo paciente") + "</h1>" +
    '<p class="sub">' + (isEdit ? "Atualize os dados da ficha." : "Só o nome é obrigatório — o resto você completa quando quiser.") +
    "</p></div></div>" +
    '<section class="card">' + patientFormHtml(patient) + "</section>";

  const form = document.getElementById("patient-form");
  const errorEl = document.getElementById("patient-error");
  const submitBtn = document.getElementById("patient-submit");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorEl.hidden = true;
    const initialWeight = parseKg(form.initialWeightKg.value);
    const currentWeight = parseKg(form.currentWeightKg.value);
    const email = form.email.value.trim();
    let validation = "";
    if (!form.name.value.trim()) validation = "Informe o nome da paciente.";
    else if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) validation = "Informe um e-mail válido ou deixe o campo vazio.";
    else if (initialWeight === undefined || currentWeight === undefined) validation = "Confira os pesos: use números como 72,5.";
    if (validation) { errorEl.textContent = validation; errorEl.hidden = false; return; }

    const body = {
      name: form.name.value.trim(),
      phone: form.phone.value.trim() || null,
      email: email || null,
      birthDate: form.birthDate.value || null,
      goal: form.goal.value.trim() || null,
      allergies: form.allergies.value.trim() || null,
      notes: form.notes.value.trim() || null,
      status: form.status.value,
      initialWeightKg: initialWeight,
      currentWeightKg: currentWeight,
    };
    submitBtn.disabled = true;
    submitBtn.textContent = "Salvando…";
    try {
      const data = isEdit ? await API.updatePatient(id, body) : await API.createPatient(body);
      state.patientsCache = null;
      toast(isEdit ? "Ficha atualizada." : "Paciente cadastrada. Que comece o acompanhamento!");
      location.hash = "#/pacientes/" + encodeURIComponent(data.patient.id);
    } catch (err) {
      if (err.status === 401) { handleApiError(err); return; }
      errorEl.textContent = err.message || "Não foi possível salvar. Tente novamente.";
      errorEl.hidden = false;
      submitBtn.disabled = false;
      submitBtn.textContent = isEdit ? "Salvar alterações" : "Cadastrar paciente";
    }
  });
  form.name.focus();
}

/* ---------- Select de pacientes (agenda e financeiro) ---------- */
async function loadPatientsForSelect() {
  if (state.patientsCache) return state.patientsCache;
  const data = await API.patients("");
  state.patientsCache = data.patients || [];
  return state.patientsCache;
}
function patientOptionsHtml(patients, selectedId, includeNoneLabel) {
  let html = "";
  if (includeNoneLabel) html += '<option value="">' + esc(includeNoneLabel) + "</option>";
  html += patients.map((p) =>
    '<option value="' + esc(p.id) + '"' + (String(p.id) === String(selectedId) ? " selected" : "") + ">" +
    esc(p.name) + (p.status === "inativo" ? " (inativo)" : "") + "</option>"
  ).join("");
  return html;
}

/* ---------- Agenda ---------- */
async function agendaView(seq) {
  const view = setView("agenda",
    '<div class="page-head"><div><h1>Agenda</h1>' +
    '<p class="sub">Suas consultas presenciais e online.</p></div><div class="spacer"></div>' +
    '<a class="btn btn-primary" href="#/agenda/nova">' + ICONS.plus + "Nova consulta</a></div>" +
    '<div id="agenda-list">' + loadingHtml("Carregando agenda…") + "</div>");
  const listEl = document.getElementById("agenda-list");

  let appointments;
  try {
    const from = addDaysLocal(todayLocal(), -14);
    const to = addDaysLocal(todayLocal(), 90);
    const data = await API.appointments(from, to);
    appointments = (data.appointments || []).slice().sort((a, b) => String(a.startsAt).localeCompare(String(b.startsAt)));
    state.appointmentsCache = appointments;
  } catch (err) {
    if (seq !== state.renderSeq) return;
    if (handleApiError(err)) return;
    listEl.innerHTML = errorBoxHtml(err.message);
    bindRetry(listEl);
    return;
  }
  if (seq !== state.renderSeq) return;

  const nowStr = todayLocal() + "T" + pad2(new Date().getHours()) + ":" + pad2(new Date().getMinutes());
  const upcoming = appointments.filter((a) => a.status === "agendada" && String(a.startsAt) >= nowStr);
  const others = appointments.filter((a) => !(a.status === "agendada" && String(a.startsAt) >= nowStr))
    .sort((a, b) => String(b.startsAt).localeCompare(String(a.startsAt)));

  function rowWithActions(a) {
    const actions = [];
    if (a.status === "agendada") {
      actions.push('<button type="button" class="btn btn-soft btn-sm" data-act="done" data-id="' + esc(a.id) + '">' + ICONS.check + "Realizada</button>");
      actions.push('<button type="button" class="btn btn-sm" data-act="cancel" data-id="' + esc(a.id) + '">Cancelar</button>');
    } else {
      actions.push('<button type="button" class="btn btn-sm" data-act="reopen" data-id="' + esc(a.id) + '">Reabrir</button>');
    }
    actions.push('<a class="btn btn-sm" href="#/agenda/' + encodeURIComponent(a.id) + '/editar">Editar</a>');
    actions.push('<button type="button" class="btn btn-danger-soft btn-sm" data-act="delete" data-id="' + esc(a.id) + '">Excluir</button>');
    return appointmentRowHtml(a, true,
      '<div class="actions-inline">' + actions.join("") + "</div>");
  }

  listEl.innerHTML =
    '<h2 class="section-title">Próximas consultas</h2>' +
    '<section class="card">' + (upcoming.length
      ? upcoming.map(rowWithActions).join("")
      : '<div class="empty"><b>Nenhuma consulta agendada</b>Agende a próxima consulta para ela aparecer aqui.' +
        '<br><a class="btn btn-primary" href="#/agenda/nova">' + ICONS.plus + "Agendar consulta</a></div>") + "</section>" +
    (others.length
      ? '<h2 class="section-title">Recentes e concluídas</h2><section class="card">' +
        others.map(rowWithActions).join("") + "</section>"
      : "");

  listEl.querySelectorAll("[data-act]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const appt = appointments.find((a) => String(a.id) === btn.dataset.id);
      if (!appt) return;
      const act = btn.dataset.act;
      if (act === "delete") {
        const dt = formatDateTime(appt.startsAt);
        const ok = await confirmDialog({
          title: "Excluir esta consulta?",
          message: "A consulta de " + (appt.patientName || "paciente") + " em " + dt.fullDate +
            " às " + dt.timeLabel + " será excluída. Não dá para desfazer.",
          confirmLabel: "Sim, excluir",
          danger: true,
        });
        if (!ok) return;
      }
      btn.disabled = true;
      try {
        if (act === "delete") {
          await API.deleteAppointment(appt.id);
          toast("Consulta excluída.");
        } else {
          const status = act === "done" ? "realizada" : act === "cancel" ? "cancelada" : "agendada";
          await API.updateAppointment(appt.id, {
            patientId: appt.patientId, startsAt: appt.startsAt, type: appt.type,
            status, notes: appt.notes || null,
          });
          toast(status === "realizada" ? "Consulta marcada como realizada. Bom trabalho!"
            : status === "cancelada" ? "Consulta cancelada." : "Consulta reaberta.");
        }
        render();
      } catch (err) {
        btn.disabled = false;
        handleApiError(err, "Não foi possível atualizar a consulta.");
      }
    });
  });
}

async function appointmentFormView(seq, id, preselectedPatientId) {
  const isEdit = Boolean(id);
  const view = setView("agenda", loadingHtml(isEdit ? "Carregando consulta…" : "Preparando formulário…"));

  let appointment = null;
  if (isEdit) {
    appointment = (state.appointmentsCache || []).find((a) => String(a.id) === String(id)) || null;
    if (!appointment) {
      try {
        const data = await API.appointments(addDaysLocal(todayLocal(), -365), addDaysLocal(todayLocal(), 365));
        state.appointmentsCache = data.appointments || [];
        appointment = state.appointmentsCache.find((a) => String(a.id) === String(id)) || null;
      } catch (err) {
        if (seq !== state.renderSeq) return;
        if (handleApiError(err)) return;
        view.innerHTML = '<a class="back-link" href="#/agenda">' + ICONS.back + "Agenda</a>" + errorBoxHtml(err.message);
        bindRetry(view);
        return;
      }
    }
    if (!appointment) {
      view.innerHTML = '<a class="back-link" href="#/agenda">' + ICONS.back + "Agenda</a>" +
        errorBoxHtml("Consulta não encontrada. Ela pode ter sido excluída.");
      return;
    }
  }

  let patients;
  try {
    patients = await loadPatientsForSelect();
  } catch (err) {
    if (seq !== state.renderSeq) return;
    if (handleApiError(err)) return;
    view.innerHTML = '<a class="back-link" href="#/agenda">' + ICONS.back + "Agenda</a>" + errorBoxHtml(err.message);
    bindRetry(view);
    return;
  }
  if (seq !== state.renderSeq) return;

  if (!patients.length) {
    view.innerHTML =
      '<a class="back-link" href="#/agenda">' + ICONS.back + "Agenda</a>" +
      '<div class="page-head"><div><h1>Nova consulta</h1></div></div>' +
      '<section class="card"><div class="empty"><b>Primeiro, cadastre uma paciente</b>' +
      "Para agendar uma consulta, você precisa ter pelo menos uma paciente cadastrada." +
      '<br><a class="btn btn-primary" href="#/pacientes/novo">' + ICONS.plus + "Cadastrar paciente</a></div></section>";
    return;
  }

  const a = appointment || {};
  const defaultWhen = todayLocal() + "T09:00";
  view.innerHTML =
    '<a class="back-link" href="#/agenda">' + ICONS.back + "Agenda</a>" +
    '<div class="page-head"><div><h1>' + (isEdit ? "Editar consulta" : "Nova consulta") + "</h1>" +
    '<p class="sub">' + (isEdit ? "Ajuste os dados da consulta." : "Escolha a paciente, o dia e o horário.") + "</p></div></div>" +
    '<section class="card"><form class="form" id="appt-form" novalidate>' +
    '<div class="field"><label for="af-patient">Paciente *</label>' +
    '<select id="af-patient" name="patientId" required>' +
    patientOptionsHtml(patients, a.patientId || preselectedPatientId, null) + "</select></div>" +
    '<div class="form-row">' +
    '<div class="field"><label for="af-when">Data e hora *</label>' +
    '<input id="af-when" name="startsAt" type="datetime-local" value="' + esc(a.startsAt ? String(a.startsAt).slice(0, 16) : defaultWhen) + '" required></div>' +
    '<div class="field"><label for="af-type">Tipo de consulta</label>' +
    '<select id="af-type" name="type">' +
    '<option value="presencial"' + (a.type !== "online" ? " selected" : "") + ">Presencial</option>" +
    '<option value="online"' + (a.type === "online" ? " selected" : "") + ">Online</option>" +
    "</select></div></div>" +
    (isEdit
      ? '<div class="field"><label for="af-status">Status</label><select id="af-status" name="status">' +
        '<option value="agendada"' + (a.status === "agendada" ? " selected" : "") + ">Agendada</option>" +
        '<option value="realizada"' + (a.status === "realizada" ? " selected" : "") + ">Realizada</option>" +
        '<option value="cancelada"' + (a.status === "cancelada" ? " selected" : "") + ">Cancelada</option>" +
        "</select></div>"
      : "") +
    '<div class="field"><label for="af-notes">Observações</label>' +
    '<textarea id="af-notes" name="notes" placeholder="Ex.: Retorno de 30 dias, trazer exames…">' + esc(a.notes || "") + "</textarea></div>" +
    '<div class="form-error" id="appt-error" role="alert" hidden></div>' +
    '<div class="form-actions"><a class="btn" href="#/agenda">Cancelar</a>' +
    '<button type="submit" class="btn btn-primary" id="appt-submit">' +
    (isEdit ? "Salvar alterações" : "Agendar consulta") + "</button></div></form></section>";

  const form = document.getElementById("appt-form");
  const errorEl = document.getElementById("appt-error");
  const submitBtn = document.getElementById("appt-submit");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorEl.hidden = true;
    let validation = "";
    if (!form.patientId.value) validation = "Escolha a paciente.";
    else if (!form.startsAt.value) validation = "Informe a data e a hora da consulta.";
    if (validation) { errorEl.textContent = validation; errorEl.hidden = false; return; }
    const body = {
      patientId: isNaN(Number(form.patientId.value)) ? form.patientId.value : Number(form.patientId.value),
      startsAt: form.startsAt.value.slice(0, 16),
      type: form.type.value,
      notes: form.notes.value.trim() || null,
    };
    if (isEdit) body.status = form.status.value;
    submitBtn.disabled = true;
    submitBtn.textContent = "Salvando…";
    try {
      if (isEdit) await API.updateAppointment(id, body);
      else await API.createAppointment(body);
      toast(isEdit ? "Consulta atualizada." : "Consulta agendada.");
      location.hash = "#/agenda";
      render();
    } catch (err) {
      if (err.status === 401) { handleApiError(err); return; }
      errorEl.textContent = err.message || "Não foi possível salvar. Tente novamente.";
      errorEl.hidden = false;
      submitBtn.disabled = false;
      submitBtn.textContent = isEdit ? "Salvar alterações" : "Agendar consulta";
    }
  });
}

/* ---------- Financeiro ---------- */
async function financeView(seq) {
  const view = setView("financeiro",
    '<div class="page-head"><div><h1>Financeiro</h1>' +
    '<p class="sub">Consultas e pacotes: o que já entrou e o que falta receber.</p></div><div class="spacer"></div>' +
    '<a class="btn btn-primary" href="#/financeiro/novo">' + ICONS.plus + "Novo lançamento</a></div>" +
    '<div id="finance-summary">' + loadingHtml("Carregando resumo…") + "</div>" +
    '<div class="tabs" role="tablist" aria-label="Filtrar lançamentos">' +
    ["", "pendente", "pago"].map((f) =>
      '<button type="button" role="tab" data-filter="' + f + '"' +
      (state.paymentFilter === f ? ' class="active" aria-selected="true"' : ' aria-selected="false"') + ">" +
      (f === "" ? "Todos" : f === "pendente" ? "Pendentes" : "Pagos") + "</button>").join("") +
    "</div>" +
    '<div id="finance-list">' + loadingHtml("Carregando lançamentos…") + "</div>");

  view.querySelectorAll("[data-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.paymentFilter = btn.dataset.filter;
      render();
    });
  });

  const summaryEl = document.getElementById("finance-summary");
  const listEl = document.getElementById("finance-list");

  try {
    const [dash, payData] = await Promise.all([
      API.dashboard(todayLocal(), monthLocal()),
      API.payments(state.paymentFilter || undefined),
    ]);
    if (seq !== state.renderSeq) return;
    const payments = (payData.payments || []).slice()
      .sort((x, y) => String(y.dueDate).localeCompare(String(x.dueDate)));
    if (!state.paymentFilter) state.paymentsCache = payments;

    summaryEl.innerHTML =
      '<section class="stats" style="grid-template-columns:repeat(2,1fr)" aria-label="Resumo financeiro">' +
      '<div class="stat"><small>Recebido no mês</small><b>' + esc(formatMoney(dash.receivedMonthCents)) + "</b><span>pagamentos confirmados</span></div>" +
      '<div class="stat"><small>A receber</small><b>' + esc(formatMoney(dash.receivableCents)) + "</b><span>" +
      esc(dash.pendingPayments || 0) + (dash.pendingPayments === 1 ? " pagamento pendente" : " pagamentos pendentes") + "</span></div>" +
      "</section>";

    if (!payments.length) {
      listEl.innerHTML = '<section class="card"><div class="empty"><b>' +
        (state.paymentFilter === "pago" ? "Nenhum pagamento recebido ainda"
          : state.paymentFilter === "pendente" ? "Nada pendente. Tudo em dia!"
          : "Nenhum lançamento ainda") + "</b>" +
        (state.paymentFilter
          ? "Quando houver lançamentos neste filtro, eles aparecem aqui."
          : "Registre consultas e pacotes para acompanhar o que você já recebeu e o que falta receber.") +
        '<br><a class="btn btn-primary" href="#/financeiro/novo">' + ICONS.plus + "Novo lançamento</a></div></section>";
      return;
    }

    listEl.innerHTML = '<section class="card">' + payments.map((pay) => {
      const overdue = pay.status === "pendente" && String(pay.dueDate) < todayLocal();
      const statusTag = pay.status === "pago"
        ? '<span class="tag tag-green">Pago</span>'
        : overdue
          ? '<span class="tag tag-red">Vencido</span>'
          : '<span class="tag tag-amber">Pendente</span>';
      const actions = [];
      if (pay.status === "pendente") {
        actions.push('<button type="button" class="btn btn-soft btn-sm" data-act="pay" data-id="' + esc(pay.id) + '">' + ICONS.check + "Marcar como pago</button>");
      }
      actions.push('<a class="btn btn-sm" href="#/financeiro/' + encodeURIComponent(pay.id) + '/editar">Editar</a>');
      actions.push('<button type="button" class="btn btn-danger-soft btn-sm" data-act="delete" data-id="' + esc(pay.id) + '">Excluir</button>');
      return (
        '<div class="row' + (pay.status === "pago" ? " dim" : "") + '">' +
        '<div class="grow"><b>' + esc(pay.description || "Lançamento") + "</b>" +
        '<p class="meta">' + (pay.patientName ? esc(pay.patientName) + " · " : "") +
        (pay.status === "pago" ? "vencimento " : "vence ") + esc(formatDate(pay.dueDate)) + "</p></div>" +
        '<span class="money">' + esc(formatMoney(pay.amountCents)) + "</span>" + statusTag +
        '<div class="actions-inline">' + actions.join("") + "</div></div>"
      );
    }).join("") + "</section>";

    listEl.querySelectorAll("[data-act]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const pay = payments.find((x) => String(x.id) === btn.dataset.id);
        if (!pay) return;
        if (btn.dataset.act === "delete") {
          const ok = await confirmDialog({
            title: "Excluir este lançamento?",
            message: "“" + (pay.description || "Lançamento") + "” de " + formatMoney(pay.amountCents) +
              " será excluído. Não dá para desfazer.",
            confirmLabel: "Sim, excluir",
            danger: true,
          });
          if (!ok) return;
        }
        btn.disabled = true;
        try {
          if (btn.dataset.act === "delete") {
            await API.deletePayment(pay.id);
            toast("Lançamento excluído.");
          } else {
            await API.updatePayment(pay.id, {
              patientId: pay.patientId != null ? pay.patientId : null,
              description: pay.description, amountCents: pay.amountCents,
              dueDate: pay.dueDate, status: "pago",
            });
            toast("Pagamento confirmado. Dinheiro no bolso!");
          }
          render();
        } catch (err) {
          btn.disabled = false;
          handleApiError(err, "Não foi possível atualizar o lançamento.");
        }
      });
    });
  } catch (err) {
    if (seq !== state.renderSeq) return;
    if (handleApiError(err)) return;
    summaryEl.innerHTML = "";
    listEl.innerHTML = errorBoxHtml(err.message);
    bindRetry(listEl);
  }
}

async function paymentFormView(seq, id) {
  const isEdit = Boolean(id);
  const view = setView("financeiro", loadingHtml(isEdit ? "Carregando lançamento…" : "Preparando formulário…"));

  let payment = null;
  if (isEdit) {
    payment = (state.paymentsCache || []).find((x) => String(x.id) === String(id)) || null;
    if (!payment) {
      try {
        const data = await API.payments();
        state.paymentsCache = data.payments || [];
        payment = state.paymentsCache.find((x) => String(x.id) === String(id)) || null;
      } catch (err) {
        if (seq !== state.renderSeq) return;
        if (handleApiError(err)) return;
        view.innerHTML = '<a class="back-link" href="#/financeiro">' + ICONS.back + "Financeiro</a>" + errorBoxHtml(err.message);
        bindRetry(view);
        return;
      }
    }
    if (!payment) {
      view.innerHTML = '<a class="back-link" href="#/financeiro">' + ICONS.back + "Financeiro</a>" +
        errorBoxHtml("Lançamento não encontrado. Ele pode ter sido excluído.");
      return;
    }
  }

  let patients = [];
  try {
    patients = await loadPatientsForSelect();
  } catch (err) {
    if (seq !== state.renderSeq) return;
    if (handleApiError(err)) return;
    patients = []; // paciente é opcional: segue sem a lista
  }
  if (seq !== state.renderSeq) return;

  const pay = payment || {};
  view.innerHTML =
    '<a class="back-link" href="#/financeiro">' + ICONS.back + "Financeiro</a>" +
    '<div class="page-head"><div><h1>' + (isEdit ? "Editar lançamento" : "Novo lançamento") + "</h1>" +
    '<p class="sub">Consulta avulsa, pacote, retorno — registre e acompanhe.</p></div></div>' +
    '<section class="card"><form class="form" id="pay-form" novalidate>' +
    '<div class="field"><label for="pay-description">Descrição *</label>' +
    '<input id="pay-description" name="description" type="text" autocomplete="off" placeholder="Ex.: Consulta de retorno, Pacote mensal" value="' +
    esc(pay.description || "") + '" required></div>' +
    '<div class="field"><label for="pay-patient">Paciente (opcional)</label>' +
    '<select id="pay-patient" name="patientId">' +
    patientOptionsHtml(patients, pay.patientId, "Sem paciente vinculada") + "</select></div>" +
    '<div class="form-row">' +
    '<div class="field"><label for="pay-amount">Valor (R$) *</label>' +
    '<input id="pay-amount" name="amount" type="text" inputmode="decimal" autocomplete="off" placeholder="Ex.: 150,00" value="' +
    esc(isEdit ? centsToInput(pay.amountCents) : "") + '" required></div>' +
    '<div class="field"><label for="pay-due">Data de vencimento *</label>' +
    '<input id="pay-due" name="dueDate" type="date" value="' + esc(pay.dueDate ? String(pay.dueDate).slice(0, 10) : todayLocal()) + '" required></div>' +
    "</div>" +
    '<div class="field"><label for="pay-status">Situação</label>' +
    '<select id="pay-status" name="status">' +
    '<option value="pendente"' + (pay.status !== "pago" ? " selected" : "") + ">Pendente — ainda vou receber</option>" +
    '<option value="pago"' + (pay.status === "pago" ? " selected" : "") + ">Pago — já recebi</option>" +
    "</select></div>" +
    '<div class="form-error" id="pay-error" role="alert" hidden></div>' +
    '<div class="form-actions"><a class="btn" href="#/financeiro">Cancelar</a>' +
    '<button type="submit" class="btn btn-primary" id="pay-submit">' +
    (isEdit ? "Salvar alterações" : "Salvar lançamento") + "</button></div></form></section>";

  const form = document.getElementById("pay-form");
  const errorEl = document.getElementById("pay-error");
  const submitBtn = document.getElementById("pay-submit");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorEl.hidden = true;
    const amountCents = parseMoneyToCents(form.amount.value);
    let validation = "";
    if (!form.description.value.trim()) validation = "Informe uma descrição para o lançamento.";
    else if (amountCents == null || amountCents <= 0) validation = "Informe um valor válido, como 150 ou 150,50.";
    else if (!form.dueDate.value) validation = "Informe a data de vencimento.";
    if (validation) { errorEl.textContent = validation; errorEl.hidden = false; return; }
    const rawPatientId = form.patientId.value;
    const body = {
      patientId: rawPatientId === "" ? null : (isNaN(Number(rawPatientId)) ? rawPatientId : Number(rawPatientId)),
      description: form.description.value.trim(),
      amountCents,
      dueDate: form.dueDate.value,
      status: form.status.value,
    };
    submitBtn.disabled = true;
    submitBtn.textContent = "Salvando…";
    try {
      if (isEdit) await API.updatePayment(id, body);
      else await API.createPayment(body);
      toast(isEdit ? "Lançamento atualizado." : "Lançamento salvo.");
      location.hash = "#/financeiro";
      render();
    } catch (err) {
      if (err.status === 401) { handleApiError(err); return; }
      errorEl.textContent = err.message || "Não foi possível salvar. Tente novamente.";
      errorEl.hidden = false;
      submitBtn.disabled = false;
      submitBtn.textContent = isEdit ? "Salvar alterações" : "Salvar lançamento";
    }
  });
  form.description.focus();
}

/* ---------- Roteador e início ---------- */
function render() {
  const seq = ++state.renderSeq;
  window.scrollTo(0, 0);
  let parts = parseRoute();
  // Suporta "#/agenda/nova?paciente=ID" (atalho da ficha)
  let query = {};
  if (parts.length && parts[parts.length - 1].includes("?")) {
    const last = parts[parts.length - 1];
    const qIndex = last.indexOf("?");
    parts[parts.length - 1] = last.slice(0, qIndex);
    new URLSearchParams(last.slice(qIndex + 1)).forEach((v, k) => { query[k] = v; });
  }
  const [head, second, third] = parts;

  if (!state.user) {
    if (head === "esqueci-senha") { forgotPasswordView(); return; }
    if (head === "redefinir-senha") { resetPasswordView(query.token || ""); return; }
    authView(head === "cadastro" ? "cadastro" : "login");
    return;
  }
  if (!head || head === "login" || head === "cadastro" ||
      head === "esqueci-senha" || head === "redefinir-senha") {
    if (location.hash !== "#/painel") { location.hash = "#/painel"; return; }
    dashboardView(seq);
    return;
  }
  switch (head) {
    case "painel":
      dashboardView(seq);
      break;
    case "pacientes":
      if (!second) patientsView(seq);
      else if (second === "novo") patientFormView(seq, null);
      else if (third === "editar") patientFormView(seq, second);
      else patientDetailView(seq, second);
      break;
    case "agenda":
      if (!second) agendaView(seq);
      else if (second === "nova") appointmentFormView(seq, null, query.paciente || null);
      else if (third === "editar") appointmentFormView(seq, second, null);
      else agendaView(seq);
      break;
    case "financeiro":
      if (!second) financeView(seq);
      else if (second === "novo") paymentFormView(seq, null);
      else if (third === "editar") paymentFormView(seq, second);
      else financeView(seq);
      break;
    case "planos":
      if (!second) mealPlansView(seq, query.paciente || null);
      else if (second === "novo") mealPlanFormView(seq, null, query.paciente || null);
      else if (third === "editar") mealPlanFormView(seq, second, null);
      else mealPlanDetailView(seq, second);
      break;
    case "mensagens":
      messagesView(seq, query.paciente || null);
      break;
    default:
      location.hash = "#/painel";
  }
}

window.addEventListener("hashchange", render);

(async function boot() {
  try {
    const data = await API.me();
    state.user = data.user || null;
  } catch (e) {
    state.user = null; // 401 ou API indisponível: mostra o login, sem travar
  }
  render();
})();
