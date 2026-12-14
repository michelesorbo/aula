// Calcolo dei minuti di presenza alle lezioni sincrone.
// Le prove di frequenza hanno peso normativo: vedi REQUISITI-NORMATIVI.md
// (bozza da validare). Ogni modifica a questo file passa da una persona
// (regola "ask" in .claude/settings.json).
import type { PresenzaLive } from "../bbb/eventi.ts";

export type IntervalloPresenza = {
  sessioneLiveId: string;
  utenteEsternoId: string;
  inizio: Date;
  fine: Date;
};

export type OpzioniCalcolo = {
  // Istante di chiusura di ogni sessione (`sessioni_live.chiusa_il`).
  // Serve a chiudere un ingresso rimasto senza uscita. Se manca, l'ingresso
  // senza uscita NON viene contato: meglio un minuto in meno che uno inventato.
  chiusure?: Record<string, Date>;
};

const MS_PER_MINUTO = 60_000;

/**
 * Trasforma ingressi e uscite in intervalli di collegamento.
 *
 * Per ogni coppia (sessione, utente) tiene il conto dei collegamenti aperti:
 * l'intervallo inizia quando il conto passa da 0 a 1 e finisce quando torna
 * a 0. Così chi entra da due dispositivi insieme non viene contato due volte.
 */
export function intervalliPresenza(
  presenze: readonly PresenzaLive[],
  opzioni: OpzioniCalcolo = {},
): IntervalloPresenza[] {
  const perChiave = new Map<string, PresenzaLive[]>();
  for (const presenza of presenze) {
    if (Number.isNaN(presenza.avvenutoIl.getTime())) continue;
    const chiave = `${presenza.sessioneLiveId}\u0000${presenza.utenteEsternoId}`;
    const gruppo = perChiave.get(chiave);
    if (gruppo) gruppo.push(presenza);
    else perChiave.set(chiave, [presenza]);
  }

  const intervalli: IntervalloPresenza[] = [];
  for (const gruppo of perChiave.values()) {
    // A parità di istante l'ingresso viene prima dell'uscita: chi cambia
    // dispositivo nello stesso istante non genera un buco.
    gruppo.sort(
      (a, b) =>
        a.avvenutoIl.getTime() - b.avvenutoIl.getTime() ||
        (a.tipo === b.tipo ? 0 : a.tipo === "ingresso" ? -1 : 1),
    );
    const { sessioneLiveId, utenteEsternoId } = gruppo[0]!;
    let aperti = 0;
    let inizio: Date | null = null;

    for (const presenza of gruppo) {
      if (presenza.tipo === "ingresso") {
        if (aperti === 0) inizio = presenza.avvenutoIl;
        aperti += 1;
      } else if (aperti > 0) {
        aperti -= 1;
        if (aperti === 0 && inizio) {
          intervalli.push({ sessioneLiveId, utenteEsternoId, inizio, fine: presenza.avvenutoIl });
          inizio = null;
        }
      }
      // Un'uscita senza ingresso viene ignorata.
    }

    const chiusura = opzioni.chiusure?.[sessioneLiveId];
    if (aperti > 0 && inizio && chiusura && chiusura.getTime() > inizio.getTime()) {
      intervalli.push({ sessioneLiveId, utenteEsternoId, inizio, fine: chiusura });
    }
  }

  return intervalli
    .filter((intervallo) => intervallo.fine.getTime() > intervallo.inizio.getTime())
    .sort((a, b) => a.inizio.getTime() - b.inizio.getTime());
}

/** Durata di un intervallo in minuti interi, arrotondata per difetto. */
export function minutiTra(inizio: Date, fine: Date): number {
  return Math.max(0, Math.floor((fine.getTime() - inizio.getTime()) / MS_PER_MINUTO));
}

/**
 * Somma gli intervalli di collegamento senza doppi conteggi.
 * Il totale è in minuti interi, arrotondato per difetto.
 */
export function calcolaMinutiPresenza(
  presenze: readonly PresenzaLive[],
  opzioni: OpzioniCalcolo = {},
): number {
  const millisecondi = intervalliPresenza(presenze, opzioni).reduce(
    (totale, intervallo) => totale + (intervallo.fine.getTime() - intervallo.inizio.getTime()),
    0,
  );
  return Math.floor(millisecondi / MS_PER_MINUTO);
}
