"use strict";
/* ================= Utilidades ================= */
function $(sel){ return document.querySelector(sel); }
function patient(id){ return state.patients.filter(function(p){return p.id===id;})[0]; }
function firstName(nome){ return nome.split(" ")[0]; }
function initials(nome){
  var clean = nome.replace(/^(Dra\.|Dr\.)\s*/i,"");
  var parts = clean.split(" ").filter(Boolean);
  return ((parts[0]||"")[0]||"") + ((parts[1]||"")[0]||"");
}
function money(v){ return v.toLocaleString("pt-BR",{style:"currency",currency:"BRL",maximumFractionDigits:0}); }
function esc(s){ return String(s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];}); }
function avatarHtml(p, size){
  return '<div class="avatar" style="background:'+p.cor+';color:'+p.corTexto+(size?';width:'+size+'px;height:'+size+'px;font-size:'+Math.round(size*0.36)+'px':'')+'">'+esc(initials(p.nome))+'</div>';
}
var toastTimer = null;
function toast(msg){
  var t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(function(){ t.classList.remove("show"); }, 3200);
}

/* ================= Navegação ================= */
var VIEWS = [
  { id:"hoje", rotulo:"Hoje", icon:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>' },
  { id:"pacientes", rotulo:"Pacientes", icon:'<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><path d="M16 5.2a3.5 3.5 0 0 1 0 6.1M18.5 14.9c1.7.8 2.5 2.4 2.5 5.1"/>' },
  { id:"plano", rotulo:"Plano", icon:'<path d="M5 3h11l3 3v15H5z"/><path d="M9 9h6M9 13h6M9 17h4"/>' },
  { id:"financeiro", rotulo:"Financeiro", icon:'<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h4"/>' },
  { id:"mensagens", rotulo:"Mensagens", icon:'<path d="M21 12a8 8 0 0 1-8 8H4l2.3-2.9A8 8 0 1 1 21 12z"/><path d="M8.5 11h7M8.5 14h4.5"/>' }
];
function pendingCalls(){ return state.calls.filter(function(c){return !c.done;}).length; }
function renderNav(){
  var html = VIEWS.map(function(v){
    var badge = v.id==="hoje" && pendingCalls()>0 ? '<span class="count">'+pendingCalls()+'</span>' : "";
    return '<button data-action="goto" data-view="'+v.id+'" class="'+(state.view===v.id?"active":"")+'">'+
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+v.icon+'</svg>'+
      v.rotulo + badge + '</button>';
  }).join("");
  $("#sideNav").innerHTML = html;
  $("#bottomNav").innerHTML = html;
}
function goto(view){
  state.view = view;
  VIEWS.forEach(function(v){ $("#view-"+v.id).classList.toggle("active", v.id===view); });
  renderNav();
  window.scrollTo({top:0, behavior:"smooth"});
}

/* ================= Personalização ================= */
function normalizeInsta(v){
  var h = String(v||"").trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i,"").replace(/\/+$/,"").replace(/^@+/,"");
  return h ? "@" + h : "";
}
function renderPro(){
  document.querySelectorAll("[data-pro-name]").forEach(function(el){ el.textContent = state.pro.nome; });
  document.querySelectorAll("[data-pro-clinic]").forEach(function(el){ el.textContent = state.pro.clinica; });
  var meta = [state.pro.cidade, state.pro.insta].filter(Boolean).join(" · ");
  document.querySelectorAll("[data-pro-meta]").forEach(function(el){ el.textContent = meta; el.style.display = meta ? "" : "none"; });
  document.querySelectorAll("[data-pro-focus]").forEach(function(el){ el.textContent = state.pro.foco || ""; });
  document.querySelectorAll("[data-pro-city]").forEach(function(el){ el.textContent = state.pro.cidade || ""; });
  document.querySelectorAll("[data-pro-insta]").forEach(function(el){ el.textContent = state.pro.insta || ""; });
  document.querySelectorAll("[data-pro-initials]").forEach(function(el){
    if (state.pro.foto) el.innerHTML = '<img src="'+state.pro.foto+'" alt="Foto de '+esc(state.pro.nome)+'">';
    else el.textContent = initials(state.pro.nome).toUpperCase();
  });
  var pp = $("#photoPreview");
  if (pp) pp.innerHTML = state.pro.foto ? '<img src="'+state.pro.foto+'" alt="">' : esc(initials(state.pro.nome).toUpperCase());
  var rm = $("#removePhoto"); if (rm) rm.hidden = !state.pro.foto;
  var h = new Date().getHours();
  var saud = h < 12 ? "Bom dia" : (h < 18 ? "Boa tarde" : "Boa noite");
  $("#greeting").textContent = saud + ", " + state.pro.nome.replace(/\s+\S+$/,"");
  document.title = "Demo — " + state.pro.clinica;
  updateLinkPreview();
  renderMessage();
}
function personalizedParams(){
  var q = new URLSearchParams();
  if (state.pro.nome) q.set("nome", state.pro.nome);
  if (state.pro.clinica) q.set("clinica", state.pro.clinica);
  if (state.pro.cidade) q.set("cidade", state.pro.cidade);
  if (state.pro.insta) q.set("insta", state.pro.insta.replace(/^@/,""));
  if (state.pro.foco) q.set("foco", state.pro.foco);
  q.set("cor", state.pro.cor);
  return "?" + q.toString();
}
/* Link público da demo: base padrão para o link personalizado sair completo
   automaticamente. O campo opcional (ou ?base=) substitui esta base. */
