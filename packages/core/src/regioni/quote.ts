// Quote di formazione a distanza previste in un'edizione, confrontate con le
// regole della regione. Come gli altri avvisi: casi da far controllare a una
// persona, non un giudizio di conformità.
import type { Db } from "../../../db/src/client.ts";
import { regoleRegione, type Avviso } from "./index.ts";
import type { QuotaFad, RegoleRegione } from "./tipi.ts";

export type OrePreviste = {
  /** Lezioni a calendario in videoconferenza, in minuti. */
  sincrona: number;
  /** Durata indicata delle attività online pubblicate, in minuti. */
  asincrona: number;
  /** Lezioni a calendario in presenza, in minuti. */
  presenza: number;
};
export type CorsoPerQuota = { tipo: string; regolamentato: boolean; ore_totali: number; ore_teoria: number | null };

function quotePerCorso(corso: CorsoPerQuota, regole: RegoleRegione): QuotaFad[] {
  const { regolamentati, nonRegolamentati, fsePlus } = regole.quotaFad;
  return [corso.regolamentato ? regolamentati : nonRegolamentati, corso.tipo === "finanziato" ? fsePlus : null].filter((q) => q != null);
}

const ore = (minuti: number) => (minuti / 60).toLocaleString("it-IT", { maximumFractionDigits: 1 });
const percento = (minuti: number, base: number) => (minuti / (base * 60)) * 100;
const scritta = (p: number) => `${p.toLocaleString("it-IT", { maximumFractionDigits: 1 })}%`;

export function avvisiQuotaFad(previste: OrePreviste, corso: CorsoPerQuota, regole: RegoleRegione): Avviso[] {
  const avvisi: Avviso[] = [];
  const distanza = previste.sincrona + previste.asincrona;
  if (distanza === 0) return avvisi;
  for (const quota of quotePerCorso(corso, regole)) {
    const segnala = (messaggio: string) => avvisi.push({ requisito: quota.requisito, messaggio });
    if (quota.soloSincrona && previste.asincrona > 0) segnala(`previste ${ore(previste.asincrona)} ore di attività online asincrone, ma è ammessa solo la modalità sincrona`);
    const base = quota.su === "ore totali" ? corso.ore_totali : corso.ore_teoria;
    if (base === null) {
      segnala("mancano le ore di teoria nelle impostazioni del corso: la quota di formazione a distanza non si può controllare");
      continue;
    }
    if (base === 0) {
      segnala(`previste ${ore(distanza)} ore a distanza, ma il corso non ha ore di teoria`);
      continue;
    }
    const controlla = (minuti: number, massima: number | undefined, nome: string) => {
      if (massima !== undefined && percento(minuti, base) > massima) {
        segnala(`${nome}: ${ore(minuti)} ore, il ${scritta(percento(minuti, base))} delle ${base} ${quota.su}; massimo ${massima}%`);
      }
    };
    controlla(distanza, quota.massimaPercentuale, "formazione a distanza");
    if (!quota.soloSincrona) {
      controlla(previste.sincrona, quota.sincronaPercentuale, "parte sincrona");
      controlla(previste.asincrona, quota.asincronaPercentuale, "parte asincrona");
    }
  }
  return avvisi;
}

/** Ore previste nell'edizione e avvisi sulle quote. */
export async function quotaFadEdizione(edizioneId: string, db: Db): Promise<{ previste: OrePreviste; avvisi: Avviso[] } | null> {
  const [e] = await db.query<CorsoPerQuota & OrePreviste & { regione: string }>(
    `SELECT c.regione, c.tipo, c.regolamentato, c.ore_totali, c.ore_teoria, s.sincrona, s.presenza, l.asincrona
       FROM edizioni e JOIN corsi c ON c.id = e.corso_id
       CROSS JOIN LATERAL (
         SELECT coalesce(sum(minuti) FILTER (WHERE modalita = 'videoconferenza'), 0)::int AS sincrona, coalesce(sum(minuti) FILTER (WHERE modalita = 'presenza'), 0)::int AS presenza
           FROM (SELECT modalita, extract(epoch FROM fine_prevista - inizio_previsto) / 60 AS minuti FROM sessioni_live WHERE edizione_id = e.id) x) s
       CROSS JOIN LATERAL (
         SELECT coalesce(sum(y.durata_minuti), 0)::int AS asincrona FROM lezioni y JOIN moduli m ON m.id = y.modulo_id WHERE m.corso_id = c.id AND y.pubblicata) l
      WHERE e.id = $1`,
    [edizioneId],
  );
  if (!e) return null;
  const previste = { sincrona: e.sincrona, asincrona: e.asincrona, presenza: e.presenza };
  return { previste, avvisi: avvisiQuotaFad(previste, e, regoleRegione(e.regione)) };
}
