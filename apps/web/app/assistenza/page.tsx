import type { Metadata } from "next";
import { ElencoDiscussioni, NuovaDiscussione } from "@/components/Discussioni";
import { Titolo, Vuoto } from "@/components/Pagina";
import { discussioniVisibili } from "@/lib/letture";
import { edizioniVisibili } from "@/lib/permessi";
import { richiediRuolo } from "@/lib/sessione";

export const metadata: Metadata = { title: "Assistenza" };

export default async function Assistenza() {
  const sessione = await richiediRuolo("allievo", "docente", "amministratore");
  const [richieste, edizioni] = await Promise.all([discussioniVisibili(sessione, "assistenza"), edizioniVisibili(sessione)]);
  const allievo = sessione.ruolo === "allievo";
  return (
    <>
      <Titolo titolo="Assistenza" sotto={allievo ? "Un problema con il corso, una lezione o la piattaforma? Scrivi qui." : "Le richieste degli allievi. Quelle senza risposta sono in evidenza."} />
      <div className="pila">
        {allievo && edizioni.length > 0 && <NuovaDiscussione tipo="assistenza" edizioni={edizioni} />}
        {richieste.length > 0 ? <ElencoDiscussioni discussioni={richieste} conCorso /> : <Vuoto titolo="Nessuna richiesta aperta" />}
      </div>
    </>
  );
}