var DEFAULT_BASE_LINK = "https://muse.ai/s/demo-sistema-nutricionistas-xef7poxmvo1fxi/U0AE4TAk1McEj9891Y35bCWBsXpFV3NpIrfEXBJIof8";
function personalizedLink(){
  var base = state.baseLink.trim() || DEFAULT_BASE_LINK;
  return base.split("#")[0].split("?")[0] + personalizedParams();
}
function updateLinkPreview(){
  var el = $("#linkPreview");
  if (el) el.textContent = personalizedLink();
}
function outreachMessage(){
  var nome = firstName(state.pro.nome.replace(/^(Dra\.|Dr\.)\s*/i,""));
  var link = personalizedLink();
  return "Oi, " + nome + "! Vi seu perfil" + (state.pro.cidade ? " aqui de " + state.pro.cidade.split("·")[0].trim() : "") +
    " e montei uma demonstração rápida de um sistema para nutricionistas já com seu nome e sua marca — agenda do dia, planos para entregar, pacientes para chamar de volta e financeiro, tudo num lugar só.\n\n" +
    "Dá uma olhada: " + link + "\n\n" +
    "Se fizer sentido para o seu consultório, te mostro como fica com seus pacientes de verdade. O sistema completo sai por R$ 397, pagamento único.";
}
function copyText(text, msg){
  function done(){ toast(msg); }
  if (navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(done, function(){ fallbackCopy(text); done(); });
  } else { fallbackCopy(text); done(); }
}
function applyTheme(cor){
  var valid = ["verde","terracota","petroleo","rosa","roxo","dourado"];
  if (valid.indexOf(cor) < 0) cor = "verde";
  state.pro.cor = cor;
  document.documentElement.setAttribute("data-theme", cor);
  document.querySelectorAll(".swatch").forEach(function(s){
    s.setAttribute("aria-pressed", s.getAttribute("data-theme")===cor ? "true" : "false");
  });
  updateLinkPreview();
}
function syncPersonalizeInputs(){
  $("#proName").value = state.pro.nome;
  $("#proClinic").value = state.pro.clinica;
  $("#proCity").value = state.pro.cidade;
  $("#proInsta").value = state.pro.insta;
  $("#proFocus").value = state.pro.foco;
}
function readUrlParams(){
  var q = new URLSearchParams(window.location.search);
  function get(){ for (var k=0;k<arguments.length;k++){ var v = q.get(arguments[k]); if (v) return v.trim(); } return ""; }
  var nome = get("nome","name"), clinica = get("clinica","consultorio","marca"),
      cidade = get("cidade","city"), insta = get("insta","instagram"),
      foco = get("foco","especialidade"), cor = get("cor","tema","theme").toLowerCase();
  if (nome) state.pro.nome = nome;
  if (clinica) state.pro.clinica = clinica;
  if (cidade) state.pro.cidade = cidade;
  if (insta) state.pro.insta = normalizeInsta(insta);
  if (foco) state.pro.foco = foco;
  var base = get("base","linkpublico");
  if (base){ state.baseLink = base; $("#baseLink").value = base; }
  applyTheme(cor || "verde");
  syncPersonalizeInputs();
}

