import { Campo } from "@/components/Pagina";
import type { Ruolo } from "@/lib/sessione";

export type ValoriUtente = {
  nome?: string; email?: string; codice_fiscale?: string | null; data_nascita?: string | null; luogo_nascita?: string | null; telefono?: string | null;
  ambito_regione?: string | null; valido_fino?: string | null;
};

export default function CampiUtente({ ruolo, valori = {} }: { ruolo: Ruolo; valori?: ValoriUtente }) {
  return (
    <div className="campi">
      <Campo nome="Nome e cognome">
        <input name="nome" defaultValue={valori.nome} maxLength={120} required />
      </Campo>
      <Campo nome="Email" aiuto="Serve per accedere.">
        <input type="email" name="email" defaultValue={valori.email} required />
      </Campo>
      {ruolo === "allievo" && (
        <>
          <Campo nome="Codice fiscale" aiuto="Obbligatorio per l'attestato.">
            <input name="codiceFiscale" defaultValue={valori.codice_fiscale ?? ""} maxLength={16} autoCapitalize="characters" />
          </Campo>
          <Campo nome="Data di nascita">
            <input type="date" name="dataNascita" defaultValue={valori.data_nascita ?? ""} />
          </Campo>
          <Campo nome="Luogo di nascita">
            <input name="luogoNascita" defaultValue={valori.luogo_nascita ?? ""} maxLength={120} />
          </Campo>
          <Campo nome="Telefono">
            <input type="tel" name="telefono" defaultValue={valori.telefono ?? ""} maxLength={40} />
          </Campo>
        </>
      )}
      {ruolo === "ispettore" && (
        <>
          <Campo nome="Regione" aiuto="L'ispettore vede solo i corsi di questa regione.">
            <select name="ambitoRegione" defaultValue={valori.ambito_regione ?? ""}>
              <option value="">Tutte</option>
              <option>Calabria</option>
              <option>Campania</option>
              <option>Piemonte</option>
            </select>
          </Campo>
          <Campo nome="Accesso fino al" aiuto="Dopo questa data l'accesso si chiude da solo.">
            <input type="date" name="validoFino" defaultValue={valori.valido_fino ?? ""} />
          </Campo>
        </>
      )}
    </div>
  );
}
