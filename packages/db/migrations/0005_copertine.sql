-- Aula: immagine di copertina dei corsi.

-- 'copertina': la vede chiunque, anche nel catalogo pubblico, se il corso non è in bozza.
ALTER TABLE file_caricati
  DROP CONSTRAINT file_caricati_uso_check,
  ADD CONSTRAINT file_caricati_uso_check CHECK (uso IN ('materiale', 'consegna', 'copertina'));

-- Vuoto = si usa il colore del corso. Un corso duplicato usa lo stesso file.
ALTER TABLE corsi ADD COLUMN copertina_id uuid REFERENCES file_caricati (id);
CREATE INDEX corsi_copertina ON corsi (copertina_id) WHERE copertina_id IS NOT NULL;