/* ================= Dashboard ================= */
function renderDashboard(){
  var today = new Date();
  $("#dateDay").textContent = today.getDate();
  $("#dateLabel").textContent = today.toLocaleDateString("pt-BR",{weekday:"long", month:"long"});
  var pendDeliveries = state.deliveries.filter(function(d){return !d.done;}).length;
  var aReceber = state.payments.filter(function(p){return p.status!=="pago";}).reduce(function(s,p){return s+p.valor;},0);
  $("#heroSummary").textContent = "Você tem " + state.appointments.length + " consultas hoje, " +
    pendDeliveries + (pendDeliveries===1?" plano":" planos") + " para entregar e " +
    pendingCalls() + (pendingCalls()===1?" paciente esperando":" pacientes esperando") +
    " um retorno seu. Tudo em um só lugar — sem planilha e sem depender da memória.";

  $("#stats").innerHTML =
    stat("Consultas hoje", state.appointments.length, state.appointments.filter(function(a){return a.status==="confirmada";}).length + " confirmadas") +
    stat("Planos p/ entregar", pendDeliveries, "monte e envie pelo sistema") +
    stat("Pacientes p/ chamar", pendingCalls(), "retornos e primeira semana") +
    stat("A receber", money(aReceber), "pacotes e consultas em aberto");

  $("#appointments").innerHTML = state.appointments.map(function(a,i){
    var p = patient(a.paciente);
    var tag = a.status==="confirmada" ? '<span class="tag tag-green">Confirmada</span>'
      : a.status==="concluida" ? '<span class="tag tag-blue">Concluída</span>'
      : '<span class="tag tag-amber">Aguardando confirmação</span>';
    var btn = a.status==="concluida"
      ? '<button class="btn btn-sm" data-action="select-patient" data-id="'+p.id+'">Ver ficha</button>'
      : (a.status==="aguardando"
          ? '<button class="btn btn-sm btn-soft" data-action="confirm-appt" data-i="'+i+'">Confirmar</button>'
          : '') +
        ' <button class="btn btn-sm btn-primary" data-action="record-appt" data-i="'+i+'">Registrar</button>';
    return '<div class="row'+(a.status==="concluida"?" done":"")+'"><div class="time">'+a.hora+'</div>'+avatarHtml(p)+
      '<div class="grow"><b>'+esc(p.nome)+'</b><div class="meta">'+esc(a.tipo)+' · '+esc(p.objetivo)+'</div></div>'+
      tag+'<span class="actions-inline">'+btn+'</span></div>';
  }).join("");

  $("#callCount").textContent = pendingCalls() + " pendentes";
  var tagClass = {"primeira-semana":"tag-green","retorno":"tag-amber","pacote":"tag-blue"};
  $("#callList").innerHTML = state.calls.map(function(c,i){
    var p = patient(c.paciente);
    return '<div class="row'+(c.done?" done":"")+'">'+avatarHtml(p)+
      '<div class="grow"><b>'+esc(p.nome)+'</b><div class="meta">'+esc(c.detalhe)+'</div>'+
      '<span class="tag '+tagClass[c.motivo]+'" style="display:inline-block;margin-top:5px">'+esc(c.rotulo)+'</span></div>'+
      (c.done ? '<span class="tag tag-green">Avisado</span>'
        : '<span class="actions-inline"><button class="btn btn-sm btn-soft" data-action="call-message" data-i="'+i+'">Mensagem</button> '+
          '<button class="btn btn-sm" data-action="call-done" data-i="'+i+'">Marcar avisado</button></span>')+
      '</div>';
  }).join("") || '<p class="empty">Ninguém esperando retorno. Dia em dia!</p>';

  $("#deliveryCount").textContent = pendDeliveries + " pendentes";
  $("#deliveries").innerHTML = state.deliveries.map(function(d,i){
    var p = patient(d.paciente);
    return '<div class="row'+(d.done?" done":"")+'">'+avatarHtml(p)+
      '<div class="grow"><b>'+esc(d.titulo)+'</b><div class="meta">'+esc(p.nome)+' · '+esc(d.prazo)+'</div></div>'+
      (d.done ? '<span class="tag tag-green">Entregue</span>'
        : '<span class="actions-inline"><button class="btn btn-sm" data-action="delivery-plan" data-id="'+p.id+'">Montar</button> '+
          '<button class="btn btn-sm btn-primary" data-action="delivery-done" data-i="'+i+'">Marcar entregue</button></span>')+
      '</div>';
  }).join("");

  var recebido = state.payments.filter(function(p){return p.status==="pago";}).reduce(function(s,p){return s+p.valor;},0);
  var atrasado = state.payments.filter(function(p){return p.status==="atrasado";});
  $("#financeMini").innerHTML =
    '<div class="row"><div class="grow"><b>'+money(recebido)+'</b><div class="meta">recebido neste mês</div></div><span class="tag tag-green">Em dia</span></div>'+
    '<div class="row"><div class="grow"><b>'+money(aReceber)+'</b><div class="meta">a receber ('+atrasado.length+' em atraso)</div></div><span class="tag tag-amber">Atenção</span></div>'+
    atrasado.map(function(pay){
      var p = patient(pay.paciente);
      return '<div class="row">'+avatarHtml(p)+'<div class="grow"><b>'+esc(p.nome)+'</b><div class="meta">'+money(pay.valor)+' · '+esc(pay.venc)+'</div></div>'+
        '<button class="btn btn-sm btn-soft" data-action="charge-message" data-id="'+p.id+'">Cobrar com gentileza</button></div>';
    }).join("");
  renderNav();
}
function stat(rotulo, valor, nota){
  return '<div class="stat"><small>'+rotulo+'</small><b>'+valor+'</b><span>'+nota+'</span></div>';
}

