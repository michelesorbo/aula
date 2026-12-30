// Accesso ai contenuti SCORM sull'origine separata. Qui la sessione non c'è: vale
// il permesso firmato nell'indirizzo, per quel tentativo e basta.
import { getDb, type ScoScorm, type VersioneScorm } from "@/lib/dominio";
import { leggiOrigineScorm, percorsoAmmesso, PERCORSO_ESTERNO, type OrigineScorm } from "@/lib/origine-scorm";
import { tentativoDaPermesso } from "@/lib/permessi-firmati";

export type TentativoEsterno = {
  id: string;
  allievo: { id: string; nome: string };
  cmi: Record<string, unknown>;
  versione: VersioneScorm;
  cartella: string;
  sco: ScoScorm[];
  config: OrigineScorm;
};

/** Tentativo a cui si riferisce la richiesta; null se l'indirizzo, il permesso o l'account non vanno bene. */
export async function tentativoEsterno(request: Request, gettone: string): Promise<TentativoEsterno | null> {
  const { config } = leggiOrigineScorm();
  // proxy.ts lo ha già controllato: qui si ripete perché è ciò che tiene il codice dei pacchetti fuori da Aula.
  if (!config || !percorsoAmmesso(request.headers.get("host"), PERCORSO_ESTERNO, config)) return null;
  const permesso = tentativoDaPermesso(gettone);
  if (!permesso) return null;
  const [t] = await (await getDb()).query<{ id: string; allievo_id: string; nome: string; cmi: Record<string, unknown>; versione: VersioneScorm; cartella: string; sco: ScoScorm[] }>(
    `SELECT t.id, t.allievo_id, u.nome, t.cmi, p.versione, p.cartella, p.sco
       FROM tentativi_scorm t JOIN pacchetti_scorm p ON p.id = t.pacchetto_id JOIN utenti u ON u.id = t.allievo_id
       JOIN iscrizioni i ON i.edizione_id = t.edizione_id AND i.allievo_id = t.allievo_id AND i.chiusa_il IS NULL JOIN edizioni e ON e.id = t.edizione_id
      WHERE t.id = $1 AND u.stato = 'attivo' AND u.versione_sessione = $2 AND e.stato = 'attiva'
        AND (u.valido_fino IS NULL OR u.valido_fino >= (now() AT TIME ZONE 'UTC')::date)`,
    [permesso.tentativoId, permesso.versione],
  );
  return t ? { id: t.id, allievo: { id: t.allievo_id, nome: t.nome }, cmi: t.cmi, versione: t.versione, cartella: t.cartella, sco: t.sco, config } : null;
}
