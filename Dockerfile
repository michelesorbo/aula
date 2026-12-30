# Immagine di Aula per la messa in esercizio: la stessa per app web, worker e
# preparazione del database (cambia solo il comando, vedi docker-compose.produzione.yml).
FROM node:22-bookworm-slim AS costruzione
WORKDIR /aula
COPY package.json package-lock.json .npmrc ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY apps/mcp-formazione/package.json apps/mcp-formazione/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
RUN npm ci
COPY . .
# La build scarica i caratteri tipografici da Google: la rete serve solo qui.
RUN NEXT_TELEMETRY_DISABLED=1 npm run build && npm prune --omit=dev && rm -rf apps/web/.next/cache

FROM restic/restic:0.18.1 AS restic

FROM node:22-bookworm-slim
# A restic, per la copia fuori sede, servono i certificati di sistema.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=restic /usr/bin/restic /usr/local/bin/restic
COPY --from=costruzione /aula /aula
WORKDIR /aula
# Il codice resta di root: l'utente `node` scrive solo qui.
RUN mkdir -p /dati /backup apps/web/.next/cache && chown node:node /dati /backup apps/web/.next/cache
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    AULA_RADICE=/aula \
    CARTELLA_FILE=/dati/file \
    CARTELLA_SCORM=/dati/scorm \
    AULA_CARTELLA_BACKUP=/backup
USER node
CMD ["node", "apps/worker/src/index.ts"]
