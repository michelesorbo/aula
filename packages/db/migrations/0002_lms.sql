-- Aula: da lettore di corsi a LMS completo. Vedi docs/PIANO-LMS.md.
-- Identità, progettazione, valutazione, attestati, gradimento, comunicazione.

-- Identità ------------------------------------------------------------------

-- Un account per persona. `allievi` e `docenti` restano le anagrafiche usate da
-- report e server MCP: i trigger più sotto tengono allineati nome ed email.
CREATE TABLE utenti (
  id                  text PRIMARY KEY CHECK (id ~ '^(ALL|DOC|AMM|ISP)-[A-Z0-9]{4}$'),
  ruolo               text NOT NULL CHECK (ruolo IN ('allievo', 'docente', 'amministratore', 'ispettore')),
  nome                text NOT NULL CHECK (length(nome) BETWEEN 1 AND 120),
  email               text NOT NULL,
  password_hash       text,
  stato               text NOT NULL DEFAULT 'attivo' CHECK (stato IN ('attivo', 'sospeso')),
  -- Cambia a ogni reimpostazione della password o disconnessione forzata:
  -- i cookie con una versione precedente non valgono più.
  versione_sessione   integer NOT NULL DEFAULT 1,
  -- Solo ispettori: regione di competenza (NULL = tutte) e scadenza dell'accesso.
  ambito_regione      text CHECK (ambito_regione IN ('Calabria', 'Campania', 'Piemonte')),
  valido_fino         date,
  ultimo_accesso      timestamptz,
  creato_il           timestamptz NOT NULL DEFAULT now(),
  CHECK (ruolo = CASE left(id, 3) WHEN 'ALL' THEN 'allievo' WHEN 'DOC' THEN 'docente'
                                  WHEN 'AMM' THEN 'amministratore' ELSE 'ispettore' END)
);
CREATE UNIQUE INDEX utenti_email ON utenti (lower(email));

CREATE FUNCTION allinea_utente() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO utenti (id, ruolo, nome, email, creato_il)
  VALUES (NEW.id, TG_ARGV[0], NEW.nome, NEW.email, NEW.creato_il)
  ON CONFLICT (id) DO UPDATE SET nome = EXCLUDED.nome, email = EXCLUDED.email;
  RETURN NEW;
END;
$$;
CREATE TRIGGER allievi_utente AFTER INSERT OR UPDATE OF nome, email ON allievi
  FOR EACH ROW EXECUTE FUNCTION allinea_utente('allievo');
CREATE TRIGGER docenti_utente AFTER INSERT OR UPDATE OF nome, email ON docenti
  FOR EACH ROW EXECUTE FUNCTION allinea_utente('docente');

INSERT INTO utenti (id, ruolo, nome, email, creato_il) SELECT id, 'allievo', nome, email, creato_il FROM allievi;
INSERT INTO utenti (id, ruolo, nome, email, creato_il) SELECT id, 'docente', nome, email, creato_il FROM docenti;

-- Dati chiesti dagli attestati (ASR-05).
ALTER TABLE allievi
  ADD COLUMN codice_fiscale  text CHECK (codice_fiscale ~ '^[A-Z0-9]{16}$'),
  ADD COLUMN data_nascita    date,
  ADD COLUMN luogo_nascita   text,
  ADD COLUMN telefono        text;

