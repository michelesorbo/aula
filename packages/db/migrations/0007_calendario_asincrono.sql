-- Calendarizzazione delle attività online (CAM-06, REQUISITI-NORMATIVI.md,
-- bozza da validare): la fruizione va completata entro le 24:00 del settimo
-- giorno dalla calendarizzazione. La data è per edizione: la lezione appartiene
-- al corso e può essere calendarizzata in giorni diversi in edizioni diverse.

CREATE TABLE calendario_asincrono (
  edizione_id        text NOT NULL REFERENCES edizioni (id),
  lezione_id         uuid NOT NULL REFERENCES lezioni (id) ON DELETE CASCADE,
  calendarizzato_il  date NOT NULL,
  PRIMARY KEY (edizione_id, lezione_id)
);
CREATE INDEX calendario_asincrono_lezione ON calendario_asincrono (lezione_id);
