-- CAL-03 (REQUISITI-NORMATIVI.md, bozza da validare): richiesta periodica di
-- conferma della presenza dentro i contenuti SCORM. DGR Calabria 133/2022,
-- All. 2, art. 4 c. 2 lett. d: il pop-up blocca l'avanzamento del tempo finché
-- l'allievo non ci clicca sopra. Le lezioni di Aula usano già 'verifica_presenza'.
--
-- Nuovi tipi di evento in `eventi_fruizione`, che resta in sola aggiunta. Come
-- per gli altri eventi, `avvenuto_il` è l'orologio del server.
--   verifica_presenza_mostrata    la richiesta è comparsa.
--                                 dettagli: { ogniSecondi, rispostaEntroSecondi }
--   verifica_presenza_confermata  l'allievo ha cliccato.
--                                 dettagli: { mostrataId, secondiAttesa, inRitardo }
--   verifica_presenza_mancata     nessun clic entro il tempo di risposta.
--                                 dettagli: { mostrataId, rilevataDa: "browser" | "server" }

ALTER TABLE eventi_fruizione
  DROP CONSTRAINT eventi_fruizione_tipo_check,
  ADD CONSTRAINT eventi_fruizione_tipo_check CHECK (tipo IN (
    'avvio_sco', 'commit_scorm', 'test_svolto',
    'avvio_lezione', 'attivita_lezione', 'verifica_presenza', 'completamento_lezione', 'consegna_compito',
    'verifica_presenza_mostrata', 'verifica_presenza_confermata', 'verifica_presenza_mancata'));

-- Lo stato della richiesta si legge per tentativo: l'ultima mostrata e le risposte successive.
CREATE INDEX eventi_fruizione_tentativo ON eventi_fruizione (tentativo_id, id) WHERE tentativo_id IS NOT NULL;
