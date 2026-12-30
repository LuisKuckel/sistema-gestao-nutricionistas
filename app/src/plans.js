// plans.js — planos alimentares com a base TACO e mensagens de WhatsApp.
//
// Base de alimentos: data/taco-foods.json (Tabela TACO, 4ª edição,
// NEPA/UNICAMP — ver README para a fonte e a licença). O JSON vai
// embutido no Worker: busca em memória, sem custo de leitura no D1.
// Cada item do plano guarda snapshot do alimento (nome, código e
// nutrientes por 100 g), então atualizar a base não muda planos antigos.
// Nutriente ausente na TACO (NA/Tr) é null: aparece como "—" na tela e
// soma 0 nos totais.

import {
  HttpError,
  json,
  readJsonBody,
  has,
  isValidDateString,
  nowIso,
  requiredString,
  optionalString,
  enumValue,
} from './http.js';
import { requireUser } from './auth.js';
import FOODS from '../data/taco-foods.json';

export const TACO_SOURCE =
  'Valores nutricionais: Tabela TACO, 4ª edição, NEPA/UNICAMP (por 100 g de alimento).';

// ---------- busca na base TACO (sem acento, em memória) ----------

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

const FOODS_INDEXED = FOODS.map((food) => ({
  ...food,
  _search: normalizeText(`${food.name} ${food.category || ''}`),
  _name: normalizeText(food.name),
}));
const FOOD_BY_CODE = new Map(FOODS_INDEXED.map((f) => [String(f.code), f]));

function publicFood(food) {
  return {
    code: food.code,
    name: food.name,
    category: food.category,
    kcal: food.kcal,
    proteinG: food.protein_g,
    carbsG: food.carbs_g,
    fatG: food.fat_g,
    fiberG: food.fiber_g,
    sodiumMg: food.sodium_mg,
  };
}

export async function searchFoods(request, env) {
  await requireUser(request, env);
  const params = new URL(request.url).searchParams;
  const q = normalizeText(params.get('q') || '');
  let limit = Number(params.get('limit') || 30);
  if (!Number.isInteger(limit) || limit < 1) limit = 30;
  limit = Math.min(limit, 60);

  let results = FOODS_INDEXED;
  if (q) {
    const terms = q.split(/\s+/).filter(Boolean);
    results = FOODS_INDEXED.filter((f) => terms.every((t) => f._search.includes(t)));
    // Quem começa com o termo buscado aparece primeiro; depois, nome curto.
    results.sort((a, b) => {
      const aStart = a._name.startsWith(terms[0]) ? 0 : 1;
      const bStart = b._name.startsWith(terms[0]) ? 0 : 1;
      if (aStart !== bStart) return aStart - bStart;
      return a.name.length - b.name.length;
    });
  }
  return json({
    foods: results.slice(0, limit).map(publicFood),
    total: results.length,
    source: TACO_SOURCE,
  });
}

// ---------- alergias ----------

// Sinônimos comuns: a paciente escreve "leite" e o alimento é "queijo".
const ALLERGY_SYNONYMS = {
  leite: ['leite', 'lactose', 'queijo', 'iogurte', 'requeijao', 'manteiga', 'creme de leite', 'coalhada', 'ricota', 'mussarela', 'parmesao'],
  lactose: ['leite', 'lactose', 'queijo', 'iogurte', 'requeijao', 'manteiga', 'creme de leite'],
  ovo: ['ovo', 'ovos', 'maionese', 'omelete'],
  ovos: ['ovo', 'ovos', 'maionese', 'omelete'],
  gluten: ['trigo', 'farinha de trigo', 'pao', 'macarrao', 'bolo', 'biscoito', 'aveia', 'centeio', 'cevada'],
  trigo: ['trigo', 'farinha de trigo', 'pao', 'macarrao', 'bolo', 'biscoito'],
  soja: ['soja', 'tofu', 'shoyu'],
  castanha: ['castanha', 'nozes', 'amendoas', 'avela', 'pistache', 'macadamia'],
  nozes: ['nozes', 'castanha', 'amendoas', 'avela'],
  amendoim: ['amendoim', 'pacoca'],
  peixe: ['peixe', 'atum', 'sardinha', 'salmao', 'tilapia', 'bacalhau', 'pescada'],
  camarao: ['camarao', 'frutos do mar', 'lagosta', 'caranguejo', 'siri'],
  'frutos do mar': ['camarao', 'lagosta', 'caranguejo', 'siri', 'marisco', 'ostra', 'lula', 'polvo'],
};

