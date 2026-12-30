// SPF, DKIM e DMARC del dominio mittente, con un DNS finto.
import { test } from "node:test";
import assert from "node:assert/strict";
import { verificaMittente } from "../src/verifica-mittente.ts";

const controlla = async (dns: Record<string, string[]>, selettori: string[] = [], mittente = "aula@corsi.ente.it") => {
  const voci = await verificaMittente(mittente, selettori, async (nome) => dns[nome] ?? []);
  return Object.fromEntries(voci.map((v) => [v.cosa, v])) as Record<"SPF" | "DKIM" | "DMARC", (typeof voci)[number]>;
};

test("dominio a posto: SPF, chiave DKIM e regola DMARC ereditata dal dominio sopra", async () => {
  const voci = await controlla(
    { "corsi.ente.it": ["altro=1", "v=spf1 include:spf.fornitore.example -all"], "s1._domainkey.corsi.ente.it": ["v=DKIM1; k=rsa; p=MIGf MA0"], "_dmarc.ente.it": ["v=DMARC1; p=none"] },
    ["s1"],
    "Aula@Corsi.Ente.it",
  );
  assert.deepEqual([voci.SPF.stato, voci.DKIM.stato, voci.DMARC.stato], ["ok", "ok", "ok"]);
  assert.match(voci.DMARC.dettagli, /_dmarc\.ente\.it/);
});

test("SPF: mancante, doppio, aperto a tutti o senza esclusione", async () => {
  const spf = async (...record: string[]) => (await controlla({ "corsi.ente.it": record })).SPF.stato;
  assert.equal(await spf(), "problema");
  assert.equal(await spf("v=spf10 -all"), "problema");
  assert.equal(await spf("v=spf1 mx -all", "v=spf1 a -all"), "problema");
  assert.equal(await spf("v=spf1 +all"), "problema");
  assert.equal(await spf("v=spf1 all"), "problema");
  assert.equal(await spf("v=spf1 mx ?all"), "attenzione");
  assert.equal(await spf("v=spf1 include:small.example"), "attenzione");
  assert.equal(await spf("v=spf1 redirect=_spf.ente.it"), "ok");
  assert.equal(await spf("v=spf1 mx ~all"), "ok");
});

test("DKIM: senza selettore non si controlla; chiave assente o revocata è un problema", async () => {
  assert.equal((await controlla({})).DKIM.stato, "attenzione");
  assert.equal((await controlla({}, ["s1"])).DKIM.stato, "problema");
  assert.match((await controlla({ "s1._domainkey.corsi.ente.it": ["v=DKIM1; p="] }, ["s1"])).DKIM.dettagli, /revocata/);
});

test("DMARC mancante avvisa; un DNS che non risponde non passa per record assente", async () => {
  assert.equal((await controlla({})).DMARC.stato, "attenzione");
  const voci = await verificaMittente("a@ente.it", ["s1"], () => Promise.reject(Object.assign(new Error(), { code: "ETIMEOUT" })));
  assert.ok(voci.every((v) => v.stato === "problema" && v.dettagli.includes("ETIMEOUT")));
});