/* ================= Pacientes ================= */
function renderPatientList(){
  var q = ($("#patientSearch").value || "").toLowerCase();
  var list = state.patients.filter(function(p){ return p.nome.toLowerCase().indexOf(q) >= 0 || p.objetivo.toLowerCase().indexOf(q) >= 0; });
  $("#patientList").innerHTML = list.map(function(p){
    var atual = p.pesos[p.pesos.length-1], diff = (atual - p.pesos[0]).toFixed(1).replace(".",",");
    return '<button class="patient-item'+(p.id===state.selectedPatient?" selected":"")+'" data-action="select-patient" data-id="'+p.id+'">'+
      avatarHtml(p)+'<span class="grow" style="flex:1"><b>'+esc(p.nome)+'</b>'+
      '<span class="meta">'+esc(p.objetivo)+' · '+(diff>0?"+":"")+diff+' kg</span></span>'+
      (p.alergia ? '<span class="tag tag-red">Alergia</span>' : '')+'</button>';
  }).join("") || '<p class="empty">Nenhum paciente encontrado para essa busca.</p>';
}
function renderPatientDetail(){
  var p = patient(state.selectedPatient);
  var atual = p.pesos[p.pesos.length-1];
  var diff = (atual - p.pesos[0]);
  var restantes = p.pacoteTotal - p.pacoteUsadas;
  var max = Math.max.apply(null,p.pesos), min = Math.min.apply(null,p.pesos);
  var bars = p.pesos.map(function(w){
    var h = 22 + ((w - min) / Math.max(0.1,(max-min))) * 62;
    return '<div class="bar"><span>'+String(w).replace(".",",")+'</span><i style="height:'+h+'%"></i></div>';
  }).join("");
  $("#patientDetail").innerHTML =
    '<div class="card-head">'+avatarHtml(p,52)+
      '<div><h2>'+esc(p.nome)+'</h2><p class="sub">'+p.idade+' anos · '+esc(p.objetivo)+' · dia '+p.diaPlano+' do plano</p></div>'+
      '<span class="spacer"></span>'+(p.devido>0?'<span class="tag tag-red">Deve '+money(p.devido)+'</span>':'<span class="tag tag-green">Financeiro em dia</span>')+
    '</div>'+
    (p.alergia ? '<div class="alert"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3 2.5 20h19z"/><path d="M12 10v4M12 17.5v.1"/></svg><span><b>Alergia: '+esc(p.alergia)+'.</b> O sistema avisa antes de incluir qualquer alimento com esse ingrediente no plano.</span></div>' : '')+
    '<div class="detail-grid">'+
      '<div class="box"><small>Peso atual</small><b>'+String(atual).replace(".",",")+' kg</b><span>'+(diff<=0?"−":"+")+String(Math.abs(diff).toFixed(1)).replace(".",",")+' kg desde o início</span></div>'+
      '<div class="box"><small>Adesão ao plano</small><b>'+esc(p.adesao)+'</b><span>última consulta '+esc(p.ultima)+'</span></div>'+
      '<div class="box"><small>Próximo retorno</small><b style="font-size:15px;padding-top:3px">'+esc(p.retorno)+'</b><span>pacote: '+restantes+' de '+p.pacoteTotal+' restantes</span></div>'+
    '</div>'+
    '<h3 style="font-size:15px">Evolução do peso</h3>'+
    '<div class="bars">'+bars+'</div>'+
    '<div style="margin-top:18px"><div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:7px"><b>Pacote de consultas</b><span style="color:var(--muted)">'+p.pacoteUsadas+' de '+p.pacoteTotal+' utilizadas</span></div>'+
    '<div class="progress"><i style="width:'+Math.round(p.pacoteUsadas/p.pacoteTotal*100)+'%"></i></div></div>'+
    '<p class="sub" style="margin-top:16px"><b style="color:var(--ink)">Observações:</b> '+esc(p.obs)+'</p>'+
    '<div class="actions">'+
      '<button class="btn btn-primary" data-action="record-patient" data-id="'+p.id+'">Registrar consulta</button>'+
      '<button class="btn" data-action="delivery-plan" data-id="'+p.id+'">Montar plano alimentar</button>'+
      '<button class="btn" data-action="patient-message" data-id="'+p.id+'">Gerar mensagem</button>'+
    '</div>';
}

