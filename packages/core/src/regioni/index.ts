// Regole regionali e controlli sui report di frequenza.
// Gli avvisi indicano casi da far controllare a una persona: non sono un
// giudizio di conformità (REQUISITI-NORMATIVI.md è una bozza non validata).
import type { RigaReportFrequenza } from "../frequenza/report.ts";
import { regoleCalabria } from "./calabria.ts";
import { regoleCampania } from "./campania.ts";
import { regolePiemonte } from "./piemonte.ts";
import type { Regione, RegoleRegione } from "./tipi.ts";

export type { Regione, RegoleRegione } from "./tipi.ts";

const REGOLE: Record<Regione, RegoleRegione> = {
  Calabria: regoleCalabria,
  Campania: regoleCampania,
  Piemonte: regolePiemonte,
};

/** Restituisce soglie e formati richiesti dalla regione. */
export function regoleRegione(regione: string): RegoleRegione {
  const regole = REGOLE[regione as Regione];
  if (!regole) throw new Error(`Regione non gestita: ${regione}`);
  return regole;
}

export type SessionePrevista = { titolo: string; inizioPrevisto: Date; finePrevista: Date };
/** Attività asincrona calendarizzata nell'edizione (CAM-06). `calendarizzatoIl` è AAAA-MM-GG. */
export type AttivitaCalendarizzata = { titolo: string; calendarizzatoIl: string };
export type OpzioniAvvisi = {
  /** Attività asincrone calendarizzate nell'edizione, per la scadenza della fruizione (CAM-06). */
  attivitaAsincrone?: readonly AttivitaCalendarizzata[];
  /**
   * Data di oggi, AAAA-MM-GG. Serve a segnalare le attività mai fruite con la
   * scadenza già passata (CAM-06): senza, quel controllo non si fa.
   */
  oggi?: string;
};
export type Avviso = { requisito: string; messaggio: string };

const MINUTI_AL_GIORNO = 24 * 60;

/** Ultimo giorno utile, AAAA-MM-GG, per un'attività calendarizzata; null se la regione non fissa un termine (CAM-06). */
export const scadenzaFruizione = (calendarizzatoIl: string, regole: RegoleRegione): string | null =>
  regole.giorniFruizioneAsincrona === null ? null : aggiungiGiorni(calendarizzatoIl, regole.giorniFruizioneAsincrona);

/** Ultimo giorno, AAAA-MM-GG, di conservazione minima dei report dopo la fine del corso (CAM-02); null se la regola non c'è. */
export function conservazioneMinima(dataFine: string, regole: RegoleRegione): string | null {
  if (regole.conservazioneReportMesi === null) return null;
  const [anno, mese, giorno] = dataFine.split("-").map(Number) as [number, number, number];
  const primo = new Date(Date.UTC(anno, mese - 1 + regole.conservazioneReportMesi, 1));
  // Dal 30 novembre, tre mesi portano all'ultimo giorno di febbraio.
  const ultimo = new Date(Date.UTC(primo.getUTCFullYear(), primo.getUTCMonth() + 1, 0)).getUTCDate();
  primo.setUTCDate(Math.min(giorno, ultimo));
  return primo.toISOString().slice(0, 10);
}

const formatoOra = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const minutiDelGiorno = (data: Date) => {
  const [ore, minuti] = formatoOra.format(data).split(":").map(Number);
  return ore! * 60 + minuti!;
};

/**
 * Controlla le righe di un report rispetto alle regole della regione.
 * `sessioni` serve per ritardi e uscite anticipate (CAM-05); `opzioni` per la
 * scadenza della fruizione asincrona (CAM-06).
 */
export function avvisiFrequenza(
  righe: readonly RigaReportFrequenza[],
  regole: RegoleRegione,
  sessioni: readonly SessionePrevista[] = [],
  opzioni: OpzioniAvvisi = {},
): Avviso[] {
  const avvisi: Avviso[] = [];

  if (regole.oreMassimeGiornaliere !== null) {
    const perGiorno = new Map<string, number>();
    for (const r of righe) perGiorno.set(r.giorno, (perGiorno.get(r.giorno) ?? 0) + r.durataMinuti - (r.minutiSovrapposti ?? 0));
    for (const [giorno, minuti] of perGiorno) {
      if (minuti > regole.oreMassimeGiornaliere * 60) {
        avvisi.push({
          requisito: "CAL-03",
          messaggio: `${giorno}: ${minuti} minuti di FAD, oltre il limite di ${regole.oreMassimeGiornaliere} ore`,
        });
      }
    }
  }

  if (regole.pausa !== null) avvisi.push(...avvisiPausa(righe, regole.pausa));

  if (regole.ritardoMassimoMinuti !== null || regole.uscitaAnticipataMassimaMinuti !== null) {
    for (const sessione of sessioni) {
      const delGiorno = righe.filter((r) => r.modalita === "sincrona" && r.attivita === sessione.titolo);
      if (delGiorno.length === 0) {
        avvisi.push({ requisito: "CAM-05", messaggio: `${sessione.titolo}: assente` });
        continue;
      }
      const ingresso = Math.min(...delGiorno.map((r) => minutiDaFascia(r.fasciaOraria, 0)));
      const uscita = Math.max(...delGiorno.map((r) => minutiDaFascia(r.fasciaOraria, 1)));
      const ritardo = ingresso - minutiDelGiorno(sessione.inizioPrevisto);
      const anticipo = minutiDelGiorno(sessione.finePrevista) - uscita;
      if (regole.ritardoMassimoMinuti !== null && ritardo > regole.ritardoMassimoMinuti) {
        avvisi.push({ requisito: "CAM-05", messaggio: `${sessione.titolo}: ingresso con ${ritardo} minuti di ritardo` });
      }
      if (regole.uscitaAnticipataMassimaMinuti !== null && anticipo > regole.uscitaAnticipataMassimaMinuti) {
        avvisi.push({ requisito: "CAM-05", messaggio: `${sessione.titolo}: uscita ${anticipo} minuti prima della fine` });
      }
    }
  }

  if (regole.giorniFruizioneAsincrona !== null) {
    avvisi.push(...avvisiFruizioneAsincrona(righe, regole.giorniFruizioneAsincrona, opzioni));
  }

  return avvisi;
}

