# Launchd-based Sync Scheduler

## Background

The current sync mechanism uses `node-cron` inside the server process to schedule daily syncs at 2am. This approach has a critical flaw: when macOS sleeps, the cron job doesn't fire because the Node.js event loop is suspended.

**Evidence:** Sync history shows gaps on days when the system was asleep at 2am:
- Jan 22 (8:54am) - startup sync ✓
- Jan 23 (2am) - missed (system asleep)
- Jan 24 (2am) - synced ✓
- Jan 25 (2am) - missed (system asleep)
- Jan 26 (2am) - synced ✓

## Goals

1. Reliable daily sync regardless of system sleep state
2. Server process managed by the OS (auto-start, auto-restart)
3. Simple, maintainable architecture

## Solution Overview

Replace `node-cron` with macOS `launchd`, which can wake the system from sleep to run scheduled tasks.

### Architecture

```
┌─────────────────────────────────────────────────────────┐
│                      launchd                            │
├─────────────────────────┬───────────────────────────────┤
│  Server Daemon          │  Sync Scheduler               │
│  - RunAtLoad: true      │  - StartCalendarInterval: 2am │
│  - KeepAlive: true      │  - Calls POST /api/sync       │
│  - Auto-restart         │  - Can wake from sleep        │
└─────────────────────────┴───────────────────────────────┘
                          │
                          ▼
                ┌─────────────────────┐
                │   Express Server    │
                │   POST /api/sync    │
                └─────────────────────┘
```

## Implementation

### 1. Add Sync API Endpoint

**File:** `server/src/routes/sync.route.ts`

```typescript
POST /api/sync
```

- Triggers `syncAccounts()` from simplefin.service
- Returns sync result (success/failure, counts)
- No authentication (localhost only)

**Response:**
```json
{
  "success": true,
  "accountsUpdated": 11,
  "historyRecordsCreated": 11,
  "transactionsCreated": 5,
  "timestamp": "2026-01-26T10:00:00.000Z"
}
```

### 2. Add SyncLog Table

Track sync history for debugging and monitoring.

**Schema addition:**
```prisma
model SyncLog {
  id                    String   @id @default(uuid())
  success               Boolean
  accountsUpdated       Int?
  historyRecordsCreated Int?
  transactionsCreated   Int?
  error                 String?
  trigger               String   // "startup" | "scheduled" | "manual"
  createdAt             DateTime @default(now())
}
```

### 3. Create Launchd Plist Files

**Location:** `~/Library/LaunchAgents/`

#### Server Daemon: `com.findarwin.server.plist`

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.findarwin.server</string>
    <key>ProgramArguments</key>
    <array>
        <string>/usr/local/bin/npx</string>
        <string>tsx</string>
        <string>/Users/jun/code/findarwin/server/src/server.ts</string>
    </array>
    <key>WorkingDirectory</key>
    <string>/Users/jun/code/findarwin/server</string>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>StandardOutPath</key>
    <string>/Users/jun/code/findarwin/server/logs/server.log</string>
    <key>StandardErrorPath</key>
    <string>/Users/jun/code/findarwin/server/logs/server.error.log</string>
</dict>
</plist>
```

#### Sync Scheduler: `com.findarwin.sync.plist`

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.findarwin.sync</string>
    <key>ProgramArguments</key>
    <array>
        <string>/usr/bin/curl</string>
        <string>-X</string>
        <string>POST</string>
        <string>http://localhost:3001/api/sync</string>
    </array>
    <key>StartCalendarInterval</key>
    <dict>
        <key>Hour</key>
        <integer>2</integer>
        <key>Minute</key>
        <integer>0</integer>
    </dict>
    <key>StandardOutPath</key>
    <string>/Users/jun/code/findarwin/server/logs/sync.log</string>
    <key>StandardErrorPath</key>
    <string>/Users/jun/code/findarwin/server/logs/sync.error.log</string>
</dict>
</plist>
```

### 4. Remove node-cron

- Delete `server/src/scheduler.ts`
- Remove `node-cron` from package.json
- Keep startup sync in `server.ts` (useful for catch-up after downtime)

### 5. Installation Script

**File:** `scripts/install-launchd.sh`

```bash
#!/bin/bash
# Installs launchd services for findarwin

PLIST_DIR=~/Library/LaunchAgents
LOG_DIR=/Users/jun/code/findarwin/server/logs

mkdir -p "$LOG_DIR"

# Copy plist files
cp scripts/com.findarwin.server.plist "$PLIST_DIR/"
cp scripts/com.findarwin.sync.plist "$PLIST_DIR/"

# Load services
launchctl load "$PLIST_DIR/com.findarwin.server.plist"
launchctl load "$PLIST_DIR/com.findarwin.sync.plist"

echo "Services installed and started"
```

## Migration Steps

1. Implement sync API endpoint
2. Add SyncLog model and migration
3. Create plist files in `scripts/`
4. Create install/uninstall scripts
5. Update startup sync to log to SyncLog
6. Remove node-cron scheduler
7. Test manually with `curl -X POST localhost:3001/api/sync`
8. Install launchd services
9. Verify next 2am sync works

## Rollback

If issues arise:
```bash
launchctl unload ~/Library/LaunchAgents/com.findarwin.server.plist
launchctl unload ~/Library/LaunchAgents/com.findarwin.sync.plist
```

Then start server manually and re-enable node-cron if needed.

## Future Considerations

- Add health check endpoint for monitoring
- Notification on sync failure (email/push)
- Web UI to view SyncLog history
- Support for manual sync trigger from UI
