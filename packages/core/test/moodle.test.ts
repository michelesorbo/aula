// Nessuna chiamata di rete: fetch è sostituito per tutto il file.
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { chiamaMoodle, ErroreMoodle } from "../src/moodle/client.ts";

const originale = globalThis.fetch;
let richieste: Array<{ url: string; corpo: string }> = [];
let prossimaRisposta: Response;

beforeEach(() => {
  process.env.MOODLE_TEST_URL = "https://moodle-prova.example.test";
  process.env.MOODLE_TEST_TOKEN = "token-finto";
  richieste = [];
  globalThis.fetch = (async (url: URL, init?: RequestInit) => {
    richieste.push({ url: String(url), corpo: String(init?.body) });
    return prossimaRisposta;
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = originale;
});

test("solo le funzioni in elenco; il token va nel corpo, non nell'URL", async () => {
  await assert.rejects(chiamaMoodle("core_user_delete_users"), /non ammessa/);
  prossimaRisposta = Response.json([{ id: 1, fullname: "Corso di prova" }]);
  assert.deepEqual(await chiamaMoodle("core_course_get_courses"), [{ id: 1, fullname: "Corso di prova" }]);
  assert.equal(richieste.length, 1);
  assert.equal(richieste[0]!.url, "https://moodle-prova.example.test/webservice/rest/server.php");
  assert.ok(!richieste[0]!.url.includes("token-finto"));
  assert.match(richieste[0]!.corpo, /wstoken=token-finto/);
});

test("un errore restituito con HTTP 200 diventa un'eccezione", async () => {
  prossimaRisposta = Response.json({ exception: "moodle_exception", errorcode: "invalidtoken", message: "Invalid token" });
  await assert.rejects(chiamaMoodle("core_course_get_courses"), (e: unknown) => e instanceof ErroreMoodle && e.codice === "invalidtoken");
});

test("niente token in chiaro verso host remoti", async () => {
  process.env.MOODLE_TEST_URL = "http://moodle-prova.example.test";
  await assert.rejects(chiamaMoodle("core_course_get_courses"), /https/);
  assert.equal(richieste.length, 0);
});
