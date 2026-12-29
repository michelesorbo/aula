-- Dati demo di Aula. TUTTI INVENTATI: nomi, email e date non corrispondono a
-- persone o corsi reali. Codici e nomi: vedi STRUTTURA.md.
-- Data di riferimento della demo: 9 dicembre 2026 (vedi AULA_DATA_RIFERIMENTO).

INSERT INTO allievi (id, nome, email) VALUES
  ('ALL-0001', 'Ada Finta',      'ada.finta@example.test'),
  ('ALL-0002', 'Bruno Prova',    'bruno.prova@example.test'),
  ('ALL-0003', 'Carla Esempio',  'carla.esempio@example.test'),
  ('ALL-0004', 'Dario Campione', 'dario.campione@example.test');

INSERT INTO docenti (id, nome, email) VALUES
  ('DOC-0001', 'Elena Modello', 'elena.modello@example.test'),
  ('DOC-0002', 'Franco Saggio', 'franco.saggio@example.test');

INSERT INTO corsi (id, titolo, regione, tipo, regolamentato, ore_totali, test_previsti) VALUES
  ('CRS-DEMO-001', 'Sicurezza informatica di base',   'Piemonte', 'riconosciuto',   false, 24, 2),
  ('CRS-DEMO-002', 'Tecniche di vendita',             'Campania', 'autofinanziato', false, 40, 3),
  ('CRS-DEMO-003', 'Contabilità per piccole imprese', 'Calabria', 'finanziato',     false, 60, 4);

INSERT INTO edizioni (id, corso_id, docente_id, data_inizio, data_fine, stato) VALUES
  ('EDZ-DEMO-001-A', 'CRS-DEMO-001', 'DOC-0001', '2026-11-16', '2026-12-18', 'attiva'),
  ('EDZ-DEMO-002-A', 'CRS-DEMO-002', 'DOC-0002', '2026-11-23', '2027-01-29', 'attiva'),
  ('EDZ-DEMO-003-A', 'CRS-DEMO-003', 'DOC-0001', '2026-12-01', '2027-02-26', 'attiva');

INSERT INTO iscrizioni (edizione_id, allievo_id, iscritto_il) VALUES
  ('EDZ-DEMO-001-A', 'ALL-0001', '2026-11-10 10:00+01'),
  ('EDZ-DEMO-001-A', 'ALL-0002', '2026-11-11 15:30+01'),
  ('EDZ-DEMO-002-A', 'ALL-0002', '2026-11-18 09:00+01'),
  ('EDZ-DEMO-002-A', 'ALL-0003', '2026-11-19 12:00+01'),
  ('EDZ-DEMO-003-A', 'ALL-0001', '2026-11-25 11:00+01'),
  ('EDZ-DEMO-003-A', 'ALL-0004', '2026-11-26 17:45+01');

INSERT INTO sessioni_live (id, edizione_id, titolo, inizio_previsto, fine_prevista, chiusa_il) VALUES
  ('SES-DEMO-001-01', 'EDZ-DEMO-001-A', 'Minacce e phishing',
     '2026-12-01 09:00+01', '2026-12-01 11:00+01', '2026-12-01 11:01+01'),
  ('SES-DEMO-001-02', 'EDZ-DEMO-001-A', 'Password e autenticazione a più fattori',
     '2026-12-03 09:00+01', '2026-12-03 11:00+01', '2026-12-03 11:02+01'),
  ('SES-DEMO-002-01', 'EDZ-DEMO-002-A', 'Ascolto attivo e domande',
     '2026-12-02 14:00+01', '2026-12-02 17:00+01', '2026-12-02 17:00+01'),
  ('SES-DEMO-003-01', 'EDZ-DEMO-003-A', 'Partita doppia: le basi',
     '2026-12-04 09:00+01', '2026-12-04 12:00+01', '2026-12-04 12:05+01'),
  ('SES-DEMO-003-02', 'EDZ-DEMO-003-A', 'Fatturazione elettronica',
     '2026-12-15 09:00+01', '2026-12-15 12:00+01', NULL);

