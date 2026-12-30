"use strict";
/* Planos alimentares (base TACO) — lista, ficha, editor e compartilhamento.
   Depende dos globais de app.js (state, setView, toast, ICONS...) e de
   api.js (API, esc, fmtNum, normalizeText, copyText). Carregado antes de
   app.js; as funções só rodam depois que tudo carregou. */

const TACO_FOOTNOTE =
  "Valores nutricionais: Tabela TACO, 4ª edição, NEPA/UNICAMP (por 100 g de alimento).";

const DEFAULT_MEALS = [
  { name: "Café da manhã", time: "07:30" },
  { name: "Lanche da manhã", time: "10:00" },
  { name: "Almoço", time: "12:30" },
  { name: "Lanche da tarde", time: "16:00" },
  { name: "Jantar", time: "19:30" },
];

/* Sinônimos de alergia (mesma ideia do servidor) para avisar no editor. */
const ALLERGY_SYNONYMS = {
  leite: ["leite", "lactose", "queijo", "iogurte", "requeijao", "manteiga", "creme de leite", "ricota", "mussarela", "parmesao"],
  lactose: ["leite", "lactose", "queijo", "iogurte", "requeijao", "manteiga", "creme de leite"],
  ovo: ["ovo", "ovos", "maionese", "omelete"],
  ovos: ["ovo", "ovos", "maionese", "omelete"],
  gluten: ["trigo", "farinha de trigo", "pao", "macarrao", "bolo", "biscoito", "aveia", "centeio", "cevada"],
  trigo: ["trigo", "farinha de trigo", "pao", "macarrao", "bolo", "biscoito"],
  soja: ["soja", "tofu", "shoyu"],
  castanha: ["castanha", "nozes", "amendoas", "avela", "pistache", "macadamia"],
  nozes: ["nozes", "castanha", "amendoas", "avela"],
  amendoim: ["amendoim", "pacoca"],
  peixe: ["peixe", "atum", "sardinha", "salmao", "tilapia", "bacalhau", "pescada"],
  camarao: ["camarao", "frutos do mar", "lagosta", "caranguejo", "siri"],
};

function allergyTermsClient(allergiesText) {
  if (!allergiesText) return [];
  const parts = normalizeText(allergiesText)
    .split(/[,;/]|\be\b/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 3);
  const terms = new Set();
  for (const part of parts) {
    terms.add(part);
    (ALLERGY_SYNONYMS[part] || []).forEach((s) => terms.add(s));
    const words = part.split(/\s+/);
    if (words.length > 1) {
      const last = words[words.length - 1];
      if (last.length >= 3) {
        terms.add(last);
        (ALLERGY_SYNONYMS[last] || []).forEach((s) => terms.add(s));
      }
    }
  }
  return [...terms];
}

function planItemTotals(item) {
  const calc = (per100) =>
    per100 == null ? null : Math.round(((per100 * item.grams) / 100) * 10) / 10;
  return {
    kcal: calc(item.kcal100g),
    proteinG: calc(item.protein100g),
    carbsG: calc(item.carbs100g),
    fatG: calc(item.fat100g),
    fiberG: calc(item.fiber100g),
    sodiumMg: calc(item.sodium100gMg),
  };
}

function planSumTotals(items) {
  const totals = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0, sodiumMg: 0, hasMissing: false };
  for (const item of items) {
    const t = planItemTotals(item);
    for (const key of ["kcal", "proteinG", "carbsG", "fatG", "fiberG", "sodiumMg"]) {
      if (t[key] == null) totals.hasMissing = true;
      else totals[key] += t[key];
    }
  }
  for (const key of ["kcal", "proteinG", "carbsG", "fatG", "fiberG", "sodiumMg"]) {
    totals[key] = Math.round(totals[key] * 10) / 10;
  }
  return totals;
}

function totalsLineHtml(totals) {
  return (
    "<b>" + fmtNum(totals.kcal) + " kcal</b> · Proteína " + fmtNum(totals.proteinG, 1) +
    " g · Carboidrato " + fmtNum(totals.carbsG, 1) + " g · Lipídios " +
    fmtNum(totals.fatG, 1) + " g · Fibra " + fmtNum(totals.fiberG, 1) + " g"
  );
}

