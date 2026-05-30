const express = require('express');
const http    = require('http');
const { Server } = require('socket.io');
const jwt     = require('jsonwebtoken');
const cors    = require('cors');
const path    = require('path');
const db      = require('./db');

const app    = express();
const server = http.createServer(app);
const io     = new Server(server, { cors: { origin: '*', methods: ['GET','POST'] } });

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../portals')));

// ─── JWT ──────────────────────────────────────────────────────────────────────
const JWT_SECRET = 'crm-canvas-secret-key-2024';

// ─── Agents (still in-memory — these are credentials, not data) ───────────────
const agents = {
  'service_sarah': { name: 'Sarah Chen',  role: 'service', color: '#14b8a6', avatar: 'SC', password: 'demo' },
  'service_james': { name: 'James Park',  role: 'service', color: '#06b6d4', avatar: 'JP', password: 'demo' },
  'sales_mike':    { name: 'Mike Torres', role: 'sales',   color: '#f59e0b', avatar: 'MT', password: 'demo' },
  'sales_lisa':    { name: 'Lisa Reed',   role: 'sales',   color: '#f97316', avatar: 'LR', password: 'demo' },
  'admin_alex':    { name: 'Alex Morgan', role: 'admin',   color: '#8b5cf6', avatar: 'AM', password: 'demo' }
};

// ─── Presence + field locks (still in-memory — transient state) ───────────────
const roomPresence = {}; // { ticketId: { socketId: { name, role, color, avatar } } }
const fieldLocks   = {}; // { ticketId: { fieldName: { name, role, color } } }

// ─── Auth ─────────────────────────────────────────────────────────────────────
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  const agent = agents[username];
  if (!agent || agent.password !== password)
    return res.status(401).json({ error: 'Invalid credentials' });

  const token = jwt.sign(
    { username, name: agent.name, role: agent.role, color: agent.color, avatar: agent.avatar },
    JWT_SECRET,
    { expiresIn: '8h' }
  );
  res.json({ token, agent: { name: agent.name, role: agent.role, color: agent.color, avatar: agent.avatar } });
});

// ─── Auth middleware ──────────────────────────────────────────────────────────
function auth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });
  try { req.user = jwt.verify(token, JWT_SECRET); next(); }
  catch { res.status(401).json({ error: 'Invalid token' }); }
}

// ─── REST: Tickets ────────────────────────────────────────────────────────────
app.get('/api/tickets', auth, (req, res) => {
  res.json(db.getTickets());
});

