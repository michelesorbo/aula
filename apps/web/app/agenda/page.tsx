import type { Metadata } from "next";
import Calendario from "@/components/Calendario";
import { Titolo, Vuoto } from "@/components/Pagina";
import { sessioniInCalendario } from "@/lib/letture";
import { richiediRuolo } from "@/lib/sessione";

export const metadata: Metadata = { title: "Agenda" };

export default async function Agenda() {
  const sessione = await richiediRuolo("allievo", "docente", "amministratore", "ispettore");
  const tutte = await sessioniInCalendario(sessione);
  const adesso = new Date();
  const prossime = tutte.filter((s) => !s.chiusa_il && s.fine_prevista > adesso);
  const passate = tutte.filter((s) => s.chiusa_il || s.fine_prevista <= adesso).reverse();
  return (
    <>
      <Titolo titolo="Agenda" sotto="Le lezioni in diretta e in presenza. In aula virtuale si entra da 15 minuti prima dell'inizio." />
      {prossime.length > 0 ? <Calendario sessioni={prossime} /> : <Vuoto titolo="Nessuna lezione in programma">Le nuove date compaiono qui appena vengono fissate.</Vuoto>}
      {passate.length > 0 && (
        <>
          <h2>Lezioni passate</h2>
          <Calendario sessioni={passate} />
        </>
      )}
    </>
  );
}
