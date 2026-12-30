-- Dati demo del catalogo: iscrizione autonoma e corsi a pagamento.
-- TUTTI INVENTATI. Si carica dopo dati-demo-lms.sql.

-- L'IBAN ha la forma giusta ma la banca 00000 non esiste: non può ricevere denaro.
INSERT INTO impostazioni (chiave, valore) VALUES
  ('vendite', '{"registrazioneAperta": true, "intestatarioConto": "Ente di formazione Esempio", "iban": "IT30L0000000000000000000000", "giorniPagamento": 7, "notaPrezzi": "Prezzi dimostrativi."}');

INSERT INTO edizioni (id, corso_id, docente_id, data_inizio, data_fine, stato, iscrizione, prezzo_centesimi, iva, iscrizioni_al, posti_massimi) VALUES
  -- A pagamento e già in corso: chi paga comincia subito, da solo.
  ('EDZ-DEMO-001-B', 'CRS-DEMO-001', 'DOC-0001', '2026-12-01', '2027-12-31', 'attiva',      'autonoma',  4900, 'ordinaria',   NULL,         NULL),
  -- A pagamento, con una data di partenza e posti limitati.
  ('EDZ-DEMO-002-B', 'CRS-DEMO-002', 'DOC-0002', '2027-02-01', '2027-04-30', 'pianificata', 'autonoma', 29000, 'esente',      '2027-01-25', 12),
  -- Gratuita: corso finanziato.
  ('EDZ-DEMO-003-B', 'CRS-DEMO-003', 'DOC-0001', '2026-12-01', '2027-12-31', 'attiva',      'autonoma',     0, 'da_decidere', NULL,         NULL);

-- Un bonifico da registrare, per provare la parte della segreteria.
INSERT INTO ordini (id, edizione_id, allievo_id, importo_centesimi, metodo, dati, scade_il) VALUES
  ('ORD-2026-000001', 'EDZ-DEMO-002-B', 'ALL-0001', 29000, 'bonifico',
   '{"corso": "Tecniche di vendita", "dataInizio": "2027-02-01", "dataFine": "2027-04-30", "intestazione": {"tipo": "persona", "nome": "Ada Finta", "codiceFiscale": "FNTDAA00A00Z000X", "partitaIva": "", "indirizzo": "Via Inventata 1", "cap": "00000", "comune": "Città Inventata", "provincia": "XX", "recapito": ""}, "condizioni": {"versione": 1, "testo": "Testo di esempio."}, "iva": {"regime": "esente", "aliquota": 0, "imponibile_centesimi": 29000, "imposta_centesimi": 0}, "recesso": {"versione": 1, "testo": "Testo di esempio."}, "avvioAnticipato": false}',
   now() + interval '7 days');
SELECT setval('ordini_numero', 1);