export function allergyTerms(allergiesText) {
  if (!allergiesText) return [];
  const parts = normalizeText(allergiesText)
    .split(/[,;/]|\be\b/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 3);
  const terms = new Set();
  for (const part of parts) {
    terms.add(part);
    for (const syn of ALLERGY_SYNONYMS[part] || []) terms.add(syn);
    // "alergia a amendoim" -> também o último termo
    const words = part.split(/\s+/);
    if (words.length > 1) {
      const last = words[words.length - 1];
      if (last.length >= 3) {
        terms.add(last);
        for (const syn of ALLERGY_SYNONYMS[last] || []) terms.add(syn);
      }
    }
  }
  return [...terms];
}

export function foodAllergyMatch(foodName, terms) {
  const name = normalizeText(foodName);
  return terms.find((term) => name.includes(term)) || null;
}

// ---------- cálculo nutricional ----------

const NUTRIENTS = [
  ['kcal', 'kcal_100g'],
  ['proteinG', 'protein_100g'],
  ['carbsG', 'carbs_100g'],
  ['fatG', 'fat_100g'],
  ['fiberG', 'fiber_100g'],
  ['sodiumMg', 'sodium_100g_mg'],
];

function round1(n) {
  return Math.round(n * 10) / 10;
}

function itemTotals(item) {
  const totals = {};
  for (const [key, col] of NUTRIENTS) {
    const per100 = item[col];
    totals[key] = per100 === null || per100 === undefined
      ? null
      : round1((per100 * item.grams) / 100);
  }
  return totals;
}

function sumTotals(items) {
  const totals = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0, sodiumMg: 0 };
  let hasMissing = false;
  for (const item of items) {
    const t = itemTotals(item);
    for (const key of Object.keys(totals)) {
      if (t[key] === null) hasMissing = true;
      else totals[key] += t[key];
    }
  }
  for (const key of Object.keys(totals)) totals[key] = round1(totals[key]);
  totals.hasMissingNutrients = hasMissing;
  return totals;
}

// ---------- mapeadores ----------

