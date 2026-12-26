#!/bin/sh
# Apply migrations, create your own Super Admin if one is configured, load the synthetic demo data
# once, then start the API. In this order, because the demo admin is created only without another one.
set -e
echo "Running database migrations..."
node node_modules/typeorm/cli.js -d dist/database/data-source.js migration:run
if [ -n "$ADMIN_EMAIL" ] && [ -n "$ADMIN_PASSWORD" ]; then
  node dist/database/seeds/seed-admin.js
fi
echo "Seeding demo data (skipped when it is already loaded or SEED_DEMO_PASSWORD is not set)..."
node dist/database/seeds/seed.js
echo "Starting SRTD API..."
exec node dist/main.js
