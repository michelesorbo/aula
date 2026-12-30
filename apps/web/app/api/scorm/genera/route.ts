// Crea un pacchetto SCORM dalle lezioni scelte. `destinazione`:
//   "scarica" restituisce lo zip, da usare in qualunque LMS;
//   "corso"   lo importa in Aula come contenuto del corso.
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import * as z from "zod/v4";
import { cartellaFile, ErroreUtente, generaPacchettoScorm, getDb, importaPacchettoScorm, leggiLezione, leggiQuiz, registraAudit, type PaginaScorm } from "@/lib/dominio";
import { rispondi } from "@/lib/archivio";
import { fileUsati } from "@/lib/didattica";
import { peso } from "@/lib/formato";
import { puoModificareCorso, trovaFile } from "@/lib/permessi";
import { leggiSessione } from "@/lib/sessione";

const MASSIMO_FILE = 200 * 1024 * 1024;

const Richiesta = z.object({
  corsoId: z.string().max(60),
  titolo: z.string().trim().min(1).max(200),
  versione: z.enum(["1.2", "2004"]),
  soglia: z.number().int().min(0).max(100),
  lezioni: z.array(z.uuid()).min(1).max(100),
  destinazione: z.enum(["scarica", "corso"]),
});

export async function POST(request: Request): Promise<Response> {
  return rispondi(async () => {
    const sessione = await leggiSessione();
    if (!sessione) return Response.json({ errore: "Sessione scaduta: accedi di nuovo." }, { status: 401 });
    const letta = Richiesta.safeParse(await request.json().catch(() => null));
    if (!letta.success) throw new ErroreUtente("Scrivi un titolo e scegli almeno una lezione.");
    const r = letta.data;
    if (!(await puoModificareCorso(sessione, r.corsoId))) return Response.json({ errore: "Non puoi modificare questo corso." }, { status: 403 });

    const db = await getDb();
    const pagine: PaginaScorm[] = [];
    for (const id of r.lezioni) {
      const lezione = await leggiLezione(id, db);
      if (!lezione || lezione.corso_id !== r.corsoId) throw new ErroreUtente("Una delle lezioni scelte non esiste più: ricarica la pagina.");
      if (lezione.tipo === "contenuto") pagine.push({ tipo: "contenuto", titolo: lezione.titolo, blocchi: lezione.blocchi });
      if (lezione.tipo === "quiz") {
        const quiz = (await leggiQuiz(lezione.quiz_id!, db))!;
        pagine.push({ tipo: "quiz", titolo: lezione.titolo, istruzioni: quiz.istruzioni, domande: quiz.domande });
      }
    }
    const usati = [...new Set(pagine.flatMap((p) => (p.tipo === "contenuto" ? fileUsati(p.blocchi) : [])))];
    const trovati = (await Promise.all(usati.map((id) => trovaFile(sessione, id)))).filter((f) => f !== null);
    // Il pacchetto si costruisce in memoria: senza un tetto, un corso con molti video la esaurirebbe.
    if (trovati.reduce((s, f) => s + f.dimensione, 0) > MASSIMO_FILE) {
      throw new ErroreUtente(`Le lezioni scelte usano più di ${peso(MASSIMO_FILE)} di file: scegline meno, o metti i video su YouTube o Vimeo.`);
    }
    const file = [];
    for (const f of trovati) {
      file.push({ id: f.id, nome: f.nome, contenuto: await readFile(path.join(cartellaFile(), path.basename(f.percorso))) });
    }

    const pacchettoId = `PKG-${randomBytes(4).toString("hex").toUpperCase()}`;
    let generato: Awaited<ReturnType<typeof generaPacchettoScorm>>;
    try {
      generato = await generaPacchettoScorm({ identificativo: pacchettoId, titolo: r.titolo, versione: r.versione, soglia: r.soglia, pagine, file });
    } catch (errore) {
      throw new ErroreUtente(errore instanceof Error ? errore.message : "Pacchetto non creato.");
    }
    await registraAudit(db, sessione.id, "genera_pacchetto_scorm", { corsoId: r.corsoId, versione: r.versione, lezioni: r.lezioni.length, destinazione: r.destinazione });

    if (r.destinazione === "scarica") {
      const nome = r.titolo.normalize("NFD").replace(/[^\w -]/g, "").trim().replace(/\s+/g, "-").toLowerCase() || "pacchetto";
      return new Response(new Uint8Array(generato.zip), {
        headers: {
          "Content-Type": "application/zip",
          "Cache-Control": "no-store",
          "Content-Disposition": `attachment; filename="${nome}-scorm-${r.versione}.zip"`,
          "X-Domande-Escluse": String(generato.domandeEscluse),
        },
      });
    }
    const cartella = path.join(cartellaFile(), "in-arrivo");
    await mkdir(cartella, { recursive: true });
    const percorsoZip = path.join(cartella, `${pacchettoId}.zip`);
    await writeFile(percorsoZip, generato.zip);
    try {
      await importaPacchettoScorm({ pacchettoId, corsoId: r.corsoId, percorsoZip, attore: sessione.id }, db);
    } finally {
      await rm(percorsoZip, { force: true });
    }
    return Response.json({ pacchettoId, domandeEscluse: generato.domandeEscluse });
  });
}
