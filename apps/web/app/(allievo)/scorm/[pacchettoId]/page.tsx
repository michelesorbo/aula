import { notFound, redirect } from "next/navigation";
import { getDb } from "@/lib/dominio";
import { richiediRuolo } from "@/lib/sessione";

/** Indirizzo diretto di un pacchetto: porta alla lezione che lo contiene, dove valgono tutti i controlli. */
export default async function Pacchetto({ params }: { params: Promise<{ pacchettoId: string }> }) {
  await richiediRuolo("allievo");
  const db = await getDb();
  const [lezione] = await db.query<{ id: string }>("SELECT id FROM lezioni WHERE pacchetto_id = $1 AND pubblicata ORDER BY id LIMIT 1", [(await params).pacchettoId]);
  if (!lezione) notFound();
  redirect(`/lezioni/${lezione.id}`);
}
