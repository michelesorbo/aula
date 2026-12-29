-- Aula: layout degli attestati, della piattaforma e dei singoli corsi.

-- 'logo': loghi, firme e sfondi usati nei layout. Si vedono solo con un attestato o un layout che li usa.
ALTER TABLE file_caricati
  DROP CONSTRAINT file_caricati_uso_check,
  ADD CONSTRAINT file_caricati_uso_check CHECK (uso IN ('materiale', 'consegna', 'copertina', 'logo'));

CREATE TABLE layout_attestati (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- NULL = layout della piattaforma, gestito dall'amministratore. Altrimenti è personalizzato per quel corso.
  corso_id       text REFERENCES corsi (id) ON DELETE CASCADE,
  nome           text NOT NULL CHECK (length(nome) BETWEEN 1 AND 120),
  -- Forma in core/attestati/layout.ts.
  disegno        jsonb NOT NULL,
  -- Di default: ogni corso lo può scegliere. Possono essere più di uno.
  predefinito    boolean NOT NULL DEFAULT false,
  -- Quello usato dai corsi che non hanno scelto: al massimo uno, tra quelli di default.
  principale     boolean NOT NULL DEFAULT false,
  creato_da      text NOT NULL,
  creato_il      timestamptz NOT NULL DEFAULT now(),
  aggiornato_il  timestamptz NOT NULL DEFAULT now(),
  CHECK (corso_id IS NULL OR NOT predefinito),
  CHECK (predefinito OR NOT principale)
);
CREATE UNIQUE INDEX layout_attestati_principale ON layout_attestati (principale) WHERE principale;
CREATE INDEX layout_attestati_corso ON layout_attestati (corso_id);

-- NULL = il corso usa il layout principale.
ALTER TABLE corsi ADD COLUMN layout_id uuid REFERENCES layout_attestati (id);
CREATE INDEX corsi_layout ON corsi (layout_id) WHERE layout_id IS NOT NULL;

-- Copia del layout al momento dell'emissione, con i valori dei campi: modificare
-- il layout non cambia gli attestati già emessi. NULL = aspetto classico di Aula.
ALTER TABLE attestati ADD COLUMN layout jsonb;