/* ================= Plano alimentar ================= */
function planTotals(){
  var kcal=0, prot=0;
  plan.meals.forEach(function(m){ m.itens.forEach(function(i){ kcal+=FOODS[i].kcal; prot+=FOODS[i].proteina; }); });
  return {kcal:kcal, proteina:prot};
}
function renderPlan(){
  var p = patient(plan.paciente);
  $("#planAllergy").innerHTML = p.alergia
    ? '<div class="alert"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3 2.5 20h19z"/><path d="M12 10v4M12 17.5v.1"/></svg><span><b>'+esc(firstName(p.nome))+' tem alergia a '+esc(p.alergia.toLowerCase())+'.</b> Se você tentar adicionar um alimento com esse ingrediente, o sistema bloqueia e avisa.</span></div>'
    : '';
  var options = FOODS.map(function(f,i){ return '<option value="'+i+'">'+esc(f.nome)+' · '+f.kcal+' kcal</option>'; }).join("");
  $("#meals").innerHTML = plan.meals.map(function(m,mi){
    var mk = m.itens.reduce(function(s,i){return s+FOODS[i].kcal;},0);
    var items = m.itens.map(function(fi,ii){
      var f = FOODS[fi];
      return '<li><span class="grow">'+esc(f.nome)+'</span><span class="kcal">'+f.kcal+' kcal · '+f.proteina+' g proteína</span>'+
        '<button class="icon-btn" data-action="remove-food" data-meal="'+mi+'" data-item="'+ii+'" aria-label="Remover '+esc(f.nome)+'">×</button></li>';
    }).join("") || '<li><span class="grow" style="color:var(--muted)">Nenhum alimento ainda.</span></li>';
    return '<div class="meal"><div class="meal-head"><b>'+esc(m.nome)+'</b><span>'+m.hora+'</span><span class="spacer" style="flex:1"></span><span class="tag tag-green">'+mk+' kcal</span></div>'+
      '<ul>'+items+'</ul>'+
      '<div class="add-row"><select id="addFood'+mi+'" aria-label="Alimento para '+esc(m.nome)+'">'+options+'</select>'+
      '<button class="btn btn-soft" data-action="add-food" data-meal="'+mi+'">Adicionar</button></div></div>';
  }).join("");
  var t = planTotals();
  var metaK = parseInt($("#metaKcal").value,10)||1800, metaP = parseInt($("#metaProtein").value,10)||120;
  $("#planTotals").innerHTML =
    '<div class="box"><b>'+t.kcal+' kcal</b> <span>de '+metaK+' kcal da meta</span><div class="progress"><i style="width:'+Math.min(100,Math.round(t.kcal/metaK*100))+'%"></i></div></div>'+
    '<div class="box"><b>'+t.proteina+' g</b> <span>de proteína · meta de '+metaP+' g</span><div class="progress"><i style="width:'+Math.min(100,Math.round(t.proteina/metaP*100))+'%"></i></div></div>';
}

/* ================= Financeiro ================= */
function renderFinance(){
  var recebido = state.payments.filter(function(p){return p.status==="pago";}).reduce(function(s,p){return s+p.valor;},0);
  var aberto = state.payments.filter(function(p){return p.status!=="pago";}).reduce(function(s,p){return s+p.valor;},0);
  var atrasados = state.payments.filter(function(p){return p.status==="atrasado";}).length;
  $("#financeStats").innerHTML =
    stat("Recebido no mês", money(recebido), "Pix e cartão") +
    stat("A receber", money(aberto), atrasados + " em atraso") +
    stat("Pacotes ativos", state.patients.length, "pacientes em acompanhamento") +
    stat("Ticket médio", money(640), "por pacote vendido");
  var tags = { pago:'<span class="tag tag-green">Pago</span>', pendente:'<span class="tag tag-blue">Pendente</span>', atrasado:'<span class="tag tag-red">Atrasado</span>' };
  $("#payments").innerHTML = state.payments.map(function(pay,i){
    var p = patient(pay.paciente);
    return '<div class="row'+(pay.status==="pago"?" done":"")+'">'+avatarHtml(p)+
      '<div class="grow"><b>'+esc(p.nome)+' · '+money(pay.valor)+'</b><div class="meta">'+esc(pay.descricao)+' · '+esc(pay.venc)+'</div></div>'+
      tags[pay.status]+
      (pay.status!=="pago" ? '<span class="actions-inline"><button class="btn btn-sm btn-primary" data-action="pay-done" data-i="'+i+'">Marcar pago</button></span>' : '')+
      '</div>';
  }).join("");
  $("#packages").innerHTML = state.patients.map(function(p){
    var restantes = p.pacoteTotal - p.pacoteUsadas;
    return '<div class="row">'+avatarHtml(p)+'<div class="grow"><b>'+esc(p.nome)+'</b>'+
      '<div class="meta">'+restantes+(restantes===1?" consulta restante":" consultas restantes")+' de '+p.pacoteTotal+'</div>'+
      '<div class="progress" style="margin-top:7px"><i style="width:'+Math.round(p.pacoteUsadas/p.pacoteTotal*100)+'%"></i></div></div>'+
      (restantes<=1 ? '<span class="tag tag-amber">Renovar</span>' : '')+'</div>';
  }).join("");
}

