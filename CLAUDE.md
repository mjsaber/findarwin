# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Findarwin is a financial aggregator that merges accounts from multiple banks/brokers using SimpleFIN Bridge. It organizes accounts with labels and tracks balance history and transactions.

## Tech Stack

- **Frontend**: React 18 + Vite + Tailwind CSS + React Router
- **Backend**: Express 5 + Prisma + SQLite
- **Testing**: Vitest + Supertest

## Development Commands

### Backend (server/)
```bash
npm install              # Install dependencies
npm run dev              # Start dev server (port 3001) — uses TEST database (prisma/test.db)
npm start                # Start prod server (port 3001) — uses PROD database (prisma/prod.db)
npm test                 # Run tests with Vitest
npx prisma migrate dev   # Apply migrations
npx prisma generate      # Regenerate Prisma client
npx prisma studio        # Open database browser
```

**Server modes:**
- **Test mode** (`npm run dev`): Uses `prisma/test.db`. Safe for development and testing — no risk to real data.
- **Prod mode** (`npm start`): Uses `prisma/prod.db` from `.env`. Contains real financial data.
- The server logs which mode it's running in on startup.

### Frontend (client/)
```bash
npm install              # Install dependencies
npm run dev              # Start dev server (port 5173)
npm run build            # Build for production
npm run lint             # Run ESLint
```

## Architecture

```
client/src/
├── App.tsx              # Main app with routing and layout
├── pages/
│   ├── Dashboard.tsx    # Grouped balances with label selector (excludes "mortgage" by default)
│   ├── Earnings.tsx     # Daily earned balance with ticking animation
│   ├── Labels.tsx       # Label management and account assignment
│   ├── Integration.tsx  # SimpleFIN sync interface
│   ├── Property.tsx     # Property transactions from AppFolio (deduped, filterable)
│   └── Transactions.tsx # Transaction list and analysis

server/src/
├── app.ts               # Express app setup
├── server.ts            # Entry point
├── prisma.ts            # Prisma client (lazy init with explicit datasource for test isolation)
└── routes/
    ├── account.route.ts    # PATCH /accounts/:id (labelId assignment)
    ├── label.route.ts      # CRUD /labels + history endpoints
    ├── simplefin.route.ts  # SimpleFIN sync endpoints
    ├── transaction.route.ts # GET /transactions
    ├── earnings.route.ts   # Earnings balance and recurring income management
    └── property-transaction.route.ts # Property transaction sync and listing
```

## Key API Endpoints

- `GET /labels` - List all labels with attached accounts
- `POST /labels` - Create label `{ name }`
- `PATCH /labels/:id` - Update label `{ name }`
- `DELETE /labels/:id` - Delete label (unassigns accounts)
- `GET /labels/history` - Get balance history for all labels
- `POST /labels/history/grouped` - Get aggregated history for selected labels `{ labelIds: string[] }`
- `PATCH /accounts/:id` - Update account `{ labelId }`
- `POST /simplefin/sync` - Sync accounts from SimpleFIN
- `GET /transactions` - List transactions with filtering

### Earnings Endpoints
- `GET /earnings/balance` - Calculate real + accrued balance `?labelIds=id1,id2`
- `GET /earnings/settings` - Get saved label selection
- `PUT /earnings/settings` - Save label selection `{ selectedLabelIds: string[] }`
- `GET /earnings/recurring-income` - List all recurring income records
- `POST /earnings/recurring-income` - Create recurring income `{ name, expectedAmount, scheduleType, payDay1, payDay2?, sourceAccountId }`
- `PATCH /earnings/recurring-income/:id` - Update recurring income
- `DELETE /earnings/recurring-income/:id` - Delete recurring income
- `POST /earnings/detect-income` - AI detect recurring income from Banking transactions `{ labelIds: string[] }`
- `POST /earnings/check-resets` - Check for salary transactions and reset accrued amounts (called by daily cronjob)

### Property Transaction Endpoints
- `POST /property-transactions/sync` - Bulk insert property transactions `{ transactions: [...] }`
- `GET /property-transactions` - List deduplicated transactions `?startDate&endDate&property&party&limit&offset`
- `GET /property-transactions/filters` - Get distinct properties and parties for filter dropdowns

## Database Schema

