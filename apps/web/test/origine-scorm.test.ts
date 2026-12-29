import { test } from "node:test";
import assert from "node:assert/strict";
import { leggiOrigineScorm, origineAmmessa, percorsoAmmesso } from "../lib/origine-scorm.ts";
import { anteprimaPermessa, permessoAnteprima, permessoScorm, tentativoDaPermesso } from "../lib/permessi-firmati.ts";

const TENTATIVO = "11111111-2222-4333-8444-555555555555";

test("origine separata: serve un altro nome, in https fuori da questo computer", () => {
  const leggi = (AULA_SCORM_URL?: string, AULA_URL: string | undefined = "https://aula.ente.it") => leggiOrigineScorm({ AULA_SCORM_URL, AULA_URL }).config;
  assert.deepEqual(leggi("https://contenuti-ente.it/qualcosa"), { scorm: "https://contenuti-ente.it", aula: "https://aula.ente.it" });
  assert.deepEqual(leggi("http://127.0.0.1:3000", "http://localhost:3000"), { scorm: "http://127.0.0.1:3000", aula: "http://localhost:3000" });
  // I cookie valgono per tutte le porte: un'altra porta non separa niente.
  for (const errato of [undefined, "", "https://aula.ente.it:8443", "http://contenuti-ente.it", "javascript:alert(1)", "contenuti"]) assert.equal(leggi(errato), null, String(errato));
  assert.equal(leggiOrigineScorm({ AULA_SCORM_URL: "https://contenuti-ente.it" }).config, null);
});

test("un sottodominio dello stesso ente funziona, ma lo stato consiglia un dominio diverso", () => {
  const stato = (AULA_SCORM_URL: string, AULA_URL: string) => leggiOrigineScorm({ AULA_SCORM_URL, AULA_URL }).stato;
  assert.match(stato("https://corsi.ente.it", "https://aula.ente.it"), /Condivide ente\.it/);
  assert.match(stato("https://scorm.aula.ente.it", "https://aula.ente.it"), /Condivide aula\.ente\.it/);
  assert.doesNotMatch(stato("https://contenuti-ente.it", "https://aula.ente.it"), /Condivide/);
  assert.doesNotMatch(stato("http://127.0.0.1:3000", "http://localhost:3000"), /Condivide/);
});

test("modifiche solo dalle pagine dello stesso indirizzo", () => {
  for (const sito of ["same-site", "cross-site"]) {
    assert.equal(origineAmmessa("POST", sito), false, sito);
    assert.equal(origineAmmessa("GET", sito), true, sito);
  }
  for (const sito of ["same-origin", "none", null]) assert.equal(origineAmmessa("POST", sito), true, String(sito));
});

test("ogni indirizzo serve solo le sue pagine", () => {
  const config = { scorm: "https://contenuti-ente.it", aula: "https://aula.ente.it" };
  assert.equal(percorsoAmmesso("contenuti-ente.it", "/scorm-esterno/x/lettore", config), true);
  for (const pagina of ["/", "/pannello", "/api/scorm/x/commit", "/_next/static/a.js", "/scorm-esterno"]) {
    assert.equal(percorsoAmmesso("CONTENUTI-ente.it", pagina, config), false, pagina);
    assert.equal(percorsoAmmesso("aula.ente.it", pagina, config), true, pagina);
  }
  assert.equal(percorsoAmmesso("aula.ente.it", "/scorm-esterno/x/lettore", config), false);
  assert.equal(percorsoAmmesso(null, "/scorm-esterno/x/lettore", config), false);
  // Senza origine separata quel percorso non esiste.
  assert.equal(percorsoAmmesso("aula.ente.it", "/scorm-esterno/x/lettore", null), false);
  assert.equal(percorsoAmmesso("aula.ente.it", "/pannello", null), true);
});

test("permessi firmati: valgono per una cosa sola e scadono", (t) => {
  const permesso = permessoScorm(TENTATIVO, 3);
  assert.deepEqual(tentativoDaPermesso(permesso), { tentativoId: TENTATIVO, versione: 3 });
  assert.equal(tentativoDaPermesso(permesso.replace("~3~", "~4~")), null);
  assert.equal(tentativoDaPermesso(permesso.replace("1111", "2222")), null);
  assert.equal(tentativoDaPermesso(permesso.slice(0, -2)), null);
  assert.equal(tentativoDaPermesso(""), null);
  assert.equal(tentativoDaPermesso(`${TENTATIVO}~3~${permessoAnteprima(TENTATIVO)}`), null);
  assert.equal(anteprimaPermessa(permessoAnteprima("PKG-1"), "PKG-1"), true);
  assert.equal(anteprimaPermessa(permessoAnteprima("PKG-1"), "PKG-2"), false);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 9 * 3600_000 });
  assert.equal(tentativoDaPermesso(permesso), null);
});