/* ================= Mensagens ================= */
function buildMessage(pacienteId, tipo){
  var p = patient(pacienteId), nome = firstName(p.nome);
  var assinatura = "\n\n" + state.pro.nome + " · " + state.pro.clinica;
  var restantes = p.pacoteTotal - p.pacoteUsadas;
  var msgs = {
    "primeira-semana": "Oi, "+nome+"! Aqui é a "+state.pro.nome+". Você está no dia "+p.diaPlano+" do plano novo e eu queria saber: como foi essa primeira semana? Alguma refeição foi difícil de seguir?\n\nMe conta por aqui que a gente ajusta o que precisar — o começo é a parte mais importante." ,
    "retorno": "Oi, "+nome+"! Aqui é a "+state.pro.nome+". Faz um tempinho desde a nossa última consulta ("+p.ultima+") e eu fiquei pensando em você.\n\nQue tal marcarmos seu retorno esta semana para avaliarmos sua evolução e ajustarmos o plano? Tenho horários na quinta e na sexta. Qual funciona melhor para você?",
    "pacote": "Oi, "+nome+"! Aqui é a "+state.pro.nome+". Você está indo muito bem — já são "+String(Math.abs(p.pesos[p.pesos.length-1]-p.pesos[0]).toFixed(1)).replace(".",",")+" kg de evolução desde que começamos.\n\nSeu pacote está na reta final: resta "+restantes+" consulta. Quer que eu já reserve sua renovação para não interrompermos o acompanhamento?",
    "plano-pronto": "Oi, "+nome+"! Seu plano alimentar novo já está pronto, montado pensando na sua rotina e no seu objetivo de "+p.objetivo.toLowerCase()+".\n\nDá uma olhada com calma e me chama aqui se surgir qualquer dúvida nas substituições. Combinado?",
    "confirmacao": "Oi, "+nome+"! Passando para confirmar nossa consulta. Se precisar remarcar, é só me avisar por aqui com antecedência, tá?\n\nAté lá, segue o plano como combinamos.",
    "cobranca": "Oi, "+nome+"! Tudo bem? Aqui é a "+state.pro.nome+".\n\nPassando só para lembrar do valor em aberto de "+money(p.devido||250)+" referente ao seu acompanhamento. Se já tiver pago, desconsidera esta mensagem, por favor.\n\nQualquer dúvida, me chama por aqui."
  };
  return (msgs[tipo] || msgs["retorno"]) + assinatura;
}
function renderMessage(){
  var pid = $("#msgPatient").value || "mariana";
  var tipo = $("#msgType").value || "primeira-semana";
  $("#msgWho").textContent = "Mensagem para " + patient(pid).nome + " · pronta para colar no WhatsApp";
  $("#msgPreview").textContent = buildMessage(pid, tipo);
}
function setMessage(pacienteId, tipo){
  $("#msgPatient").value = pacienteId;
  if (tipo) $("#msgType").value = tipo;
  renderMessage();
  goto("mensagens");
}

