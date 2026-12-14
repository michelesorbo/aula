-- Aula: schema iniziale. Nomi delle tabelle: vedi STRUTTURA.md.
-- Le regioni e i tipi di corso sono elenchi chiusi: vedi packages/core/src/regioni.

-- Anagrafiche ---------------------------------------------------------------

CREATE TABLE allievi (
  id          text PRIMARY KEY CHECK (id ~ '^ALL-[0-9]{4}$'),
  nome        text NOT NULL,
  email       text NOT NULL UNIQUE,
  creato_il   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE docenti (
  id          text PRIMARY KEY CHECK (id ~ '^DOC-[0-9]{4}$'),
  nome        text NOT NULL,
  email       text NOT NULL UNIQUE,
  creato_il   timestamptz NOT NULL DEFAULT now()
);

-- Catalogo ------------------------------------------------------------------

CREATE TABLE corsi (
  id             text PRIMARY KEY CHECK (id ~ '^CRS-[A-Z0-9-]+$'),
  titolo         text NOT NULL,
  regione        text NOT NULL CHECK (regione IN ('Calabria', 'Campania', 'Piemonte')),
  tipo           text NOT NULL CHECK (tipo IN ('finanziato', 'autofinanziato', 'riconosciuto')),
  regolamentato  boolean NOT NULL DEFAULT false,
  ore_totali     integer NOT NULL CHECK (ore_totali > 0),
  test_previsti  integer NOT NULL DEFAULT 0 CHECK (test_previsti >= 0)
);

CREATE TABLE edizioni (
  id           text PRIMARY KEY CHECK (id ~ '^EDZ-[A-Z0-9-]+$'),
  corso_id     text NOT NULL REFERENCES corsi (id),
  docente_id   text NOT NULL REFERENCES docenti (id),
  data_inizio  date NOT NULL,
  data_fine    date NOT NULL CHECK (data_fine >= data_inizio),
  stato        text NOT NULL DEFAULT 'pianificata'
               CHECK (stato IN ('pianificata', 'attiva', 'conclusa'))
);

CREATE TABLE iscrizioni (
  edizione_id  text NOT NULL REFERENCES edizioni (id),
  allievo_id   text NOT NULL REFERENCES allievi (id),
  iscritto_il  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (edizione_id, allievo_id)
);
CREATE INDEX iscrizioni_allievo ON iscrizioni (allievo_id);

-- Lezioni sincrone (BigBlueButton) ------------------------------------------

-- L'id della sessione è il meetingID esterno usato su BigBlueButton.
CREATE TABLE sessioni_live (
  id               text PRIMARY KEY CHECK (id ~ '^SES-[A-Z0-9-]+$'),
  edizione_id      text NOT NULL REFERENCES edizioni (id),
  titolo           text NOT NULL,
  inizio_previsto  timestamptz NOT NULL,
  fine_prevista    timestamptz NOT NULL CHECK (fine_prevista > inizio_previsto),
  chiusa_il        timestamptz
);
CREATE INDEX sessioni_live_edizione ON sessioni_live (edizione_id);

-- Prova di frequenza, in sola aggiunta. `utente_esterno_id` è il codice
-- dell'allievo (ALL-0001) o del docente (DOC-0001) passato a BigBlueButton.
-- Il vincolo UNIQUE rende idempotente la riconsegna dello stesso webhook.
CREATE TABLE presenze_live (
  id                 bigserial PRIMARY KEY,
  sessione_live_id   text NOT NULL REFERENCES sessioni_live (id),
  utente_esterno_id  text NOT NULL CHECK (utente_esterno_id ~ '^(ALL|DOC)-[0-9]{4}$'),
  tipo               text NOT NULL CHECK (tipo IN ('ingresso', 'uscita')),
  avvenuto_il        timestamptz NOT NULL,
  origine            text NOT NULL DEFAULT 'bbb' CHECK (origine IN ('bbb', 'chiusura-sessione')),
  registrato_il      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sessione_live_id, utente_esterno_id, tipo, avvenuto_il)
);

-- Fruizione asincrona (SCORM) ------------------------------------------------

