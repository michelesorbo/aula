// Lettore SCORM sull'origine separata dei contenuti (apps/web/app/scorm-esterno).
// Espone l'API al contenuto e salva i progressi con il permesso che sta
// nell'indirizzo. Ad Aula dice solo che la pagina si è aperta e che il contenuto è partito.
(function () {
  "use strict";
  var dati = JSON.parse(document.getElementById("dati").textContent);
  var base = location.pathname.replace(/\/lettore$/, "");
  var impostazioni = { lmsCommitUrl: base + "/commit", autocommit: true, autocommitSeconds: 30, dataCommitFormat: "json", logLevel: 4 };

  window.parent.postMessage({ tipo: "aula:pronto" }, dati.aula);

  function registraAvvio() {
    fetch(base + "/avvio", { method: "POST" })
      .catch(function () {})
      .then(function () {
        window.parent.postMessage({ tipo: "aula:avviato" }, dati.aula);
      });
  }

  var api;
  if (dati.versione === "1.2") {
    api = new window.Scorm12API(impostazioni);
    api.on("LMSInitialize", registraAvvio);
    window.API = api;
  } else {
    api = new window.Scorm2004API(impostazioni);
    api.on("Initialize", registraAvvio);
    window.API_1484_11 = api;
  }
  api.loadFromJSON(dati.cmi);

  var cornice = document.createElement("iframe");
  cornice.title = "Contenuto del corso";
  cornice.src = base + "/file/" + dati.avvio;
  document.body.appendChild(cornice);
})();
