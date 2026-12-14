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
export type Avviso = { requisito: string; messaggio: string };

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
 * `sessioni` serve per ritardi e uscite anticipate (CAM-05).
 */
export function avvisiFrequenza(
  righe: readonly RigaReportFrequenza[],
  regole: RegoleRegione,
  sessioni: readonly SessionePrevista[] = [],
): Avviso[] {
  const avvisi: Avviso[] = [];

  if (regole.oreMassimeGiornaliere !== null) {
    const perGiorno = new Map<string, number>();
    for (const r of righe) perGiorno.set(r.giorno, (perGiorno.get(r.giorno) ?? 0) + r.durataMinuti);
    for (const [giorno, minuti] of perGiorno) {
      if (minuti > regole.oreMassimeGiornaliere * 60) {
        avvisi.push({
          requisito: "CAL-03",
          messaggio: `${giorno}: ${minuti} minuti di FAD, oltre il limite di ${regole.oreMassimeGiornaliere} ore`,
        });
      }
    }
  }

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

  return avvisi;
}

function minutiDaFascia(fascia: string, indice: 0 | 1): number {
  const [ore, minuti] = fascia.split("-")[indice]!.split(":").map(Number);
  return ore! * 60 + minuti!;
}
