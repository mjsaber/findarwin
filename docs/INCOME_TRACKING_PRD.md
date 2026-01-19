# Balance Trend Tracking Feature - Product Requirements Document

## Overview

Add time-series balance tracking to the Dashboard, showing balance trends per label. Implement automated 24-hour sync to accumulate historical data.

## User Stories

1. As a user, I want to see how my account balances change over time, grouped by label
2. As a user, I want the system to automatically sync my accounts daily so I don't have to manually trigger syncs
3. As a user, I want to see trend graphs for each of my labels (e.g., "Retirement", "Emergency Fund")

## Feature Requirements

### Dashboard UI Changes

1. **Balance Trend Section**
   - Display one line chart per label
   - Each chart shows the **combined total balance** of all accounts in that label over time
   - X-axis: Date/time
   - Y-axis: Balance amount (formatted with currency)
   - Show data points for each sync timestamp
   - **Unlabeled accounts do NOT get a graph** - only labeled accounts are shown

2. **Chart Interactions**
   - Hover to see exact balance and date
   - Responsive design (charts resize on mobile)

3. **Empty States**
   - Labels with no accounts: "No accounts assigned to this label"
   - Labels with accounts but insufficient history (<2 data points): "Collecting data... trend will appear after more syncs"

### Backend Changes

1. **New API Endpoint: `GET /labels/:id/history`**
   - Returns aggregated balance history for all accounts in a label
   - Query params: `startDate`, `endDate` (optional, defaults to all time)
   - Response: `{ labelId, labelName, history: [{ timestamp, totalBalance }] }`

2. **New API Endpoint: `GET /labels/history`**
   - Returns aggregated balance history for ALL labels in one call (excludes unlabeled accounts)
   - Response: `{ labels: [{ labelId, labelName, history: [{ timestamp, totalBalance }] }] }`

3. **Sync Logic Changes**
   - **Deduplication**: Before storing BalanceHistory, check if last sync was within 24 hours
     - If within 24h: Update account balance but do NOT create new BalanceHistory record
     - If over 24h (or no previous history): Create new BalanceHistory record
   - **Server startup sync**: Automatically trigger sync when server starts
     - Same 24h deduplication logic applies
     - Ensures fresh data after server restart/deployment

4. **Scheduled Sync (node-cron)**
   - Run SimpleFIN sync automatically every 24 hours
   - Default schedule: Once daily at 2:00 AM local server time
   - Same 24h deduplication logic applies
   - Log sync results (success/failure, accounts synced, history records created/skipped)
   - Manual sync option in Integration page remains available

### Data Model

No schema changes required. Existing models support this feature:
- `BalanceHistory` already stores timestamped balance snapshots per account
- `Label` → `Account` → `BalanceHistory` relationship enables aggregation

### Data Retention

- Keep all historical data indefinitely
- No automatic cleanup/pruning

## Technical Specification

### Tech Stack (No Changes)

- **Frontend**: React 18 + Vite + Tailwind CSS + Chart.js (already installed)
- **Backend**: Express 5 + Prisma + SQLite
- **New dependency**: `node-cron` for scheduled sync

### Sync Deduplication Logic

```typescript
// Pseudocode for sync with deduplication
async function syncAccount(account) {
  // Always update current balance
  await prisma.account.update({ balance: newBalance });

  // Check last history record for this account
  const lastHistory = await prisma.balanceHistory.findFirst({
    where: { accountId: account.id },
    orderBy: { timestamp: 'desc' }
  });

  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

  // Only create history if no previous record OR last record is older than 24h
  if (!lastHistory || lastHistory.timestamp < twentyFourHoursAgo) {
    await prisma.balanceHistory.create({
      data: { accountId: account.id, balance: newBalance }
    });
  }
}
```

### API Specifications

#### GET /labels/history

```typescript
// Request
GET /labels/history?startDate=2024-01-01&endDate=2024-12-31

// Response
{
  "labels": [
    {
      "labelId": "uuid",
      "labelName": "Retirement",
      "history": [
        { "timestamp": "2024-01-15T02:00:00Z", "totalBalance": 45000.00 },
        { "timestamp": "2024-01-16T02:00:00Z", "totalBalance": 45120.50 }
      ]
    }
  ]
}
```

