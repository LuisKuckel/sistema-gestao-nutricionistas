"use strict";
/* ================= Dados fictícios da demonstração ================= */
var state = {
  pro: { nome: "Dra. Camila Duarte", clinica: "NutriVida Consultório", foco: "Emagrecimento e saúde metabólica",
         cidade: "", insta: "", cor: "verde", foto: "" },
  baseLink: "",
  view: "hoje",
  selectedPatient: "mariana",
  recordAppointment: null,
  patients: [
    { id:"mariana", nome:"Mariana Costa", idade:34, objetivo:"Emagrecimento", alergia:"Amendoim", cor:"#dcebd2", corTexto:"#2c5a1e",
      diaPlano:6, ultima:"há 6 dias", retorno:"em 8 dias", pacoteTotal:8, pacoteUsadas:5,
      pesos:[78.4,77.6,76.8,76.1,75.4,74.9], adesao:"Boa", devido:0,
      obs:"Primeira semana do plano novo. Relatou dificuldade com o jantar em dias de plantão." },
    { id:"juliana", nome:"Juliana Ramos", idade:28, objetivo:"Ganho de massa muscular", alergia:"", cor:"#f6e3c8", corTexto:"#7a5210",
      diaPlano:32, ultima:"há 21 dias", retorno:"vencido há 6 dias", pacoteTotal:6, pacoteUsadas:4,
      pesos:[57.2,57.8,58.4,58.9,59.3], adesao:"Ótima", devido:0,
      obs:"Treina 5x por semana. Precisa reajustar proteína no pós-treino." },
    { id:"carlos", nome:"Carlos Eduardo Silva", idade:47, objetivo:"Controle de glicemia", alergia:"", cor:"#d8e4f6", corTexto:"#2b4d8f",
      diaPlano:45, ultima:"há 14 dias", retorno:"amanhã", pacoteTotal:10, pacoteUsadas:7,
      pesos:[96.8,95.9,95.1,94.2,93.6,93.1], adesao:"Regular", devido:180,
      obs:"Exames recentes com melhora. Reforçar caminhada após o almoço." },
    { id:"fernanda", nome:"Fernanda Lima", idade:39, objetivo:"Emagrecimento", alergia:"Lactose", cor:"#f6d8e0", corTexto:"#8f2b4d",
      diaPlano:58, ultima:"há 12 dias", retorno:"em 3 dias", pacoteTotal:8, pacoteUsadas:7,
      pesos:[84.2,83.1,82.0,81.2,80.4,79.8], adesao:"Boa", devido:0,
      obs:"Pacote na última consulta. Momento ideal para renovação." },
    { id:"rafael", nome:"Rafael Souza", idade:31, objetivo:"Performance esportiva", alergia:"", cor:"#d2ecec", corTexto:"#14606f",
      diaPlano:4, ultima:"há 4 dias", retorno:"em 10 dias", pacoteTotal:6, pacoteUsadas:1,
      pesos:[72.5,72.4], adesao:"Boa", devido:0,
      obs:"Começou o plano esta semana. Acompanhar energia nos treinos longos." },
    { id:"beatriz", nome:"Beatriz Almeida", idade:52, objetivo:"Saúde intestinal", alergia:"Glúten", cor:"#e6dcf6", corTexto:"#4d2b8f",
      diaPlano:70, ultima:"há 28 dias", retorno:"vencido há 13 dias", pacoteTotal:8, pacoteUsadas:6,
      pesos:[68.9,68.2,67.8,67.5,67.1], adesao:"Regular", devido:250,
      obs:"Sem retorno há quase um mês. Chamar com mensagem de cuidado." }
  ],
  appointments: [
    { hora:"08:30", paciente:"mariana", tipo:"Retorno · revisão do plano", status:"confirmada" },
    { hora:"09:30", paciente:"rafael", tipo:"Retorno · primeira semana", status:"confirmada" },
    { hora:"11:00", paciente:"carlos", tipo:"Retorno · exames", status:"aguardando" },
    { hora:"14:00", paciente:"fernanda", tipo:"Retorno · última do pacote", status:"confirmada" },
    { hora:"16:30", paciente:"juliana", tipo:"Avaliação física", status:"aguardando" }
  ],
  deliveries: [
    { paciente:"rafael", titulo:"Plano alimentar — performance", prazo:"entregar hoje", done:false },
    { paciente:"mariana", titulo:"Plano ajustado — dias de plantão", prazo:"entregar hoje", done:false },
    { paciente:"fernanda", titulo:"Cardápio sem lactose — semana 9", prazo:"entregar amanhã", done:false }
  ],
  calls: [
    { paciente:"mariana", motivo:"primeira-semana", rotulo:"Primeira semana do plano", detalhe:"Dia 6 do plano novo — perguntar como foi a adaptação", done:false },
    { paciente:"rafael", motivo:"primeira-semana", rotulo:"Primeira semana do plano", detalhe:"Dia 4 do plano — checar energia nos treinos", done:false },
    { paciente:"beatriz", motivo:"retorno", rotulo:"Hora de voltar", detalhe:"Retorno vencido há 13 dias", done:false },
    { paciente:"juliana", motivo:"retorno", rotulo:"Hora de voltar", detalhe:"Retorno vencido há 6 dias", done:false },
    { paciente:"fernanda", motivo:"pacote", rotulo:"Pacote acabando", detalhe:"Resta 1 consulta do pacote de 8", done:false }
  ],
  payments: [
    { paciente:"carlos", descricao:"Parcela 2 do pacote de 10 consultas", valor:180, venc:"venceu ontem", status:"atrasado" },
    { paciente:"beatriz", descricao:"Consulta avulsa + plano", valor:250, venc:"venceu há 5 dias", status:"atrasado" },
    { paciente:"fernanda", descricao:"Renovação do pacote (proposta enviada)", valor:720, venc:"aguardando retorno", status:"pendente" },
    { paciente:"mariana", descricao:"Pacote de 8 consultas", valor:720, venc:"pago via Pix", status:"pago" },
    { paciente:"rafael", descricao:"Pacote de 6 consultas", valor:540, venc:"pago no cartão", status:"pago" },
    { paciente:"juliana", descricao:"Pacote de 6 consultas", valor:540, venc:"pago via Pix", status:"pago" }
  ]
};