-- Casi voluti, utili in aula:
-- * ALL-0001 il 1/12 si collega anche dal telefono: i due collegamenti si
--   sovrappongono e non vanno contati due volte;
-- * ALL-0002 il 3/12 non esce: l'uscita la registra la chiusura della sessione;
-- * ALL-0003 il 2/12 entra con 35 minuti di ritardo, ALL-0002 esce 20 minuti prima;
-- * ALL-0004 non si è mai collegato.
INSERT INTO presenze_live (sessione_live_id, utente_esterno_id, tipo, avvenuto_il, origine) VALUES
  ('SES-DEMO-001-01', 'DOC-0001', 'ingresso', '2026-12-01 08:55+01', 'bbb'),
  ('SES-DEMO-001-01', 'ALL-0001', 'ingresso', '2026-12-01 08:58+01', 'bbb'),
  ('SES-DEMO-001-01', 'ALL-0002', 'ingresso', '2026-12-01 09:20+01', 'bbb'),
  ('SES-DEMO-001-01', 'ALL-0001', 'ingresso', '2026-12-01 09:40+01', 'bbb'),
  ('SES-DEMO-001-01', 'ALL-0001', 'uscita',   '2026-12-01 10:05+01', 'bbb'),
  ('SES-DEMO-001-01', 'ALL-0002', 'uscita',   '2026-12-01 10:30+01', 'bbb'),
  ('SES-DEMO-001-01', 'ALL-0001', 'uscita',   '2026-12-01 11:00+01', 'bbb'),
  ('SES-DEMO-001-01', 'DOC-0001', 'uscita',   '2026-12-01 11:01+01', 'bbb'),

  ('SES-DEMO-001-02', 'DOC-0001', 'ingresso', '2026-12-03 08:57+01', 'bbb'),
  ('SES-DEMO-001-02', 'ALL-0001', 'ingresso', '2026-12-03 09:01+01', 'bbb'),
  ('SES-DEMO-001-02', 'ALL-0002', 'ingresso', '2026-12-03 09:05+01', 'bbb'),
  ('SES-DEMO-001-02', 'ALL-0001', 'uscita',   '2026-12-03 09:50+01', 'bbb'),
  ('SES-DEMO-001-02', 'ALL-0001', 'ingresso', '2026-12-03 10:05+01', 'bbb'),
  ('SES-DEMO-001-02', 'ALL-0001', 'uscita',   '2026-12-03 11:00+01', 'bbb'),
  ('SES-DEMO-001-02', 'DOC-0001', 'uscita',   '2026-12-03 11:02+01', 'bbb'),
  ('SES-DEMO-001-02', 'ALL-0002', 'uscita',   '2026-12-03 11:02+01', 'chiusura-sessione'),

  ('SES-DEMO-002-01', 'DOC-0002', 'ingresso', '2026-12-02 13:55+01', 'bbb'),
  ('SES-DEMO-002-01', 'ALL-0002', 'ingresso', '2026-12-02 14:00+01', 'bbb'),
  ('SES-DEMO-002-01', 'ALL-0003', 'ingresso', '2026-12-02 14:35+01', 'bbb'),
  ('SES-DEMO-002-01', 'ALL-0002', 'uscita',   '2026-12-02 16:40+01', 'bbb'),
  ('SES-DEMO-002-01', 'ALL-0003', 'uscita',   '2026-12-02 17:00+01', 'bbb'),
  ('SES-DEMO-002-01', 'DOC-0002', 'uscita',   '2026-12-02 17:00+01', 'bbb'),

  ('SES-DEMO-003-01', 'DOC-0001', 'ingresso', '2026-12-04 08:50+01', 'bbb'),
  ('SES-DEMO-003-01', 'ALL-0001', 'ingresso', '2026-12-04 09:00+01', 'bbb'),
  ('SES-DEMO-003-01', 'ALL-0001', 'uscita',   '2026-12-04 12:00+01', 'bbb'),
  ('SES-DEMO-003-01', 'DOC-0001', 'uscita',   '2026-12-04 12:05+01', 'bbb');

-- I pacchetti demo sono già estratti nel repository.
INSERT INTO pacchetti_scorm (id, corso_id, titolo, versione, sco, cartella, importato_il) VALUES
  ('PKG-DEMO-001', 'CRS-DEMO-001', 'Password e autenticazione', '1.2',
   '[{"id": "RES-1", "titolo": "Password e autenticazione", "href": "index.html"}]',
   'fixtures/scorm/demo-sicurezza', '2026-11-12 10:00+01'),
  ('PKG-DEMO-002', 'CRS-DEMO-002', 'Gestire le obiezioni', '1.2',
   '[{"id": "RES-1", "titolo": "Gestire le obiezioni", "href": "index.html"}]',
   'fixtures/scorm/demo-vendita', '2026-11-20 10:00+01'),
  -- Corso calabrese: serve a provare la conferma della presenza (CAL-03).
  ('PKG-DEMO-003', 'CRS-DEMO-003', 'Il bilancio in breve', '1.2',
   '[{"id": "RES-1", "titolo": "Il bilancio in breve", "href": "index.html"}]',
   'fixtures/scorm/demo-contabilita', '2026-11-27 10:00+01');

