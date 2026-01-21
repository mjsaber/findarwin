# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Findarwin is a financial aggregator that merges accounts from multiple banks/brokers using SimpleFIN Bridge. It uses a family-based hierarchy (Family → User → Account) to organize financial data.

## Tech Stack

- **Frontend**: React 18 + Vite + Tailwind CSS + React Router
- **Backend**: Express 5 + Prisma + SQLite
- **Testing**: Vitest + Supertest

## Development Commands

### Backend (server/)
```bash
npm install              # Install dependencies
npm run dev              # Start dev server (port 3001)
npm test                 # Run tests with Vitest
npx prisma migrate dev   # Apply migrations
npx prisma generate      # Regenerate Prisma client
npx prisma studio        # Open database browser
```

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
│   ├── Dashboard.tsx    # View balances grouped by labels
│   ├── Labels.tsx       # Label management and account assignment
│   ├── Integration.tsx  # SimpleFIN sync interface
│   └── Settings.tsx     # Create families and users

server/src/
├── app.ts               # Express app setup
├── server.ts            # Entry point
├── prisma.ts            # Prisma client singleton
└── routes/
    ├── family.route.ts     # GET/POST /families, user management
    ├── account.route.ts    # PATCH /accounts/:id (labelId assignment)
    ├── label.route.ts      # CRUD /labels
    └── simplefin.route.ts  # SimpleFIN sync endpoints
```

## Key API Endpoints

- `GET /families` - List families with nested users and accounts
- `POST /families` - Create family
- `POST /families/:id/users` - Create user in family
- `GET /labels` - List all labels with attached accounts
- `POST /labels` - Create label `{ name }`
- `PATCH /labels/:id` - Update label `{ name }`
- `DELETE /labels/:id` - Delete label (unassigns accounts)
- `PATCH /accounts/:id` - Update account `{ labelId }`
- `POST /simplefin/sync` - Sync accounts from SimpleFIN

## Database Schema

Core models: Family → User → Account → BalanceHistory, Label → Account

Account organization:
- `labelId`: Optional reference to Label for grouping accounts (e.g., "Retirement", "Emergency Fund")

## Environment Variables (server/.env)

```
DATABASE_URL="file:./dev.db"
PORT=3001
ACCESS_URL=https://username:password@beta-bridge.simplefin.org/simplefin
```

## Testing Patterns

- Tests use Supertest to make HTTP requests against the Express app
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
