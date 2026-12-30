-- Aula: correzioni emerse dalla prova di carico e dalla revisione di sicurezza
-- (docs/CARICO-E-SICUREZZA.md).

-- Con quattro cifre gli allievi finivano a 9.999, e chi si registra da solo poteva
-- consumare i codici di tutti. Ora si arriva a otto; quelli già dati non cambiano.
ALTER TABLE allievi DROP CONSTRAINT allievi_id_check, ADD CONSTRAINT allievi_id_check CHECK (id ~ '^ALL-[0-9]{4,8}$');
ALTER TABLE docenti DROP CONSTRAINT docenti_id_check, ADD CONSTRAINT docenti_id_check CHECK (id ~ '^DOC-[0-9]{4,8}$');
ALTER TABLE utenti DROP CONSTRAINT utenti_id_check, ADD CONSTRAINT utenti_id_check CHECK (id ~ '^(ALL|DOC|AMM|ISP)-[A-Z0-9]{4,8}$');
ALTER TABLE presenze_live
  DROP CONSTRAINT presenze_live_utente_esterno_id_check,
  ADD CONSTRAINT presenze_live_utente_esterno_id_check CHECK (utente_esterno_id ~ '^(ALL|DOC)-[0-9]{4,8}$');

-- Chi ha creato l'account. Uno registrato da solo, con l'email mai confermata, può
-- essere di chiunque: la segreteria non deve iscriverlo credendolo un suo allievo.
ALTER TABLE utenti ADD COLUMN origine text NOT NULL DEFAULT 'segreteria' CHECK (origine IN ('segreteria', 'registrazione'));
UPDATE utenti u SET origine = 'registrazione'
 WHERE EXISTS (SELECT 1 FROM audit_log a WHERE a.azione = 'crea_utente' AND a.attore = 'registrazione' AND a.dettagli->>'utenteId' = u.id);

-- Il registro delle attività cresce sempre: senza indici si rileggeva tutto a ogni
-- pagina dell'ispettore, delle impostazioni e a ogni promemoria.
CREATE INDEX audit_log_azione ON audit_log (azione, id DESC);
CREATE INDEX audit_log_attore ON audit_log (attore, azione, creato_il DESC);

-- Per riconoscere i file caricati e mai consegnati.
CREATE INDEX consegne_file ON consegne (file_id) WHERE file_id IS NOT NULL;