CREATE TABLE pacchetti_scorm (
  id            text PRIMARY KEY CHECK (id ~ '^PKG-[A-Z0-9-]+$'),
  corso_id      text NOT NULL REFERENCES corsi (id),
  titolo        text NOT NULL,
  versione      text NOT NULL CHECK (versione IN ('1.2', '2004')),
  sco           jsonb NOT NULL DEFAULT '[]'::jsonb,
  cartella      text NOT NULL,
  importato_il  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pacchetti_scorm_corso ON pacchetti_scorm (corso_id);

-- Stato corrente del tentativo: si aggiorna a ogni commit. La prova di
-- fruizione non è qui ma in `eventi_fruizione`.
CREATE TABLE tentativi_scorm (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pacchetto_id   text NOT NULL REFERENCES pacchetti_scorm (id),
  allievo_id     text NOT NULL REFERENCES allievi (id),
  edizione_id    text NOT NULL REFERENCES edizioni (id),
  stato          text NOT NULL DEFAULT 'non_iniziato'
                 CHECK (stato IN ('non_iniziato', 'in_corso', 'completato', 'superato', 'non_superato')),
  punteggio      numeric,
  cmi            jsonb NOT NULL DEFAULT '{}'::jsonb,
  iniziato_il    timestamptz NOT NULL DEFAULT now(),
  aggiornato_il  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pacchetto_id, allievo_id, edizione_id)
);

-- Prova di fruizione, in sola aggiunta. `avvenuto_il` è l'orologio del
-- server: i tempi dichiarati dal pacchetto SCORM non sono una prova.
CREATE TABLE eventi_fruizione (
  id            bigserial PRIMARY KEY,
  allievo_id    text NOT NULL REFERENCES allievi (id),
  edizione_id   text NOT NULL REFERENCES edizioni (id),
  tentativo_id  uuid REFERENCES tentativi_scorm (id),
  tipo          text NOT NULL CHECK (tipo IN ('avvio_sco', 'commit_scorm', 'test_svolto')),
  avvenuto_il   timestamptz NOT NULL DEFAULT now(),
  dettagli      jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX eventi_fruizione_allievo ON eventi_fruizione (edizione_id, allievo_id, avvenuto_il);

-- Report e registro delle operazioni ------------------------------------------

CREATE TABLE report_frequenza (
  id             bigserial PRIMARY KEY,
  edizione_id    text NOT NULL REFERENCES edizioni (id),
  allievo_id     text NOT NULL REFERENCES allievi (id),
  generato_il    timestamptz NOT NULL DEFAULT now(),
  minuti_totali  integer NOT NULL CHECK (minuti_totali >= 0),
  righe          jsonb NOT NULL
);
CREATE INDEX report_frequenza_allievo ON report_frequenza (edizione_id, allievo_id, generato_il);

-- Prove di frequenza: tabelle in sola aggiunta.
CREATE TABLE audit_log (
  id          bigserial PRIMARY KEY,
  creato_il   timestamptz NOT NULL DEFAULT now(),
  attore      text NOT NULL,
  azione      text NOT NULL,
  dettagli    jsonb NOT NULL DEFAULT '{}'::jsonb
);

-- Sola aggiunta ---------------------------------------------------------------
-- `presenze_live`, `eventi_fruizione` e `audit_log` sono prove: il database
-- rifiuta UPDATE, DELETE e TRUNCATE anche se il codice dell'applicazione (o un
-- assistente AI con accesso al database) prova a eseguirli.

CREATE FUNCTION vieta_modifiche() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Tabella % in sola aggiunta: % non consentito', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER presenze_live_sola_aggiunta
  BEFORE UPDATE OR DELETE ON presenze_live
  FOR EACH ROW EXECUTE FUNCTION vieta_modifiche();
CREATE TRIGGER presenze_live_niente_truncate
  BEFORE TRUNCATE ON presenze_live
  FOR EACH STATEMENT EXECUTE FUNCTION vieta_modifiche();

CREATE TRIGGER eventi_fruizione_sola_aggiunta
  BEFORE UPDATE OR DELETE ON eventi_fruizione
  FOR EACH ROW EXECUTE FUNCTION vieta_modifiche();
CREATE TRIGGER eventi_fruizione_niente_truncate
  BEFORE TRUNCATE ON eventi_fruizione
  FOR EACH STATEMENT EXECUTE FUNCTION vieta_modifiche();

CREATE TRIGGER audit_log_sola_aggiunta
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION vieta_modifiche();
CREATE TRIGGER audit_log_niente_truncate
  BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION vieta_modifiche();
