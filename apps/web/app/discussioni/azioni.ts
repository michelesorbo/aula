"use server";

import { redirect } from "next/navigation";
import { entroIlLimite, ErroreUtente, getDb, iscrittiEdizione, notifica, type Db } from "@/lib/dominio";
import { richiediDiscussione } from "@/lib/letture";
import { campo, obbligatorio, scelta, tenta, type Esito } from "@/lib/modulo";
import { trovaEdizione } from "@/lib/permessi";
import { richiediRuolo, type Sessione } from "@/lib/sessione";

/** Ogni messaggio avvisa altre persone: un allievo non deve poter sommergere la classe. */
async function limita(s: Sessione, azione: "(discussione)" | "(messaggio)", massimo: number, db: Db): Promise<void> {
  if (s.ruolo !== "allievo") return;
  if (!(await entroIlLimite(azione, s.id, { massimo, minuti: 60 }, db))) throw new ErroreUtente("Hai scritto molte volte in poco tempo: riprova tra un'ora.");
}

export async function apriDiscussione(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("allievo", "docente", "amministratore");
    const edizione = await trovaEdizione(sessione, campo(dati, "edizioneId", 60));
    if (!edizione) throw new ErroreUtente("Scegli un corso.");
    const tipo = scelta(dati, "tipo", ["forum", "assistenza"]);
    const titolo = obbligatorio(dati, "titolo", "Argomento", 200);
    const testo = obbligatorio(dati, "testo", "Messaggio");
    const db = await getDb();
    await limita(sessione, "(discussione)", 10, db);
    const id = await db.transazione(async (tx) => {
      const [d] = await tx.query<{ id: string }>(
        "INSERT INTO discussioni (edizione_id, tipo, titolo, autore_id) VALUES ($1, $2, $3, $4) RETURNING id",
        [edizione.id, tipo, titolo, sessione.id],
      );
      await tx.query("INSERT INTO messaggi (discussione_id, autore_id, testo) VALUES ($1, $2, $3)", [d!.id, sessione.id, testo]);
      const destinatari = tipo === "forum" ? [...(await iscrittiEdizione(tx, edizione.id)), edizione.docente_id] : [edizione.docente_id];
      await notifica(tx, destinatari.filter((u) => u !== sessione.id), {
        titolo: tipo === "forum" ? "Nuova discussione" : "Richiesta di assistenza",
        testo: `${sessione.nome}: ${titolo}`,
        link: `/discussioni/${d!.id}`,
      });
      return d!.id;
    });
    redirect(`/discussioni/${id}`);
  });
}

export async function rispondi(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("allievo", "docente", "amministratore");
    const d = await richiediDiscussione(sessione, campo(dati, "discussioneId", 40));
    if (d.chiusa) throw new ErroreUtente("La discussione è chiusa.");
    const testo = obbligatorio(dati, "testo", "Messaggio");
    const db = await getDb();
    await limita(sessione, "(messaggio)", 40, db);
    await db.transazione(async (tx) => {
      await tx.query("INSERT INTO messaggi (discussione_id, autore_id, testo) VALUES ($1, $2, $3)", [d.id, sessione.id, testo]);
      await tx.query("UPDATE discussioni SET aggiornata_il = now() WHERE id = $1", [d.id]);
      const partecipanti = await tx.query<{ autore_id: string }>("SELECT DISTINCT autore_id FROM messaggi WHERE discussione_id = $1", [d.id]);
      const [edizione] = await tx.query<{ docente_id: string }>("SELECT docente_id FROM edizioni WHERE id = $1", [d.edizione_id]);
      const destinatari = [...partecipanti.map((p) => p.autore_id), edizione!.docente_id].filter((u) => u !== sessione.id);
      await notifica(tx, destinatari, { titolo: "Nuova risposta", testo: `${sessione.nome} in "${d.titolo}"`, link: `/discussioni/${d.id}` });
    });
    return { ok: "Inviato." };
  });
}

export async function cambiaChiusura(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("allievo", "docente", "amministratore");
    const d = await richiediDiscussione(sessione, campo(dati, "discussioneId", 40));
    if (sessione.ruolo === "allievo" && d.autore_id !== sessione.id) throw new ErroreUtente("Può chiuderla solo chi l'ha aperta o il docente.");
    const db = await getDb();
    await db.query("UPDATE discussioni SET chiusa = NOT chiusa WHERE id = $1", [d.id]);
    return { ok: d.chiusa ? "Discussione riaperta." : "Discussione chiusa." };
  });
}
