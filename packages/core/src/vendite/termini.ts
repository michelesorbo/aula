// Scadenze delle vendite. Bozza da validare: norme e dubbi in docs/VENDITE.md.
// - recesso: 14 giorni dalla conclusione del contratto (Codice del consumo, art. 52);
// - rimborso: 14 giorni da quando si riceve il recesso (art. 56);
// - fattura: 12 giorni dal pagamento (Testo unico IVA, art. 72, comma 4).
export const GIORNI_RECESSO = 14;
export const GIORNI_RIMBORSO = 14;
export const GIORNI_FATTURA = 12;

const formatoGiorno = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome", dateStyle: "short" });
/** Giorno italiano di un istante, "AAAA-MM-GG". */
export const giornoItaliano = (istante: Date): string => formatoGiorno.format(istante);

export function aggiungiGiorni(giorno: string, giorni: number): string {
  const d = new Date(`${giorno}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + giorni);
  return d.toISOString().slice(0, 10);
}

const FESTIVI = ["01-01", "01-06", "04-25", "05-01", "06-02", "08-15", "10-04", "11-01", "12-08", "12-25", "12-26"];

/** Domenica di Pasqua, calendario gregoriano (Meeus). */
function pasqua(anno: number): string {
  const a = anno % 19;
  const b = Math.floor(anno / 100);
  const c = anno % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${anno}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`;
}

function lavorativo(giorno: string): boolean {
  const settimana = new Date(`${giorno}T12:00:00Z`).getUTCDay();
  return settimana !== 0 && settimana !== 6 && !FESTIVI.includes(giorno.slice(5)) && giorno !== aggiungiGiorni(pasqua(Number(giorno.slice(0, 4))), 1);
}

/**
 * Ultimo giorno per recedere, compreso. Il giorno dell'ordine non si conta e un
 * termine che cade di sabato, domenica o festa passa al primo giorno lavorativo:
 * nel dubbio la regola più favorevole a chi compra.
 */
export function termineRecesso(ordinatoIl: Date): string {
  let giorno = aggiungiGiorni(giornoItaliano(ordinatoIl), GIORNI_RECESSO);
  while (!lavorativo(giorno)) giorno = aggiungiGiorni(giorno, 1);
  return giorno;
}

export const termineRimborso = (recessoIl: Date): string => aggiungiGiorni(giornoItaliano(recessoIl), GIORNI_RIMBORSO);
export const termineFattura = (pagatoIl: Date): string => aggiungiGiorni(giornoItaliano(pagatoIl), GIORNI_FATTURA);

/** Il corso comincia mentre si può ancora recedere: serve la richiesta espressa di chi compra (art. 51, comma 8). */
export const iniziaPrimaDelTermine = (offerta: { stato: string; data_inizio: string }, adesso: Date): boolean =>
  offerta.stato === "attiva" || offerta.data_inizio <= termineRecesso(adesso);
