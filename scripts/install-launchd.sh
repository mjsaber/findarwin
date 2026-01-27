#!/bin/bash
# Installs launchd services for findarwin

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLIST_DIR=~/Library/LaunchAgents
LOG_DIR=/Users/jun/code/findarwin/server/logs

echo "Installing findarwin launchd services..."

# Create log directory
mkdir -p "$LOG_DIR"

# Stop existing services if running
launchctl unload "$PLIST_DIR/com.findarwin.server.plist" 2>/dev/null || true
launchctl unload "$PLIST_DIR/com.findarwin.sync.plist" 2>/dev/null || true

# Copy plist files
cp "$SCRIPT_DIR/com.findarwin.server.plist" "$PLIST_DIR/"
cp "$SCRIPT_DIR/com.findarwin.sync.plist" "$PLIST_DIR/"

# Load services
launchctl load "$PLIST_DIR/com.findarwin.server.plist"
launchctl load "$PLIST_DIR/com.findarwin.sync.plist"

echo "✓ Services installed and started"
echo ""
echo "Server daemon: com.findarwin.server"
echo "Sync scheduler: com.findarwin.sync (runs daily at 2am)"
echo ""
echo "Logs:"
echo "  Server: $LOG_DIR/server.log"
echo "  Sync:   $LOG_DIR/sync.log"
echo ""
echo "To check status: launchctl list | grep findarwin"
echo "To uninstall: ./scripts/uninstall-launchd.sh"
