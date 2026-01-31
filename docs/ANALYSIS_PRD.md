# Transaction Analysis Feature - PRD

## Overview

Add AI-powered transaction analysis capabilities with three modules:
1. **Category Analysis** - Auto-categorize transactions (Groceries, Dining, etc.)
2. **Recurring Detection** - Identify subscriptions and recurring payments
3. **Suspicious Detection** - Flag unusual or potentially fraudulent transactions

Results are computed on-demand (not stored), manually triggered by user.

## UI Structure

Single `/analysis` page with three tabs:

```
┌─────────────────────────────────────────────────────────────┐
│  Analysis                                                    │
├─────────────────────────────────────────────────────────────┤
│  [Categories]  [Recurring]  [Suspicious]                    │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  (Tab content here)                                          │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

## API Endpoints

### 1. Category Analysis

**POST /api/analysis/categorize**

Analyze and categorize transactions.

Request:
```json
{
  "accountIds": ["id1", "id2"],  // optional, default all
  "startDate": "2026-01-01",     // optional
  "endDate": "2026-01-31"        // optional
}
```

Response:
```json
{
  "transactions": [
    {
      "id": "txn-uuid",
      "description": "WHOLE FOODS MARKET",
      "amount": -87.32,
      "postedAt": "2026-01-15",
      "category": "Groceries",
      "confidence": 0.95
    }
  ],
  "summary": {
    "byCategory": [
      { "category": "Groceries", "count": 12, "total": -542.10 },
      { "category": "Dining", "count": 8, "total": -234.50 },
      { "category": "Utilities", "count": 3, "total": -187.00 }
    ],
    "uncategorized": 5
  }
}
```

**Categories (fixed list v1):**
- Groceries
- Dining
- Transportation
- Utilities
- Entertainment
- Shopping
- Healthcare
- Travel
- Income
- Transfer
- Investment
- Other

---

### 2. Recurring Detection

**POST /api/analysis/detect-recurring**

Detect recurring payment patterns.

Request:
```json
{
  "accountIds": ["id1", "id2"],  // optional
  "minOccurrences": 2           // optional, default 2
}
```

Response:
```json
{
  "recurring": [
    {
      "id": "pattern-uuid",
      "merchantPattern": "NETFLIX",
      "frequency": "monthly",
      "averageAmount": -15.99,
      "lastDate": "2026-01-15",
      "nextExpected": "2026-02-15",
      "occurrences": 6,
      "transactions": [
        { "id": "txn-1", "amount": -15.99, "postedAt": "2026-01-15" },
        { "id": "txn-2", "amount": -15.99, "postedAt": "2025-12-15" }
      ],
      "confidence": 0.92
    }
  ],
  "summary": {
    "totalRecurring": 8,
    "monthlyTotal": -245.50,
    "yearlyProjected": -2946.00
  }
}
```

**Frequency types:**
- weekly
- biweekly
- monthly
- quarterly
- yearly

---

### 3. Suspicious Detection

**POST /api/analysis/detect-suspicious**

Flag potentially suspicious transactions.

Request:
```json
{
  "accountIds": ["id1", "id2"],  // optional
  "startDate": "2026-01-01",     // optional
  "endDate": "2026-01-31"        // optional
}
```

Response:
```json
{
  "suspicious": [
    {
      "transaction": {
        "id": "txn-uuid",
        "description": "AMAZON MARKETPLACE",
        "amount": -1299.99,
        "postedAt": "2026-01-20",
        "accountName": "Checking"
      },
      "reasons": [
        {
          "type": "unusual_amount",
          "severity": "high",
          "description": "Amount is 5x higher than your typical Amazon purchase ($50-150)"
        }
      ],
      "confidence": 0.88
    }
  ],
  "summary": {
    "highSeverity": 2,
    "mediumSeverity": 5,
    "lowSeverity": 3
  }
}
```

**Suspicious reason types:**
- `unusual_amount` - Significantly higher/lower than typical for merchant
- `new_merchant` - First time seeing this merchant
- `duplicate` - Possible duplicate charge (same amount, same day)
- `unusual_location` - Merchant in unexpected location (if data available)
- `unusual_time` - Transaction at unusual time pattern
- `subscription_change` - Recurring payment amount changed

**Severity levels:**
- high (confidence > 0.8)
- medium (confidence 0.5-0.8)
- low (confidence < 0.5)

---

## UI Components

### Categories Tab

```
┌─────────────────────────────────────────────────────────────┐
│  [Analyze Transactions]  [Date: Last 30 days ▼]            │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  Category Breakdown                                          │
│  ┌────────────────────────────────────────────────────────┐ │
│  │ [Pie/Bar Chart - spending by category]                 │ │
│  └────────────────────────────────────────────────────────┘ │
│                                                              │
│  ┌─────────────────────────────────────────────────────────┐│
│  │ Category      │ Count │ Total      │ % of Spending     ││
│  ├───────────────┼───────┼────────────┼───────────────────┤│
│  │ Groceries     │ 12    │ -$542.10   │ 25%               ││
│  │ Dining        │ 8     │ -$234.50   │ 11%               ││
│  │ ...           │       │            │                   ││
│  └─────────────────────────────────────────────────────────┘│
│                                                              │
│  Transactions by Category                                    │
│  [Groceries ▼]                                              │
│  ┌─────────────────────────────────────────────────────────┐│
│  │ Jan 15  WHOLE FOODS           -$87.32                   ││
│  │ Jan 12  TRADER JOES           -$65.40                   ││
│  │ ...                                                      ││
│  └────────────────────────────��────────────────────────────┘│
└─────────────────────────────────────────────────────────────┘
```

### Recurring Tab

```
┌─────────────────────────────────────────────────────────────┐
│  [Detect Recurring]                                         │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  Summary                                                     │
│  ┌───────────────┐ ┌───────────────┐ ┌───────────────┐     │
│  │ Subscriptions │ │ Monthly Cost  │ │ Yearly Cost   │     │
│  │ 8             │ │ $245.50       │ │ $2,946.00     │     │
│  └───────────────┘ └───────────────┘ └───────────────┘     │
│                                                              │
│  Detected Subscriptions                                      │
│  ┌─────────────────────────────────────────────────────────┐│
│  │ 🔄 NETFLIX          Monthly   $15.99   Next: Feb 15    ││
│  │ 🔄 SPOTIFY          Monthly   $9.99    Next: Feb 10    ││
│  │ 🔄 AWS              Monthly   $45.00   Next: Feb 1     ││
│  │ 🔄 RENT PAYMENT     Monthly   $2,100   Next: Feb 1     ││
│  │ ...                                                      ││
│  └─────────────────────────────────────────────────────────┘│
│                                                              │
│  Click to expand and see transaction history                │
└─────────────────────────────────────────────────────────────┘
```

### Suspicious Tab

```
┌─────────────────────────────────────────────────────────────┐
│  [Scan for Suspicious]  [Date: Last 30 days ▼]             │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  Summary                                                     │
│  ┌───────────────┐ ┌───────────────┐ ┌───────────────┐     │
│  │ 🔴 High       │ │ 🟡 Medium     │ │ 🟢 Low        │     │
│  │ 2             │ │ 5             │ │ 3             │     │
│  └───────────────┘ └───────────────┘ └───────────────┘     │
│                                                              │
│  Flagged Transactions                                        │
│  ┌─────────────────────────────────────────────────────────┐│
│  │ 🔴 HIGH  Jan 20  AMAZON MARKETPLACE    -$1,299.99      ││
│  │    ⚠️ Amount is 5x higher than typical ($50-150)        ││
│  │                                                          ││
│  │ 🟡 MED   Jan 18  NEW MERCHANT XYZ      -$49.99         ││
│  │    ⚠️ First time seeing this merchant                   ││
│  │                                                          ││
│  │ 🟡 MED   Jan 15  UBER                  -$45.00         ││
│  │    ⚠️ Possible duplicate (same amount, same day)        ││
│  └─────────────────────────────────────────────────────────┘│
│                                                              │
│  [Mark as Reviewed] [Ignore] buttons per item               │
└─────────────────────────────────────────────────────────────┘
```

## Implementation Phases

### V1: Heuristic-Based Analysis (COMPLETED)

#### Phase 1: API Layer with Local Heuristics
- [x] Create `/api/analysis/categorize` endpoint
- [x] Create `/api/analysis/detect-recurring` endpoint
- [x] Create `/api/analysis/detect-suspicious` endpoint
- [x] Implement keyword-based categorization
- [x] Implement pattern-based recurring detection
- [x] Implement statistical suspicious detection

#### Phase 2: UI
- [x] Create Analysis page with three tabs
- [x] Implement Categories tab UI (pie/bar charts, transaction list)
- [x] Implement Recurring tab UI (summary cards, expandable list)
- [x] Implement Suspicious tab UI (severity badges, reason display)
- [x] Connect to API endpoints

#### V1 Heuristics Implemented:

**Categorization:**
- Keyword matching on transaction descriptions
- Maps common merchants to categories (e.g., "WHOLE FOODS" → Groceries)

**Recurring Detection:**
- Groups transactions by normalized merchant name
- Filters for similar amounts (within 10% variance)
- Calculates frequency from transaction gaps (<10d=weekly, <20d=biweekly, <45d=monthly, etc.)
- Predicts next payment date

**Suspicious Detection:**
- Unusual amount: Flags transactions >2 std dev AND >2x average for merchant
- New merchant: Flags first-time merchants (low severity)
- Duplicate: Flags same amount on same day (medium severity)

---

### V2: AI-Powered Analysis (PLANNED)

#### Phase 3: AI Logic - Categories
- [ ] Integrate Claude API for categorization
- [ ] Design prompt for transaction categorization
- [ ] Batch processing for efficiency
- [ ] Handle rate limits / errors
- [ ] Fall back to heuristics on API failure

#### Phase 4: AI Logic - Recurring (Enhancement)
- [ ] Use AI to improve merchant name normalization
- [ ] Detect subscription price changes
- [ ] Identify trial-to-paid conversions

#### Phase 5: AI Logic - Suspicious (Enhancement)
- [ ] Use AI for context-aware anomaly detection
- [ ] Detect unusual spending patterns over time
- [ ] Identify potential fraud patterns

## Technical Notes

### AI Integration Options

**Option A: Claude API**
- Pros: High accuracy, understands context
- Cons: Cost per call, latency, rate limits
- Use for: Category classification, complex pattern analysis

**Option B: Local heuristics**
- Pros: Fast, free, no external dependency
- Cons: Less accurate, needs manual rules
- Use for: Duplicate detection, amount outliers

**Recommended: Hybrid approach**
- Use Claude for categorization (batch process)
- Use local heuristics for duplicate/amount detection
- Use Claude for complex suspicious pattern analysis

### Cost Estimation (Claude API)

Assuming ~100 transactions/month, batch of 20 per request:
- 5 API calls for categorization
- ~$0.01-0.05 per batch (depends on model)
- Monthly cost: ~$0.25-1.00

### Prompt Design Considerations

For categorization:
```
Categorize these transactions into: Groceries, Dining, Transportation,
Utilities, Entertainment, Shopping, Healthcare, Travel, Income, Transfer,
Investment, Other.

Return JSON array with transaction id and category.

Transactions:
1. "WHOLE FOODS MARKET #123" - $87.32
2. "UBER TRIP" - $23.50
...
```

## Out of Scope (Future)

- User-defined custom categories
- Category editing/override persistence
- Recurring payment management (cancel reminders)
- Export analysis reports
- Suspicious transaction alerts/notifications
- Learning from user corrections
