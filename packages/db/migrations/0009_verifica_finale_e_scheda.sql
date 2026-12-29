-- Aula: accesso alla verifica finale e presa visione della scheda del corso.
-- Accordo Stato-Regioni 59/CSR del 17.4.2025: obbligatori solo per i corsi sulla
-- sicurezza, quindi si attivano corso per corso (REQUISITI-NORMATIVI.md).

ALTER TABLE corsi
  -- ASR-03: la verifica finale si apre solo con la frequenza minima del corso.
  ADD COLUMN verifica_con_frequenza boolean NOT NULL DEFAULT false,
  -- ASR-08: l'allievo conferma di aver letto la scheda del corso.
  ADD COLUMN presa_visione          boolean NOT NULL DEFAULT false;

CREATE TABLE prese_visione (
  edizione_id    text NOT NULL REFERENCES edizioni (id),
  allievo_id     text NOT NULL REFERENCES allievi (id),
  -- Copia della scheda letta: modificare il corso dopo non cambia cosa è stato confermato.
  scheda         jsonb NOT NULL,
  confermata_il  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (edizione_id, allievo_id)
);

CREATE TRIGGER prese_visione_sola_aggiunta
  BEFORE UPDATE OR DELETE ON prese_visione
  FOR EACH ROW EXECUTE FUNCTION vieta_modifiche();
CREATE TRIGGER prese_visione_niente_truncate
  BEFORE TRUNCATE ON prese_visione
  FOR EACH STATEMENT EXECUTE FUNCTION vieta_modifiche();
