// Esportazioni in CSV. Docente: solo le sue edizioni e una per volta.
// Amministratore e ispettore: anche tutte insieme, con gli stessi limiti delle pagine.
import {
  consumatore, creaCsv, DA_FARE_ORDINI, elencoOrdini, generaReportFrequenza, getDb, NATURA_ESENTE, normaEsenzione, registraAudit, serveBollo, STATI_ORDINE_AMMESSI, type DaFareOrdine, type EstremiDocumento,
} from "@/lib/dominio";
import { dataIso, METODI_PAGAMENTO, oraIso, STATI_EDIZIONE, STATI_ORDINE } from "@/lib/formato";
import { EDIZIONI_VISIBILI, parametriVisibilita, trovaEdizione } from "@/lib/permessi";
import { riepilogoEdizioni } from "@/lib/report";
import { leggiSessione } from "@/lib/sessione";

type Tabella = [intestazioni: string[], righe: unknown[][]];
const giornoOra = (v: Date | null) => (v ? `${dataIso(v)} ${oraIso(v)}` : "");
const decimale = (v: number | null) => (v === null ? "" : v.toLocaleString("it-IT", { maximumFractionDigits: 2, useGrouping: false }));

export async function GET(request: Request, { params }: { params: Promise<{ tipo: string }> }): Promise<Response> {
  const sessione = await leggiSessione();
  if (!sessione) return Response.json({ errore: "Accesso richiesto" }, { status: 401 });
  if (sessione.ruolo === "allievo") return Response.json({ errore: "Non autorizzato" }, { status: 403 });
  const { tipo } = await params;
  // Importi e dati di fatturazione: solo la segreteria.
  if (tipo === "ordini" && sessione.ruolo !== "amministratore") return Response.json({ errore: "Non autorizzato" }, { status: 403 });
  const cerca = new URL(request.url).searchParams;
  const edizioneId = cerca.get("edizione") ?? "";
  if (edizioneId ? !(await trovaEdizione(sessione, edizioneId)) : sessione.ruolo === "docente") return Response.json({ errore: "Edizione non trovata" }, { status: 404 });

  const db = await getDb();
  const filtri = { stato: cerca.get("stato") ?? "", regione: cerca.get("regione") ?? "" };
  const dove = `${EDIZIONI_VISIBILI} AND ($4 = '' OR e.stato = $4) AND ($5 = '' OR c.regione = $5) AND ($6 = '' OR e.id = $6)`;
  const valori = [...parametriVisibilita(sessione), filtri.stato, filtri.regione, edizioneId];

  const TABELLE: Record<string, () => Promise<Tabella>> = {
    async edizioni() {
      const righe = await riepilogoEdizioni(sessione, filtri);
      return [
        ["Edizione", "Corso", "Regione", "Docente", "Stato", "Inizio", "Fine", "Iscritti", "Lezioni completate %", "Esercizi corretti", "Esercizi superati", "Attestati validi", "Questionari", "Gradimento medio"],
        righe
          .filter((r) => !edizioneId || r.id === edizioneId)
          .map((r) => [r.id, r.corso, r.regione, r.docente, STATI_EDIZIONE[r.stato], r.data_inizio, r.data_fine, r.iscritti, r.avanzamento, r.prove, r.superate, r.attestati, r.questionari, decimale(r.gradimento)]),
      ];
    },
    async frequenza() {
      const iscritti = await db.query<{ edizione_id: string; corso: string; allievo_id: string; nome: string }>(
        `SELECT e.id AS edizione_id, c.titolo AS corso, a.id AS allievo_id, a.nome FROM iscrizioni i JOIN allievi a ON a.id = i.allievo_id
           JOIN edizioni e ON e.id = i.edizione_id JOIN corsi c ON c.id = e.corso_id WHERE ${dove} ORDER BY e.id, a.nome, a.id`,
        valori,
      );
      const righe: unknown[][] = [];
      for (const i of iscritti) {
        for (const r of await generaReportFrequenza(i.edizione_id, i.allievo_id, db)) {
          righe.push([i.edizione_id, i.corso, i.allievo_id, i.nome, r.giorno, r.fasciaOraria, r.durataMinuti, r.modalita, r.attivita, r.minutiSovrapposti ?? 0]);
        }
      }
      return [["Edizione", "Corso", "Codice allievo", "Allievo", "Giorno", "Fascia oraria", "Minuti", "Modalità", "Attività", "Minuti già contati in un'altra riga"], righe];
    },
    /** Report giornalieri archiviati dal worker (CAM-02), uno per allievo e per notte. */
    async archivio() {
      const righe = await db.query<{ edizione: string; corso: string; codice: string; nome: string; generato_il: Date; minuti_totali: number; collegamenti: number }>(
        `SELECT e.id AS edizione, c.titolo AS corso, a.id AS codice, a.nome, r.generato_il, r.minuti_totali, jsonb_array_length(r.righe) AS collegamenti
           FROM report_frequenza r JOIN edizioni e ON e.id = r.edizione_id JOIN corsi c ON c.id = e.corso_id JOIN allievi a ON a.id = r.allievo_id
          WHERE ${dove} ORDER BY e.id, a.nome, a.id, r.generato_il`,
        valori,
      );
      return [
        ["Edizione", "Corso", "Codice allievo", "Allievo", "Report del", "Minuti totali", "Collegamenti"],
        righe.map((r) => [r.edizione, r.corso, r.codice, r.nome, giornoOra(r.generato_il), r.minuti_totali, r.collegamenti]),
      ];
    },
    async prove() {
      const righe = await db.query<Record<string, unknown> & { quando: Date; voto: number | null }>(
        `WITH prove AS (
           SELECT 'Esercizio' AS tipo, l.titolo, t.edizione_id, t.allievo_id, t.inviato_il AS quando, t.stato AS esito, t.punteggio::float8 AS voto, t.numero
             FROM tentativi_quiz t JOIN lezioni l ON l.quiz_id = t.quiz_id WHERE t.stato <> 'in_corso'
           UNION ALL
           SELECT 'Compito', l.titolo, k.edizione_id, k.allievo_id, k.inviata_il, k.esito, k.voto::float8, NULL FROM consegne k JOIN lezioni l ON l.id = k.lezione_id)
         SELECT e.id AS edizione, c.titolo AS corso, a.id AS codice, a.nome, p.tipo, p.titolo, p.numero, p.quando, replace(p.esito, '_', ' ') AS esito, p.voto
           FROM prove p JOIN edizioni e ON e.id = p.edizione_id JOIN corsi c ON c.id = e.corso_id JOIN allievi a ON a.id = p.allievo_id WHERE ${dove} ORDER BY e.id, a.nome, p.quando`,
        valori,
      );
      return [
        ["Edizione", "Corso", "Codice allievo", "Allievo", "Tipo", "Prova", "Tentativo", "Consegnata il", "Esito", "Voto su 100"],
        righe.map((r) => [r.edizione, r.corso, r.codice, r.nome, r.tipo, r.titolo, r.numero, giornoOra(r.quando), r.esito, decimale(r.voto)]),
      ];
    },
    async attestati() {
      const righe = await db.query<Record<string, unknown> & { emesso_il: Date; revocato_il: Date | null }>(
        `SELECT t.id, e.id AS edizione, c.titolo AS corso, c.ore_totali, c.regione, a.id AS codice, a.nome, a.codice_fiscale, t.emesso_il, t.revocato_il, t.motivo_revoca
           FROM attestati t JOIN edizioni e ON e.id = t.edizione_id JOIN corsi c ON c.id = e.corso_id JOIN allievi a ON a.id = t.allievo_id WHERE ${dove} ORDER BY t.emesso_il, t.id`,
        valori,
      );
      return [
        ["Attestato", "Edizione", "Corso", "Ore", "Regione", "Codice allievo", "Allievo", "Codice fiscale", "Emesso il", "Revocato il", "Motivo della revoca"],
        righe.map((r) => [r.id, r.edizione, r.corso, r.ore_totali, r.regione, r.codice, r.nome, r.codice_fiscale, dataIso(r.emesso_il), giornoOra(r.revocato_il), r.motivo_revoca]),
      ];
    },
    async ordini() {
      const stato = STATI_ORDINE_AMMESSI.find((s) => s === filtri.stato);
      const daFare = Object.hasOwn(DA_FARE_ORDINI, filtri.stato) ? (filtri.stato as DaFareOrdine) : undefined;
      const euro = (centesimi: number | null | undefined) => decimale(centesimi == null ? null : centesimi / 100);
      const estremi = (d: EstremiDocumento | null) => (!d ? ["", ""] : "numero" in d ? [d.numero, d.data] : [`Non serve: ${d.esclusa}`, ""]);
      const righe = await elencoOrdini({ ...(stato && { stato }), ...(daFare && { daFare }), cerca: cerca.get("cerca") ?? "", limite: 100_000 }, db);
      return [
        ["Ordine", "Creato il", "Stato", "Edizione", "Corso", "Codice allievo", "Allievo", "Email", "Cliente", "Intestatario", "Codice fiscale", "Partita IVA", "Indirizzo", "CAP", "Comune", "Provincia",
          "PEC o codice destinatario", "Importo", "Regime IVA", "Aliquota", "Imponibile", "Imposta", "Natura", "Norma", "Bollo", "Metodo", "Pagato il", "Riferimento", "Fattura", "Data fattura",
          "Recesso il", "Rimborsato", "Nota di credito", "Data nota di credito", "Chiuso il", "Motivo"],
        righe.map((o) => {
          const { intestazione: i, iva } = o.dati;
          const esente = iva?.regime === "esente";
          return [
            o.id, giornoOra(o.creato_il), STATI_ORDINE[o.stato], o.edizione_id, o.dati.corso, o.allievo_id, o.allievo, o.email,
            consumatore(i) ? "Persona" : "Azienda o ente", i.nome, i.codiceFiscale, i.partitaIva, i.indirizzo, i.cap, i.comune, i.provincia, i.recapito,
            euro(o.importo_centesimi), iva?.regime ?? "non indicato", iva?.aliquota, euro(iva?.imponibile_centesimi), euro(iva?.imposta_centesimi),
            esente ? NATURA_ESENTE : "", esente ? normaEsenzione(dataIso(o.pagato_il ?? o.creato_il)) : "", iva ? (serveBollo(iva) ? "SI" : "NO") : "",
            METODI_PAGAMENTO[o.metodo], giornoOra(o.pagato_il), o.riferimento, ...estremi(o.fattura),
            giornoOra(o.recesso_il), o.stato === "rimborsato" ? euro(o.rimborso_centesimi ?? o.importo_centesimi) : "", ...estremi(o.nota_credito), giornoOra(o.chiuso_il), o.motivo_chiusura,
          ];
        }),
      ];
    },
  };
  if (!Object.hasOwn(TABELLE, tipo)) return Response.json({ errore: "Esportazione non prevista" }, { status: 404 });

  const [intestazioni, righe] = await TABELLE[tipo]!();
  await registraAudit(db, sessione.id, "esporta_dati", { tipo, edizioneId: edizioneId || null, righe: righe.length, ...filtri });
  return new Response(creaCsv(intestazioni, righe), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${tipo}${edizioneId && `-${edizioneId}`}-${dataIso(new Date())}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
