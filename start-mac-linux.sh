#!/bin/bash
echo "================================================"
echo "  CRM Canvas — Starting All Servers"
echo "================================================"
echo ""

# Check Node.js
if ! command -v node &> /dev/null; then
  echo "ERROR: Node.js is not installed!"
  echo "Please install from https://nodejs.org"
  exit 1
fi

# Install dependencies
if [ ! -d "server/node_modules" ]; then
  echo "Installing dependencies..."
  cd server && npm install && cd ..
  echo ""
fi

# Start backend
echo "Starting backend server on port 3001..."
cd server && node server.js &
SERVER_PID=$!
cd ..

sleep 2

# Open portals — try different methods
OPEN_CMD=""
if command -v open &> /dev/null; then
  OPEN_CMD="open"      # macOS
elif command -v xdg-open &> /dev/null; then
  OPEN_CMD="xdg-open"  # Linux
fi

if [ -n "$OPEN_CMD" ]; then
  echo "Opening portals in browser..."
  $OPEN_CMD "http://localhost:3002" 2>/dev/null &
  sleep 0.5
  $OPEN_CMD "http://localhost:3003" 2>/dev/null &
  sleep 0.5
  $OPEN_CMD "http://localhost:3004" 2>/dev/null &
fi

echo ""
echo "================================================"
echo " All portals launched!"
echo " Service Portal  → http://localhost:3002"
echo " Sales Portal    → http://localhost:3003"
echo " Admin Portal    → http://localhost:3004"
echo "================================================"
echo ""
echo "TIP: Open each URL in a separate browser window"
echo "     to see real-time collaboration in action!"
echo ""
echo "Press Ctrl+C to stop all servers."
echo ""

# Wait for server process
wait $SERVER_PID
