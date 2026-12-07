-- Prove di frequenza: tabelle in sola aggiunta.
CREATE TABLE audit_log (
  id          bigserial PRIMARY KEY,
  creato_il   timestamptz NOT NULL DEFAULT now(),
  attore      text NOT NULL,
  azione      text NOT NULL,
  dettagli    jsonb NOT NULL DEFAULT '{}'::jsonb
);