Core models: Account → BalanceHistory, Account → Transaction, Label → Account, Account → RecurringIncome

Account organization:
- `labelId`: Optional reference to Label for grouping accounts (e.g., "Retirement", "Emergency Fund")

Earnings models:
- `RecurringIncome`: Tracks expected recurring salary/income with schedule type (monthly, semi-monthly, bi-weekly, weekly), expected amount, pay days, and last paid info
- `EarningsSettings`: Stores user's selected label IDs for balance calculation

Property models:
- `PropertyTransaction`: Property transactions from AppFolio. ID is a SHA-256 hash of `(date, type, party, property, description, amount)`. Duplicates are silently skipped on insert (`INSERT OR IGNORE`).

## Environment Variables (server/.env)

```
DATABASE_URL="file:./prod.db"
PORT=3001
ACCESS_URL=https://username:password@beta-bridge.simplefin.org/simplefin
```

## Testing Patterns

- Tests use Supertest to make HTTP requests against the Express app
- **Test database isolation**: Tests run against `prisma/test.db`, not `prod.db`
  - Configured via `vitest.setup.ts` and `vitest.config.ts`
  - Prisma client uses lazy initialization with explicit datasource URL
- Database cleanup in beforeAll/afterAll hooks
- Test files colocated with routes: `*.route.test.ts`

## Pre-completion Checklist

**IMPORTANT: Always run these verification steps before claiming work is done.**

### 1. Run Unit Tests
```bash
cd server && npm test
```

### 2. Build Frontend
```bash
cd client && npm run build
```

### 3. Integration Test (Live Server)
Start the server and manually test new/modified endpoints:
```bash
# Terminal 1: Start server (restart if already running to pick up changes)
cd server && npm run dev

# Terminal 2: Test endpoints with curl
# Example for labels:
curl -X POST http://localhost:3001/labels -H "Content-Type: application/json" -d '{"name":"Test"}'
curl http://localhost:3001/labels
curl -X PATCH http://localhost:3001/labels/<id> -H "Content-Type: application/json" -d '{"name":"Updated"}'
curl -X DELETE http://localhost:3001/labels/<id>
```

**Note:** If you get "Cannot POST/GET" errors, the server likely needs to be restarted to pick up new route files.

## Security Rules

**MANDATORY: Check these before every commit.**

### Pre-Commit Security Checklist
- [ ] No hardcoded secrets (API keys, passwords, tokens)
- [ ] All user inputs validated (use Zod schemas)
- [ ] SQL injection prevented (use Prisma parameterized queries)
- [ ] XSS prevented (React auto-escapes, but verify dangerouslySetInnerHTML)
- [ ] Error messages don't expose sensitive info
- [ ] Environment variables used for all secrets

### Secret Management
```typescript
// WRONG - Never do this
const apiKey = "sk-abc123...";

// CORRECT - Always use env vars
const apiKey = process.env.API_KEY;
if (!apiKey) throw new Error("API_KEY not configured");
```

### If Security Issue Found
1. STOP work immediately
2. Do NOT commit the vulnerable code
3. Fix the vulnerability first
4. Audit related code for similar issues

## Coding Standards

### Core Principles
1. **Readability First** - Code is read more than written
2. **KISS** - Keep It Simple, avoid over-engineering
3. **DRY** - Don't Repeat Yourself
4. **YAGNI** - Don't build for hypothetical future needs

### TypeScript/React Patterns
```typescript
// Descriptive names
const isUserAuthenticated = true;  // NOT: flag, x, temp

// Verb-noun functions
function calculateTotalBalance() {}  // NOT: total(), doIt()

// Functional state updates
setItems(prev => [...prev, newItem]);  // NOT: items.push()

// Early returns to avoid nesting
if (!user) return null;
if (!user.isActive) return <Inactive />;
return <Dashboard user={user} />;
```

### Code Quality
- Functions < 50 lines
- Max 3 levels of nesting
- No magic numbers (use named constants)
- No `any` types (use proper typing)

## Custom Commands

Use these slash commands for common tasks:

- `/test` - Run backend tests
- `/build` - Build and type-check both client and server
- `/sync` - Trigger SimpleFIN sync manually
- `/verify` - Run full pre-completion checklist
- `/deploy` - Run local deploy script (kills existing servers, builds, and starts fresh)
