-- Aula: posta in uscita e conferma dell'indirizzo email.
-- L'app web mette i messaggi in coda nella stessa transazione dell'operazione che
-- li causa; il worker li spedisce (job invia-posta). Senza un servizio di posta
-- configurato non si accoda nulla.

ALTER TABLE utenti
  ADD COLUMN email_verificata_il  timestamptz,
  ADD COLUMN email_notifiche      boolean NOT NULL DEFAULT true;

-- Un indirizzo cambiato va confermato di nuovo.
CREATE FUNCTION azzera_email_verificata() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF lower(NEW.email) <> lower(OLD.email) THEN
    NEW.email_verificata_il := NULL;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER utenti_email_cambiata BEFORE UPDATE OF email ON utenti
  FOR EACH ROW EXECUTE FUNCTION azzera_email_verificata();

-- `scopo`: scegliere la password oppure confermare l'indirizzo.
-- `email`: indirizzo a cui il link è stato spedito. Chi lo usa dimostra di
-- riceverne la posta. NULL = link copiato a mano, che non dimostra nulla.
ALTER TABLE inviti
  ADD COLUMN scopo  text NOT NULL DEFAULT 'password' CHECK (scopo IN ('password', 'email')),
  ADD COLUMN email  text;

-- `dati` non contiene mai un link di accesso: i link monouso si creano al
-- momento della spedizione.
CREATE TABLE posta_in_uscita (
  id                  bigserial PRIMARY KEY,
  utente_id           text NOT NULL REFERENCES utenti (id) ON DELETE CASCADE,
  tipo                text NOT NULL CHECK (tipo IN ('invito', 'conferma_email', 'notifica', 'sollecito')),
  dati                jsonb NOT NULL DEFAULT '{}'::jsonb,
  richiesta_da        text NOT NULL,
  creata_il           timestamptz NOT NULL DEFAULT now(),
  stato               text NOT NULL DEFAULT 'da_inviare' CHECK (stato IN ('da_inviare', 'inviata', 'scartata')),
  tentativi           integer NOT NULL DEFAULT 0 CHECK (tentativi >= 0),
  prossimo_tentativo  timestamptz NOT NULL DEFAULT now(),
  conclusa_il         timestamptz,
  motivo              text,
  CHECK ((stato = 'da_inviare') = (conclusa_il IS NULL))
);
CREATE INDEX posta_da_inviare ON posta_in_uscita (prossimo_tentativo, id) WHERE stato = 'da_inviare';
CREATE INDEX posta_utente ON posta_in_uscita (utente_id, tipo, creata_il);