/* ================= Registro rápido ================= */
function openRecord(pacienteId, appointmentIndex){
  state.recordAppointment = (typeof appointmentIndex === "number") ? appointmentIndex : null;
  if (pacienteId) $("#recordPatient").value = pacienteId;
  var p = patient($("#recordPatient").value);
  $("#recordSub").textContent = "Anote peso, adesão e observações de " + p.nome + ". A ficha e o gráfico de evolução atualizam na hora.";
  $("#recordWeight").value = "";
  $("#recordNotes").value = "";
  $("#recordOverlay").classList.add("open");
}
function saveRecord(){
  var p = patient($("#recordPatient").value);
  var peso = parseFloat(String($("#recordWeight").value).replace(",","."));
  if (peso > 0) p.pesos.push(Math.round(peso*10)/10);
  p.adesao = $("#recordAdherence").value;
  var notes = $("#recordNotes").value.trim();
  if (notes) p.obs = notes;
  p.ultima = "hoje";
  if (p.pacoteUsadas < p.pacoteTotal) p.pacoteUsadas++;
  if (state.recordAppointment !== null) state.appointments[state.recordAppointment].status = "concluida";
  state.selectedPatient = p.id;
  $("#recordOverlay").classList.remove("open");
  renderAll();
  toast("Consulta de " + firstName(p.nome) + " registrada. Ficha e evolução atualizadas.");
}

/* ================= Ações ================= */
document.addEventListener("click", function(e){
  var el = e.target.closest("[data-action]");
  if (!el) return;
  var action = el.getAttribute("data-action");
  var i = parseInt(el.getAttribute("data-i"),10);
  var id = el.getAttribute("data-id");

  if (action === "goto") goto(el.getAttribute("data-view"));
  else if (action === "open-personalize") $("#personalizeOverlay").classList.add("open");
  else if (action === "close-personalize"){ $("#personalizeOverlay").classList.remove("open"); toast("Demo personalizada para " + state.pro.nome + "."); }
  else if (action === "theme") applyTheme(el.getAttribute("data-theme"));
  else if (action === "copy-link"){
    copyText(personalizedLink(),
      "Link personalizado de " + firstName(state.pro.nome.replace(/^(Dra\.|Dr\.)\s*/i,"")) + " copiado.");
  }
  else if (action === "copy-dm"){
    copyText(outreachMessage(), "DM pronta copiada, já com o link dela — é só colar no Instagram.");
  }
  else if (action === "remove-photo"){ state.pro.foto = ""; $("#proPhoto").value = ""; renderPro(); }
  else if (action === "clear-personalize"){
    state.pro.nome = ""; state.pro.clinica = ""; state.pro.cidade = "";
    state.pro.insta = ""; state.pro.foco = ""; state.pro.foto = "";
    $("#proPhoto").value = ""; syncPersonalizeInputs(); renderPro();
    $("#proName").focus();
    toast("Pronto para a próxima prospectada.");
  }
  else if (action === "confirm-appt"){
    state.appointments[i].status = "confirmada"; renderDashboard();
    toast(firstName(patient(state.appointments[i].paciente).nome) + " confirmou presença às " + state.appointments[i].hora + ".");
  }
  else if (action === "record-appt") openRecord(state.appointments[i].paciente, i);
  else if (action === "new-record") openRecord(state.selectedPatient, null);
  else if (action === "record-patient") openRecord(id, null);
  else if (action === "close-record") $("#recordOverlay").classList.remove("open");
  else if (action === "save-record") saveRecord();
  else if (action === "call-done"){
    state.calls[i].done = true; renderDashboard();
    toast(firstName(patient(state.calls[i].paciente).nome) + " marcado(a) como avisado(a).");
  }
  else if (action === "call-message") setMessage(state.calls[i].paciente, state.calls[i].motivo);
  else if (action === "delivery-done"){
    state.deliveries[i].done = true; renderDashboard();
    toast("Plano de " + firstName(patient(state.deliveries[i].paciente).nome) + " marcado como entregue.");
  }
  else if (action === "delivery-plan"){
    plan.paciente = id; $("#planPatient").value = id; renderPlan(); goto("plano");
  }
  else if (action === "select-patient"){
    state.selectedPatient = id; renderPatientList(); renderPatientDetail();
    if (state.view !== "pacientes") goto("pacientes");
    else if (window.innerWidth <= 1020) $("#patientDetail").scrollIntoView({behavior:"smooth", block:"start"});
  }
  else if (action === "patient-message") setMessage(id, "retorno");
  else if (action === "charge-message") setMessage(id, "cobranca");
  else if (action === "add-food"){
    var meal = parseInt(el.getAttribute("data-meal"),10);
    var food = FOODS[parseInt($("#addFood"+meal).value,10)];
    var p = patient(plan.paciente);
    if (p.alergia && food.alergeno && p.alergia.toLowerCase() === food.alergeno){
      toast("Bloqueado: " + food.nome + " contém " + food.alergeno + ", alergia de " + firstName(p.nome) + ".");
      return;
    }
    plan.meals[meal].itens.push(FOODS.indexOf(food));
    renderPlan();
  }
  else if (action === "remove-food"){
    plan.meals[parseInt(el.getAttribute("data-meal"),10)].itens.splice(parseInt(el.getAttribute("data-item"),10),1);
    renderPlan();
  }
  else if (action === "save-plan"){
    var p2 = patient(plan.paciente);
    state.deliveries.forEach(function(d){ if (d.paciente === p2.id) d.done = true; });
    renderDashboard();
    toast("Plano de " + firstName(p2.nome) + " salvo (" + planTotals().kcal + " kcal · " + planTotals().proteina + " g de proteína).");
  }
  else if (action === "plan-message") setMessage(plan.paciente, "plano-pronto");
  else if (action === "pay-done"){
    var pay = state.payments[i]; pay.status = "pago"; pay.venc = "pago agora";
    var pp = patient(pay.paciente); if (pp.devido >= pay.valor) pp.devido -= pay.valor;
    renderFinance(); renderDashboard(); renderPatientDetail();
    toast("Pagamento de " + firstName(pp.nome) + " registrado: " + money(pay.valor) + ".");
  }
  else if (action === "copy-message") copyText($("#msgPreview").textContent, "Mensagem copiada. É só colar no WhatsApp.");
  else if (action === "mark-warned"){
    var pid = $("#msgPatient").value, tipo = $("#msgType").value, found = false;
    state.calls.forEach(function(c){ if (c.paciente===pid && c.motivo===tipo && !c.done){ c.done = true; found = true; } });
    renderDashboard();
    toast(found ? firstName(patient(pid).nome) + " saiu da lista de pacientes para chamar."
                : "Mensagem pronta para " + firstName(patient(pid).nome) + ".");
  }
});
function fallbackCopy(text){
  var ta = document.createElement("textarea");
  ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
  document.body.appendChild(ta); ta.select();
  try { document.execCommand("copy"); } catch(e){}
  document.body.removeChild(ta);
}
document.querySelectorAll(".overlay").forEach(function(ov){
  ov.addEventListener("click", function(e){ if (e.target === ov) ov.classList.remove("open"); });
});

