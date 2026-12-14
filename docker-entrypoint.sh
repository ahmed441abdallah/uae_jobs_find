#!/bin/sh
set -e

# Apply database migrations before starting (app and worker both run this;
# `migrate deploy` is idempotent and safe to run concurrently).
if [ "$RUN_MIGRATIONS" != "false" ]; then
  echo "Running prisma migrate deploy..."
  npx prisma migrate deploy
fi

exec "$@"