function planFromRow(row, meals) {
  const plan = {
    id: row.id,
    patientId: row.patient_id,
    title: row.title,
    goal: row.goal,
    planDate: row.plan_date,
    status: row.status,
    kcalGoal: row.kcal_goal,
    proteinGoalG: row.protein_goal_g,
    carbsGoalG: row.carbs_goal_g,
    fatGoalG: row.fat_goal_g,
    waterGoalMl: row.water_goal_ml,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (row.patient_name !== undefined) plan.patientName = row.patient_name;
  if (meals) {
    plan.meals = meals;
    plan.totals = sumTotals(meals.flatMap((m) => m.itemsRaw));
    for (const meal of plan.meals) delete meal.itemsRaw;
  }
  return plan;
}

function mealFromRow(row, items) {
  return {
    id: row.id,
    name: row.name,
    time: row.meal_time,
    sortOrder: row.sort_order,
    notes: row.notes,
    items: items.map(itemFromRow),
    itemsRaw: items,
    totals: sumTotals(items),
  };
}

function itemFromRow(row) {
  return {
    id: row.id,
    tacoCode: row.taco_code,
    foodName: row.food_name,
    category: row.category,
    grams: row.grams,
    kcal100g: row.kcal_100g,
    protein100g: row.protein_100g,
    carbs100g: row.carbs_100g,
    fat100g: row.fat_100g,
    fiber100g: row.fiber_100g,
    sodium100gMg: row.sodium_100g_mg,
    totals: itemTotals(row),
  };
}

const PLAN_SELECT =
  'SELECT mp.*, p.name AS patient_name, p.allergies AS patient_allergies, ' +
  'p.phone AS patient_phone FROM meal_plans mp JOIN patients p ON p.id = mp.patient_id';

async function getOwnPlanRow(env, userId, id) {
  const row = await env.DB.prepare(`${PLAN_SELECT} WHERE mp.id = ? AND mp.user_id = ?`)
    .bind(id, userId)
    .first();
  if (!row) throw new HttpError(404, 'Plano alimentar não encontrado.');
  return row;
}

async function loadPlanMeals(env, userId, planId) {
  const [mealsRes, itemsRes] = await env.DB.batch([
    env.DB.prepare(
      'SELECT * FROM meal_plan_meals WHERE plan_id = ? AND user_id = ? ORDER BY sort_order ASC, meal_time ASC',
    ).bind(planId, userId),
    env.DB.prepare(
      'SELECT * FROM meal_plan_items WHERE plan_id = ? AND user_id = ? ORDER BY sort_order ASC, created_at ASC',
    ).bind(planId, userId),
  ]);
  const itemsByMeal = new Map();
  for (const item of itemsRes.results) {
    if (!itemsByMeal.has(item.meal_id)) itemsByMeal.set(item.meal_id, []);
    itemsByMeal.get(item.meal_id).push(item);
  }
  return mealsRes.results.map((meal) => mealFromRow(meal, itemsByMeal.get(meal.id) || []));
}

function allergyWarnings(plan, allergiesText) {
  const terms = allergyTerms(allergiesText);
  if (!terms.length || !plan.meals) return [];
  const warnings = [];
  for (const meal of plan.meals) {
    for (const item of meal.items) {
      const term = foodAllergyMatch(item.foodName, terms);
      if (term) {
        warnings.push({
          mealName: meal.name,
          foodName: item.foodName,
          allergy: term,
          message: `Atenção: "${item.foodName}" pode conter ${term}, alergia cadastrada da paciente.`,
        });
      }
    }
  }
  return warnings;
}

async function fullPlan(env, userId, id) {
  const row = await getOwnPlanRow(env, userId, id);
  const meals = await loadPlanMeals(env, userId, id);
  const plan = planFromRow(row, meals);
  plan.allergyWarnings = allergyWarnings(plan, row.patient_allergies);
  plan.patientAllergies = row.patient_allergies;
  plan.source = TACO_SOURCE;
  return { plan, row };
}

// ---------- validação de entrada ----------

function parseGoalNumber(value, label, max) {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'string' ? Number(String(value).replace(',', '.')) : value;
  if (typeof num !== 'number' || !Number.isFinite(num) || num < 0 || num > max) {
    throw new HttpError(400, `A meta de ${label} é inválida.`);
  }
  return Math.round(num * 10) / 10;
}

function parsePlanFields(body, partial) {
  const out = {};
  const include = (key) => !partial || has(body, key);
  if (include('title')) {
    out.title = requiredString(body.title, {
      min: 2, max: 160,
      message: 'Informe um título para o plano (2 a 160 caracteres).',
    });
  }
  if (include('goal')) out.goal = optionalString(body.goal, { max: 200, label: 'objetivo' });
  if (include('planDate')) {
    const date = optionalString(body.planDate, { max: 10, label: 'data do plano' });
    if (date !== null && !isValidDateString(date)) {
      throw new HttpError(400, 'Data do plano inválida (esperado YYYY-MM-DD).');
    }
    out.plan_date = date;
  }
  if (include('status')) {
    out.status = body.status === undefined && !partial
      ? 'ativo'
      : enumValue(body.status, ['ativo', 'arquivado'], 'Status do plano inválido.');
  }
  if (include('kcalGoal')) out.kcal_goal = parseGoalNumber(body.kcalGoal, 'calorias', 20000);
  if (include('proteinGoalG')) out.protein_goal_g = parseGoalNumber(body.proteinGoalG, 'proteína', 2000);
  if (include('carbsGoalG')) out.carbs_goal_g = parseGoalNumber(body.carbsGoalG, 'carboidrato', 3000);
  if (include('fatGoalG')) out.fat_goal_g = parseGoalNumber(body.fatGoalG, 'lipídios', 2000);
  if (include('waterGoalMl')) {
    const water = parseGoalNumber(body.waterGoalMl, 'água', 20000);
    out.water_goal_ml = water === null ? null : Math.round(water);
  }
  if (include('notes')) out.notes = optionalString(body.notes, { max: 4000, label: 'observações' });
  return out;
}

// Valida refeições/itens e resolve cada item na base TACO (snapshot vem
// do servidor, nunca do cliente). Devolve estrutura pronta para gravar.
function parseMealsInput(body) {
  if (body.meals === undefined) return null; // não mexe nas refeições
  if (!Array.isArray(body.meals) || body.meals.length > 12) {
    throw new HttpError(400, 'Refeições do plano inválidas (máximo de 12 refeições).');
  }
  return body.meals.map((meal, mealIndex) => {
    if (!meal || typeof meal !== 'object') {
      throw new HttpError(400, 'Refeição inválida no plano.');
    }
    const name = requiredString(meal.name, {
      min: 2, max: 80,
      message: 'Informe o nome de cada refeição (ex.: Café da manhã).',
    });
    let time = null;
    if (meal.time !== null && meal.time !== undefined && meal.time !== '') {
      if (typeof meal.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(meal.time)) {
        throw new HttpError(400, `Horário inválido na refeição "${name}" (esperado HH:MM).`);
      }
      time = meal.time;
    }
    const notes = optionalString(meal.notes, { max: 1000, label: 'observações da refeição' });
    if (!Array.isArray(meal.items) || meal.items.length > 40) {
      throw new HttpError(400, `Itens inválidos na refeição "${name}" (máximo de 40 itens).`);
    }
    const items = meal.items.map((item) => {
      if (!item || typeof item !== 'object') {
        throw new HttpError(400, `Item inválido na refeição "${name}".`);
      }
      const food = FOOD_BY_CODE.get(String(item.tacoCode));
      if (!food) {
        throw new HttpError(400, 'Alimento não encontrado na tabela TACO. Busque e selecione um alimento da lista.');
      }
      const grams = typeof item.grams === 'string'
        ? Number(String(item.grams).replace(',', '.'))
        : item.grams;
      if (typeof grams !== 'number' || !Number.isFinite(grams) || grams <= 0 || grams > 5000) {
        throw new HttpError(400, `Informe a quantidade em gramas de "${food.name}" (maior que zero).`);
      }
      return {
        taco_code: String(food.code),
        food_name: food.name,
        category: food.category || null,
        grams: Math.round(grams * 10) / 10,
        kcal_100g: food.kcal,
        protein_100g: food.protein_g,
        carbs_100g: food.carbs_g,
        fat_100g: food.fat_g,
        fiber_100g: food.fiber_g,
        sodium_100g_mg: food.sodium_mg,
      };
    });
    return { name, meal_time: time, notes, sort_order: mealIndex, items };
  });
}

async function assertOwnPatient(env, userId, patientId) {
  if (typeof patientId !== 'string' || patientId === '') {
    throw new HttpError(400, 'Informe a paciente do plano.');
  }
  const row = await env.DB.prepare(
    'SELECT id, name, allergies, phone FROM patients WHERE id = ? AND user_id = ?',
  ).bind(patientId, userId).first();
  if (!row) throw new HttpError(404, 'Paciente não encontrada.');
  return row;
}

// Grava refeições+itens de um plano (substituindo os atuais).
async function writeMeals(env, userId, planId, meals, now) {
  const statements = [
    env.DB.prepare('DELETE FROM meal_plan_items WHERE plan_id = ? AND user_id = ?')
      .bind(planId, userId),
    env.DB.prepare('DELETE FROM meal_plan_meals WHERE plan_id = ? AND user_id = ?')
      .bind(planId, userId),
  ];
  for (const meal of meals) {
    const mealId = crypto.randomUUID();
    statements.push(
      env.DB.prepare(
        `INSERT INTO meal_plan_meals (id, user_id, plan_id, name, meal_time, sort_order, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(mealId, userId, planId, meal.name, meal.meal_time, meal.sort_order, meal.notes, now, now),
    );
    meal.items.forEach((item, itemIndex) => {
      statements.push(
        env.DB.prepare(
          `INSERT INTO meal_plan_items (id, user_id, plan_id, meal_id, taco_code, food_name, category,
                                        grams, kcal_100g, protein_100g, carbs_100g, fat_100g,
                                        fiber_100g, sodium_100g_mg, sort_order, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          crypto.randomUUID(), userId, planId, mealId, item.taco_code, item.food_name,
          item.category, item.grams, item.kcal_100g, item.protein_100g, item.carbs_100g,
          item.fat_100g, item.fiber_100g, item.sodium_100g_mg, itemIndex, now, now,
        ),
      );
    });
  }
  await env.DB.batch(statements);
}

