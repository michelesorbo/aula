-- Aula: dati per controllare le quote di formazione a distanza (COM-01, PIE-03,
-- PIE-04, CAM-07) e conservazione dei report giornalieri (CAM-02).

-- Le quote di Calabria e Piemonte si calcolano sulle ore di teoria, non sulle ore
-- totali. NULL = non ancora indicate: il controllo lo segnala invece di indovinare.
ALTER TABLE corsi
  ADD COLUMN ore_teoria integer CHECK (ore_teoria BETWEEN 0 AND ore_totali);

-- CAM-02: i report giornalieri vanno conservati per mesi dopo la fine del corso.
-- Aula non li cancella mai da sola; qui si impedisce anche di farlo per errore.
-- Il periodo massimo lo decide l'ente (domanda 3 in REQUISITI-NORMATIVI.md).
CREATE TRIGGER report_frequenza_sola_aggiunta
  BEFORE UPDATE OR DELETE ON report_frequenza
  FOR EACH ROW EXECUTE FUNCTION vieta_modifiche();
CREATE TRIGGER report_frequenza_niente_truncate
  BEFORE TRUNCATE ON report_frequenza
  FOR EACH STATEMENT EXECUTE FUNCTION vieta_modifiche();
