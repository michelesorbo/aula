import type { Metadata } from "next";
import Modulo from "@/components/Modulo";
import { Campo, Spunta, Titolo } from "@/components/Pagina";
import { postaAttiva } from "@/lib/dominio";
import { edizioniVisibili } from "@/lib/permessi";
import { richiediRuolo } from "@/lib/sessione";
import { importa } from "../azioni";

export const metadata: Metadata = { title: "Importa allievi" };

const MODELLO = `data:text/csv;charset=utf-8,${encodeURIComponent("﻿nome;cognome;email;codice fiscale\r\nNome;Cognome;nome.cognome@example.test;\r\n")}`;

export default async function Importa() {
  const sessione = await richiediRuolo("amministratore");
  const edizioni = (await edizioniVisibili(sessione)).filter((e) => e.stato !== "conclusa");
  return (
    <>
      <Titolo titolo="Importa allievi" sotto="Crea molti allievi insieme da un foglio Excel salvato in CSV." briciole={[["Utenti", "/amministrazione/utenti"]]} />
      <div className="colonne">
        <div className="scheda">
          <Modulo azione={importa} invio="Importa">
            <Campo nome="File CSV">
              <input type="file" name="file" accept=".csv,text/csv" required />
            </Campo>
            <Campo nome="Iscrivi anche a un'edizione" aiuto="Facoltativo.">
              <select name="edizioneId" defaultValue="">
                <option value="">Nessuna</option>
                {edizioni.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.corso} ({e.id})
                  </option>
                ))}
              </select>
            </Campo>
            {postaAttiva() && <Spunta nome="invita" testo="Manda ai nuovi allievi l'email per il primo accesso" aiuto="Chi ha già un account non la riceve." />}
          </Modulo>
        </div>
        <div className="scheda">
          <h2>Come preparare il file</h2>
          <p>
            Una riga per persona, con le colonne <strong>nome</strong>, <strong>cognome</strong>, <strong>email</strong> e, se lo hai, <strong>codice fiscale</strong>.
          </p>
          <p>Chi esiste già con la stessa email non viene duplicato: viene solo iscritto.</p>
          <p>
            <a href={MODELLO} download="modello-allievi.csv">
              Scarica il modello
            </a>
          </p>
        </div>
      </div>
    </>
  );
}