function goalProgressHtml(label, value, goal, unit) {
  if (!goal) return "";
  const pct = Math.min(100, Math.round((value / goal) * 100));
  const over = value > goal;
  return (
    '<div class="goal-row"><div class="goal-head"><span>' + esc(label) + "</span><b>" +
    fmtNum(value, unit === "kcal" ? 0 : 1) + " / " + fmtNum(goal) + " " + esc(unit) +
    " (" + pct + "%)</b></div>" +
    '<div class="goal-bar"><span class="' + (over ? "over" : "") + '" style="width:' + pct + '%"></span></div></div>'
  );
}

/* ---------- Lista de planos ---------- */

async function mealPlansView(seq, preselectedPatientId) {
  const view = setView("planos",
    '<div class="page-head"><div><h1>Planos alimentares</h1>' +
    '<p class="sub">Planos montados com a tabela TACO, com calorias e macros calculados.</p></div>' +
    '<div class="spacer"></div>' +
    '<a class="btn btn-primary" href="#/planos/novo">' + ICONS.plus + "Novo plano</a></div>" +
    '<div class="tabs" role="tablist">' +
    '<button type="button" data-filter="ativo" class="active">Ativos</button>' +
    '<button type="button" data-filter="arquivado">Arquivados</button>' +
    '<button type="button" data-filter="">Todos</button></div>' +
    '<div id="plan-list">' + loadingHtml("Carregando planos…") + "</div>" +
    '<p class="footnote">' + esc(TACO_FOOTNOTE) + "</p>");

  const listEl = document.getElementById("plan-list");
  let filter = "ativo";

  async function load() {
    try {
      const data = await API.mealPlans(preselectedPatientId || null, filter || null);
      if (seq !== state.renderSeq) return;
      const plans = data.plans || [];
      if (!plans.length) {
        listEl.innerHTML =
          '<div class="card"><div class="empty"><b>Nenhum plano ' +
          (filter === "arquivado" ? "arquivado" : "ativo") + " ainda</b>" +
          "Monte o primeiro plano alimentar buscando os alimentos na tabela TACO." +
          '<br><a class="btn btn-primary" href="#/planos/novo">' + ICONS.plus + "Montar plano</a></div></div>";
        return;
      }
      listEl.innerHTML = plans.map((plan) =>
        '<a class="patient-link" href="#/planos/' + encodeURIComponent(plan.id) + '">' +
        '<div class="avatar" aria-hidden="true">' + esc(initials(plan.patientName || "?")) + "</div>" +
        '<div class="grow"><b>' + esc(plan.title) + "</b>" +
        '<p class="meta">' + esc(plan.patientName || "") +
        (plan.planDate ? " · " + esc(formatDate(plan.planDate)) : "") +
        " · " + fmtNum(plan.totals && plan.totals.kcal) + " kcal/dia</p></div>" +
        (plan.status === "arquivado"
          ? '<span class="tag tag-gray">Arquivado</span>'
          : '<span class="tag tag-green">Ativo</span>') +
        '<span class="chev">' + ICONS.chev + "</span></a>"
      ).join("");
    } catch (err) {
      if (seq !== state.renderSeq) return;
      if (handleApiError(err)) return;
      listEl.innerHTML = errorBoxHtml(err.message);
      bindRetry(listEl);
    }
  }

  view.querySelectorAll("[data-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      filter = btn.dataset.filter;
      view.querySelectorAll("[data-filter]").forEach((b) =>
        b.classList.toggle("active", b === btn));
      load();
    });
  });
  load();
}

/* ---------- Ficha do plano ---------- */