// ---------- rotas de planos ----------

export async function listMealPlans(request, env) {
  const user = await requireUser(request, env);
  const params = new URL(request.url).searchParams;
  const conditions = ['mp.user_id = ?'];
  const binds = [user.id];
  const patientId = params.get('patientId');
  if (patientId) {
    conditions.push('mp.patient_id = ?');
    binds.push(patientId);
  }
  const status = params.get('status');
  if (status) {
    enumValue(status, ['ativo', 'arquivado'], 'Status do plano inválido.');
    conditions.push('mp.status = ?');
    binds.push(status);
  }
  const { results } = await env.DB.prepare(
    `${PLAN_SELECT} WHERE ${conditions.join(' AND ')}
      ORDER BY CASE mp.status WHEN 'ativo' THEN 0 ELSE 1 END,
               COALESCE(mp.plan_date, substr(mp.created_at, 1, 10)) DESC,
               mp.created_at DESC`,
  ).bind(...binds).all();

  // Totais de cada plano a partir dos itens (snapshot).
  const plans = [];
  for (const row of results) {
    const { results: items } = await env.DB.prepare(
      'SELECT * FROM meal_plan_items WHERE plan_id = ? AND user_id = ?',
    ).bind(row.id, user.id).all();
    const plan = planFromRow(row);
    plan.totals = sumTotals(items);
    plan.mealsCount = undefined;
    delete plan.mealsCount;
    plans.push(plan);
  }
  return json({ plans, source: TACO_SOURCE });
}

