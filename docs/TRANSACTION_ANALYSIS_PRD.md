# Transaction Analysis Feature - PRD

## Overview

Add a new "Transactions" tab to view and analyze transactions with time trends. Transactions are stored in the database for fast queries and historical analysis beyond SimpleFIN's 60-day API limit.

**V1 Scope:** Transaction list + time trends. Merchant grouping deferred to v2 (AI categorization).

## User Stories

1. **As a user**, I want to see all my transactions in one place so I can understand my spending
2. **As a user**, I want to filter transactions by multiple accounts and date range
3. **As a user**, I want to see spending trends over time to track my habits

## Data Model

### New: Transaction Table

```prisma
model Transaction {
  id            String   @id @default(uuid())
  accountId     String
  account       Account  @relation(fields: [accountId], references: [id], onDelete: Cascade)
  simpleFinId   String   @unique  // For deduplication
  amount        Float              // Negative = expense, Positive = income
  description   String
  postedAt      DateTime
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt

  @@index([accountId])
  @@index([postedAt])
}
```

### Updated: Account Model

```prisma
model Account {
  // ... existing fields
  transactions  Transaction[]
}
```

## API Endpoints

### GET /transactions

List transactions with filtering. Supports multiple accounts.

**Query Parameters:**
- `accountId` (optional) - Filter by account, comma-separated for multiple (e.g., `id1,id2,id3`)
- `startDate` (optional) - ISO date string
- `endDate` (optional) - ISO date string
- `limit` (optional) - Default 100, max 1000
- `offset` (optional) - For pagination

**Response:**
```json
{
  "transactions": [
    {
      "id": "uuid",
      "accountId": "uuid",
      "accountName": "Checking",
      "amount": -45.99,
      "description": "AMAZON.COM",
      "postedAt": "2025-01-15T00:00:00Z"
    }
  ],
  "summary": {
    "totalExpenses": -2500.00,
    "totalIncome": 5000.00,
    "transactionCount": 150
  },
  "pagination": {
    "total": 150,
    "limit": 100,
    "offset": 0
  }
}
```

### GET /transactions/trends

Time-series spending data aggregated across selected accounts.

**Query Parameters:**
- `accountId` (optional) - Comma-separated account IDs
- `startDate` (optional) - ISO date string
- `endDate` (optional) - ISO date string
- `groupBy` - `day` | `week` | `month` (default: `day`)

**Response:**
```json
{
  "trends": [
    {
      "period": "2025-01-15",
      "expenses": -150.00,
      "income": 0,
      "net": -150.00,
      "transactionCount": 5
    }
  ],
  "summary": {
    "totalExpenses": -2500.00,
    "totalIncome": 5000.00,
    "netAmount": 2500.00
  }
}
```

## Transaction Sync Strategy

### Sync Scenarios

#### 1. Cold Start (First Sync / No Transactions)

When no transactions exist in DB:
- Fetch maximum 60 days back (SimpleFIN API limit)
- Insert all transactions

```
Timeline:
[=========60 days=========][TODAY]
         ↑ fetch all
```

#### 2. Incremental Sync (Daily Scheduled)

When transactions already exist:
- Fetch last 7 days (overlap window for late-posting transactions)
- Upsert by `simpleFinId` (insert new, update existing)

```
Timeline:
[...existing data...][---7 day window---][TODAY]
                      ↑ fetch & upsert
```

**Why 7-day overlap?**
- Banks sometimes post transactions 2-3 days late
- SimpleFIN may update transaction details (description corrections)
- Safe buffer without excessive API usage

#### 3. Deduplication Logic

```typescript
// Prisma upsert - atomic insert-or-update
await prisma.transaction.upsert({
  where: { simpleFinId: txn.id },
  create: {
    simpleFinId: txn.id,
    accountId: account.id,
    amount: parseFloat(txn.amount),
    description: txn.description,
    postedAt: new Date(txn.posted * 1000),
  },
  update: {
    // Update in case description/amount changed
    amount: parseFloat(txn.amount),
    description: txn.description,
  },
});
```

### Updated Sync Flow

```
syncAccounts()
├── 1. Determine date range
│   ├── Has transactions? → 7 days back (incremental)
│   └── No transactions? → 60 days back (cold start)
│
├── 2. Fetch from SimpleFIN
│   GET /accounts?start-date=X&end-date=NOW
│
├── 3. For each account:
│   ├── Update account balance (existing)
│   ├── Create balance history (existing, 24h dedup)
│   └── Upsert transactions (NEW)
│
└── 4. Return stats
    {
      accountsUpdated: 5,
      historyRecordsCreated: 3,
      historyRecordsSkipped: 2,
      transactionsCreated: 45,
      transactionsUpdated: 12
    }
```

