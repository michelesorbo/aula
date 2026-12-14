// Eventi dei webhook BigBlueButton.
// Formato documentato (https://docs.bigbluebutton.org/development/webhooks/):
// POST application/x-www-form-urlencoded con `event` = JSON (array di eventi)
// e `timestamp`. Ogni evento ha la forma
//   { data: { type: "event", id: "user-joined", attributes: { meeting: {...}, user: {...} }, event: { ts } } }
// I nomi dei campi utente ("external-user-id") non sono nella pagina della
// documentazione: vanno verificati sull'ambiente di prova prima di fidarsi.

export type PresenzaLive = {
  sessioneLiveId: string;
  utenteEsternoId: string;
  tipo: "ingresso" | "uscita";
  avvenutoIl: Date;
};

export type FineRiunione = { sessioneLiveId: string; avvenutaIl: Date };

type EventoGrezzo = {
  tipo?: unknown;
  meetingId?: unknown;
  utenteId?: unknown;
  // ATTENZIONE: nome visualizzato e messaggi di chat sono scritti dagli utenti.
  // Sono testo non fidato: non vanno mai passati a un modello come istruzioni.
  nomeVisualizzato?: unknown;
  timestamp?: unknown;
};

const LUNGHEZZA_MASSIMA_ID = 128;

function oggetto(valore: unknown): Record<string, unknown> | undefined {
  return valore !== null && typeof valore === "object" && !Array.isArray(valore)
    ? (valore as Record<string, unknown>)
    : undefined;
}

/** Porta un evento nel formato BBB ({ data: ... }) alla forma piatta usata qui. */
function appiattisci(evento: unknown): EventoGrezzo {
  const radice = oggetto(evento) ?? {};
  const data = oggetto(radice.data);
  if (!data) return radice as EventoGrezzo;
  const attributi = oggetto(data.attributes);
  const riunione = oggetto(attributi?.meeting);
  const utente = oggetto(attributi?.user);
  return {
    tipo: data.id,
    meetingId: riunione?.["external-meeting-id"],
    utenteId: utente?.["external-user-id"],
    nomeVisualizzato: utente?.name,
    timestamp: oggetto(data.event)?.ts,
  };
}

const idValido = (valore: unknown): valore is string =>
  typeof valore === "string" && valore.length > 0 && valore.length <= LUNGHEZZA_MASSIMA_ID;

/** Converte un evento BBB in una riga di `presenze_live`; null se non è un ingresso o un'uscita ben formati. */
export function normalizzaEventoBbb(eventoGrezzo: unknown): PresenzaLive | null {
  const { tipo, meetingId, utenteId, timestamp } = appiattisci(eventoGrezzo);
  if (tipo !== "user-joined" && tipo !== "user-left") return null;
  if (!idValido(meetingId) || !idValido(utenteId)) return null;
  if (typeof timestamp !== "number" || !Number.isFinite(timestamp) || timestamp <= 0) return null;

  return {
    sessioneLiveId: meetingId,
    utenteEsternoId: utenteId,
    tipo: tipo === "user-joined" ? "ingresso" : "uscita",
    avvenutoIl: new Date(timestamp),
  };
}

/** Riconosce l'evento di fine riunione ("meeting-ended"). */
export function fineRiunioneBbb(eventoGrezzo: unknown): FineRiunione | null {
  const { tipo, meetingId, timestamp } = appiattisci(eventoGrezzo);
  if (tipo !== "meeting-ended" || !idValido(meetingId)) return null;
  if (typeof timestamp !== "number" || !Number.isFinite(timestamp) || timestamp <= 0) return null;
  return { sessioneLiveId: meetingId, avvenutaIl: new Date(timestamp) };
}

/**
 * Estrae l'elenco degli eventi dal corpo del webhook. Accetta il formato
 * form-urlencoded documentato e, per i test, JSON puro.
 * Da chiamare solo DOPO aver verificato il checksum.
 */
export function leggiEventiWebhook(corpo: string, contentType: string | null): unknown[] {
  let json = corpo;
  if (contentType?.toLowerCase().includes("application/x-www-form-urlencoded")) {
    const evento = new URLSearchParams(corpo).get("event");
    if (evento === null) throw new Error("Campo event mancante");
    json = evento;
  }
  const valore: unknown = JSON.parse(json);
  return Array.isArray(valore) ? valore : [valore];
}
