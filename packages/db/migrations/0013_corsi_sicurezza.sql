-- Aula: corsi sulla sicurezza sul lavoro (Accordo Stato-Regioni 59/CSR del 17.4.2025).
-- Vedi docs/CORSI-SICUREZZA.md.

ALTER TABLE corsi
  -- Il corso segue l'Accordo: le regole qui sotto non si possono spegnere.
  ADD COLUMN sicurezza_lavoro  boolean NOT NULL DEFAULT false,
  -- Scheda progettuale (parte IV, 3.3.4): ciò che Aula non può ricavare da sola.
  -- Forma in core/didattica/corsi.ts, tipo `Progetto`.
  ADD COLUMN progetto          jsonb NOT NULL DEFAULT '{}',
  -- ASR-03: almeno il 90% di frequenza, controllato prima della verifica finale.
  -- ASR-08: presa visione della scheda, per i corsi in tutto o in parte e-learning.
  ADD CONSTRAINT corsi_regole_sicurezza CHECK (
    NOT sicurezza_lavoro
    OR (soglia_frequenza >= 90 AND verifica_con_frequenza AND (presa_visione OR modalita IN ('presenza', 'videoconferenza')))
  );
