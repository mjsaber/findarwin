#!/bin/bash
# Wrapper script to start findarwin server
# Used by launchd to ensure stable process management
# Always runs in PROD mode (uses prod.db from .env)

export PATH="/usr/local/bin:/usr/bin:/bin"
cd /Users/jun/code/findarwin/server

# Source .env so DATABASE_URL points to prod.db
set -a
source .env
set +a

exec /usr/local/bin/npx tsx src/server.ts