/**
 * CAL-03: `pausa.minuti` di pausa ogni `pausa.ogniMinuti` di collegamento.
 * Collegamenti (sincroni o asincroni) separati da meno di `pausa.minuti`
 * formano un tratto continuo: le interruzioni più brevi non valgono come pausa
 * e non si contano come collegamento. Un tratto con più di `ogniMinuti` minuti
 * di collegamento vuol dire che la pausa richiesta non c'è stata.
 */
function avvisiPausa(righe: readonly RigaReportFrequenza[], pausa: { minuti: number; ogniMinuti: number }): Avviso[] {
  const collegamenti = righe
    .map((r) => {
      const [da, a] = r.fasciaOraria.split("-") as [string, string];
      const inizio = minutiDaEpoca(r.giorno) + minutiDaFascia(r.fasciaOraria, 0);
      let fine = minutiDaEpoca(r.giorno) + minutiDaFascia(r.fasciaOraria, 1);
      if (fine < inizio) fine += MINUTI_AL_GIORNO; // collegamento a cavallo della mezzanotte
      return { giorno: r.giorno, da, a, inizio, fine };
    })
    .sort((x, y) => x.inizio - y.inizio);

  const avvisi: Avviso[] = [];
  type Tratto = { giorno: string; da: string; a: string; fine: number; collegati: number };
  let tratto: Tratto | null = null;
  const chiudiTratto = (t: Tratto | null) => {
    if (t && t.collegati > pausa.ogniMinuti) {
      avvisi.push({
        requisito: "CAL-03",
        messaggio:
          `${t.giorno}: ${t.collegati} minuti di collegamento tra le ${t.da} e le ${t.a} ` +
          `senza una pausa di almeno ${pausa.minuti} minuti (richiesta ogni ${pausa.ogniMinuti})`,
      });
    }
  };
  for (const c of collegamenti) {
    if (tratto && c.inizio - tratto.fine < pausa.minuti) {
      // Conta solo i minuti nuovi: due collegamenti sovrapposti non valgono doppio.
      tratto.collegati += Math.max(0, c.fine - Math.max(c.inizio, tratto.fine));
      if (c.fine > tratto.fine) {
        tratto.fine = c.fine;
        tratto.a = c.a;
      }
    } else {
      chiudiTratto(tratto);
      tratto = { giorno: c.giorno, da: c.da, a: c.a, fine: c.fine, collegati: c.fine - c.inizio };
    }
  }
  chiudiTratto(tratto);
  return avvisi;
}

/**
 * CAM-06: la fruizione asincrona va completata entro le 24:00 del giorno
 * `giorni` dalla calendarizzazione, senza contare il giorno di partenza
 * (calendarizzata il 23/11, scadenza alle 24:00 del 30/11). Le righe asincrone
 * si abbinano all'attività per titolo, come le sessioni per CAM-05.
 */
function avvisiFruizioneAsincrona(
  righe: readonly RigaReportFrequenza[],
  giorni: number,
  opzioni: OpzioniAvvisi,
): Avviso[] {
  const avvisi: Avviso[] = [];
  for (const attivita of opzioni.attivitaAsincrone ?? []) {
    const scadenza = aggiungiGiorni(attivita.calendarizzatoIl, giorni);
    const termine = `le 24:00 del ${scadenza} (${giorni} giorni dalla calendarizzazione del ${attivita.calendarizzatoIl})`;
    const fruizioni = righe.filter((r) => r.modalita === "asincrona" && r.attivita === attivita.titolo);
    const fuoriTermine = fruizioni.filter((r) => giornoDiFine(r) > scadenza);
    if (fuoriTermine.length > 0) {
      avvisi.push({
        requisito: "CAM-06",
        messaggio: `${attivita.titolo}: fruita dopo ${termine}: ${fuoriTermine.map((r) => `${r.giorno} ${r.fasciaOraria}`).join(", ")}`,
      });
    } else if (fruizioni.length === 0 && opzioni.oggi !== undefined && opzioni.oggi > scadenza) {
      avvisi.push({ requisito: "CAM-06", messaggio: `${attivita.titolo}: non fruita entro ${termine}` });
    }
  }
  return avvisi;
}

function minutiDaFascia(fascia: string, indice: 0 | 1): number {
  const [ore, minuti] = fascia.split("-")[indice]!.split(":").map(Number);
  return ore! * 60 + minuti!;
}

/** Minuti dall'epoca alla mezzanotte di un giorno AAAA-MM-GG, contati come se ogni giorno avesse 24 ore. */
function minutiDaEpoca(giorno: string): number {
  return Date.parse(`${giorno}T00:00:00Z`) / 60_000;
}

function aggiungiGiorni(giorno: string, giorni: number): string {
  return new Date(Date.parse(`${giorno}T00:00:00Z`) + giorni * 86_400_000).toISOString().slice(0, 10);
}

/** Giorno in cui finisce il collegamento: il successivo se passa la mezzanotte (fine 00:00 esclusa). */
function giornoDiFine(riga: RigaReportFrequenza): string {
  const fine = minutiDaFascia(riga.fasciaOraria, 1);
  return fine > 0 && fine < minutiDaFascia(riga.fasciaOraria, 0) ? aggiungiGiorni(riga.giorno, 1) : riga.giorno;
}
