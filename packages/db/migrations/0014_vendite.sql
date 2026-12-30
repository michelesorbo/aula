-- Aula: recesso online, regime IVA e stato della fattura (docs/VENDITE.md).
-- Aula non emette fatture e non muove denaro: tiene i dati per farlo e le scadenze.

-- Il prezzo comprende sempre l'IVA. L'esenzione si decide corso per corso, con
-- il commercialista: per questo non c'è un valore predefinito che valga per tutti.
ALTER TABLE edizioni
  ADD COLUMN iva text NOT NULL DEFAULT 'da_decidere' CHECK (iva IN ('da_decidere', 'ordinaria', 'esente'));

-- Accesso chiuso dopo un recesso. La riga resta quando ci sono prove di
-- frequenza, che fanno parte del registro; senza prove l'iscrizione si cancella.
ALTER TABLE iscrizioni
  ADD COLUMN chiusa_il timestamptz;

ALTER TABLE ordini
  -- Data e ora in cui il recesso è stato trasmesso o ricevuto: da qui i 14 giorni per rimborsare.
  ADD COLUMN recesso_il          timestamptz,
  -- Contenuto della dichiarazione, canale e, se la segreteria l'ha respinto, il motivo.
  ADD COLUMN recesso             jsonb,
  -- Somma restituita. Vuota sugli ordini rimborsati prima di questa colonna: era il totale.
  ADD COLUMN rimborso_centesimi  integer,
  -- {"numero", "data"} oppure {"esclusa": "perché non serve"}. Vuoto = ancora da fare.
  ADD COLUMN fattura             jsonb,
  ADD COLUMN nota_credito        jsonb,
  ADD CONSTRAINT ordini_recesso CHECK ((recesso_il IS NULL) = (recesso IS NULL)),
  ADD CONSTRAINT ordini_rimborso CHECK (rimborso_centesimi IS NULL OR (stato = 'rimborsato' AND rimborso_centesimi BETWEEN 1 AND importo_centesimi));

-- Conferma dell'ordine e ricevuta del recesso: vanno mandate anche a chi ha
-- spento le notifiche, perché sono documenti del contratto.
ALTER TABLE posta_in_uscita DROP CONSTRAINT posta_in_uscita_tipo_check;
ALTER TABLE posta_in_uscita ADD CONSTRAINT posta_in_uscita_tipo_check
  CHECK (tipo IN ('invito', 'conferma_email', 'notifica', 'sollecito', 'conferma_ordine', 'ricevuta_recesso'));