async function mealPlanDetailView(seq, id) {
  const view = setView("planos", loadingHtml("Carregando plano alimentar…"));
  let plan;
  try {
    const data = await API.mealPlan(id);
    plan = data.plan;
  } catch (err) {
    if (seq !== state.renderSeq) return;
    if (handleApiError(err)) return;
    view.innerHTML = '<a class="back-link" href="#/planos">' + ICONS.back + "Planos</a>" +
      errorBoxHtml(err.status === 404 ? "Plano não encontrado. Ele pode ter sido excluído." : err.message);
    bindRetry(view);
    return;
  }
  if (seq !== state.renderSeq) return;

  const warnings = plan.allergyWarnings || [];
  const mealsHtml = (plan.meals || []).map((meal) =>
    '<section class="card meal-card"><div class="card-head"><div><h2>' + esc(meal.name) +
    (meal.time ? ' <span class="meal-time">' + esc(meal.time) + "</span>" : "") + "</h2>" +
    '<p class="sub">' + totalsLineHtml(meal.totals) + "</p></div></div>" +
    (meal.items.length
      ? meal.items.map((item) =>
          '<div class="row"><div class="grow"><b>' + esc(item.foodName) + "</b>" +
          '<p class="meta">' + fmtNum(item.grams) + " g · " + fmtNum(item.totals.kcal) +
          " kcal · P " + fmtNum(item.totals.proteinG, 1) + " g · C " +
          fmtNum(item.totals.carbsG, 1) + " g · L " + fmtNum(item.totals.fatG, 1) + " g</p></div></div>"
        ).join("")
      : '<p class="sub">Nenhum alimento nesta refeição.</p>') +
    (meal.notes ? '<p class="meal-notes">' + esc(meal.notes) + "</p>" : "") +
    "</section>"
  ).join("");

  view.innerHTML =
    '<a class="back-link" href="#/planos">' + ICONS.back + "Planos alimentares</a>" +
    '<div class="page-head"><div><h1>' + esc(plan.title) + '</h1><p class="sub">' +
    esc(plan.patientName || "") +
    (plan.planDate ? " · " + esc(formatDate(plan.planDate)) : "") +
    (plan.goal ? " · " + esc(plan.goal) : "") + "</p></div>" +
    '<div class="spacer"></div>' +
    (plan.status === "arquivado"
      ? '<span class="tag tag-gray">Arquivado</span>'
      : '<span class="tag tag-green">Ativo</span>') + "</div>" +
    (warnings.length
      ? '<div class="alert" role="alert">' + ICONS.alert + "<span>" +
        warnings.map((w) => esc(w.message)).join("<br>") + "</span></div>"
      : "") +
    '<section class="card"><h2>Total do dia</h2><p class="plan-total">' +
    totalsLineHtml(plan.totals) + "</p>" +
    goalProgressHtml("Calorias", plan.totals.kcal, plan.kcalGoal, "kcal") +
    goalProgressHtml("Proteína", plan.totals.proteinG, plan.proteinGoalG, "g") +
    goalProgressHtml("Carboidrato", plan.totals.carbsG, plan.carbsGoalG, "g") +
    goalProgressHtml("Lipídios", plan.totals.fatG, plan.fatGoalG, "g") +
    (plan.waterGoalMl ? '<p class="sub" style="margin-top:10px">Meta de água: <b>' +
      fmtNum(plan.waterGoalMl) + " ml/dia</b></p>" : "") +
    (plan.totals.hasMissingNutrients
      ? '<p class="hint">Algum alimento não tem todos os nutrientes na TACO (NA/Tr); os totais somam só o que existe.</p>'
      : "") +
    (plan.notes ? '<p class="meal-notes">' + esc(plan.notes) + "</p>" : "") +
    '<div class="form-actions" style="margin-top:16px">' +
    '<button type="button" class="btn btn-primary" id="plan-whatsapp">Enviar no WhatsApp</button>' +
    '<button type="button" class="btn" id="plan-copy">Copiar plano</button>' +
    '<a class="btn" href="#/planos/' + encodeURIComponent(plan.id) + '/editar">Editar</a>' +
    '<button type="button" class="btn" id="plan-duplicate">Duplicar</button>' +
    '<button type="button" class="btn" id="plan-archive">' +
    (plan.status === "arquivado" ? "Reativar" : "Arquivar") + "</button>" +
    "</div></section>" +
    mealsHtml +
    '<section class="card"><h2>Excluir plano</h2>' +
    '<p class="sub">Exclui o plano e todas as refeições dele. Não dá para desfazer.</p>' +
    '<div class="form-actions" style="margin-top:14px">' +
    '<button type="button" class="btn btn-danger-soft" id="plan-delete">Excluir plano</button></div></section>' +
    '<p class="footnote">' + esc(plan.source || TACO_FOOTNOTE) + "</p>";

  async function shareData() {
    return API.shareMealPlanText(plan.id);
  }

  document.getElementById("plan-copy").addEventListener("click", async (e) => {
    e.currentTarget.disabled = true;
    try {
      const data = await shareData();
      const ok = await copyText(data.text);
      toast(ok ? "Plano copiado. É só colar onde quiser." : "Não foi possível copiar automaticamente.", !ok);
    } catch (err) {
      handleApiError(err, "Não foi possível gerar o texto do plano.");
    } finally {
      e.currentTarget.disabled = false;
    }
  });

  document.getElementById("plan-whatsapp").addEventListener("click", async (e) => {
    e.currentTarget.disabled = true;
    try {
      const data = await shareData();
      if (!data.whatsappUrl) {
        toast("Esta paciente não tem WhatsApp válido cadastrado. Copie o plano e envie manualmente.", true);
        return;
      }
      // Registra no histórico e abre a conversa no WhatsApp dela.
      try {
        await API.logMessage({ patientId: plan.patientId, type: "plano_alimentar", body: data.text });
      } catch (logErr) { /* histórico é secundário; o envio não trava */ }
      window.open(data.whatsappUrl, "_blank", "noopener");
      toast("Conversa aberta no seu WhatsApp. É só conferir e enviar.");
    } catch (err) {
      handleApiError(err, "Não foi possível preparar o envio.");
    } finally {
      e.currentTarget.disabled = false;
    }
  });

  document.getElementById("plan-duplicate").addEventListener("click", async (e) => {
    e.currentTarget.disabled = true;
    try {
      const data = await API.duplicateMealPlan(plan.id);
      toast("Plano duplicado.");
      location.hash = "#/planos/" + encodeURIComponent(data.plan.id) + "/editar";
    } catch (err) {
      e.currentTarget.disabled = false;
      handleApiError(err, "Não foi possível duplicar o plano.");
    }
  });

  document.getElementById("plan-archive").addEventListener("click", async (e) => {
    e.currentTarget.disabled = true;
    try {
      await API.updateMealPlan(plan.id, {
        status: plan.status === "arquivado" ? "ativo" : "arquivado",
      });
      toast(plan.status === "arquivado" ? "Plano reativado." : "Plano arquivado.");
      render();
    } catch (err) {
      e.currentTarget.disabled = false;
      handleApiError(err, "Não foi possível atualizar o plano.");
    }
  });

  document.getElementById("plan-delete").addEventListener("click", async (e) => {
    const ok = await confirmDialog({
      title: "Excluir este plano?",
      message: "O plano e todas as refeições dele serão excluídos de vez.",
      confirmLabel: "Sim, excluir",
      danger: true,
    });
    if (!ok) return;
    e.currentTarget.disabled = true;
    try {
      await API.deleteMealPlan(plan.id);
      toast("Plano excluído.");
      location.hash = "#/planos";
    } catch (err) {
      e.currentTarget.disabled = false;
      handleApiError(err, "Não foi possível excluir o plano.");
    }
  });
}

