# 🎯 CRM Canvas — Real-Time Collaborative Resolution Canvas

> A headless CRM system where Sales, Service, and Admin portals collaborate **live** on the same customer tickets — with presence indicators, field-level typing locks, and zero-overwrite guarantee.

---

## 📋 What This Is

This project demonstrates the **Real-Time Collaborative Resolution Canvas** feature proposed in the 7.3H assignment. It solves three key CRM problems:

| Problem | Solution |
|---------|----------|
| **Isolated Silos** — Sales & Service run on separate portals with no visibility | Shared Socket.io rooms per ticket |
| **The Overwrite Problem** — Two agents silently overwrite each other's work | Field-level typing locks — only one person edits at a time |
| **Communication Lag** — Status changes require page refreshes | Instant push via WebSockets — no polling, no reload |

---

## 🏗️ Project Structure

```
crm-canvas/
├── server/
│   ├── server.js          ← Main backend (Express + Socket.io + JWT auth)
│   ├── portal-server.js   ← Static file servers for each portal
│   └── package.json
├── portals/
│   ├── service/index.html ← Service Agent portal (port 3002)
│   ├── sales/index.html   ← Sales Agent portal (port 3003)
│   └── admin/index.html   ← Admin portal (port 3004)
├── shared/
│   ├── css/shared.css     ← Design system (dark theme, animations)
│   └── crm-canvas.js      ← Shared client library (Socket.io client)
├── START-WINDOWS.bat      ← One-click start for Windows
├── start-mac-linux.sh     ← One-click start for Mac/Linux
└── README.md
```

---

## ⚙️ Requirements

- **Node.js 18+** — Download from https://nodejs.org (choose LTS version)
- A modern web browser (Chrome, Firefox, Edge, Safari)
- No database needed — all data is in-memory for the demo

---

## 🚀 How to Run Locally

### Option A — Automatic (Recommended)

**Windows:**
1. Double-click `START-WINDOWS.bat`
2. Wait for the terminal window to appear and show "CRM Canvas Server running"
3. Three browser tabs will open automatically

**Mac / Linux:**
1. Open a terminal in the project folder
2. Run: `chmod +x start-mac-linux.sh && ./start-mac-linux.sh`
3. Three browser tabs will open automatically

---

### Option B — Manual (if the scripts don't work)

**Step 1 — Install dependencies:**
```bash
cd server
npm install
```

**Step 2 — Start the backend:**
```bash
node server.js
```

You should see:
```
╔══════════════════════════════════════════════╗
║  CRM Canvas Server running on port 3001      ║
╠══════════════════════════════════════════════╣
║  Service Portal → http://localhost:3002      ║
║  Sales Portal   → http://localhost:3003      ║
║  Admin Portal   → http://localhost:3004      ║
╚══════════════════════════════════════════════╝
```

**Step 3 — Open portals in browser:**
- Service: http://localhost:3002
- Sales:   http://localhost:3003
- Admin:   http://localhost:3004

---

## 🔐 Login Credentials

All portals use password: **`demo`**

| Portal | Username | Name | Role |
|--------|----------|------|------|
| **Service** | `service_sarah` | Sarah Chen | Senior Agent |
| **Service** | `service_james` | James Park | Support Agent |
| **Sales** | `sales_mike` | Mike Torres | Account Executive |
| **Sales** | `sales_lisa` | Lisa Reed | Sales Manager |
| **Admin** | `admin_alex` | Alex Morgan | System Administrator |

---

## 🎮 How to Demo the Real-Time Features

### Best Demo Setup:
Open **3 browser windows** side by side (or use two different browsers):
- Window 1: Service Portal → login as `service_sarah`
- Window 2: Sales Portal → login as `sales_mike`
- Window 3 (optional): Admin Portal → login as `admin_alex`

### Demo Steps:

**1. Presence Indicators**
- Both agents open ticket `#ticket_001`
- Watch the avatar bubbles appear in the top-right of both portals
- Hover over an avatar to see the agent's name and role

**2. Live Typing Lock**
- In the Sales portal, click into the "Opportunity Stage" dropdown
- Watch the Service portal instantly show a typing lock with animated dots
- The field becomes locked and highlighted in the Sales agent's colour

