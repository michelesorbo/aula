// Dati con cui il lettore avvia uno SCO: quelli dell'ultimo commit più chi è
// l'allievo e se sta riprendendo.
import type { Cmi } from "./commit.ts";

export type VersioneScorm = "1.2" | "2004";

const oggetto = (v: unknown): Record<string, unknown> => (v !== null && typeof v === "object" && !Array.isArray(v) ? { ...(v as Record<string, unknown>) } : {});

export function cmiPerAvvio(versione: VersioneScorm, salvato: Cmi, allievo: { id: string; nome: string }): Cmi {
  const cmi = oggetto(salvato);
  const ripresa = typeof cmi.suspend_data === "string" && cmi.suspend_data !== "" ? "resume" : "ab-initio";
  // session_time vale per la singola sessione: non si ricarica.
  if (versione === "1.2") {
    const { session_time: _vecchio, ...core } = oggetto(cmi.core);
    return { ...cmi, core: { ...core, student_id: allievo.id, student_name: allievo.nome, entry: ripresa } };
  }
  const { session_time: _vecchio, ...resto } = cmi;
  return { ...resto, learner_id: allievo.id, learner_name: allievo.nome, entry: ripresa };
}