### Constants

```typescript
const COLD_START_DAYS = 60;      // Max API allows
const INCREMENTAL_DAYS = 7;      // Overlap window
const MAX_SECONDS_PER_DAY = 86400;
```

## UI Components

### Transactions Page (`/transactions`)

```
┌─────────────────────────────────────────────────────────┐
│  Transactions                                           │
├─────────────────────────────────────────────────────────┤
│  [Account Multi-Select ▼]  [Date: Last 30 days ▼]      │
├─────────────────────────────────────────────────────────┤
│                                                         │
│  ┌───────────────┐ ┌───────────────┐ ┌───────────────┐ │
│  │ Expenses      │ │ Income        │ │ Net           │ │
│  │ -$2,500.00    │ │ $5,000.00     │ │ $2,500.00     │ │
│  └───────────────┘ └───────────────┘ └───────────────┘ │
│                                                         │
│  ┌─────────────────────────────────────────────────┐   │
│  │ Spending Trend                    [Day|Week|Mo] │   │
│  │ [Line Chart - expenses vs income over time]     │   │
│  └─────────────────────────────────────────────────┘   │
│                                                         │
│  ┌─────────────────────────────────────────────────┐   │
│  │ Recent Transactions                             │   │
│  ├─────────────────────────────────────────────────┤   │
│  │ Jan 15  AMAZON.COM           Checking  -$45.99  │   │
│  │ Jan 15  WHOLE FOODS          Checking  -$87.32  │   │
│  │ Jan 14  PAYROLL DEPOSIT      Checking  $2500.00 │   │
│  │ ...                                             │   │
│  │ [Load More]                                     │   │
│  └─────────────────────────────────────────────────┘   │
│                                                         │
└─��───────────────────────────────────────────────────────┘
```

### Components

1. **FilterBar** - Account multi-select, date range picker (presets: 7d, 30d, 90d, custom)
2. **SummaryCards** - Total expenses, total income, net
3. **TrendChart** - Line chart with day/week/month toggle, dual lines (expense/income)
4. **TransactionList** - Paginated list with infinite scroll or "Load More"

## Implementation Phases

### Phase 1: Data Layer
- [ ] Add Transaction model to Prisma schema
- [ ] Run migration
- [ ] Update syncAccounts() to fetch and store transactions
- [ ] Implement cold start vs incremental logic
- [ ] Test sync with real SimpleFIN data

### Phase 2: API
- [ ] Create transaction.route.ts
- [ ] Implement GET /transactions (with multi-account filter)
- [ ] Implement GET /transactions/trends
- [ ] Add tests

### Phase 3: UI
- [ ] Create Transactions page
- [ ] Add to App.tsx routing and navigation
- [ ] Implement FilterBar component (multi-select accounts)
- [ ] Implement SummaryCards component
- [ ] Implement TrendChart component
- [ ] Implement TransactionList component

## Test Plan

### Unit Tests
- Transaction sync deduplication logic
- Cold start vs incremental date calculation
- Trend calculation (day/week/month grouping)
- Multi-account filtering

### Integration Tests
- GET /transactions with single account
- GET /transactions with multiple accounts
- GET /transactions/trends with various groupBy values
- Pagination behavior

### Manual Testing
1. Trigger sync on fresh DB, verify 60-day fetch
2. Trigger sync again, verify 7-day incremental
3. View Transactions page with filters
4. Select multiple accounts, verify aggregation
5. Verify trend chart renders correctly
6. Test pagination / load more

## Out of Scope (v1)

- Merchant grouping (deferred to v2 with AI categorization)
- Category tagging / auto-categorization
- Recurring transaction detection
- Budget setting / alerts
- Export to CSV
- Search by description

## Future: v2 AI Categorization

After v1, add AI-powered categorization:
- Analyze transaction descriptions
- Auto-assign categories (Groceries, Dining, Utilities, etc.)
- User can override/correct
- Model learns from corrections

## Technical Notes

### SimpleFIN Transaction Response

```json
{
  "accounts": [{
    "id": "ACT-123",
    "name": "Checking",
    "transactions": [
      {
        "id": "TXN-456",
        "posted": 1705363200,
        "amount": "-45.99",
        "description": "AMAZON.COM AMZN.COM/BILL WA"
      }
    ]
  }]
}
```

### Performance Considerations

- Index on `accountId` and `postedAt` for fast filtering
- Limit default query to 100 transactions
- Use SQL aggregations for trends (not in-memory)
- Pagination for transaction list
