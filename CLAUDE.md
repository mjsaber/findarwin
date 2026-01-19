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
