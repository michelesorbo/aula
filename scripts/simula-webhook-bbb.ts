// Simula un webhook di BigBlueButton verso l'app in locale, firmato come lo
// firmerebbe BBB (sha256 di URL + corpo + segreto). Serve in aula per vedere
// una presenza arrivare nel registro senza un server BBB.
//
//   BBB_SECRET=segreto-demo npm run dev                     (terminale 1)
//   BBB_SECRET=segreto-demo node scripts/simula-webhook-bbb.ts SES-DEMO-003-02 ALL-0004 ingresso
//
// Invia solo a localhost: non è uno strumento per server reali.
import { createHash } from "node:crypto";

const [sessione = "SES-DEMO-003-02", utente = "ALL-0004", tipo = "ingresso", base = "http://localhost:3000"] = process.argv.slice(2);
const segreto = process.env.BBB_SECRET;
if (!segreto) throw new Error("Impostare BBB_SECRET, lo stesso valore dato all'app web");
const destinazione = new URL("/api/bbb/webhook", base);
if (!["localhost", "127.0.0.1", "[::1]"].includes(destinazione.hostname)) throw new Error("Solo verso localhost");
if (tipo !== "ingresso" && tipo !== "uscita") throw new Error("Tipo: ingresso o uscita");

const evento = {
  data: {
    type: "event",
    id: tipo === "ingresso" ? "user-joined" : "user-left",
    attributes: {
      meeting: { "internal-meeting-id": `demo-${sessione}`, "external-meeting-id": sessione },
      user: { "external-user-id": utente, name: "Utente demo" },
    },
    event: { ts: Date.now() },
  },
};
const corpo = new URLSearchParams({ event: JSON.stringify([evento]), timestamp: String(Date.now()) }).toString();
const checksum = createHash("sha256").update(destinazione.toString() + corpo + segreto).digest("hex");
destinazione.searchParams.set("checksum", checksum);

const risposta = await fetch(destinazione, {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: corpo,
});
console.log(risposta.status, await risposta.text());