/* ---------- Editor do plano ---------- */

function emptyDraft(preselectedPatientId) {
  return {
    id: null,
    patientId: preselectedPatientId || "",
    title: "Plano alimentar",
    goal: "",
    planDate: todayLocal(),
    status: "ativo",
    kcalGoal: "",
    proteinGoalG: "",
    carbsGoalG: "",
    fatGoalG: "",
    waterGoalMl: "",
    notes: "",
    meals: DEFAULT_MEALS.map((m) => ({ name: m.name, time: m.time, notes: "", items: [] })),
  };
}

function draftFromPlan(plan) {
  const num = (v) => (v == null ? "" : String(v).replace(".", ","));
  return {
    id: plan.id,
    patientId: plan.patientId,
    title: plan.title,
    goal: plan.goal || "",
    planDate: plan.planDate || "",
    status: plan.status,
    kcalGoal: num(plan.kcalGoal),
    proteinGoalG: num(plan.proteinGoalG),
    carbsGoalG: num(plan.carbsGoalG),
    fatGoalG: num(plan.fatGoalG),
    waterGoalMl: num(plan.waterGoalMl),
    notes: plan.notes || "",
    meals: (plan.meals || []).map((meal) => ({
      name: meal.name,
      time: meal.time || "",
      notes: meal.notes || "",
      items: meal.items.map((item) => ({ ...item })),
    })),
  };
}

