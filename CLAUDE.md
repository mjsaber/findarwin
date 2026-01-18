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
│   ├── Dashboard.tsx    # View balances, toggle account settings
│   ├── Integration.tsx  # SimpleFIN sync interface
│   └── Settings.tsx     # Create families and users

server/src/
├── app.ts               # Express app setup
├── server.ts            # Entry point
├── prisma.ts            # Prisma client singleton
└── routes/
    ├── family.route.ts     # GET/POST /families, user management
    ├── account.route.ts    # PATCH /accounts/:id (settings)
    └── simplefin.route.ts  # SimpleFIN sync endpoints
```

## Key API Endpoints

- `GET /families` - List families with nested users and accounts
- `POST /families` - Create family
- `POST /families/:id/users` - Create user in family
- `PATCH /accounts/:id` - Update account settings (includeInCharts, isLiability)
- `POST /simplefin/sync` - Sync accounts from SimpleFIN

## Database Schema

Core models: Family → User → Account → BalanceHistory

Account flags:
- `includeInCharts`: Toggle visibility in dashboard totals
- `isLiability`: Negate balance in calculations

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
