// Formati e parole dell'interfaccia. Usato anche nel browser.
const FUSO = "Europe/Rome";
const formatoData = new Intl.DateTimeFormat("it-IT", { timeZone: FUSO, dateStyle: "medium" });
const formatoDataOra = new Intl.DateTimeFormat("it-IT", { timeZone: FUSO, dateStyle: "medium", timeStyle: "short" });
const formatoOra = new Intl.DateTimeFormat("it-IT", { timeZone: FUSO, timeStyle: "short" });
const formatoGiorno = new Intl.DateTimeFormat("it-IT", { timeZone: FUSO, weekday: "long", day: "numeric", month: "long" });
const formatoGiornoBreve = new Intl.DateTimeFormat("it-IT", { timeZone: FUSO, weekday: "short", day: "numeric" });
const formatoIso = new Intl.DateTimeFormat("sv-SE", { timeZone: FUSO, dateStyle: "short", timeStyle: "short" });

export const data = (valore: string | Date) => formatoData.format(new Date(valore));
export const dataOra = (valore: string | Date) => formatoDataOra.format(new Date(valore));
export const ora = (valore: string | Date) => formatoOra.format(new Date(valore));
export const giornoEsteso = (valore: string | Date) => formatoGiorno.format(new Date(valore));
/** "ven 11": per le righe strette, dove il mese si capisce dal contesto. */
export const giornoBreve = (valore: string | Date) => formatoGiornoBreve.format(new Date(valore));
/** "AAAA-MM-GG" e "OO:MM" in ora italiana, per i campi data e ora. */
export const dataIso = (valore: string | Date) => formatoIso.format(new Date(valore)).slice(0, 10);
export const oraIso = (valore: string | Date) => formatoIso.format(new Date(valore)).slice(11, 16);

/** Istante corrispondente a una data e un'ora italiane, con l'ora legale giusta. */
export function istanteItaliano(giorno: string, orario: string): Date {
  const utc = Date.parse(`${giorno}T${orario}:00Z`);
  if (Number.isNaN(utc)) throw new RangeError("Data o ora non valida");
  for (const ore of [1, 2]) {
    const candidato = new Date(utc - ore * 3_600_000);
    if (dataIso(candidato) === giorno && oraIso(candidato) === orario) return candidato;
  }
  throw new RangeError("Ora inesistente per il cambio dell'ora legale");
}

export function minuti(totale: number): string {
  const ore = Math.floor(totale / 60);
  const resto = totale % 60;
  return ore > 0 ? `${ore} h ${String(resto).padStart(2, "0")} min` : `${resto} min`;
}

const formatoEuro = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });
export const euro = (centesimi: number) => formatoEuro.format(centesimi / 100);
export const prezzo = (centesimi: number) => (centesimi === 0 ? "Gratuito" : euro(centesimi));
/** Gruppi di quattro caratteri, come sugli estratti conto. */
export const ibanLeggibile = (iban: string) => iban.replace(/(.{4})(?=.)/g, "$1 ");

export function peso(byte: number): string {
  if (byte < 1024 * 1024) return `${Math.max(1, Math.round(byte / 1024))} KB`;
  return `${(byte / 1024 / 1024).toLocaleString("it-IT", { maximumFractionDigits: 1 })} MB`;
}

export const iniziali = (nome: string) => nome.replace(/\(.*\)/, "").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");

export const STATI_TENTATIVO: Record<string, string> = {
  non_iniziato: "Da iniziare",
  in_corso: "In corso",
  da_correggere: "In correzione",
  completato: "Completato",
  superato: "Superato",
  non_superato: "Non superato",
};
export const STATI_LEZIONE: Record<string, string> = {
  bloccata: "Bloccata",
  da_iniziare: "Da iniziare",
  in_corso: "In corso",
  in_valutazione: "In valutazione",
  completata: "Completata",
};
export const STATI_EDIZIONE: Record<string, string> = { pianificata: "Pianificata", attiva: "In corso", conclusa: "Conclusa" };
export const STATI_CORSO: Record<string, string> = { bozza: "Bozza", pubblicato: "Pubblicato", archiviato: "Archiviato" };
export const STATI_ORDINE: Record<string, string> = {
  in_attesa: "Da pagare",
  scaduto: "Scaduto",
  pagato: "Pagato",
  annullato: "Annullato",
  rimborsato: "Rimborsato",
};
/** Lavori della segreteria sugli ordini: le chiavi sono quelle di DA_FARE_ORDINI. */
export const DA_FARE_ORDINE: Record<string, string> = { recesso: "Recessi da rimborsare", fattura: "Fatture da registrare", nota_credito: "Note di credito da registrare" };
export const METODI_PAGAMENTO: Record<string, string> = { bonifico: "Bonifico bancario", online: "Pagamento online" };
export const MODALITA_CORSO: Record<string, string> = {
  presenza: "In aula",
  videoconferenza: "In videoconferenza",
  "e-learning": "Online, quando vuoi",
  mista: "Aula e online",
};
export const TIPI_LEZIONE: Record<string, string> = { contenuto: "Lezione", quiz: "Esercizio", scorm: "SCORM", compito: "Compito" };
export const NOMI_RUOLO: Record<string, string> = { allievo: "Allievo", docente: "Docente", amministratore: "Amministratore", ispettore: "Ispettore" };

/** Nota per le attività aperte insieme a un'altra: nei totali contano una volta sola. */
export const giaContati = (riga: { minutiSovrapposti?: number }): string =>
  riga.minutiSovrapposti ? ` (${riga.minutiSovrapposti} min insieme a un'altra attività, contati una volta)` : "";