-- CAM-06 (Campania): la lezione con PKG-DEMO-002 è calendarizzata il 23/11 (vedi
-- dati-demo-lms.sql), quindi va fruita entro le 24:00 del 30/11. Carla la segue
-- il 1/12, fuori termine; Bruno non la apre. La fruizione di Carla è prima del suo
-- ultimo accesso (2/12), così resta "inattiva da 7 giorni" alla data di riferimento.
INSERT INTO tentativi_scorm (id, pacchetto_id, allievo_id, edizione_id, stato, punteggio, cmi, iniziato_il, aggiornato_il) VALUES
  ('7a1c0000-0000-4000-8000-000000000001', 'PKG-DEMO-001', 'ALL-0001', 'EDZ-DEMO-001-A', 'superato', 90,
   '{"core": {"lesson_status": "passed", "score": {"raw": "90", "min": "0", "max": "100"}, "total_time": "00:18:30"}}',
   '2026-12-05 18:02+01', '2026-12-05 18:20+01'),
  ('7a1c0000-0000-4000-8000-000000000002', 'PKG-DEMO-001', 'ALL-0002', 'EDZ-DEMO-001-A', 'in_corso', NULL,
   '{"core": {"lesson_status": "incomplete", "lesson_location": "pagina-2", "total_time": "00:06:10"}, "suspend_data": "pagina=2"}',
   '2026-11-20 21:00+01', '2026-11-20 21:06+01'),
  ('7a1c0000-0000-4000-8000-000000000003', 'PKG-DEMO-002', 'ALL-0003', 'EDZ-DEMO-002-A', 'completato', NULL,
   '{"core": {"lesson_status": "completed", "total_time": "00:24:00"}}',
   '2026-12-01 21:10+01', '2026-12-01 21:34+01');

INSERT INTO eventi_fruizione (allievo_id, edizione_id, tentativo_id, tipo, avvenuto_il, dettagli) VALUES
  ('ALL-0002', 'EDZ-DEMO-001-A', '7a1c0000-0000-4000-8000-000000000002', 'avvio_sco',    '2026-11-20 21:00+01', '{}'),
  ('ALL-0002', 'EDZ-DEMO-001-A', '7a1c0000-0000-4000-8000-000000000002', 'commit_scorm', '2026-11-20 21:06+01', '{"stato": "in_corso"}'),
  ('ALL-0001', 'EDZ-DEMO-001-A', NULL, 'test_svolto', '2026-12-03 11:10+01', '{"origine": "verifica in aula"}'),
  ('ALL-0002', 'EDZ-DEMO-002-A', NULL, 'test_svolto', '2026-12-02 17:05+01', '{"origine": "verifica in aula"}'),
  ('ALL-0001', 'EDZ-DEMO-003-A', NULL, 'test_svolto', '2026-12-04 12:05+01', '{"origine": "verifica in aula"}'),
  ('ALL-0001', 'EDZ-DEMO-001-A', '7a1c0000-0000-4000-8000-000000000001', 'avvio_sco',    '2026-12-05 18:02+01', '{}'),
  ('ALL-0001', 'EDZ-DEMO-001-A', '7a1c0000-0000-4000-8000-000000000001', 'commit_scorm', '2026-12-05 18:10+01', '{"stato": "in_corso"}'),
  ('ALL-0001', 'EDZ-DEMO-001-A', '7a1c0000-0000-4000-8000-000000000001', 'commit_scorm', '2026-12-05 18:20+01', '{"stato": "superato", "punteggio": 90}'),
  ('ALL-0001', 'EDZ-DEMO-001-A', '7a1c0000-0000-4000-8000-000000000001', 'test_svolto',  '2026-12-05 18:20+01', '{"origine": "scorm", "pacchettoId": "PKG-DEMO-001"}'),
  ('ALL-0003', 'EDZ-DEMO-002-A', '7a1c0000-0000-4000-8000-000000000003', 'avvio_sco',    '2026-12-01 21:10+01', '{}'),
  ('ALL-0003', 'EDZ-DEMO-002-A', '7a1c0000-0000-4000-8000-000000000003', 'commit_scorm', '2026-12-01 21:22+01', '{"stato": "in_corso"}'),
  ('ALL-0003', 'EDZ-DEMO-002-A', '7a1c0000-0000-4000-8000-000000000003', 'commit_scorm', '2026-12-01 21:34+01', '{"stato": "completato"}');

INSERT INTO audit_log (attore, azione, dettagli) VALUES
  ('sistema', 'caricamento_dati_demo', '{"file": "packages/db/seed/dati-demo.sql"}');