#### GET /labels/:id/history

```typescript
// Request
GET /labels/abc123/history

// Response
{
  "labelId": "abc123",
  "labelName": "Emergency Fund",
  "history": [
    { "timestamp": "2024-01-15T02:00:00Z", "totalBalance": 10000.00 },
    { "timestamp": "2024-01-16T02:00:00Z", "totalBalance": 10050.00 }
  ]
}
```

### Frontend Components

```
Dashboard.tsx
├── Summary Cards (existing)
├── Allocation Pie Chart (existing)
└── Balance Trend Section (NEW)
    └── LabelTrendChart.tsx (NEW - reusable component)
        ├── Line chart using Chart.js
        ├── Label name as title
        └── Empty state handling
```

### Server Startup & Scheduled Sync

```typescript
// server/src/scheduler.ts
import cron from 'node-cron';
import { syncAccounts } from './services/simplefin';

export function initScheduler() {
  // Sync on server startup
  console.log('[Scheduler] Running startup sync...');
  syncAccounts();

  // Schedule daily sync at 2:00 AM
  cron.schedule('0 2 * * *', async () => {
    console.log('[Scheduler] Running scheduled daily sync...');
    await syncAccounts();
  });
}
```

## Test Plan

### Backend Unit Tests

1. **GET /labels/history**
   - Returns empty array when no labels exist
   - Returns correct aggregated balances per label
   - Filters by date range when provided
   - Handles labels with no accounts
   - Handles accounts with no history
   - Excludes unlabeled accounts

2. **GET /labels/:id/history**
   - Returns 404 for non-existent label
   - Returns correct history for valid label
   - Aggregates multiple account balances correctly

3. **Sync Deduplication**
   - Creates BalanceHistory when no previous history exists
   - Creates BalanceHistory when last history is older than 24h
   - Skips BalanceHistory creation when last history is within 24h
   - Always updates account balance regardless of history creation

4. **Scheduler**
   - Verify sync runs on server startup
   - Verify cron job is registered
   - Mock time to test scheduled execution

### Frontend Tests

1. **LabelTrendChart component**
   - Renders chart with valid data
   - Shows empty state for insufficient data
   - Displays correct label name

2. **Dashboard integration**
   - Fetches label history on mount
   - Renders chart for each label (not unlabeled)
   - Handles API errors gracefully

### Integration Tests

1. **End-to-end sync flow**
   - Trigger sync → verify BalanceHistory created
   - Trigger sync again within 24h → verify NO new BalanceHistory
   - Fetch /labels/history → verify correct data

### Manual Testing Checklist

- [ ] Start server → verify sync runs automatically
- [ ] Sync accounts via Integration page
- [ ] Sync again immediately → verify no duplicate history created
- [ ] View Dashboard - charts appear for labels with history
- [ ] Verify unlabeled accounts do NOT show a graph
- [ ] Hover on chart points - tooltip shows correct data
- [ ] Mobile responsive - charts resize appropriately
- [ ] Check server logs for sync execution and deduplication messages

## Implementation Order

1. **Phase 1: Backend API**
   - Add `GET /labels/history` endpoint
   - Add `GET /labels/:id/history` endpoint
   - Write unit tests

2. **Phase 2: Sync Logic Update**
   - Add 24h deduplication to sync logic
   - Install node-cron
   - Add server startup sync
   - Add scheduled daily sync
   - Add logging

3. **Phase 3: Frontend**
   - Create LabelTrendChart component
   - Update Dashboard to fetch and display charts
   - Handle loading/error/empty states

4. **Phase 4: Testing & Polish**
   - Run all tests
   - Manual testing
   - UI polish (responsive design, tooltips)

## Out of Scope

- Transaction-level tracking (SimpleFIN only provides balances)
- User-configurable sync schedule
- Data export functionality
- Notifications/alerts for balance changes
- Trend graph for unlabeled accounts

## Success Criteria

1. Dashboard shows one trend chart per label with historical balance data
2. Unlabeled accounts are excluded from trend charts
3. Sync deduplicates - no duplicate history records within 24h window
4. Server automatically syncs on startup
5. Server syncs accounts every 24 hours via cron
6. All tests pass
