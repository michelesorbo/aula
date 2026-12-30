// Lettore dei pacchetti SCORM generati da Aula. Gira nel browser dell'allievo,
// in qualunque LMS: nessuna dipendenza, nessuna chiamata di rete.
(function () {
  "use strict";
  var contenuto = window.AULA_CONTENUTO;
  var pagine = contenuto.pagine;

  // --- Collegamento con l'LMS -----------------------------------------------
  function cerca(nome) {
    var partenze = [window.parent, window.opener];
    for (var p = 0; p < partenze.length; p++) {
      var f = partenze[p];
      for (var i = 0; i < 10 && f; i++) {
        try { if (f[nome]) return f[nome]; } catch { break; }
        if (f.parent === f) break;
        f = f.parent;
      }
    }
    return null;
  }
  var api2004 = cerca("API_1484_11");
  var api12 = api2004 ? null : cerca("API");
  var chiuso = false;
  var inizio = Date.now();

  function leggi(c12, c2004) {
    if (api2004) return api2004.GetValue(c2004);
    if (api12) return api12.LMSGetValue(c12);
    return "";
  }
  function scrivi(c12, c2004, valore) {
    if (chiuso) return;
    if (api2004 && c2004) api2004.SetValue(c2004, String(valore));
    else if (api12 && c12) api12.LMSSetValue(c12, String(valore));
  }
  function conferma() {
    if (chiuso) return;
    if (api2004) api2004.Commit("");
    else if (api12) api12.LMSCommit("");
  }
  function durata() {
    var s = Math.max(1, Math.round((Date.now() - inizio) / 1000));
    if (api2004) return "PT" + s + "S";
    var due = function (n) { return (n < 10 ? "0" : "") + n; };
    return due(Math.floor(s / 3600)) + ":" + due(Math.floor(s / 60) % 60) + ":" + due(s % 60);
  }
  function termina() {
    if (chiuso) return;
    scrivi("cmi.core.session_time", "cmi.session_time", durata());
    scrivi("cmi.core.exit", "cmi.exit", finito() ? (api2004 ? "normal" : "") : "suspend");
    conferma();
    chiuso = true;
    if (api2004) api2004.Terminate("");
    else if (api12) api12.LMSFinish("");
  }

  // --- Stato ------------------------------------------------------------------
  // viste: pagine aperte; esiti: punti ottenuti per pagina con esercizi.
  var stato = { p: 0, v: [], e: {} };
  if (api2004) api2004.Initialize("");
  else if (api12) api12.LMSInitialize("");
  try {
    var salvato = JSON.parse(leggi("cmi.suspend_data", "cmi.suspend_data") || "null");
    if (salvato && typeof salvato.p === "number") stato = { p: salvato.p, v: salvato.v || [], e: salvato.e || {} };
  } catch { /* stato illeggibile: si ricomincia */ }
  if (!pagine[stato.p]) stato.p = 0;

  var esercizi = [];
  pagine.forEach(function (p, i) { if (p.tipo === "quiz") esercizi.push(i); });
  function finito() {
    return stato.v.length >= pagine.length && esercizi.every(function (i) { return stato.e[i] !== undefined; });
  }
  function punteggio() {
    var ottenuti = 0, totali = 0;
    esercizi.forEach(function (i) {
      var punti = pagine[i].domande.reduce(function (s, d) { return s + d.punti; }, 0);
      totali += punti;
      ottenuti += (stato.e[i] || 0) * punti;
    });
    return totali ? Math.round((ottenuti / totali) * 100) : 100;
  }
  function salva() {
    scrivi("cmi.core.lesson_location", "cmi.location", stato.p);
    scrivi("cmi.suspend_data", "cmi.suspend_data", JSON.stringify(stato));
    if (api2004) scrivi(null, "cmi.progress_measure", (stato.v.length / pagine.length).toFixed(2));
    if (esercizi.length && esercizi.some(function (i) { return stato.e[i] !== undefined; })) {
      scrivi("cmi.core.score.min", "cmi.score.min", 0);
      scrivi("cmi.core.score.max", "cmi.score.max", 100);
      scrivi("cmi.core.score.raw", "cmi.score.raw", punteggio());
      if (api2004) scrivi(null, "cmi.score.scaled", (punteggio() / 100).toFixed(2));
    }
    var superato = punteggio() >= contenuto.soglia;
    if (api2004) {
      scrivi(null, "cmi.completion_status", finito() ? "completed" : "incomplete");
      if (finito() && esercizi.length) scrivi(null, "cmi.success_status", superato ? "passed" : "failed");
    } else {
      scrivi("cmi.core.lesson_status", null, !finito() ? "incomplete" : !esercizi.length ? "completed" : superato ? "passed" : "failed");
    }
    conferma();
  }

  // --- Aiuti per il DOM ---------------------------------------------------------
  function el(nome, attributi, figli) {
    var nodo = document.createElement(nome);
    Object.keys(attributi || {}).forEach(function (k) {
      if (k === "testo") nodo.textContent = attributi[k];
      else if (k === "html") nodo.innerHTML = attributi[k]; // HTML creato da Aula, già neutralizzato
      else nodo.setAttribute(k, attributi[k]);
    });
    (figli || []).forEach(function (f) { if (f) nodo.appendChild(f); });
    return nodo;
  }
  function mescola(voci) {
    var c = voci.slice();
    for (var i = c.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = c[i]; c[i] = c[j]; c[j] = t;
    }
    return c;
  }
  function semplice(v) { return String(v).trim().replace(/\s+/g, " ").replace(/[’`]/g, "'").toLowerCase(); }

  // --- Domande --------------------------------------------------------------------
  function selettore(voci, etichetta) {
    var s = el("select", { "aria-label": etichetta }, [el("option", { value: "", testo: "Scegli…" })]);
    voci.forEach(function (v) { s.appendChild(el("option", { value: v.id, testo: v.testo })); });
    return s;
  }
  /** Disegna la domanda e restituisce { nodo, quota() } con la quota di punti da 0 a 1. */
  function domanda(d, numero) {
    var corpo = el("div", { "class": "risposte" });
    var nome = "d" + numero + "-" + Math.random().toString(36).slice(2);
    var quota;
    if (d.tipo === "scelta_singola" || d.tipo === "scelta_multipla" || d.tipo === "vero_falso") {
      var multipla = d.tipo === "scelta_multipla";
      var voci = d.tipo === "vero_falso" ? [{ id: "vero", testo: "Vero" }, { id: "falso", testo: "Falso" }] : mescola(d.dati.opzioni);
      var corrette = d.tipo === "vero_falso" ? [d.dati.corretta ? "vero" : "falso"] : d.dati.corrette;
      voci.forEach(function (v) {
        corpo.appendChild(el("label", { "class": "opzione" }, [el("input", { type: multipla ? "checkbox" : "radio", name: nome, value: v.id }), el("span", { testo: v.testo })]));
      });
      quota = function () {
        var date = [].slice.call(corpo.querySelectorAll("input:checked")).map(function (i) { return i.value; });
        var giuste = date.filter(function (v) { return corrette.indexOf(v) >= 0; }).length;
        return Math.max(0, (giuste - (date.length - giuste)) / corrette.length);
      };
    } else if (d.tipo === "completamento" || d.tipo === "numerica") {
      var campo = el("input", { type: "text", autocomplete: "off", "aria-label": "La tua risposta" });
      if (d.tipo === "numerica") campo.setAttribute("inputmode", "decimal");
      corpo.appendChild(campo);
      quota = function () {
        if (d.tipo === "completamento") return d.dati.accettate.some(function (a) { return semplice(a) === semplice(campo.value); }) ? 1 : 0;
        var n = campo.value.trim() === "" ? NaN : Number(campo.value.trim().replace(",", "."));
        return Math.abs(n - d.dati.valore) <= d.dati.tolleranza + 1e-9 ? 1 : 0;
      };
    } else if (d.tipo === "abbinamento") {
      var destra = mescola(d.dati.coppie.map(function (c) { return { id: c.idDestra, testo: c.destra }; }));
      var scelte = d.dati.coppie.map(function (c) {
        var s = selettore(destra, "Abbina: " + c.sinistra);
        corpo.appendChild(el("div", { "class": "coppia" }, [el("span", { testo: c.sinistra }), s]));
        return { s: s, giusta: c.idDestra };
      });
      quota = function () { return scelte.filter(function (x) { return x.s.value === x.giusta; }).length / scelte.length; };
    } else {
      var elementi = mescola(d.dati.elementi);
      var posti = d.dati.elementi.map(function (e, i) {
        var s = selettore(elementi, "Posto " + (i + 1));
        corpo.appendChild(el("div", { "class": "coppia" }, [el("span", { testo: i + 1 + "." }), s]));
        return { s: s, giusta: e.id };
      });
      quota = function () { return posti.filter(function (x) { return x.s.value === x.giusta; }).length / posti.length; };
    }
    return { nodo: el("fieldset", {}, [el("legend", { testo: (numero ? numero + ". " : "") + d.testo }), corpo]), quota: quota };
  }

  function esito(nodo, giusta, righe) {
    nodo.appendChild(el("p", { "class": giusta ? "esito ok" : "esito ko", testo: righe.filter(Boolean).join(" ") }));
  }

  function autoverifica(b) {
    var corrette = [];
    var opzioni = b.opzioni.map(function (o, i) { if (o.corretta) corrette.push(String(i)); return { id: String(i), testo: o.testo }; });
    var d = domanda({ tipo: corrette.length > 1 ? "scelta_multipla" : "scelta_singola", testo: b.testo, dati: { opzioni: opzioni, corrette: corrette } }, 0);
    var pulsante = el("button", { type: "button", "class": "secondario", testo: "Controlla" });
    // La zona degli annunci esiste da prima: uno screen reader legge ciò che ci compare dentro.
    var risultato = el("div", { role: "status" });
    var nodo = el("section", { "class": "autoverifica" }, [d.nodo, pulsante, risultato]);
    pulsante.addEventListener("click", function () {
      risultato.textContent = "";
      var ok = d.quota() === 1;
      esito(risultato, ok, [ok ? "Esatto." : "Non ancora: riprova.", ok ? b.spiegazione : ""]);
    });
    return nodo;
  }

  function quiz(p, indice) {
    var modulo = el("form", {}, [p.istruzioni ? el("p", { testo: p.istruzioni }) : null]);
    var domande = p.domande.map(function (d, i) { var x = domanda(d, i + 1); modulo.appendChild(x.nodo); return x; });
    var invia = el("button", { type: "submit", testo: "Invia le risposte" });
    modulo.appendChild(invia);
    modulo.addEventListener("submit", function (evento) {
      evento.preventDefault();
      var ottenuti = 0, totali = 0;
      p.domande.forEach(function (d, i) {
        var q = domande[i].quota();
        ottenuti += q * d.punti;
        totali += d.punti;
        domande[i].nodo.disabled = true;
        esito(domande[i].nodo, q === 1, [q === 1 ? "Corretta." : q > 0 ? "In parte corretta." : "Sbagliata.", q < 1 ? "Soluzione: " + d.soluzione + "." : "", d.spiegazione]);
        interazione(indice, i, d, q);
      });
      // Vale il risultato migliore.
      stato.e[indice] = Math.max(stato.e[indice] || 0, Math.round((ottenuti / totali) * 1000) / 1000);
      invia.remove();
      var percento = Math.round((ottenuti / totali) * 100);
      var ok = percento >= contenuto.soglia;
      var riepilogo = el("div", { "class": "riepilogo " + (ok ? "ok" : "ko"), role: "status", tabindex: "-1" }, [
        el("strong", { testo: percento + "%" }), el("span", { testo: ok ? "Superato." : "Non superato: serve il " + contenuto.soglia + "%." }),
      ]);
      if (!ok) {
        var riprova = el("button", { type: "button", "class": "secondario", testo: "Riprova" });
        riprova.addEventListener("click", mostra);
        riepilogo.appendChild(riprova);
      }
      modulo.insertBefore(riepilogo, modulo.firstChild);
      riepilogo.focus();
      salva();
      navigazione();
    });
    return modulo;
  }
  var TIPI = { scelta_singola: "choice", scelta_multipla: "choice", vero_falso: "true-false", completamento: "fill-in", abbinamento: "matching", ordinamento: "sequencing", numerica: "numeric" };
  function interazione(pagina, i, d, q) {
    var n = Number(leggi("cmi.interactions._count", "cmi.interactions._count")) || 0;
    var base = "cmi.interactions." + n + ".";
    scrivi(base + "id", base + "id", "p" + (pagina + 1) + "_d" + (i + 1));
    scrivi(base + "type", base + "type", TIPI[d.tipo]);
    scrivi(base + "result", base + "result", q === 1 ? "correct" : api2004 ? "incorrect" : "wrong");
  }

  // --- Pagine ------------------------------------------------------------------
  var zona = document.getElementById("pagina");
  var indietro = document.getElementById("indietro");
  var avanti = document.getElementById("avanti");
  document.getElementById("titolo").textContent = contenuto.titolo;

  function navigazione() {
    var ultima = stato.p === pagine.length - 1;
    indietro.disabled = stato.p === 0;
    avanti.disabled = ultima && chiuso;
    avanti.textContent = ultima ? "Fine" : "Avanti";
    document.getElementById("contatore").textContent = stato.p + 1 + " di " + pagine.length;
    var percento = Math.round((stato.v.length / pagine.length) * 100);
    var barra = document.getElementById("avanzamento");
    barra.setAttribute("aria-valuenow", percento);
    barra.firstElementChild.style.width = percento + "%";
  }
  function mostra() {
    var p = pagine[stato.p];
    if (stato.v.indexOf(stato.p) < 0) stato.v.push(stato.p);
    zona.textContent = "";
    zona.appendChild(el("h1", { testo: p.titolo }));
    if (p.tipo === "quiz") zona.appendChild(quiz(p, stato.p));
    else p.blocchi.forEach(function (b) { zona.appendChild(b.tipo === "domanda" ? autoverifica(b) : el("div", { html: b.html })); });
    navigazione();
    salva();
    window.scrollTo(0, 0);
    zona.focus({ preventScroll: true });
  }
  indietro.addEventListener("click", function () { if (stato.p > 0) { stato.p--; mostra(); } });
  avanti.addEventListener("click", function () {
    if (stato.p < pagine.length - 1) { stato.p++; mostra(); return; }
    var mancano = esercizi.filter(function (i) { return stato.e[i] === undefined; });
    if (mancano.length) { stato.p = mancano[0]; mostra(); return; }
    salva();
    termina();
    navigazione();
    zona.textContent = "";
    zona.appendChild(el("h1", { testo: "Contenuto terminato" }));
    zona.appendChild(el("p", { testo: (esercizi.length ? "Punteggio: " + punteggio() + " su 100. " : "") + "Il risultato è stato inviato: puoi chiudere questa pagina." }));
    zona.focus({ preventScroll: true });
  });
  window.addEventListener("pagehide", termina);
  mostra();
})();
