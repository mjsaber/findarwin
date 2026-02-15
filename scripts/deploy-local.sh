#!/bin/bash
set -e

# Local deployment script for Findarwin
# Builds and deploys the latest code to run locally
# Usage: deploy-local.sh [--test|--prod]
#   --test  Use test database (prisma/test.db) — default
#   --prod  Use production database (prisma/prod.db)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Parse mode argument (default: test)
MODE="test"
for arg in "$@"; do
    case $arg in
        --prod) MODE="prod" ;;
        --test) MODE="test" ;;
    esac
done

echo "=== Findarwin Local Deploy [${MODE} mode] ==="
echo "Project root: $PROJECT_ROOT"
echo ""

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Function to print status
print_status() {
    echo -e "${GREEN}✓${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}!${NC} $1"
}

print_error() {
    echo -e "${RED}✗${NC} $1"
}

# Step 1: Install dependencies
echo "Step 1: Installing dependencies..."
cd "$PROJECT_ROOT/server"
npm install --silent
print_status "Server dependencies installed"

cd "$PROJECT_ROOT/client"
npm install --silent
print_status "Client dependencies installed"

# Step 2: Run database migrations
echo ""
echo "Step 2: Running database migrations..."
cd "$PROJECT_ROOT/server"
npx prisma migrate deploy
npx prisma generate
print_status "Database migrations applied"

# Step 3: Build frontend
echo ""
echo "Step 3: Building frontend..."
cd "$PROJECT_ROOT/client"
npm run build
print_status "Frontend built"

# Step 4: Kill existing processes on ports 3001 and 5173
echo ""
echo "Step 4: Stopping existing servers..."
lsof -ti:3001 | xargs kill -9 2>/dev/null || true
lsof -ti:5173 | xargs kill -9 2>/dev/null || true
print_status "Ports cleared"

# Step 5: Start servers
echo ""
echo "Step 5: Starting servers..."

# Start backend server in background
cd "$PROJECT_ROOT/server"
if [ "$MODE" = "prod" ]; then
    npm start > /tmp/findarwin-server.log 2>&1 &
else
    npm run dev > /tmp/findarwin-server.log 2>&1 &
fi
SERVER_PID=$!
echo "Server PID: $SERVER_PID (logs: /tmp/findarwin-server.log)"

# Start frontend dev server in background
cd "$PROJECT_ROOT/client"
npm run dev > /tmp/findarwin-client.log 2>&1 &
CLIENT_PID=$!
echo "Client PID: $CLIENT_PID (logs: /tmp/findarwin-client.log)"

# Wait for servers to start
echo ""
echo "Waiting for servers to start..."
sleep 3

# Check if servers are running
if curl -s http://localhost:3001/health > /dev/null 2>&1; then
    print_status "Backend server running at http://localhost:3001"
else
    print_warning "Backend server may still be starting..."
fi

if curl -s http://localhost:5173 > /dev/null 2>&1; then
    print_status "Frontend server running at http://localhost:5173"
else
    print_warning "Frontend server may still be starting..."
fi

echo ""
echo "=== Deploy Complete [${MODE} mode] ==="
echo "Frontend: http://localhost:5173"
echo "Backend:  http://localhost:3001 (${MODE})"
echo ""
echo "To view logs:"
echo "  tail -f /tmp/findarwin-server.log"
echo "  tail -f /tmp/findarwin-client.log"
echo ""
echo "To stop servers:"
echo "  kill $SERVER_PID $CLIENT_PID"
