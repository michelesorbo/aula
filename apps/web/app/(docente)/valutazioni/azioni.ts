"use server";

import { correggiTentativo, ErroreUtente, getDb, leggiTentativo, notifica, valutaConsegna } from "@/lib/dominio";
import { campo, numero, scelta, tenta, uuid, type Esito } from "@/lib/modulo";
import { richiediGestioneEdizione } from "@/lib/permessi";

export async function correggi(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const db = await getDb();
    const tentativo = await leggiTentativo(uuid(campo(dati, "tentativoId", 40)), db);
    if (!tentativo) throw new ErroreUtente("Esercizio non trovato.");
    const { sessione } = await richiediGestioneEdizione(tentativo.edizione_id);
    const voti = Object.fromEntries(
      tentativo.domande
        .filter((d) => d.tipo === "aperta")
        .map((d) => [d.id, { percentuale: numero(dati, `voto-${d.id}`, "Voto", 0, 100), commento: campo(dati, `commento-${d.id}`, 2000) }]),
    );
    const { allievoId } = await correggiTentativo(tentativo.id, voti, sessione.id, db);
    await notifica(db, [allievoId], { titolo: "Il tuo esercizio è stato corretto", link: `/tentativi/${tentativo.id}` });
    return { ok: "Correzione salvata: l'allievo riceve una notifica." };
  });
}

export async function valuta(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const db = await getDb();
    const id = uuid(campo(dati, "consegnaId", 40));
    const [consegna] = await db.query<{ edizione_id: string }>("SELECT edizione_id FROM consegne WHERE id = $1", [id]);
    if (!consegna) throw new ErroreUtente("Compito non trovato.");
    const { sessione } = await richiediGestioneEdizione(consegna.edizione_id);
    const esito = scelta(dati, "esito", ["approvata", "da_rifare"]);
    const commento = campo(dati, "commento");
    if (esito === "da_rifare" && !commento) throw new ErroreUtente("Scrivi nel commento cosa deve correggere.");
    const voto = campo(dati, "voto", 5) === "" ? null : numero(dati, "voto", "Voto", 0, 100);
    const { allievoId, lezioneId } = await valutaConsegna(id, { esito, voto, commento }, sessione.id, db);
    await notifica(db, [allievoId], { titolo: esito === "approvata" ? "Il tuo compito è approvato" : "Il tuo compito è da rifare", link: `/lezioni/${lezioneId}` });
    return { ok: "Valutazione salvata: l'allievo riceve una notifica." };
  });
}