var FOODS = [
  { nome:"Ovos mexidos (2 un.)", kcal:180, proteina:13, alergeno:"" },
  { nome:"Iogurte grego natural (170 g)", kcal:150, proteina:15, alergeno:"lactose" },
  { nome:"Aveia com banana", kcal:290, proteina:8, alergeno:"" },
  { nome:"Pão integral com queijo minas", kcal:260, proteina:11, alergeno:"glúten" },
  { nome:"Frango grelhado (150 g)", kcal:250, proteina:46, alergeno:"" },
  { nome:"Arroz integral (1 xícara)", kcal:215, proteina:5, alergeno:"" },
  { nome:"Batata-doce assada (200 g)", kcal:172, proteina:3, alergeno:"" },
  { nome:"Salada completa com azeite", kcal:140, proteina:4, alergeno:"" },
  { nome:"Peixe assado (150 g)", kcal:220, proteina:38, alergeno:"" },
  { nome:"Pasta de amendoim (1 col. sopa)", kcal:95, proteina:4, alergeno:"amendoim" },
  { nome:"Whey protein (1 dose)", kcal:120, proteina:24, alergeno:"lactose" },
  { nome:"Frutas vermelhas (1 xícara)", kcal:85, proteina:1, alergeno:"" },
  { nome:"Castanhas mistas (30 g)", kcal:180, proteina:5, alergeno:"" },
  { nome:"Sopa de legumes com frango", kcal:240, proteina:22, alergeno:"" }
];

var plan = {
  paciente: "mariana",
  meals: [
    { nome:"Café da manhã", hora:"07:30", itens:[0,2] },
    { nome:"Almoço", hora:"12:30", itens:[4,5,7] },
    { nome:"Lanche da tarde", hora:"16:00", itens:[11,12] },
    { nome:"Jantar", hora:"19:30", itens:[13] }
  ]
};