async function mealPlanFormView(seq, id, preselectedPatientId) {
  const isEdit = Boolean(id);
  const view = setView("planos", loadingHtml(isEdit ? "Carregando plano…" : "Preparando novo plano…"));
  let patients;
  let draft;
  try {
    patients = await loadPatientsForSelect();
    if (isEdit) {
      const data = await API.mealPlan(id);
      draft = draftFromPlan(data.plan);
    } else {
      draft = emptyDraft(preselectedPatientId);
    }
  } catch (err) {
    if (seq !== state.renderSeq) return;
    if (handleApiError(err)) return;
    view.innerHTML = '<a class="back-link" href="#/planos">' + ICONS.back + "Planos</a>" +
      errorBoxHtml(err.message);
    bindRetry(view);
    return;
  }
  if (seq !== state.renderSeq) return;

  if (!patients.length) {
    view.innerHTML =
      '<a class="back-link" href="#/planos">' + ICONS.back + "Planos alimentares</a>" +
      '<div class="card"><div class="empty"><b>Cadastre uma paciente primeiro</b>' +
      "O plano alimentar é vinculado a uma paciente." +
      '<br><a class="btn btn-primary" href="#/pacientes/novo">' + ICONS.plus +
      "Cadastrar paciente</a></div></div>";
    return;
  }
  if (!draft.patientId) draft.patientId = patients[0].id;

  function currentPatient() {
    return patients.find((p) => p.id === draft.patientId) || null;
  }

  function collectFromDom() {
    const form = document.getElementById("plan-form");
    if (!form) return;
    draft.patientId = form.patientId.value;
    draft.title = form.title.value;
    draft.goal = form.goal.value;
    draft.planDate = form.planDate.value;
    draft.status = form.status.value;
    draft.kcalGoal = form.kcalGoal.value;
    draft.proteinGoalG = form.proteinGoalG.value;
    draft.carbsGoalG = form.carbsGoalG.value;
    draft.fatGoalG = form.fatGoalG.value;
    draft.waterGoalMl = form.waterGoalMl.value;
    draft.notes = form.notes.value;
    draft.meals.forEach((meal, i) => {
      const nameEl = form.querySelector('[data-meal-name="' + i + '"]');
      const timeEl = form.querySelector('[data-meal-time="' + i + '"]');
      const notesEl = form.querySelector('[data-meal-notes="' + i + '"]');
      if (nameEl) meal.name = nameEl.value;
      if (timeEl) meal.time = timeEl.value;
      if (notesEl) meal.notes = notesEl.value;
      meal.items.forEach((item, j) => {
        const gramsEl = form.querySelector(
          '[data-item-grams="' + i + ":" + j + '"]');
        if (gramsEl) {
          const grams = Number(String(gramsEl.value).replace(",", "."));
          if (!isNaN(grams) && grams > 0) item.grams = grams;
        }
      });
    });
  }

  function allergyWarningsDraft() {
    const patient = currentPatient();
    const terms = allergyTermsClient(patient && patient.allergies);
    if (!terms.length) return [];
    const warnings = [];
    for (const meal of draft.meals) {
      for (const item of meal.items) {
        const name = normalizeText(item.foodName);
        const term = terms.find((t) => name.includes(t));
        if (term) warnings.push({ mealName: meal.name, foodName: item.foodName, term });
      }
    }
    return warnings;
  }

  function draw() {
    const patient = currentPatient();
    const dayTotals = planSumTotals(draft.meals.flatMap((m) => m.items));
    const warnings = allergyWarningsDraft();
    const goalNum = (v) => {
      const n = Number(String(v || "").replace(",", "."));
      return isNaN(n) || n <= 0 ? null : n;
    };

    view.innerHTML =
      '<a class="back-link" href="#/planos">' + ICONS.back + "Planos alimentares</a>" +
      '<div class="page-head"><div><h1>' + (isEdit ? "Editar plano" : "Novo plano alimentar") +
      '</h1><p class="sub">Busque os alimentos na tabela TACO e ajuste as quantidades em gramas.</p></div></div>' +
      (patient && patient.allergies
        ? '<div class="alert" role="alert">' + ICONS.alert + "<span><strong>Alergias de " +
          esc(firstName(patient.name)) + ":</strong> " + esc(patient.allergies) + "</span></div>"
        : "") +
      (warnings.length
        ? '<div class="alert" role="alert">' + ICONS.alert + "<span>" +
          warnings.map((w) =>
            "Atenção: <b>" + esc(w.foodName) + "</b> (" + esc(w.mealName) +
            ") pode conter " + esc(w.term) + ", alergia cadastrada da paciente."
          ).join("<br>") + "</span></div>"
        : "") +
      '<form class="form" id="plan-form" novalidate>' +
      '<section class="card"><h2>Dados do plano</h2>' +
      '<div class="field"><label for="pl-patient">Paciente *</label>' +
      '<select id="pl-patient" name="patientId"' + (isEdit ? " disabled" : "") + ">" +
      patientOptionsHtml(patients, draft.patientId, null) + "</select>" +
      (isEdit ? '<p class="hint">Para usar este plano com outra paciente, duplique o plano.</p>' : "") +
      "</div>" +
      '<div class="form-row">' +
      '<div class="field"><label for="pl-title">Título *</label>' +
      '<input id="pl-title" name="title" type="text" value="' + esc(draft.title) + '" required></div>' +
      '<div class="field"><label for="pl-date">Data do plano</label>' +
      '<input id="pl-date" name="planDate" type="date" value="' + esc(draft.planDate) + '"></div></div>' +
      '<div class="form-row">' +
      '<div class="field"><label for="pl-goal">Objetivo</label>' +
      '<input id="pl-goal" name="goal" type="text" placeholder="Ex.: emagrecimento" value="' + esc(draft.goal) + '"></div>' +
      '<div class="field"><label for="pl-status">Status</label>' +
      '<select id="pl-status" name="status">' +
      '<option value="ativo"' + (draft.status !== "arquivado" ? " selected" : "") + ">Ativo</option>" +
      '<option value="arquivado"' + (draft.status === "arquivado" ? " selected" : "") + ">Arquivado</option>" +
      "</select></div></div>" +
      '<h3 class="section-title">Metas diárias (opcional)</h3>' +
      '<div class="form-row">' +
      '<div class="field"><label for="pl-kcal">Calorias (kcal)</label>' +
      '<input id="pl-kcal" name="kcalGoal" type="text" inputmode="decimal" placeholder="Ex.: 1800" value="' + esc(draft.kcalGoal) + '"></div>' +
      '<div class="field"><label for="pl-water">Água (ml)</label>' +
      '<input id="pl-water" name="waterGoalMl" type="text" inputmode="numeric" placeholder="Ex.: 2500" value="' + esc(draft.waterGoalMl) + '"></div></div>' +
      '<div class="form-row">' +
      '<div class="field"><label for="pl-protein">Proteína (g)</label>' +
      '<input id="pl-protein" name="proteinGoalG" type="text" inputmode="decimal" placeholder="Ex.: 120" value="' + esc(draft.proteinGoalG) + '"></div>' +
      '<div class="field"><label for="pl-carbs">Carboidrato (g)</label>' +
      '<input id="pl-carbs" name="carbsGoalG" type="text" inputmode="decimal" placeholder="Ex.: 200" value="' + esc(draft.carbsGoalG) + '"></div></div>' +
      '<div class="field"><label for="pl-fat">Lipídios (g)</label>' +
      '<input id="pl-fat" name="fatGoalG" type="text" inputmode="decimal" placeholder="Ex.: 60" value="' + esc(draft.fatGoalG) + '"></div>' +
      "</section>" +

      draft.meals.map((meal, i) => {
        const mealTotals = planSumTotals(meal.items);
        return (
          '<section class="card meal-card" data-meal="' + i + '">' +
          '<div class="meal-head">' +
          '<input class="meal-name" data-meal-name="' + i + '" type="text" value="' + esc(meal.name) +
          '" aria-label="Nome da refeição">' +
          '<input class="meal-time-input" data-meal-time="' + i + '" type="time" value="' + esc(meal.time || "") +
          '" aria-label="Horário da refeição">' +
          '<button type="button" class="btn btn-sm btn-danger-soft" data-remove-meal="' + i + '">Remover</button>' +
          "</div>" +
          '<p class="sub meal-totals">' + totalsLineHtml(mealTotals) + "</p>" +
          (meal.items.length
            ? meal.items.map((item, j) => {
                const t = planItemTotals(item);
                return (
                  '<div class="plan-item"><div class="grow"><b>' + esc(item.foodName) + "</b>" +
                  '<p class="meta">' + fmtNum(t.kcal) + " kcal · P " + fmtNum(t.proteinG, 1) +
                  " g · C " + fmtNum(t.carbsG, 1) + " g · L " + fmtNum(t.fatG, 1) + " g" +
                  (item.category ? " · " + esc(item.category) : "") + "</p></div>" +
                  '<label class="grams"><input data-item-grams="' + i + ":" + j +
                  '" type="text" inputmode="decimal" value="' + esc(String(item.grams).replace(".", ",")) +
                  '" aria-label="Gramas de ' + esc(item.foodName) + '"><span>g</span></label>' +
                  '<button type="button" class="btn btn-sm" data-remove-item="' + i + ":" + j +
                  '" aria-label="Remover ' + esc(item.foodName) + '">×</button></div>'
                );
              }).join("")
            : '<p class="sub">Nenhum alimento ainda. Busque abaixo para adicionar.</p>') +
          '<div class="food-search">' +
          '<input type="search" data-food-search="' + i + '" placeholder="Buscar alimento na TACO… (ex.: arroz, frango)" autocomplete="off">' +
          '<div class="food-results" data-food-results="' + i + '" hidden></div></div>' +
          '<div class="field" style="margin-top:12px"><label>Observações da refeição</label>' +
          '<input data-meal-notes="' + i + '" type="text" placeholder="Ex.: trocar por tapioca nos fins de semana" value="' +
          esc(meal.notes || "") + '"></div>' +
          "</section>"
        );
      }).join("") +

      '<button type="button" class="btn btn-block" id="add-meal">' + ICONS.plus + "Adicionar refeição</button>" +

      '<section class="card"><h2>Total do dia</h2><p class="plan-total">' +
      totalsLineHtml(dayTotals) + "</p>" +
      goalProgressHtml("Calorias", dayTotals.kcal, goalNum(draft.kcalGoal), "kcal") +
      goalProgressHtml("Proteína", dayTotals.proteinG, goalNum(draft.proteinGoalG), "g") +
      goalProgressHtml("Carboidrato", dayTotals.carbsG, goalNum(draft.carbsGoalG), "g") +
      goalProgressHtml("Lipídios", dayTotals.fatG, goalNum(draft.fatGoalG), "g") +
      '<div class="field" style="margin-top:14px"><label for="pl-notes">Observações do plano</label>' +
      '<textarea id="pl-notes" name="notes" placeholder="Orientações gerais para a paciente…">' +
      esc(draft.notes) + "</textarea></div>" +
      '<div class="form-error" id="plan-error" role="alert" hidden></div>' +
      '<div class="form-actions" style="margin-top:14px">' +
      '<a class="btn" href="#/planos">Cancelar</a>' +
      '<button type="submit" class="btn btn-primary" id="plan-save">' +
      (isEdit ? "Salvar alterações" : "Salvar plano") + "</button></div></section>" +
      "</form>" +
      '<p class="footnote">' + esc(TACO_FOOTNOTE) + "</p>";

    bindEditor();
  }

  function bindEditor() {
    const form = document.getElementById("plan-form");

    form.patientId.addEventListener("change", () => { collectFromDom(); draw(); });

    // Recalcula totais ao sair de um campo de gramas/meta.
    form.querySelectorAll("[data-item-grams]").forEach((input) => {
      input.addEventListener("change", () => { collectFromDom(); draw(); });
    });
    ["kcalGoal", "proteinGoalG", "carbsGoalG", "fatGoalG"].forEach((name) => {
      form[name].addEventListener("change", () => { collectFromDom(); draw(); });
    });

    form.querySelectorAll("[data-remove-meal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        collectFromDom();
        draft.meals.splice(Number(btn.dataset.removeMeal), 1);
        draw();
      });
    });
    form.querySelectorAll("[data-remove-item]").forEach((btn) => {
      btn.addEventListener("click", () => {
        collectFromDom();
        const [i, j] = btn.dataset.removeItem.split(":").map(Number);
        draft.meals[i].items.splice(j, 1);
        draw();
      });
    });
    document.getElementById("add-meal").addEventListener("click", () => {
      collectFromDom();
      draft.meals.push({ name: "Nova refeição", time: "", notes: "", items: [] });
      draw();
    });

    // Busca de alimentos na TACO, por refeição.
    form.querySelectorAll("[data-food-search]").forEach((input) => {
      const mealIndex = Number(input.dataset.foodSearch);
      const resultsEl = form.querySelector('[data-food-results="' + mealIndex + '"]');
      let debounce = null;
      let searchSeq = 0;
      input.addEventListener("input", () => {
        clearTimeout(debounce);
        const q = input.value.trim();
        if (q.length < 2) { resultsEl.hidden = true; resultsEl.innerHTML = ""; return; }
        debounce = setTimeout(async () => {
          const mySeq = ++searchSeq;
          try {
            const data = await API.foods(q);
            if (mySeq !== searchSeq) return;
            const foods = data.foods || [];
            if (!foods.length) {
              resultsEl.innerHTML = '<p class="food-none">Nenhum alimento encontrado para “' +
                esc(q) + '”.</p>';
              resultsEl.hidden = false;
              return;
            }
            resultsEl.innerHTML = foods.map((food) =>
              '<button type="button" class="food-option" data-food-code="' + esc(food.code) + '">' +
              "<b>" + esc(food.name) + "</b>" +
              '<span>' + fmtNum(food.kcal) + " kcal · P " + fmtNum(food.proteinG, 1) +
              " g · C " + fmtNum(food.carbsG, 1) + " g · L " + fmtNum(food.fatG, 1) +
              " g <small>(100 g)</small></span></button>"
            ).join("");
            resultsEl.hidden = false;
            resultsEl.querySelectorAll("[data-food-code]").forEach((btn) => {
              btn.addEventListener("click", () => {
                const food = foods.find((f) => String(f.code) === btn.dataset.foodCode);
                if (!food) return;
                collectFromDom();
                draft.meals[mealIndex].items.push({
                  tacoCode: food.code,
                  foodName: food.name,
                  category: food.category,
                  grams: 100,
                  kcal100g: food.kcal,
                  protein100g: food.proteinG,
                  carbs100g: food.carbsG,
                  fat100g: food.fatG,
                  fiber100g: food.fiberG,
                  sodium100gMg: food.sodiumMg,
                });
                const patient = currentPatient();
                const terms = allergyTermsClient(patient && patient.allergies);
                const term = terms.find((t) => normalizeText(food.name).includes(t));
                if (term) {
                  toast("Atenção: " + food.name + " pode conter " + term +
                    ", alergia cadastrada da paciente.", true);
                }
                draw();
              });
            });
          } catch (err) {
            if (mySeq !== searchSeq) return;
            resultsEl.innerHTML = '<p class="food-none">' + esc(err.message || "Erro na busca.") + "</p>";
            resultsEl.hidden = false;
          }
        }, 300);
      });
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      collectFromDom();
      const errorEl = document.getElementById("plan-error");
      const saveBtn = document.getElementById("plan-save");
      errorEl.hidden = true;

      const warnings = allergyWarningsDraft();
      if (warnings.length) {
        const ok = await confirmDialog({
          title: "Alimento com possível alergia",
          message: warnings.map((w) =>
            '"' + w.foodName + '" (' + w.mealName + ") pode conter " + w.term +
            ", alergia cadastrada da paciente.").join(" ") +
            " Salvar o plano mesmo assim?",
          confirmLabel: "Salvar mesmo assim",
          danger: true,
        });
        if (!ok) return;
      }

      const numOrNull = (v) => {
        const n = Number(String(v || "").replace(",", "."));
        return String(v || "").trim() === "" || isNaN(n) ? null : n;
      };
      const payload = {
        patientId: draft.patientId,
        title: draft.title.trim(),
        goal: draft.goal.trim() || null,
        planDate: draft.planDate || null,
        status: draft.status,
        kcalGoal: numOrNull(draft.kcalGoal),
        proteinGoalG: numOrNull(draft.proteinGoalG),
        carbsGoalG: numOrNull(draft.carbsGoalG),
        fatGoalG: numOrNull(draft.fatGoalG),
        waterGoalMl: numOrNull(draft.waterGoalMl),
        notes: draft.notes.trim() || null,
        meals: draft.meals.map((meal) => ({
          name: meal.name.trim(),
          time: meal.time || null,
          notes: meal.notes.trim() || null,
          items: meal.items.map((item) => ({ tacoCode: item.tacoCode, grams: item.grams })),
        })),
      };

      saveBtn.disabled = true;
      saveBtn.textContent = "Salvando…";
      try {
        const data = isEdit
          ? await API.updateMealPlan(id, payload)
          : await API.createMealPlan(payload);
        toast(isEdit ? "Plano atualizado." : "Plano alimentar salvo.");
        location.hash = "#/planos/" + encodeURIComponent(data.plan.id);
        render();
      } catch (err) {
        if (err.status === 401) { handleApiError(err); return; }
        errorEl.textContent = err.message || "Não foi possível salvar. Tente novamente.";
        errorEl.hidden = false;
        saveBtn.disabled = false;
        saveBtn.textContent = isEdit ? "Salvar alterações" : "Salvar plano";
      }
    });
  }

  draw();
}
