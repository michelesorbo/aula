// Chiamate all'API di BigBlueButton: creazione della riunione e ingresso.
//   checksum = sha<1|256>(nomeChiamata + queryString + segreto)
// https://docs.bigbluebutton.org/development/api/
// userID è il codice Aula dell'utente: i webhook lo riportano in presenze_live.
import { createHash } from "node:crypto";

export function urlBbb(base: string, chiamata: string, parametri: Record<string, string>, segreto: string, algoritmo: "sha1" | "sha256" = "sha256"): string {
  const query = new URLSearchParams(parametri).toString();
  const checksum = createHash(algoritmo).update(chiamata + query + segreto).digest("hex");
  return `${base.replace(/\/+$/, "")}/${chiamata}?${query}${query ? "&" : ""}checksum=${checksum}`;
}

export type IngressoBbb = {
  sessioneId: string;
  titolo: string;
  utente: { id: string; nome: string; moderatore: boolean };
  urlUscita: string;
};

/**
 * Crea la riunione (se esiste già, BBB risponde comunque SUCCESS) e restituisce
 * l'indirizzo personale di ingresso. L'indirizzo è firmato: non va condiviso.
 */
export async function ingressoBbb(dati: IngressoBbb, config: { url: string; segreto: string }, scarica: typeof fetch = fetch): Promise<string> {
  const base = `${config.url.replace(/\/+$/, "").replace(/\/api$/, "")}/api`;
  const creazione = urlBbb(base, "create", { meetingID: dati.sessioneId, name: dati.titolo, record: "false", logoutURL: dati.urlUscita }, config.segreto);
  const risposta = await scarica(creazione, { signal: AbortSignal.timeout(10_000) });
  const testo = await risposta.text();
  if (!risposta.ok || !/<returncode>\s*SUCCESS\s*<\/returncode>/.test(testo)) {
    throw new Error(`BigBlueButton non ha creato la riunione (HTTP ${risposta.status})`);
  }
  return urlBbb(
    base,
    "join",
    { meetingID: dati.sessioneId, fullName: dati.utente.nome, userID: dati.utente.id, role: dati.utente.moderatore ? "MODERATOR" : "VIEWER", redirect: "true" },
    config.segreto,
  );
}
