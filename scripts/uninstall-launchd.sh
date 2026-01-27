#!/bin/bash
# Uninstalls launchd services for findarwin

PLIST_DIR=~/Library/LaunchAgents

echo "Uninstalling findarwin launchd services..."

# Unload services
launchctl unload "$PLIST_DIR/com.findarwin.server.plist" 2>/dev/null || true
launchctl unload "$PLIST_DIR/com.findarwin.sync.plist" 2>/dev/null || true

# Remove plist files
rm -f "$PLIST_DIR/com.findarwin.server.plist"
rm -f "$PLIST_DIR/com.findarwin.sync.plist"

echo "✓ Services uninstalled"
echo ""
echo "Note: Log files in /Users/jun/code/findarwin/server/logs/ were not removed"