app.get('/api/tickets/:id', auth, (req, res) => {
  const ticket = db.getTicket(req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Ticket not found' });

  const data = { ...ticket };
  if (req.user.role === 'service') delete data.opportunityValue;
  if (req.user.role === 'sales')   delete data.internalNotes;
  res.json(data);
});

// ─── REST: Add interaction (bonus endpoint for future use) ────────────────────
app.post('/api/tickets/:id/interactions', auth, (req, res) => {
  const ticket = db.getTicket(req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
  const { type, note } = req.body;
  if (!note) return res.status(400).json({ error: 'note is required' });
  const today = new Date().toISOString().split('T')[0];
  const id = db.addInteraction(req.params.id, {
    type: type || 'note',
    agent: req.user.name,
    date: today,
    note
  });
  res.status(201).json({ id });
});

// ─── Socket.io auth middleware ────────────────────────────────────────────────
io.use((socket, next) => {
  const token = socket.handshake.auth.token;
  if (!token) return next(new Error('Authentication required'));
  try { socket.user = jwt.verify(token, JWT_SECRET); next(); }
  catch { next(new Error('Invalid token')); }
});

// ─── Socket.io events ─────────────────────────────────────────────────────────
io.on('connection', (socket) => {
  console.log(`[+] ${socket.user.name} (${socket.user.role}) connected`);

  socket.on('join_ticket', (ticketId) => {
    if (!db.ticketExists(ticketId)) return;

    socket.currentTicket = ticketId;
    socket.join(ticketId);

    if (!roomPresence[ticketId]) roomPresence[ticketId] = {};
    roomPresence[ticketId][socket.id] = {
      name: socket.user.name, role: socket.user.role,
      color: socket.user.color, avatar: socket.user.avatar
    };

    socket.emit('presence_update',   Object.values(roomPresence[ticketId]));
    socket.emit('field_locks_update', fieldLocks[ticketId] || {});
    socket.to(ticketId).emit('presence_update', Object.values(roomPresence[ticketId]));
    socket.to(ticketId).emit('agent_joined', {
      name: socket.user.name, role: socket.user.role, color: socket.user.color
    });
    console.log(`  → ${socket.user.name} joined ${ticketId} | ${Object.keys(roomPresence[ticketId]).length} in room`);
  });

  socket.on('leave_ticket', (ticketId) => leaveTicket(socket, ticketId));

  socket.on('field_typing_start', ({ ticketId, fieldName }) => {
    if (!fieldLocks[ticketId]) fieldLocks[ticketId] = {};
    if (!fieldLocks[ticketId][fieldName]) {
      fieldLocks[ticketId][fieldName] = {
        name: socket.user.name, role: socket.user.role, color: socket.user.color
      };
      io.to(ticketId).emit('field_locked', { fieldName, agent: fieldLocks[ticketId][fieldName] });
    }
  });

  socket.on('field_typing_stop', ({ ticketId, fieldName }) => {
    if (fieldLocks[ticketId]?.[fieldName]?.name === socket.user.name) {
      delete fieldLocks[ticketId][fieldName];
      io.to(ticketId).emit('field_unlocked', { fieldName });
    }
  });

  socket.on('field_change', ({ ticketId, fieldName, value }) => {
    // Role-based write permission
    const SALES_FIELDS   = ['opportunityStage','opportunityValue','notes'];
    const SERVICE_FIELDS = ['status','priority','internalNotes','notes'];

    let canWrite = false;
    if      (socket.user.role === 'admin')   canWrite = db.TICKET_COLUMNS.has(fieldName);
    else if (socket.user.role === 'sales')   canWrite = SALES_FIELDS.includes(fieldName);
    else if (socket.user.role === 'service') canWrite = SERVICE_FIELDS.includes(fieldName);
    if (!canWrite) return;

    // Persist to SQLite
    const saved = db.updateTicketField(ticketId, fieldName, value);
    if (!saved) return;

    console.log(`  [DB] ${ticketId}.${fieldName} = "${String(value).slice(0,40)}" (by ${socket.user.name})`);

    // Broadcast to other clients in the room
    socket.to(ticketId).emit('field_updated', {
      fieldName, value,
      agent: { name: socket.user.name, role: socket.user.role, color: socket.user.color }
    });

    // Release lock
    if (fieldLocks[ticketId]?.[fieldName]) {
      delete fieldLocks[ticketId][fieldName];
      io.to(ticketId).emit('field_unlocked', { fieldName });
    }

    // Status change gets a prominent notification
    if (fieldName === 'status') {
      io.to(ticketId).emit('status_changed', {
        status: value,
        agent: { name: socket.user.name, role: socket.user.role, color: socket.user.color }
      });
    }
  });

  socket.on('disconnect', () => {
    if (socket.currentTicket) leaveTicket(socket, socket.currentTicket);
    console.log(`[-] ${socket.user.name} disconnected`);
  });
});

function leaveTicket(socket, ticketId) {
  if (!roomPresence[ticketId]) return;
  delete roomPresence[ticketId][socket.id];

  if (fieldLocks[ticketId]) {
    Object.keys(fieldLocks[ticketId]).forEach(field => {
      if (fieldLocks[ticketId][field]?.name === socket.user.name) {
        delete fieldLocks[ticketId][field];
        socket.to(ticketId).emit('field_unlocked', { fieldName: field });
      }
    });
  }

  socket.leave(ticketId);
  socket.to(ticketId).emit('presence_update', Object.values(roomPresence[ticketId]));
  socket.to(ticketId).emit('agent_left', { name: socket.user.name, role: socket.user.role });
}

// ─── Start ────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3001;

db.init().then(() => {
  server.listen(PORT, () => {
    console.log(`\n╔══════════════════════════════════════════════╗`);
    console.log(`║  CRM Canvas Server running on port ${PORT}      ║`);
    console.log(`╠══════════════════════════════════════════════╣`);
    console.log(`║  Service Portal → http://localhost:3002      ║`);
    console.log(`║  Sales Portal   → http://localhost:3003      ║`);
    console.log(`║  Admin Portal   → http://localhost:3004      ║`);
    console.log(`╚══════════════════════════════════════════════╝\n`);
  });
  require('./portal-server');
}).catch(err => {
  console.error('[DB] Failed to initialise database:', err);
  process.exit(1);
});
