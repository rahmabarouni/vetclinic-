#!/bin/sh
# Commande de démarrage du conteneur (Render / Docker).
# On évite `&&` dans le `dockerCommand` de Render : il est mal interprété.
set -e

echo "Applying database migrations..."
npx prisma migrate deploy

echo "Starting API..."
exec node dist/server.js