export async function createMealPlan(request, env) {
  const user = await requireUser(request, env);
  const body = await readJsonBody(request);
  const patient = await assertOwnPatient(env, user.id, body.patientId);
  const fields = parsePlanFields(body, false);
  const meals = parseMealsInput(body) || [];
  const now = nowIso();
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO meal_plans (id, user_id, patient_id, title, goal, plan_date, status,
                             kcal_goal, protein_goal_g, carbs_goal_g, fat_goal_g,
                             water_goal_ml, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    id, user.id, patient.id, fields.title, fields.goal ?? null, fields.plan_date ?? null,
    fields.status, fields.kcal_goal ?? null, fields.protein_goal_g ?? null,
    fields.carbs_goal_g ?? null, fields.fat_goal_g ?? null, fields.water_goal_ml ?? null,
    fields.notes ?? null, now, now,
  ).run();
  await writeMeals(env, user.id, id, meals, now);
  const { plan } = await fullPlan(env, user.id, id);
  return json({ plan }, 201);
}

export async function getMealPlan(request, env, id) {
  const user = await requireUser(request, env);
  const { plan } = await fullPlan(env, user.id, id);
  return json({ plan });
}

export async function updateMealPlan(request, env, id) {
  const user = await requireUser(request, env);
  await getOwnPlanRow(env, user.id, id);
  const body = await readJsonBody(request);
  const fields = parsePlanFields(body, true);
  const meals = parseMealsInput(body);
  const now = nowIso();
  const assignments = Object.keys(fields).map((col) => `${col} = ?`);
  assignments.push('updated_at = ?');
  await env.DB.prepare(
    `UPDATE meal_plans SET ${assignments.join(', ')} WHERE id = ? AND user_id = ?`,
  ).bind(...Object.values(fields), now, id, user.id).run();
  if (meals !== null) await writeMeals(env, user.id, id, meals, now);
  const { plan } = await fullPlan(env, user.id, id);
  return json({ plan });
}

export async function deleteMealPlan(request, env, id) {
  const user = await requireUser(request, env);
  await getOwnPlanRow(env, user.id, id);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM meal_plan_items WHERE plan_id = ? AND user_id = ?').bind(id, user.id),
    env.DB.prepare('DELETE FROM meal_plan_meals WHERE plan_id = ? AND user_id = ?').bind(id, user.id),
    env.DB.prepare('DELETE FROM meal_plans WHERE id = ? AND user_id = ?').bind(id, user.id),
  ]);
  return json({ ok: true });
}

