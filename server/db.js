/**
 * CRM Canvas — SQLite Database (sql.js, pure JS, no native build required)
 *
 * Tables:
 *   tickets      — core ticket fields
 *   interactions — interaction history rows (FK: ticket_id)
 *
 * The database is persisted to disk as  server/data/crm.db  so data
 * survives server restarts.  On first run the schema is created and
 * seeded with the three demo tickets.
 */

const initSqlJs = require('sql.js');
const fs        = require('fs');
const path      = require('path');

const DB_DIR  = path.join(__dirname, 'data');
const DB_PATH = path.join(DB_DIR, 'crm.db');

let db; // sql.js Database instance (synchronous API)

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Persist the in-memory db to disk after every write. */
function save() {
  const data = db.export();          // Uint8Array
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

/** Execute a statement with no return value, then save. */
function run(sql, params = []) {
  db.run(sql, params);
  save();
}

/** Return all rows as plain objects. */
function all(sql, params = []) {
  const stmt   = db.prepare(sql);
  stmt.bind(params);
  const rows   = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
}

/** Return a single row or null. */
function get(sql, params = []) {
  const rows = all(sql, params);
  return rows[0] || null;
}

// ─── Schema ───────────────────────────────────────────────────────────────────

const SCHEMA = `
CREATE TABLE IF NOT EXISTS tickets (
  id               TEXT PRIMARY KEY,
  customer         TEXT NOT NULL,
  contact          TEXT NOT NULL,
  email            TEXT NOT NULL,
  phone            TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'Open',
  priority         TEXT NOT NULL DEFAULT 'Medium',
  category         TEXT NOT NULL DEFAULT 'General',
  opportunityStage TEXT NOT NULL DEFAULT 'Prospecting',
  opportunityValue TEXT NOT NULL DEFAULT '',
  subject          TEXT NOT NULL,
  notes            TEXT NOT NULL DEFAULT '',
  internalNotes    TEXT NOT NULL DEFAULT '',
  createdAt        TEXT NOT NULL,
  updatedAt        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS interactions (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  ticketId  TEXT    NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  type      TEXT    NOT NULL DEFAULT 'note',
  agent     TEXT    NOT NULL,
  date      TEXT    NOT NULL,
  note      TEXT    NOT NULL
);
`;

// ─── Seed data ────────────────────────────────────────────────────────────────

const SEED_TICKETS = [
  {
    id: 'ticket_001',
    customer: 'Acme Corporation',
    contact: 'Jane Smith',
    email: 'jane.smith@acme.com',
    phone: '+1 (555) 234-5678',
    status: 'In Progress',
    priority: 'High',
    category: 'Technical Support',
    opportunityStage: 'Negotiation',
    opportunityValue: '$42,000',
    subject: 'Enterprise License Renewal & API Integration Issue',
    notes: 'Customer is experiencing intermittent API timeouts during peak hours. Sales has offered a 15% renewal discount pending resolution.',
    internalNotes: '',
    createdAt: '2024-01-15T09:00:00Z',
    interactions: [
      { type: 'call',  agent: 'Sarah (Service)', date: '2024-01-15', note: 'Initial contact. Customer reported API issues starting last week.' },
      { type: 'email', agent: 'Mike (Sales)',    date: '2024-01-16', note: 'Sent renewal proposal with discount offer to incentivise quick resolution.' },
      { type: 'call',  agent: 'Sarah (Service)', date: '2024-01-17', note: 'Escalated to engineering team. Ticket priority upgraded to High.' }
    ]
  },
  {
    id: 'ticket_002',
    customer: 'TechStart Inc.',
    contact: 'Bob Johnson',
    email: 'bob@techstart.io',
    phone: '+1 (555) 987-6543',
    status: 'Open',
    priority: 'Medium',
    category: 'Billing',
    opportunityStage: 'Proposal',
    opportunityValue: '$8,500',
    subject: 'Invoice Discrepancy – Q4 Billing Cycle',
    notes: 'Customer claims they were charged for two Pro seats they cancelled in October.',
    internalNotes: '',
    createdAt: '2024-01-18T14:00:00Z',
    interactions: [
      { type: 'email', agent: 'Lisa (Service)', date: '2024-01-18', note: 'Customer emailed billing team. Discrepancy under review.' }
    ]
  },
  {
    id: 'ticket_003',
    customer: 'Global Retail Co.',
    contact: 'Alice Wang',
    email: 'alice.wang@globalretail.com',
    phone: '+1 (555) 111-2222',
    status: 'Resolved',
    priority: 'Low',
    category: 'Feature Request',
    opportunityStage: 'Closed Won',
    opportunityValue: '$120,000',
    subject: 'Custom Dashboard Export Feature',
    notes: 'Feature delivered in v3.2 release. Customer confirmed working.',
    internalNotes: '',
    createdAt: '2024-01-10T10:00:00Z',
    interactions: [
      { type: 'meeting', agent: 'Tom (Sales)', date: '2024-01-10', note: 'Demo of proposed export feature. Customer excited about CSV + PDF formats.' },
      { type: 'email',   agent: 'Dev Team',   date: '2024-01-20', note: 'Feature shipped in v3.2. Notified customer.' }
    ]
  }
];

function seed() {
  const now = new Date().toISOString();
  for (const t of SEED_TICKETS) {
    db.run(
      `INSERT OR IGNORE INTO tickets
         (id,customer,contact,email,phone,status,priority,category,
          opportunityStage,opportunityValue,subject,notes,internalNotes,createdAt,updatedAt)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [t.id, t.customer, t.contact, t.email, t.phone,
       t.status, t.priority, t.category, t.opportunityStage,
       t.opportunityValue, t.subject, t.notes, t.internalNotes,
       t.createdAt, now]
    );
    for (const i of t.interactions) {
      // Only insert if no interactions exist for this ticket yet
      const existing = get('SELECT COUNT(*) as c FROM interactions WHERE ticketId=?', [t.id]);
      if (!existing || existing.c === 0) {
        db.run(
          `INSERT INTO interactions (ticketId,type,agent,date,note) VALUES (?,?,?,?,?)`,
          [t.id, i.type, i.agent, i.date, i.note]
        );
      }
    }
  }
  save();
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Initialise the database.  Must be awaited before using any other export.
 * Returns the db instance (rarely needed directly).
 */
async function init() {
  // Ensure data dir exists
  if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });

  const SQL = await initSqlJs();

  if (fs.existsSync(DB_PATH)) {
    // Load existing database from disk
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
    console.log('[DB] Loaded existing database from', DB_PATH);
  } else {
    // Fresh database
    db = new SQL.Database();
    console.log('[DB] Created new database at', DB_PATH);
  }

  // Always run schema (CREATE TABLE IF NOT EXISTS is idempotent)
  db.run(SCHEMA);
  seed();
  save();

  const ticketCount = get('SELECT COUNT(*) as c FROM tickets').c;
  console.log(`[DB] Ready — ${ticketCount} ticket(s) in database`);
  return db;
}

/** Return all tickets (list view — no interactions). */
function getTickets() {
  return all(`
    SELECT id, customer, contact, status, priority, category, subject, updatedAt
    FROM tickets
    ORDER BY updatedAt DESC
  `);
}

/** Return a single ticket with all interactions. */
function getTicket(id) {
  const ticket = get('SELECT * FROM tickets WHERE id=?', [id]);
  if (!ticket) return null;
  ticket.interactions = all(
    'SELECT id, type, agent, date, note FROM interactions WHERE ticketId=? ORDER BY id ASC',
    [id]
  );
  return ticket;
}

/** Check if a ticket exists (fast). */
function ticketExists(id) {
  return !!get('SELECT 1 FROM tickets WHERE id=?', [id]);
}

/**
 * Update a single field on a ticket.
 * Returns true if a row was changed, false if field is not a valid column.
 */
const TICKET_COLUMNS = new Set([
  'customer','contact','email','phone','status','priority','category',
  'opportunityStage','opportunityValue','subject','notes','internalNotes'
]);

function updateTicketField(id, fieldName, value) {
  if (!TICKET_COLUMNS.has(fieldName)) return false;
  const now = new Date().toISOString();
  run(`UPDATE tickets SET ${fieldName}=?, updatedAt=? WHERE id=?`, [value, now, id]);
  return true;
}

/** Add a new interaction row to a ticket. */
function addInteraction(ticketId, { type, agent, date, note }) {
  run(
    'INSERT INTO interactions (ticketId,type,agent,date,note) VALUES (?,?,?,?,?)',
    [ticketId, type, agent, date, note]
  );
  return get('SELECT last_insert_rowid() as id').id;
}

module.exports = { init, getTickets, getTicket, ticketExists, updateTicketField, addInteraction, TICKET_COLUMNS };
