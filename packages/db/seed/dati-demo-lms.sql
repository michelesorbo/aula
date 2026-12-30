-- Dati demo del LMS (moduli, lezioni, esercizi, un'edizione conclusa).
-- TUTTI INVENTATI. Si carica dopo dati-demo.sql.

-- Codici fiscali impossibili (giorno 00): non possono appartenere a nessuno.
UPDATE allievi SET codice_fiscale = 'FNTDAA00A00Z000X', data_nascita = '1990-01-01', luogo_nascita = 'Città Inventata' WHERE id = 'ALL-0001';
UPDATE allievi SET codice_fiscale = 'PRVBRN00A00Z000X' WHERE id = 'ALL-0002';
UPDATE allievi SET codice_fiscale = 'SMPCRL00A00Z000X', data_nascita = '1988-05-12', luogo_nascita = 'Borgo Esempio' WHERE id = 'ALL-0003';

INSERT INTO utenti (id, ruolo, nome, email) VALUES
  ('AMM-DEMO', 'amministratore', 'Segreteria (demo)', 'segreteria@example.test'),
  ('ISP-DEMO', 'ispettore', 'Ispettore regionale (demo)', 'ispettore@example.test');

INSERT INTO impostazioni (chiave, valore) VALUES
  ('ente', '{"nome": "Ente di formazione Esempio", "sede": "Città Inventata", "codiceFiscale": "00000000000", "legaleRappresentante": "Gino Inventato", "email": "segreteria@example.test", "telefono": "000 0000000"}');

-- I consensi sono già dati: in aula si entra direttamente nei corsi.
INSERT INTO consensi (utente_id, documento, versione)
  SELECT id, documento, 1 FROM allievi CROSS JOIN (VALUES ('privacy'), ('condizioni')) AS d (documento);

UPDATE corsi SET tema = 'blu',
  descrizione = 'Riconoscere le minacce più comuni e proteggere account, dispositivi e dati sul lavoro.',
  obiettivi = E'- Riconoscere un tentativo di phishing\n- Usare password robuste e la verifica in due passaggi\n- Sapere a chi segnalare un incidente'
  WHERE id = 'CRS-DEMO-001';
UPDATE corsi SET tema = 'corallo', descrizione = 'Dall''ascolto del cliente alla chiusura della trattativa.' WHERE id = 'CRS-DEMO-002';
UPDATE corsi SET tema = 'verde', descrizione = 'Le basi della contabilità per chi gestisce una piccola impresa.', presa_visione = true WHERE id = 'CRS-DEMO-003';

-- Corso 1 ---------------------------------------------------------------------

INSERT INTO moduli (id, corso_id, titolo, posizione) VALUES
  ('10000000-0000-4000-8000-000000000001', 'CRS-DEMO-001', 'Riconoscere le minacce', 1),
  ('10000000-0000-4000-8000-000000000002', 'CRS-DEMO-001', 'Proteggere gli account', 2);

INSERT INTO quiz (id, corso_id, tipo, soglia, tentativi_massimi, tempo_minuti, mescola_domande, mostra_soluzioni, istruzioni) VALUES
  ('20000000-0000-4000-8000-000000000001', 'CRS-DEMO-001', 'esercizio', 60, NULL, NULL, false, 'dopo_invio', 'Puoi ripetere l''esercizio quante volte vuoi.'),
  ('20000000-0000-4000-8000-000000000002', 'CRS-DEMO-001', 'verifica_finale', 70, 3, 30, true, 'dopo_superamento', 'Hai 30 minuti e tre tentativi.');

INSERT INTO domande (quiz_id, tipo, testo, spiegazione, punti, dati, posizione) VALUES
  ('20000000-0000-4000-8000-000000000001', 'scelta_singola', 'Ricevi un''email urgente dalla "banca" con un link. Cosa fai?',
   'Aprire il sito a mano evita i collegamenti falsi.', 1,
   '{"opzioni": [{"id": "k3f9", "testo": "Apro il sito della banca scrivendo io l''indirizzo"}, {"id": "a81c", "testo": "Clicco e controllo se il sito sembra vero"}, {"id": "p07d", "testo": "Rispondo chiedendo conferma"}], "corrette": ["k3f9"]}', 1),
  ('20000000-0000-4000-8000-000000000001', 'vero_falso', 'Un mittente conosciuto garantisce che il messaggio sia sicuro.',
   'L''indirizzo si può falsificare e un account può essere stato violato.', 1, '{"corretta": false}', 2),
  ('20000000-0000-4000-8000-000000000001', 'abbinamento', 'Abbina ogni minaccia al canale che usa.', '', 2,
   '{"coppie": [{"id": "s1x", "idDestra": "t9q", "sinistra": "Phishing", "destra": "Email"}, {"id": "s2x", "idDestra": "b4m", "sinistra": "Smishing", "destra": "SMS"}, {"id": "s3x", "idDestra": "n2w", "sinistra": "Vishing", "destra": "Telefono"}]}', 3),
  ('20000000-0000-4000-8000-000000000002', 'scelta_multipla', 'Quali sono segnali tipici del phishing?', '', 2,
   '{"opzioni": [{"id": "u5r", "testo": "Tono urgente o minaccioso"}, {"id": "c2k", "testo": "Richiesta di password o codici"}, {"id": "h8z", "testo": "Presenza del logo aziendale"}, {"id": "e1y", "testo": "Indirizzo del link diverso da quello ufficiale"}], "corrette": ["u5r", "c2k", "e1y"]}', 1),
  ('20000000-0000-4000-8000-000000000002', 'completamento', 'La verifica in due passaggi aggiunge alla password un secondo ____.', '', 1, '{"accettate": ["fattore", "fattore di autenticazione"]}', 2),
  ('20000000-0000-4000-8000-000000000002', 'ordinamento', 'Metti in ordine cosa fare dopo aver cliccato un link sospetto.', '', 2,
   '{"elementi": [{"id": "w7a", "testo": "Scollegare il dispositivo dalla rete"}, {"id": "d3v", "testo": "Avvisare il referente informatico"}, {"id": "m6b", "testo": "Cambiare le password da un altro dispositivo"}]}', 3),
  ('20000000-0000-4000-8000-000000000002', 'numerica', 'Quanti caratteri deve avere almeno una password su Aula?', '', 1, '{"valore": 12, "tolleranza": 0}', 4),
  ('20000000-0000-4000-8000-000000000002', 'aperta', 'Descrivi un caso di phishing che hai visto o potresti ricevere, e come lo riconosceresti.', '', 2,
   '{"traccia": "Cita almeno due segnali: urgenza, link diverso, richiesta di dati."}', 5);

INSERT INTO lezioni (id, modulo_id, titolo, tipo, posizione, pubblicata, durata_minuti, blocchi, quiz_id, pacchetto_id) VALUES
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Che cos''è il phishing', 'contenuto', 1, true, 15,
   '[{"id": "b1", "tipo": "testo", "testo": "Il **phishing** è un messaggio che finge di arrivare da qualcuno di cui ti fidi per farti consegnare password, codici o denaro."},
     {"id": "b2", "tipo": "titolo", "testo": "I segnali da cercare"},
     {"id": "b3", "tipo": "testo", "testo": "- Tono urgente: *entro 24 ore il conto sarà bloccato*\n- Richiesta di password o codici\n- Link con un indirizzo diverso da quello ufficiale"},
     {"id": "b4", "tipo": "riquadro", "stile": "attenzione", "testo": "Nessuna banca e nessun ufficio ti chiede la password per email o al telefono."},
     {"id": "b5", "tipo": "domanda", "testo": "Un SMS dice che un pacco è fermo e chiede 1 euro. È un segnale di truffa?", "opzioni": [{"id": "o1", "testo": "Sì", "corretta": true}, {"id": "o2", "testo": "No", "corretta": false}], "spiegazione": "Il piccolo pagamento serve a rubare i dati della carta."},
     {"id": "b6", "tipo": "espandibile", "titolo": "Ho già cliccato: cosa faccio?", "testo": "1. Scollega il dispositivo dalla rete\n2. Avvisa il referente informatico\n3. Cambia le password da un altro dispositivo"}]', NULL, NULL),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Esercizio: riconosci la truffa', 'quiz', 2, true, 10, '[]', '20000000-0000-4000-8000-000000000001', NULL),
  ('30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 'Password e autenticazione', 'scorm', 1, true, 20, '[]', NULL, 'PKG-DEMO-001'),
  ('30000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000002', 'Compito: controlla i tuoi account', 'compito', 2, true, 20,
   '[{"id": "c1", "tipo": "testo", "testo": "Scegli tre account che usi per lavoro e scrivi per ciascuno:\n- se la password è unica\n- se la verifica in due passaggi è attiva\n\nNon scrivere le password."}]', NULL, NULL),
  ('30000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000002', 'Verifica finale', 'quiz', 3, true, 30, '[]', '20000000-0000-4000-8000-000000000002', NULL);
UPDATE lezioni SET obbligatoria = false WHERE id = '30000000-0000-4000-8000-000000000004';

-- Corsi 2 e 3 -------------------------------------------------------------------

INSERT INTO moduli (id, corso_id, titolo, posizione) VALUES
  ('10000000-0000-4000-8000-000000000003', 'CRS-DEMO-002', 'L''ascolto del cliente', 1),
  ('10000000-0000-4000-8000-000000000004', 'CRS-DEMO-003', 'Partita doppia', 1);
INSERT INTO lezioni (modulo_id, titolo, tipo, posizione, pubblicata, durata_minuti, minuti_minimi, blocchi) VALUES
  ('10000000-0000-4000-8000-000000000003', 'Domande aperte e domande chiuse', 'contenuto', 1, true, 10, 0,
   '[{"id": "v1", "tipo": "testo", "testo": "Una **domanda aperta** fa parlare il cliente; una **domanda chiusa** conferma un dettaglio. All''inizio servono le prime, alla fine le seconde."}]'),
  ('10000000-0000-4000-8000-000000000004', 'Dare e avere', 'contenuto', 1, true, 15, 5,
   '[{"id": "p1", "tipo": "testo", "testo": "Ogni operazione si registra due volte: una in **dare** e una in **avere**, per lo stesso importo."}, {"id": "p2", "tipo": "riquadro", "stile": "esempio", "testo": "Compro cancelleria per 50 euro in contanti: 50 in dare su Cancelleria, 50 in avere su Cassa."}]');

INSERT INTO lezioni (id, modulo_id, titolo, tipo, posizione, pubblicata, durata_minuti, pacchetto_id) VALUES
  ('30000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000003', 'Gestire le obiezioni', 'scorm', 2, true, 25, 'PKG-DEMO-002'),
  ('30000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000004', 'Il bilancio in breve', 'scorm', 2, true, 20, 'PKG-DEMO-003');

-- Campania: attività online da seguire entro il settimo giorno (CAM-06).
INSERT INTO calendario_asincrono (edizione_id, lezione_id, calendarizzato_il) VALUES
  ('EDZ-DEMO-002-A', '30000000-0000-4000-8000-000000000006', '2026-11-23');

-- Attività già svolte ---------------------------------------------------------------

INSERT INTO progressi_lezioni (lezione_id, allievo_id, edizione_id, iniziata_il, completata_il) VALUES
  ('30000000-0000-4000-8000-000000000001', 'ALL-0001', 'EDZ-DEMO-001-A', '2026-12-05 17:40+01', '2026-12-05 17:58+01');
INSERT INTO consegne (lezione_id, allievo_id, edizione_id, testo, inviata_il) VALUES
  ('30000000-0000-4000-8000-000000000004', 'ALL-0001', 'EDZ-DEMO-001-A',
   'Posta aziendale: password unica, verifica attiva. Gestionale: password unica, verifica da attivare. Cloud: password riusata, la cambio oggi.', '2026-12-06 10:15+01');
INSERT INTO avvisi (edizione_id, titolo, testo, autore_id, pubblicato_il) VALUES
  ('EDZ-DEMO-001-A', 'Verifica finale entro il 18 dicembre', 'La verifica finale è aperta. Prima di iniziarla completate tutte le lezioni.', 'DOC-0001', '2026-12-07 09:00+01');
INSERT INTO discussioni (id, edizione_id, tipo, titolo, autore_id, creata_il, aggiornata_il) VALUES
  ('40000000-0000-4000-8000-000000000001', 'EDZ-DEMO-001-A', 'forum', 'Quale gestore di password usate?', 'ALL-0002', '2026-12-04 18:00+01', '2026-12-04 19:10+01');
INSERT INTO messaggi (discussione_id, autore_id, testo, inviato_il) VALUES
  ('40000000-0000-4000-8000-000000000001', 'ALL-0002', 'Sto cercando un gestore semplice da usare anche dal telefono. Consigli?', '2026-12-04 18:00+01'),
  ('40000000-0000-4000-8000-000000000001', 'DOC-0001', 'Ne parliamo nella prossima lezione. Intanto verificate quale è approvato nella vostra azienda.', '2026-12-04 19:10+01');

-- Edizione conclusa di ottobre, con le presenze registrate a mano dal docente:
-- serve a provare il rilascio di un attestato (Carla Esempio ha i requisiti).
INSERT INTO edizioni (id, corso_id, docente_id, data_inizio, data_fine, stato) VALUES
  ('EDZ-DEMO-001-0', 'CRS-DEMO-001', 'DOC-0001', '2026-10-05', '2026-10-16', 'conclusa');
INSERT INTO iscrizioni (edizione_id, allievo_id, iscritto_il) VALUES ('EDZ-DEMO-001-0', 'ALL-0003', '2026-09-28 10:00+02');
INSERT INTO sessioni_live (id, edizione_id, titolo, inizio_previsto, fine_prevista, chiusa_il, modalita, piattaforma, luogo)
  SELECT 'SES-DEMO-001-0-' || n, 'EDZ-DEMO-001-0', 'Giornata ' || n, (g || ' 09:00+02')::timestamptz, (g || ' 15:00+02')::timestamptz,
         (g || ' 15:00+02')::timestamptz, 'presenza', '', 'Aula 1'
    FROM (VALUES (1, '2026-10-05'), (2, '2026-10-07'), (3, '2026-10-12'), (4, '2026-10-14')) AS t (n, g);
INSERT INTO presenze_live (sessione_live_id, utente_esterno_id, tipo, avvenuto_il, origine, registrato_da)
  SELECT s.id, 'ALL-0003', t.tipo, CASE t.tipo WHEN 'ingresso' THEN s.inizio_previsto ELSE s.fine_prevista END, 'registro', 'DOC-0001'
    FROM sessioni_live s CROSS JOIN (VALUES ('ingresso'), ('uscita')) AS t (tipo) WHERE s.edizione_id = 'EDZ-DEMO-001-0';
INSERT INTO progressi_lezioni (lezione_id, allievo_id, edizione_id, iniziata_il, completata_il)
  SELECT id, 'ALL-0003', 'EDZ-DEMO-001-0', '2026-10-15 10:00+02', '2026-10-15 11:00+02' FROM lezioni
   WHERE modulo_id IN ('10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002');
INSERT INTO tentativi_quiz (quiz_id, allievo_id, edizione_id, numero, stato, domande, soglia, punteggio, iniziato_il, inviato_il) VALUES
  ('20000000-0000-4000-8000-000000000002', 'ALL-0003', 'EDZ-DEMO-001-0', 1, 'superato', '[]', 70, 87.5, '2026-10-15 11:00+02', '2026-10-15 11:20+02');
