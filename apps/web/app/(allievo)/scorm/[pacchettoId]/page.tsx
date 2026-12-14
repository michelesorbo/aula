import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ScormPlayer from "@/components/ScormPlayer";
import { getDb, type ScoScorm } from "@/lib/dominio";
import { richiediRuolo } from "@/lib/sessione";

export const metadata: Metadata = { title: "Contenuto del corso" };

export default async function Pacchetto({ params }: { params: Promise<{ pacchettoId: string }> }) {
  const sessione = await richiediRuolo("allievo");
  const { pacchettoId } = await params;
  const db = await getDb();

  // Il pacchetto deve appartenere a un corso con un'edizione attiva a cui l'allievo è iscritto.
  const [pacchetto] = await db.query<{
    id: string; titolo: string; versione: "1.2" | "2004"; sco: ScoScorm[]; corso_id: string; edizione_id: string;
  }>(
    `SELECT p.id, p.titolo, p.versione, p.sco, p.corso_id, e.id AS edizione_id
       FROM pacchetti_scorm p
       JOIN edizioni e ON e.corso_id = p.corso_id AND e.stato = 'attiva'
       JOIN iscrizioni i ON i.edizione_id = e.id AND i.allievo_id = $2
      WHERE p.id = $1
      ORDER BY e.data_inizio DESC LIMIT 1`,
    [pacchettoId, sessione.id],
  );
  const sco = pacchetto?.sco[0];
  if (!pacchetto || !sco) notFound();

  // Un tentativo per pacchetto, allievo ed edizione: si crea al primo accesso.
  const [tentativo] = await db.query<{ id: string; cmi: Record<string, unknown> }>(
    `INSERT INTO tentativi_scorm (pacchetto_id, allievo_id, edizione_id)
     VALUES ($1, $2, $3)
     ON CONFLICT (pacchetto_id, allievo_id, edizione_id) DO UPDATE SET aggiornato_il = tentativi_scorm.aggiornato_il
     RETURNING id, cmi`,
    [pacchetto.id, sessione.id, pacchetto.edizione_id],
  );

  const urlAvvio = `/contenuti-scorm/${pacchetto.id}/${sco.href.split("/").map(encodeURIComponent).join("/")}`;
  return (
    <>
      <p className="nota non-stampare">
        <Link href={`/corsi/${pacchetto.corso_id}`}>← Torna al corso</Link>
      </p>
      <h1>{pacchetto.titolo}</h1>
      <p className="sottotitolo">
        SCORM {pacchetto.versione} · i progressi si salvano da soli
      </p>
      <ScormPlayer
        tentativoId={tentativo!.id}
        versione={pacchetto.versione}
        urlAvvio={urlAvvio}
        cmiIniziale={tentativo!.cmi}
        allievo={{ id: sessione.id, nome: sessione.nome }}
      />
    </>
  );
}
