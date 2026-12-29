import { Campo } from "@/components/Pagina";
import { dataIso, oraIso } from "@/lib/formato";
import type { SessioneLive } from "@/lib/letture";

export default function CampiSessione({ s }: { s?: SessioneLive }) {
  return (
    <div className="campi">
      <Campo nome="Titolo" largo>
        <input name="titolo" defaultValue={s?.titolo} maxLength={200} required />
      </Campo>
      <Campo nome="Giorno">
        <input type="date" name="data" defaultValue={s && dataIso(s.inizio_previsto)} required />
      </Campo>
      <Campo nome="Dalle">
        <input type="time" name="dalle" defaultValue={s && oraIso(s.inizio_previsto)} required />
      </Campo>
      <Campo nome="Alle">
        <input type="time" name="alle" defaultValue={s && oraIso(s.fine_prevista)} required />
      </Campo>
      <Campo nome="Dove">
        <select name="modalita" defaultValue={s?.modalita ?? "videoconferenza"}>
          <option value="videoconferenza">In videoconferenza</option>
          <option value="presenza">In presenza</option>
        </select>
      </Campo>
      <Campo nome="Piattaforma" aiuto="Per la videoconferenza.">
        <input name="piattaforma" defaultValue={s?.piattaforma ?? "BigBlueButton"} maxLength={100} />
      </Campo>
      <Campo nome="Link di accesso" aiuto="Vuoto per usare l'aula BigBlueButton di Aula.">
        <input type="url" name="linkAccesso" defaultValue={s?.link_accesso ?? ""} placeholder="https://" maxLength={500} />
      </Campo>
      <Campo nome="Luogo" aiuto="Per le lezioni in presenza.">
        <input name="luogo" defaultValue={s?.luogo} maxLength={200} />
      </Campo>
    </div>
  );
}