**3. Zero Overwrite**
- Try clicking the locked field in the Service portal — it's disabled
- The typing animation shows exactly who is editing and prevents overwrites

**4. Instant State Sync**
- In the Service portal, change the ticket Status to "Resolved"
- Watch the Sales portal instantly update — no page reload needed
- A toast notification appears showing who made the change

**5. Role-Based Access**
- Service agents **cannot** see "Deal Value" (financial data is Sales-only)
- Sales agents **cannot** see "Internal Service Notes" (kept from Sales)
- Admin can read and edit **all fields** on every ticket

---

## 🔧 Technical Architecture

```
┌─────────────────────────────────────────────────────────┐
│                     Browser (Client)                     │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  │
│  │Service Portal│  │ Sales Portal │  │ Admin Portal │  │
│  │  port 3002   │  │  port 3003   │  │  port 3004   │  │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘  │
│         │  Vanilla JS      │                  │          │
│         │  + Socket.io     │                  │          │
└─────────┼──────────────────┼──────────────────┼─────────┘
          │  WebSocket        │  WebSocket        │
          ▼                  ▼                  ▼
┌─────────────────────────────────────────────────────────┐
│              Node.js Backend — port 3001                 │
│                                                         │
│  ┌──────────────────┐   ┌────────────────────────────┐  │
│  │   Express REST   │   │      Socket.io Engine      │  │
│  │  /api/auth/login │   │  • Ticket rooms per ID     │  │
│  │  /api/tickets    │   │  • Presence tracking       │  │
│  └──────────────────┘   │  • Field lock/unlock       │  │
│                         │  • Role-based broadcast    │  │
│  JWT Auth Middleware     └────────────────────────────┘  │
│  Role-Based Access Control (RBAC)                       │
└─────────────────────────────────────────────────────────┘
```

### Tech Stack
| Layer | Technology | Why |
|-------|-----------|-----|
| Front-End | Vanilla HTML + CSS + JS | Lightweight, no framework overhead, full control |
| Real-Time | Socket.io 4.x | Rooms, reconnection, event-based, fallback support |
| Backend | Node.js + Express | Fast, non-blocking I/O ideal for WebSocket workloads |
| Auth | JWT (jsonwebtoken) | Stateless, role-embedded tokens, checked on every emit |
| Architecture | Headless Separate Deployments | Portals stay independent — backend is the shared truth |

### Key Design Decisions
- **No database** — data lives in-memory for demo simplicity (in production: PostgreSQL or MongoDB)
- **Room-per-ticket** — Socket.io rooms isolate collaboration to the same ticket ID
- **RBAC on every emit** — server checks JWT role before broadcasting any field change
- **Debounced saves** — field changes are batched 800ms after typing stops (not on every keystroke)
- **ARIA live regions** — accessibility-first: screen reader users get auditory notifications

---

## 🛠️ Troubleshooting

**"Cannot connect to server"**
→ Make sure the backend is running: `cd server && node server.js`
→ Check that port 3001 isn't blocked by a firewall

**"npm install fails"**
→ Make sure you're inside the `server/` directory before running npm commands

**"Ports already in use"**
→ Kill existing processes:
  - Windows: `netstat -ano | findstr :3001` then `taskkill /PID <pid> /F`
  - Mac/Linux: `lsof -ti:3001 | xargs kill -9`

**"Changes don't sync between portals"**
→ Make sure both portals are logged in and viewing the **same ticket ID**
→ Check browser console for Socket.io connection errors

---

## 📚 Assignment Reference

This project implements the proposal from **7.3H: Proposal and Discussion — Awesome Website Feature**

- ✅ Step 1: Identified the Real-Time Collaborative Resolution Canvas feature
- ✅ Step 2: Defined purpose and value (isolated silos, overwrite problem, communication lag)
- ✅ Step 3: Lo-fi prototypes translated into working portals
- ✅ Step 4: Full user interaction flow (login → presence → live typing → instant resolution)
- ✅ Step 5: Technical implementation (Vanilla JS + Node.js + Socket.io + JWT)
- ✅ Step 6: Usability (visual lock states), Accessibility (ARIA-ready structure), Performance (WebSockets not polling), Security (JWT + RBAC)
- ✅ Step 7: Innovation — collaborative UX in a business tool context

---

*Built for Deakin University — SIT120 / SIT220 Web Technologies*
