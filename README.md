# Findarwin

A financial aggregator to merge accounts from multiple banks/brokers.

## Prerequisites
- Node.js v20+
- macOS (tested on 15.3.2)

## Setup

### Backend
1. `cd server`
2. `npm install`
3. `npx prisma migrate dev --name init`
4. `npm run dev`

The server runs on http://localhost:3001.

### Frontend
1. `cd client`
2. `npm install`
3. `npm run dev`

The frontend runs on http://localhost:5173.

## Testing
- Run `npm test` in `server` directory to execute TDD verification tests.

## Architecture
- **Frontend**: React + Vite + Tailwind CSS
- **Backend**: Express + Prisma + SQLite
- **Testing**: Vitest + Supertest