/* ================= Ligações de formulário ================= */
function fillPatientSelects(){
  var options = state.patients.map(function(p){ return '<option value="'+p.id+'">'+esc(p.nome)+' · '+esc(p.objetivo)+'</option>'; }).join("");
  $("#planPatient").innerHTML = options;
  $("#msgPatient").innerHTML = options;
  $("#recordPatient").innerHTML = options;
  $("#planPatient").value = plan.paciente;
  $("#msgPatient").value = "mariana";
  $("#recordPatient").value = state.selectedPatient;
}
$("#patientSearch").addEventListener("input", renderPatientList);
$("#planPatient").addEventListener("change", function(){ plan.paciente = this.value; renderPlan(); });
["metaKcal","metaProtein","metaWater"].forEach(function(id){ $("#"+id).addEventListener("input", renderPlan); });
$("#msgPatient").addEventListener("change", renderMessage);
$("#msgType").addEventListener("change", renderMessage);
$("#recordPatient").addEventListener("change", function(){
  $("#recordSub").textContent = "Anote peso, adesão e observações de " + patient(this.value).nome + ". A ficha e o gráfico de evolução atualizam na hora.";
});
$("#proName").addEventListener("input", function(){ state.pro.nome = this.value.trim() || "Sua nutricionista"; renderPro(); });
$("#proClinic").addEventListener("input", function(){ state.pro.clinica = this.value.trim() || "Seu consultório"; renderPro(); });
$("#proCity").addEventListener("input", function(){ state.pro.cidade = this.value.trim(); renderPro(); });
$("#proInsta").addEventListener("input", function(){ state.pro.insta = normalizeInsta(this.value); renderPro(); });
$("#proInsta").addEventListener("blur", function(){ this.value = state.pro.insta; });
$("#proFocus").addEventListener("input", function(){ state.pro.foco = this.value.trim(); renderPro(); });
$("#baseLink").addEventListener("input", function(){ state.baseLink = this.value; updateLinkPreview(); });
$("#proPhoto").addEventListener("change", function(){
  var file = this.files && this.files[0];
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function(){ state.pro.foto = String(reader.result); renderPro(); toast("Foto aplicada na demo."); };
  reader.readAsDataURL(file);
});

function renderAll(){
  renderPro(); renderDashboard(); renderPatientList(); renderPatientDetail();
  renderPlan(); renderFinance(); renderMessage();
}
fillPatientSelects();
readUrlParams();
renderAll();
