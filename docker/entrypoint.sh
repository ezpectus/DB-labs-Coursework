#!/bin/sh
set -e
echo "applying migrations..."
node node_modules/prisma/build/index.js migrate deploy
echo "starting api..."
exec node dist/src/server.js
