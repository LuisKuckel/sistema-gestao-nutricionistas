"use strict";
/* Mensagens de WhatsApp — modelos com dados reais, texto editável,
   copiar / abrir no WhatsApp e histórico por paciente.
   O sistema prepara e abre a conversa; quem envia é a profissional. */

async function messagesView(seq, preselectedPatientId) {
  const view = setView("mensagens",
    '<div class="page-head"><div><h1>Mensagens</h1>' +
    '<p class="sub">Textos prontos para o WhatsApp da paciente, com os dados dela já preenchidos.</p></div></div>' +
    '<div id="messages-root">' + loadingHtml("Carregando mensagens…") + "</div>");

  const root = document.getElementById("messages-root");
  let patients;
  try {
    patients = await loadPatientsForSelect();
  } catch (err) {
    if (seq !== state.renderSeq) return;
    if (handleApiError(err)) return;
    root.innerHTML = errorBoxHtml(err.message);
    bindRetry(root);
    return;
  }
  if (seq !== state.renderSeq) return;

  if (!patients.length) {
    root.innerHTML =
      '<div class="card"><div class="empty"><b>Cadastre uma paciente primeiro</b>' +
      "As mensagens são preparadas com os dados de cada paciente." +
      '<br><a class="btn btn-primary" href="#/pacientes/novo">' + ICONS.plus +
      "Cadastrar paciente</a></div></div>";
    return;
  }

  let patientId = preselectedPatientId &&
    patients.some((p) => p.id === preselectedPatientId)
    ? preselectedPatientId
    : patients[0].id;
  let templates = [];
  let selectedType = "boas_vindas";
  let patientInfo = null;

  function draw() {
    const patient = patients.find((p) => p.id === patientId);
    const hasWhatsapp = patientInfo ? patientInfo.hasWhatsapp : Boolean(whatsappLink(patient && patient.phone));
    root.innerHTML =
      '<section class="card">' +
      '<div class="field"><label for="msg-patient">Paciente</label>' +
      '<select id="msg-patient">' + patientOptionsHtml(patients, patientId, null) + "</select></div>" +
      (hasWhatsapp
        ? ""
        : '<div class="alert" role="alert">' + ICONS.alert +
          "<span>Esta paciente não tem um WhatsApp válido cadastrado. " +
          "Você pode copiar o texto e enviar manualmente, ou cadastrar o telefone na ficha dela.</span></div>") +
      '<h3 class="section-title">Tipo de mensagem</h3>' +
      '<div class="tabs" id="msg-types">' +
      templates.map((t) =>
        '<button type="button" data-type="' + esc(t.type) + '"' +
        (t.type === selectedType ? ' class="active"' : "") + ">" + esc(t.label) + "</button>"
      ).join("") +
      '<button type="button" data-type="personalizada"' +
      (selectedType === "personalizada" ? ' class="active"' : "") + ">Personalizada</button>" +
      "</div>" +
      '<div class="field"><label for="msg-text">Mensagem (pode editar antes de enviar)</label>' +
      '<textarea id="msg-text" rows="8"></textarea></div>' +
      '<div class="form-actions" style="margin-top:14px">' +
      '<button type="button" class="btn" id="msg-copy">Copiar texto</button>' +
      '<button type="button" class="btn btn-primary" id="msg-send">Abrir no WhatsApp</button></div>' +
      '<p class="hint">O sistema prepara o texto e abre a conversa no seu WhatsApp. Quem envia é você, no seu aparelho.</p>' +
      "</section>" +
      '<section class="card"><h2>Histórico com esta paciente</h2>' +
      '<p class="sub">Mensagens que você preparou por aqui.</p>' +
      '<div id="msg-history">' + loadingHtml("Carregando histórico…") + "</div></section>";

    const textEl = document.getElementById("msg-text");
    const template = templates.find((t) => t.type === selectedType);
    textEl.value = template ? template.text : "";

    document.getElementById("msg-patient").addEventListener("change", (e) => {
      patientId = e.target.value;
      loadTemplates();
    });
    root.querySelectorAll("#msg-types [data-type]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedType = btn.dataset.type;
        draw();
      });
    });

    document.getElementById("msg-copy").addEventListener("click", async (e) => {
      const text = textEl.value.trim();
      if (!text) { toast("Escreva a mensagem antes de copiar.", true); return; }
      e.currentTarget.disabled = true;
      try {
        const ok = await copyText(text);
        toast(ok ? "Mensagem copiada." : "Não foi possível copiar automaticamente.", !ok);
        if (ok) {
          try {
            await API.logMessage({ patientId, type: selectedType, body: text });
            loadHistory();
          } catch (logErr) { /* histórico é secundário */ }
        }
      } finally {
        e.currentTarget.disabled = false;
      }
    });

    document.getElementById("msg-send").addEventListener("click", async (e) => {
      const text = textEl.value.trim();
      if (!text) { toast("Escreva a mensagem antes de enviar.", true); return; }
      e.currentTarget.disabled = true;
      try {
        const data = await API.logMessage({ patientId, type: selectedType, body: text });
        if (data.whatsappUrl) {
          window.open(data.whatsappUrl, "_blank", "noopener");
          toast("Conversa aberta no seu WhatsApp. É só conferir e enviar.");
        } else {
          toast(data.warning || "Paciente sem WhatsApp válido. Copie o texto e envie manualmente.", true);
        }
        loadHistory();
      } catch (err) {
        handleApiError(err, "Não foi possível preparar a mensagem.");
      } finally {
        e.currentTarget.disabled = false;
      }
    });

    loadHistory();
  }

  async function loadHistory() {
    const historyEl = document.getElementById("msg-history");
    if (!historyEl) return;
    try {
      const data = await API.messages(patientId);
      if (seq !== state.renderSeq) return;
      const messages = data.messages || [];
      if (!messages.length) {
        historyEl.innerHTML =
          '<div class="empty"><b>Nenhuma mensagem ainda</b>' +
          "Quando você preparar uma mensagem para esta paciente, ela fica registrada aqui.</div>";
        return;
      }
      historyEl.innerHTML = messages.map((m) => {
        const when = new Date(m.createdAt);
        const whenLabel = isNaN(when)
          ? ""
          : when.toLocaleDateString("pt-BR") + " às " +
            when.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
        return (
          '<div class="row"><div class="grow"><b>' + esc(m.typeLabel) + "</b>" +
          '<p class="meta">' + esc(whenLabel) + "</p>" +
          '<p class="msg-body">' + esc(m.body) + "</p></div></div>"
        );
      }).join("");
    } catch (err) {
      if (seq !== state.renderSeq) return;
      historyEl.innerHTML = errorBoxHtml(err.message);
      bindRetry(historyEl);
    }
  }

  async function loadTemplates() {
    root.innerHTML = loadingHtml("Preparando mensagens…");
    try {
      const data = await API.messageTemplates(patientId);
      if (seq !== state.renderSeq) return;
      templates = data.templates || [];
      patientInfo = data.patient || null;
      if (!templates.some((t) => t.type === selectedType) && selectedType !== "personalizada") {
        selectedType = templates.length ? templates[0].type : "personalizada";
      }
      draw();
    } catch (err) {
      if (seq !== state.renderSeq) return;
      if (handleApiError(err)) return;
      root.innerHTML = errorBoxHtml(err.message);
      bindRetry(root);
    }
  }

  loadTemplates();
}
