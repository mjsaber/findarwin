#!/bin/bash
# Wrapper script to start findarwin server
# Used by launchd to ensure stable process management

export PATH="/usr/local/bin:/usr/bin:/bin"
cd /Users/jun/code/findarwin/server
exec /usr/local/bin/npx tsx src/server.ts
