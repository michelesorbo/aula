import type { Metadata } from "next";
import Link from "next/link";
import Modulo from "@/components/Modulo";
import { Campo, Titolo, Vuoto } from "@/components/Pagina";
import { getDb } from "@/lib/dominio";
import { richiediRuolo } from "@/lib/sessione";
import { nuovaEdizione } from "../../azioni";

export const metadata: Metadata = { title: "Nuova edizione" };

export default async function NuovaEdizione({ searchParams }: { searchParams: Promise<{ corso?: string }> }) {
  await richiediRuolo("amministratore");
  const { corso } = await searchParams;
  const db = await getDb();
  const [corsi, docenti] = await Promise.all([
    db.query<{ id: string; titolo: string; stato: string }>("SELECT id, titolo, stato FROM corsi WHERE stato <> 'archiviato' ORDER BY titolo"),
    db.query<{ id: string; nome: string }>("SELECT d.id, d.nome FROM docenti d JOIN utenti u ON u.id = d.id WHERE u.stato = 'attivo' ORDER BY d.nome"),
  ]);
  return (
    <>
      <Titolo titolo="Nuova edizione" sotto="Un'edizione è un corso con le sue date, il suo docente e la sua classe." briciole={[["Edizioni", "/edizioni"]]} />
      {corsi.length === 0 || docenti.length === 0 ? (
        <Vuoto titolo={corsi.length === 0 ? "Prima serve un corso" : "Prima serve un docente"}>
          <Link href={corsi.length === 0 ? "/progettazione/nuovo" : "/amministrazione/utenti/nuovo?ruolo=docente"}>Crealo ora</Link>
        </Vuoto>
      ) : (
        <div className="scheda">
          <Modulo azione={nuovaEdizione} invio="Crea edizione">
            <div className="campi">
              <Campo nome="Corso">
                <select name="corsoId" defaultValue={corso} required>
                  {corsi.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.titolo}
                      {c.stato === "bozza" ? " (bozza)" : ""}
                    </option>
                  ))}
                </select>
              </Campo>
              <Campo nome="Docente">
                <select name="docenteId" required>
                  {docenti.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.nome}
                    </option>
                  ))}
                </select>
              </Campo>
              <Campo nome="Inizio">
                <input type="date" name="dataInizio" required />
              </Campo>
              <Campo nome="Fine">
                <input type="date" name="dataFine" required />
              </Campo>
              <Campo nome="Stato" aiuto="Gli allievi studiano solo nelle edizioni in corso.">
                <select name="stato" defaultValue="pianificata">
                  <option value="pianificata">Pianificata</option>
                  <option value="attiva">In corso</option>
                </select>
              </Campo>
            </div>
          </Modulo>
        </div>
      )}
    </>
  );
}
