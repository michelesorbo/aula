-- Aula: catalogo pubblico, iscrizione autonoma e corsi a pagamento.
-- Prezzo, posti e periodo stanno sull'edizione: è lei ad avere date e classe.

-- 'segreteria': iscrive solo l'amministratore, come finora. 'autonoma':
-- l'edizione compare nel catalogo e ci si iscrive da soli, pagando se ha un prezzo.
ALTER TABLE edizioni
  ADD COLUMN iscrizione        text NOT NULL DEFAULT 'segreteria' CHECK (iscrizione IN ('segreteria', 'autonoma')),
  ADD COLUMN prezzo_centesimi  integer NOT NULL DEFAULT 0 CHECK (prezzo_centesimi BETWEEN 0 AND 9999999),
  ADD COLUMN iscrizioni_dal    date,
  ADD COLUMN iscrizioni_al     date,
  ADD COLUMN posti_massimi     integer CHECK (posti_massimi > 0),
  ADD CONSTRAINT edizioni_periodo_iscrizioni CHECK (iscrizioni_al >= iscrizioni_dal);

ALTER TABLE iscrizioni
  ADD COLUMN origine text NOT NULL DEFAULT 'segreteria' CHECK (origine IN ('segreteria', 'autonoma', 'pagamento'));

-- Un ordine in attesa tiene il posto fino a `scade_il`; l'iscrizione nasce solo
-- con il pagamento. Aula registra gli incassi, non muove denaro.
CREATE SEQUENCE ordini_numero;
CREATE TABLE ordini (
  id                   text PRIMARY KEY CHECK (id ~ '^ORD-[0-9]{4}-[0-9]{6,}$'),
  edizione_id          text NOT NULL REFERENCES edizioni (id),
  allievo_id           text NOT NULL REFERENCES allievi (id),
  importo_centesimi    integer NOT NULL CHECK (importo_centesimi > 0),
  metodo               text NOT NULL CHECK (metodo IN ('bonifico', 'online')),
  stato                text NOT NULL DEFAULT 'in_attesa' CHECK (stato IN ('in_attesa', 'pagato', 'annullato', 'rimborsato')),
  -- Copia al momento dell'ordine: corso e date, intestazione della fattura,
  -- condizioni di vendita accettate.
  dati                 jsonb NOT NULL,
  creato_il            timestamptz NOT NULL DEFAULT now(),
  scade_il             timestamptz NOT NULL,
  pagato_il            timestamptz,
  -- Riferimento del bonifico o codice della transazione online.
  riferimento          text,
  confermato_da        text,
  chiuso_il            timestamptz,
  motivo_chiusura      text,
  CHECK ((stato IN ('pagato', 'rimborsato')) = (pagato_il IS NOT NULL)),
  CHECK ((stato IN ('annullato', 'rimborsato')) = (chiuso_il IS NOT NULL))
);
CREATE UNIQUE INDEX ordini_uno_aperto ON ordini (edizione_id, allievo_id) WHERE stato = 'in_attesa';
-- La stessa transazione online non può pagare due ordini.
CREATE UNIQUE INDEX ordini_transazione ON ordini (riferimento) WHERE metodo = 'online' AND riferimento IS NOT NULL;
CREATE INDEX ordini_allievo ON ordini (allievo_id, creato_il);
CREATE INDEX ordini_stato ON ordini (stato, creato_il);

-- Gli ordini cambiano stato ma non si cancellano.
CREATE TRIGGER ordini_niente_delete
  BEFORE DELETE ON ordini
  FOR EACH ROW EXECUTE FUNCTION vieta_modifiche();
CREATE TRIGGER ordini_niente_truncate
  BEFORE TRUNCATE ON ordini
  FOR EACH STATEMENT EXECUTE FUNCTION vieta_modifiche();
