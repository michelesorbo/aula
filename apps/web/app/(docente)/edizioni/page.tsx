import type { Metadata } from "next";
import Link from "next/link";
import Icona from "@/components/Icona";
import { Campo, Stato, Titolo, Vuoto } from "@/components/Pagina";
import { data, STATI_EDIZIONE } from "@/lib/formato";
import { edizioniVisibili } from "@/lib/permessi";
import { richiediRuolo } from "@/lib/sessione";

export const metadata: Metadata = { title: "Edizioni" };

export default async function Edizioni({ searchParams }: { searchParams: Promise<{ stato?: string; cerca?: string }> }) {
  const sessione = await richiediRuolo("docente", "amministratore", "ispettore");
  const { stato, cerca } = await searchParams;
  const testo = typeof cerca === "string" ? cerca.trim().toLocaleLowerCase("it") : "";
  const edizioni = (await edizioniVisibili(sessione)).filter(
    (e) => (!stato || e.stato === stato) && (!testo || `${e.corso} ${e.id} ${e.docente} ${e.regione}`.toLocaleLowerCase("it").includes(testo)),
  );
  const sotto = {
    docente: "Le classi in cui insegni.",
    amministratore: "Ogni edizione è un corso con le sue date, il docente e la classe.",
    ispettore: `In sola lettura${sessione.ambitoRegione ? `, per la regione ${sessione.ambitoRegione}` : ""}.`,
    allievo: "",
  }[sessione.ruolo];
  return (
    <>
      <Titolo titolo="Edizioni" sotto={sotto}>
        {sessione.ruolo === "amministratore" && (
          <Link className="pulsante" href="/amministrazione/edizioni/nuova">
            <Icona nome="piu" /> Nuova edizione
          </Link>
        )}
      </Titolo>
      <form className="filtri" role="search">
        <div className="cerca">
          <Campo nome="Cerca">
            <input type="search" name="cerca" defaultValue={testo} placeholder="Corso, docente, codice o regione" />
          </Campo>
        </div>
        <Campo nome="Stato">
          <select name="stato" defaultValue={stato ?? ""}>
            <option value="">Tutti</option>
            {Object.entries(STATI_EDIZIONE).map(([valore, nome]) => (
              <option key={valore} value={valore}>
                {nome}
              </option>
            ))}
          </select>
        </Campo>
        <button type="submit" className="secondario">
          Filtra
        </button>
      </form>
      {edizioni.length === 0 ? (
        <Vuoto titolo="Nessuna edizione trovata" />
      ) : (
        <ul className="elenco">
          {edizioni.map((e) => (
            <li key={e.id} className={`tema-${e.tema}`}>
              <span className="tipo">
                <Icona nome="persone" />
              </span>
              <span className="principale">
                <Link href={`/edizioni/${e.id}`}>{e.corso}</Link>
                <small>
                  {e.id} · {data(e.data_inizio)} – {data(e.data_fine)} · {e.regione}
                </small>
                <small>
                  {e.iscritti} {e.iscritti === 1 ? "iscritto" : "iscritti"}
                  {sessione.ruolo !== "docente" && ` · docente ${e.docente}`}
                </small>
              </span>
              <Stato stato={e.stato} testo={STATI_EDIZIONE[e.stato]!} />
              <Link className="pulsante secondario piccolo" href={`/edizioni/${e.id}/registro`}>
                Registro
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
