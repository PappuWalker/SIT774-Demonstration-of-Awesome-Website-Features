/* ═══════════════════════════════════════════════════════
   CRM CANVAS — Shared Client Library
   ═══════════════════════════════════════════════════════ */

const SERVER_URL = 'http://localhost:3001';

// ─── Toast notifications ───────────────────────────────────────────────────────
function showToast(title, body = '', type = '') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast${type ? ' toast-' + type : ''}`;
  toast.innerHTML = `<div class="toast-title">${title}</div>${body ? `<div class="toast-body">${body}</div>` : ''}`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('toast-out');
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// ─── Badge helpers ─────────────────────────────────────────────────────────────
function statusBadge(status) {
  const map = { 'Open': 'open', 'In Progress': 'progress', 'Resolved': 'resolved' };
  const key = map[status] || 'open';
  return `<span class="badge badge-${key}">${status}</span>`;
}
function priorityBadge(priority) {
  const map = { 'High': 'high', 'Medium': 'medium', 'Low': 'low' };
  const key = map[priority] || 'medium';
  return `<span class="badge badge-${key}">${priority}</span>`;
}

// ─── Relative time ────────────────────────────────────────────────────────────
function relativeTime(iso) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

// ─── Interaction icons ─────────────────────────────────────────────────────────
function interactionIcon(type) {
  return { call: '📞', email: '📧', meeting: '🤝', note: '📝' }[type] || '💬';
}

// ─── CRM Canvas App ───────────────────────────────────────────────────────────
class CRMCanvas {
  constructor(role, accentColor, accentDim) {
    this.role = role;
    this.token = null;
    this.user = null;
    this.socket = null;
    this.currentTicketId = null;
    this.tickets = [];
    this.fieldTimers = {};  // debounce timers for field lock release

    document.documentElement.style.setProperty('--accent', accentColor);
    document.documentElement.style.setProperty('--accent-dim', accentDim);
  }

  // ── Auth ────────────────────────────────────────────────────────────────────
  async login(username, password) {
    const res = await fetch(`${SERVER_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    if (!res.ok) throw new Error('Invalid credentials');
    const data = await res.json();
    this.token = data.token;
    this.user = data.agent;
    this.connectSocket();
    return data.agent;
  }

  logout() {
    if (this.socket) this.socket.disconnect();
    this.token = null;
    this.user = null;
    this.currentTicketId = null;
    document.getElementById('app').classList.remove('visible');
    document.getElementById('login-screen').style.display = 'flex';
  }

  // ── Socket ──────────────────────────────────────────────────────────────────
  connectSocket() {
    this.socket = io(SERVER_URL, { auth: { token: this.token } });

    this.socket.on('connect', () => {
      console.log('[Socket] Connected');
      document.querySelector('.conn-banner')?.remove();
    });

    this.socket.on('disconnect', () => {
      console.log('[Socket] Disconnected');
      showToast('Connection lost', 'Trying to reconnect...', 'warning');
    });

    this.socket.on('presence_update', (agents) => this.updatePresence(agents));
    this.socket.on('agent_joined', ({ name, role, color }) => {
      showToast(`${name} joined`, `${role} is now viewing this ticket`);
    });
    this.socket.on('agent_left', ({ name, role }) => {
      showToast(`${name} left`, `${role} is no longer viewing this ticket`, 'warning');
    });

    this.socket.on('field_locked', ({ fieldName, agent }) => {
      this.applyFieldLock(fieldName, agent);
    });
    this.socket.on('field_unlocked', ({ fieldName }) => {
      this.removeFieldLock(fieldName);
    });

    this.socket.on('field_updated', ({ fieldName, value, agent }) => {
      this.applyFieldUpdate(fieldName, value, agent);
    });

    this.socket.on('status_changed', ({ status, agent }) => {
      showToast(`Status updated to "${status}"`, `Changed by ${agent.name} (${agent.role})`, 'success');
      const badge = document.getElementById('live-status-badge');
      if (badge) badge.outerHTML = statusBadge(status);
    });

    this.socket.on('field_locks_update', (locks) => {
      Object.entries(locks).forEach(([fieldName, agent]) => {
        this.applyFieldLock(fieldName, agent);
      });
    });
  }

  // ── Tickets ─────────────────────────────────────────────────────────────────
  async loadTickets() {
    const res = await fetch(`${SERVER_URL}/api/tickets`, {
      headers: { Authorization: `Bearer ${this.token}` }
    });
    this.tickets = await res.json();
    return this.tickets;
  }

  async loadTicket(ticketId) {
    const res = await fetch(`${SERVER_URL}/api/tickets/${ticketId}`, {
      headers: { Authorization: `Bearer ${this.token}` }
    });
    if (!res.ok) throw new Error('Failed to load ticket');
    return res.json();
  }

  joinTicketRoom(ticketId) {
    if (this.currentTicketId) {
      this.socket.emit('leave_ticket', this.currentTicketId);
    }
    this.currentTicketId = ticketId;
    this.socket.emit('join_ticket', ticketId);
  }

  // ── Field interactions ───────────────────────────────────────────────────────
  onFieldFocus(fieldName) {
    if (!this.currentTicketId) return;
    this.socket.emit('field_typing_start', { ticketId: this.currentTicketId, fieldName });
  }

  onFieldChange(fieldName, value) {
    if (!this.currentTicketId) return;
    // Debounce: save after 800ms of inactivity
    clearTimeout(this.fieldTimers[fieldName]);
    this.fieldTimers[fieldName] = setTimeout(() => {
      this.socket.emit('field_change', { ticketId: this.currentTicketId, fieldName, value });
    }, 800);
  }

  onFieldBlur(fieldName, value) {
    if (!this.currentTicketId) return;
    clearTimeout(this.fieldTimers[fieldName]);
    this.socket.emit('field_change', { ticketId: this.currentTicketId, fieldName, value });
    this.socket.emit('field_typing_stop', { ticketId: this.currentTicketId, fieldName });
  }

  // ── UI updates ───────────────────────────────────────────────────────────────
  updatePresence(agents) {
    const container = document.getElementById('presence-avatars');
    if (!container) return;
    // Filter out current user
    const others = agents.filter(a => a.name !== this.user.name);
    const label = document.getElementById('presence-label');
    if (label) label.textContent = others.length > 0 ? `${others.length} also viewing` : 'Only you';

    container.innerHTML = others.map(a => `
      <div class="presence-avatar" style="background:${a.color}20;color:${a.color};border-color:${a.color}40">
        ${a.avatar}
        <div class="tooltip">${a.name} (${a.role})</div>
      </div>`).join('');
  }

  applyFieldLock(fieldName, agent) {
    const el = document.querySelector(`[data-field="${fieldName}"]`);
    const labelEl = document.querySelector(`[data-field-label="${fieldName}"]`);
    if (!el) return;

    // Don't lock own field
    if (agent.name === this.user?.name) return;

    el.classList.add('locked');
    el.style.setProperty('--lock-color', agent.color);
    el.disabled = true;

    if (labelEl) {
      const existing = labelEl.querySelector('.field-lock-indicator');
      if (!existing) {
        const indicator = document.createElement('span');
        indicator.className = 'field-lock-indicator';
        indicator.style.cssText = `background:${agent.color}20;color:${agent.color};`;
        indicator.innerHTML = `
          ✏️ ${agent.name}
          <span class="typing-dots">
            <span style="background:${agent.color}"></span>
            <span style="background:${agent.color}"></span>
            <span style="background:${agent.color}"></span>
          </span>`;
        labelEl.appendChild(indicator);
      }
    }
  }

  removeFieldLock(fieldName) {
    const el = document.querySelector(`[data-field="${fieldName}"]`);
    const labelEl = document.querySelector(`[data-field-label="${fieldName}"]`);
    if (el) {
      el.classList.remove('locked');
      el.disabled = false;
    }
    if (labelEl) {
      labelEl.querySelector('.field-lock-indicator')?.remove();
    }
  }

  applyFieldUpdate(fieldName, value, agent) {
    const el = document.querySelector(`[data-field="${fieldName}"]`);
    if (!el) return;
    el.value = value;
    el.style.transition = 'background 0.4s';
    el.style.background = `${agent.color}18`;
    setTimeout(() => { el.style.background = ''; }, 1500);
    showToast(`Field updated`, `${agent.name} changed ${fieldName.replace(/([A-Z])/g, ' $1').toLowerCase()}`);
  }

  // ── Bind editable field ──────────────────────────────────────────────────────
  bindField(el, fieldName) {
    el.setAttribute('data-field', fieldName);
    el.addEventListener('focus', () => this.onFieldFocus(fieldName));
    el.addEventListener('input', () => this.onFieldChange(fieldName, el.value));
    el.addEventListener('blur',  () => this.onFieldBlur(fieldName, el.value));
  }
}