-- Link monouso per scegliere la password. Si conserva solo l'hash del token.
CREATE TABLE inviti (
  token_hash  text PRIMARY KEY,
  utente_id   text NOT NULL REFERENCES utenti (id) ON DELETE CASCADE,
  scade_il    timestamptz NOT NULL,
  usato_il    timestamptz,
  creato_da   text NOT NULL,
  creato_il   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tentativi_accesso (
  id           bigserial PRIMARY KEY,
  email        text NOT NULL,
  indirizzo    text NOT NULL,
  riuscito     boolean NOT NULL,
  avvenuto_il  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tentativi_accesso_email ON tentativi_accesso (email, avvenuto_il);
CREATE INDEX tentativi_accesso_indirizzo ON tentativi_accesso (indirizzo, avvenuto_il);

-- Prese visione e consensi, con la versione del testo accettato (ASR-08, ASR-09).
CREATE TABLE consensi (
  utente_id      text NOT NULL REFERENCES utenti (id),
  documento      text NOT NULL,
  versione       integer NOT NULL,
  accettato_il   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (utente_id, documento, versione)
);

CREATE TABLE impostazioni (
  chiave         text PRIMARY KEY,
  valore         jsonb NOT NULL,
  aggiornata_il  timestamptz NOT NULL DEFAULT now()
);

-- Progettazione -------------------------------------------------------------

ALTER TABLE corsi
  ADD COLUMN descrizione            text NOT NULL DEFAULT '',
  ADD COLUMN obiettivi              text NOT NULL DEFAULT '',
  ADD COLUMN stato                  text NOT NULL DEFAULT 'pubblicato' CHECK (stato IN ('bozza', 'pubblicato', 'archiviato')),
  ADD COLUMN modalita               text NOT NULL DEFAULT 'mista' CHECK (modalita IN ('presenza', 'videoconferenza', 'e-learning', 'mista')),
  ADD COLUMN riferimento_normativo  text NOT NULL DEFAULT '',
  ADD COLUMN tema                   text NOT NULL DEFAULT 'blu' CHECK (tema IN ('blu', 'verde', 'ambra', 'corallo', 'viola', 'ardesia')),
  ADD COLUMN sequenziale            boolean NOT NULL DEFAULT false,
  ADD COLUMN soglia_frequenza       integer NOT NULL DEFAULT 90 CHECK (soglia_frequenza BETWEEN 0 AND 100),
  ADD COLUMN creato_da              text,
  ADD COLUMN aggiornato_il          timestamptz NOT NULL DEFAULT now();

-- File caricati da docenti (materiali) e allievi (consegne).
CREATE TABLE file_caricati (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome          text NOT NULL,
  tipo          text NOT NULL,
  dimensione    integer NOT NULL CHECK (dimensione >= 0),
  percorso      text NOT NULL,
  corso_id      text REFERENCES corsi (id),
  caricato_da   text NOT NULL,
  -- 'materiale': lo vede chi segue il corso. 'consegna': solo l'autore e i docenti.
  uso           text NOT NULL CHECK (uso IN ('materiale', 'consegna')),
  creato_il     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE moduli (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  corso_id     text NOT NULL REFERENCES corsi (id) ON DELETE CASCADE,
  titolo       text NOT NULL,
  descrizione  text NOT NULL DEFAULT '',
  posizione    integer NOT NULL DEFAULT 0
);
CREATE INDEX moduli_corso ON moduli (corso_id, posizione);

CREATE TABLE quiz (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  corso_id            text NOT NULL REFERENCES corsi (id) ON DELETE CASCADE,
  istruzioni          text NOT NULL DEFAULT '',
  tipo                text NOT NULL DEFAULT 'esercizio' CHECK (tipo IN ('esercizio', 'verifica_finale')),
  soglia              integer NOT NULL DEFAULT 70 CHECK (soglia BETWEEN 0 AND 100),
  tentativi_massimi   integer CHECK (tentativi_massimi > 0),
  tempo_minuti        integer CHECK (tempo_minuti > 0),
  domande_estratte    integer CHECK (domande_estratte > 0),
  mescola_domande     boolean NOT NULL DEFAULT false,
  mescola_risposte    boolean NOT NULL DEFAULT true,
  mostra_soluzioni    text NOT NULL DEFAULT 'dopo_invio' CHECK (mostra_soluzioni IN ('mai', 'dopo_invio', 'dopo_superamento'))
);

-- `dati` contiene opzioni e soluzioni: forma per tipo in core/didattica/domande.ts.
CREATE TABLE domande (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id      uuid NOT NULL REFERENCES quiz (id) ON DELETE CASCADE,
  tipo         text NOT NULL CHECK (tipo IN ('scelta_singola', 'scelta_multipla', 'vero_falso', 'completamento',
                                             'abbinamento', 'ordinamento', 'numerica', 'aperta')),
  testo        text NOT NULL,
  spiegazione  text NOT NULL DEFAULT '',
  punti        numeric NOT NULL DEFAULT 1 CHECK (punti > 0),
  dati         jsonb NOT NULL,
  posizione    integer NOT NULL DEFAULT 0
);
CREATE INDEX domande_quiz ON domande (quiz_id, posizione);

CREATE TABLE lezioni (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  modulo_id      uuid NOT NULL REFERENCES moduli (id) ON DELETE CASCADE,
  titolo         text NOT NULL,
  tipo           text NOT NULL CHECK (tipo IN ('contenuto', 'quiz', 'scorm', 'compito')),
  posizione      integer NOT NULL DEFAULT 0,
  pubblicata     boolean NOT NULL DEFAULT false,
  obbligatoria   boolean NOT NULL DEFAULT true,
  durata_minuti  integer NOT NULL DEFAULT 10 CHECK (durata_minuti BETWEEN 1 AND 600),
  -- Tempo di studio misurato dal server prima di poter completare (0 = nessuno).
  minuti_minimi  integer NOT NULL DEFAULT 0 CHECK (minuti_minimi BETWEEN 0 AND 600),
  -- 'contenuto': blocchi della lezione; 'compito': consegna per l'allievo.
  blocchi        jsonb NOT NULL DEFAULT '[]'::jsonb,
  quiz_id        uuid UNIQUE REFERENCES quiz (id),
  pacchetto_id   text REFERENCES pacchetti_scorm (id),
  aggiornata_il  timestamptz NOT NULL DEFAULT now(),
  CHECK ((tipo = 'quiz') = (quiz_id IS NOT NULL)),
  CHECK (tipo = 'scorm' OR pacchetto_id IS NULL)
);
CREATE INDEX lezioni_modulo ON lezioni (modulo_id, posizione);

-- Fruizione e valutazione ---------------------------------------------------

-- Stato corrente: la prova resta in `eventi_fruizione`.
CREATE TABLE progressi_lezioni (
  lezione_id     uuid NOT NULL REFERENCES lezioni (id) ON DELETE CASCADE,
  allievo_id     text NOT NULL REFERENCES allievi (id),
  edizione_id    text NOT NULL REFERENCES edizioni (id),
  iniziata_il    timestamptz NOT NULL DEFAULT now(),
  completata_il  timestamptz,
  PRIMARY KEY (lezione_id, allievo_id, edizione_id)
);

CREATE TABLE tentativi_quiz (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id       uuid NOT NULL REFERENCES quiz (id),
  allievo_id    text NOT NULL REFERENCES allievi (id),
  edizione_id   text NOT NULL REFERENCES edizioni (id),
  numero        integer NOT NULL,
  stato         text NOT NULL DEFAULT 'in_corso'
                CHECK (stato IN ('in_corso', 'da_correggere', 'superato', 'non_superato')),
  -- Copia delle domande al momento dell'avvio, soluzioni comprese: modificare
  -- il quiz non cambia i tentativi già svolti.
  domande       jsonb NOT NULL,
  risposte      jsonb NOT NULL DEFAULT '{}'::jsonb,
  correzioni    jsonb NOT NULL DEFAULT '{}'::jsonb,
  soglia        integer NOT NULL,
  punteggio     numeric,
  iniziato_il   timestamptz NOT NULL DEFAULT now(),
  scade_il      timestamptz,
  inviato_il    timestamptz,
  corretto_da   text,
  UNIQUE (quiz_id, allievo_id, edizione_id, numero)
);
CREATE INDEX tentativi_quiz_edizione ON tentativi_quiz (edizione_id, stato);

CREATE TABLE consegne (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lezione_id    uuid NOT NULL REFERENCES lezioni (id),
  allievo_id    text NOT NULL REFERENCES allievi (id),
  edizione_id   text NOT NULL REFERENCES edizioni (id),
  testo         text NOT NULL DEFAULT '',
  file_id       uuid REFERENCES file_caricati (id),
  inviata_il    timestamptz NOT NULL DEFAULT now(),
  esito         text NOT NULL DEFAULT 'da_valutare' CHECK (esito IN ('da_valutare', 'approvata', 'da_rifare')),
  voto          integer CHECK (voto BETWEEN 0 AND 100),
  commento      text NOT NULL DEFAULT '',
  valutata_da   text,
  valutata_il   timestamptz
);
CREATE INDEX consegne_edizione ON consegne (edizione_id, esito);

ALTER TABLE eventi_fruizione
  ADD COLUMN lezione_id uuid,
  DROP CONSTRAINT eventi_fruizione_tipo_check,
  ADD CONSTRAINT eventi_fruizione_tipo_check CHECK (tipo IN (
    'avvio_sco', 'commit_scorm', 'test_svolto',
    'avvio_lezione', 'attivita_lezione', 'verifica_presenza', 'completamento_lezione', 'consegna_compito'));

-- Calendario ----------------------------------------------------------------

-- Piattaforma e link di accesso a calendario (PIE-06).
ALTER TABLE sessioni_live
  ADD COLUMN modalita      text NOT NULL DEFAULT 'videoconferenza' CHECK (modalita IN ('videoconferenza', 'presenza')),
  ADD COLUMN piattaforma   text NOT NULL DEFAULT 'BigBlueButton',
  ADD COLUMN link_accesso  text CHECK (link_accesso ~ '^https?://'),
  ADD COLUMN luogo         text NOT NULL DEFAULT '';

-- 'registro': presenza inserita a mano dal docente, con il suo codice.
ALTER TABLE presenze_live
  ADD COLUMN registrato_da text,
  DROP CONSTRAINT presenze_live_origine_check,
  ADD CONSTRAINT presenze_live_origine_check CHECK (origine IN ('bbb', 'chiusura-sessione', 'registro')),
  ADD CONSTRAINT presenze_live_registro_firmato CHECK (origine <> 'registro' OR registrato_da IS NOT NULL);

-- Attestati e gradimento ----------------------------------------------------

CREATE SEQUENCE attestati_numero;
CREATE TABLE attestati (
  id                text PRIMARY KEY CHECK (id ~ '^ATT-[0-9]{4}-[0-9]{6}$'),
  edizione_id       text NOT NULL REFERENCES edizioni (id),
  allievo_id        text NOT NULL REFERENCES allievi (id),
  codice_verifica   text NOT NULL UNIQUE,
  -- Copia dei dati stampati: un attestato emesso non cambia più.
  dati              jsonb NOT NULL,
  emesso_il         timestamptz NOT NULL DEFAULT now(),
  emesso_da         text NOT NULL,
  revocato_il       timestamptz,
  motivo_revoca     text
);
CREATE UNIQUE INDEX attestati_validi ON attestati (edizione_id, allievo_id) WHERE revocato_il IS NULL;

-- Anonimato: chi ha risposto e cosa ha risposto stanno in due tabelle senza
-- alcun collegamento. Delle risposte si conserva solo il giorno.
CREATE TABLE gradimento_compilato (
  edizione_id  text NOT NULL REFERENCES edizioni (id),
  allievo_id   text NOT NULL REFERENCES allievi (id),
  PRIMARY KEY (edizione_id, allievo_id)
);
CREATE TABLE risposte_gradimento (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edizione_id  text NOT NULL REFERENCES edizioni (id),
  risposte     jsonb NOT NULL,
  giorno       date NOT NULL DEFAULT current_date
);

-- Comunicazione -------------------------------------------------------------

CREATE TABLE avvisi (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- NULL = avviso per tutti.
  edizione_id    text REFERENCES edizioni (id),
  titolo         text NOT NULL,
  testo          text NOT NULL,
  autore_id      text NOT NULL REFERENCES utenti (id),
  pubblicato_il  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notifiche (
  id         bigserial PRIMARY KEY,
  utente_id  text NOT NULL REFERENCES utenti (id) ON DELETE CASCADE,
  titolo     text NOT NULL,
  testo      text NOT NULL DEFAULT '',
  link       text CHECK (link ~ '^/[^/]'),
  creata_il  timestamptz NOT NULL DEFAULT now(),
  letta_il   timestamptz
);
CREATE INDEX notifiche_utente ON notifiche (utente_id, letta_il, creata_il);

-- 'forum': la vede tutta la classe. 'assistenza': solo l'autore e lo staff.
CREATE TABLE discussioni (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edizione_id    text NOT NULL REFERENCES edizioni (id),
  tipo           text NOT NULL DEFAULT 'forum' CHECK (tipo IN ('forum', 'assistenza')),
  titolo         text NOT NULL,
  autore_id      text NOT NULL REFERENCES utenti (id),
  chiusa         boolean NOT NULL DEFAULT false,
  creata_il      timestamptz NOT NULL DEFAULT now(),
  aggiornata_il  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX discussioni_edizione ON discussioni (edizione_id, aggiornata_il);

CREATE TABLE messaggi (
  id              bigserial PRIMARY KEY,
  discussione_id  uuid NOT NULL REFERENCES discussioni (id) ON DELETE CASCADE,
  autore_id       text NOT NULL REFERENCES utenti (id),
  testo           text NOT NULL,
  inviato_il      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messaggi_discussione ON messaggi (discussione_id, inviato_il);