export async function duplicateMealPlan(request, env, id) {
  const user = await requireUser(request, env);
  const { plan } = await fullPlan(env, user.id, id);
  const body = await readJsonBody(request).catch(() => ({}));
  const now = nowIso();
  const newId = crypto.randomUUID();
  const title = typeof body.title === 'string' && body.title.trim()
    ? body.title.trim().slice(0, 160)
    : `${plan.title} (cópia)`.slice(0, 160);
  await env.DB.prepare(
    `INSERT INTO meal_plans (id, user_id, patient_id, title, goal, plan_date, status,
                             kcal_goal, protein_goal_g, carbs_goal_g, fat_goal_g,
                             water_goal_ml, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'ativo', ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    newId, user.id, plan.patientId, title, plan.goal, plan.planDate,
    plan.kcalGoal, plan.proteinGoalG, plan.carbsGoalG, plan.fatGoalG,
    plan.waterGoalMl, plan.notes, now, now,
  ).run();
  const meals = plan.meals.map((meal, i) => ({
    name: meal.name,
    meal_time: meal.time,
    notes: meal.notes,
    sort_order: i,
    items: meal.items.map((item) => ({
      taco_code: item.tacoCode,
      food_name: item.foodName,
      category: item.category,
      grams: item.grams,
      kcal_100g: item.kcal100g,
      protein_100g: item.protein100g,
      carbs_100g: item.carbs100g,
      fat_100g: item.fat100g,
      fiber_100g: item.fiber100g,
      sodium_100g_mg: item.sodium100gMg,
    })),
  }));
  await writeMeals(env, user.id, newId, meals, now);
  const { plan: created } = await fullPlan(env, user.id, newId);
  return json({ plan: created }, 201);
}

// ---------- texto do plano para compartilhar ----------

function fmtNum(value, digits = 0) {
  if (value === null || value === undefined) return '—';
  return Number(value).toLocaleString('pt-BR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function planShareText(plan, professionalName) {
  const lines = [];
  lines.push(`*${plan.title}*`);
  if (plan.patientName) lines.push(`Paciente: ${plan.patientName}`);
  if (plan.goal) lines.push(`Objetivo: ${plan.goal}`);
  if (plan.waterGoalMl) lines.push(`Meta de água: ${fmtNum(plan.waterGoalMl)} ml/dia`);
  lines.push('');
  for (const meal of plan.meals || []) {
    lines.push(`*${meal.name}${meal.time ? ` — ${meal.time}` : ''}*`);
    if (!meal.items.length) lines.push('• (sem alimentos)');
    for (const item of meal.items) {
      lines.push(`• ${item.foodName} — ${fmtNum(item.grams)} g (${fmtNum(item.totals.kcal)} kcal)`);
    }
    lines.push(`Total da refeição: ${fmtNum(meal.totals.kcal)} kcal · Proteína ${fmtNum(meal.totals.proteinG, 1)} g · Carboidrato ${fmtNum(meal.totals.carbsG, 1)} g · Lipídios ${fmtNum(meal.totals.fatG, 1)} g`);
    if (meal.notes) lines.push(meal.notes);
    lines.push('');
  }
  const t = plan.totals || { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 };
  lines.push(`*Total do dia: ${fmtNum(t.kcal)} kcal*`);
  lines.push(`Proteína ${fmtNum(t.proteinG, 1)} g · Carboidrato ${fmtNum(t.carbsG, 1)} g · Lipídios ${fmtNum(t.fatG, 1)} g · Fibra ${fmtNum(t.fiberG, 1)} g`);
  if (plan.notes) {
    lines.push('');
    lines.push(plan.notes);
  }
  lines.push('');
  lines.push(TACO_SOURCE);
  if (professionalName) lines.push(`— ${professionalName}`);
  return lines.join('\n');
}

export function normalizeWhatsappNumber(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 10) return null;
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return null;
}

export function whatsappUrl(phone, text) {
  const number = normalizeWhatsappNumber(phone);
  if (!number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

export async function shareMealPlanText(request, env, id) {
  const user = await requireUser(request, env);
  const { plan, row } = await fullPlan(env, user.id, id);
  const text = planShareText(plan, user.name);
  return json({
    text,
    whatsappUrl: whatsappUrl(row.patient_phone, text),
    patientPhone: row.patient_phone,
    patientName: plan.patientName,
  });
}
