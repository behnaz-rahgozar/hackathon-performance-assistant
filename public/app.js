'use strict';

// ── Tab switching ──────────────────────────────────────────────────────────
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach((s) => s.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
  });
});

// ── Badge helpers ──────────────────────────────────────────────────────────
function setBadge(id, state, text) {
  const el = document.getElementById(id);
  el.className = `badge badge-${state}`;
  el.textContent = text;
}

async function refreshBadges() {
  try {
    const res = await fetch('/sources/status');
    const data = await res.json();
    setBadge(
      'badge-tasks',
      data.tasks === 'loaded' ? 'on' : 'off',
      data.tasks === 'loaded' ? 'Tasks: ✓ loaded' : 'Tasks: not loaded'
    );
    setBadge(
      'badge-slack',
      data.slack === 'loaded' ? 'on' : 'off',
      data.slack === 'loaded' ? 'Slack: ✓ loaded' : 'Slack: not loaded'
    );
  } catch (_) {}
}

// ── File input label ───────────────────────────────────────────────────────
document.getElementById('task-file').addEventListener('change', (e) => {
  const name = e.target.files[0]?.name || 'Choose file…';
  document.getElementById('task-file-name').textContent = name;
});

// ── Task upload ────────────────────────────────────────────────────────────
document.getElementById('btn-upload-tasks').addEventListener('click', async () => {
  const file = document.getElementById('task-file').files[0];
  const statusEl = document.getElementById('tasks-status');
  if (!file) {
    setStatus(statusEl, 'err', 'Please choose a file first.');
    return;
  }
  const btn = document.getElementById('btn-upload-tasks');
  btn.disabled = true;
  btn.textContent = 'Uploading…';
  setStatus(statusEl, '', '');
  try {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch('/sources/tasks', { method: 'POST', body: formData });
    const data = await res.json();
    if (data.ok) {
      if (data.taskContext) loadedContext.taskContext = data.taskContext;
      setStatus(statusEl, 'ok', `✓ Loaded ${data.count} tasks.`);
    } else {
      setStatus(statusEl, 'err', `Error: ${data.error}`);
    }
    await refreshBadges();
  } catch (err) {
    setStatus(statusEl, 'err', `Failed: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Upload Tasks';
  }
});

// ── Slack connect ──────────────────────────────────────────────────────────
document.getElementById('btn-connect-slack').addEventListener('click', async () => {
  const token = document.getElementById('slack-token').value.trim();
  const channel = document.getElementById('slack-channel').value.trim();
  const statusEl = document.getElementById('slack-status');
  if (!token || !channel) {
    setStatus(statusEl, 'err', 'Both token and channel are required.');
    return;
  }
  const btn = document.getElementById('btn-connect-slack');
  btn.disabled = true;
  btn.textContent = 'Connecting…';
  setStatus(statusEl, '', '');
  try {
    const res = await fetch('/sources/slack', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, channel }),
    });
    const data = await res.json();
    if (data.ok) {
      if (data.slackContext) loadedContext.slackContext = data.slackContext;
      setStatus(statusEl, 'ok', `✓ Fetched ${data.count} messages from #${data.channel}.`);
    } else {
      setStatus(statusEl, 'err', `Error: ${data.error}`);
    }
    await refreshBadges();
  } catch (err) {
    setStatus(statusEl, 'err', `Failed: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Connect Slack';
  }
});

// ── Clear sources ──────────────────────────────────────────────────────────
document.getElementById('btn-clear').addEventListener('click', async () => {
  await fetch('/sources/clear', { method: 'POST' });
  loadedContext = { taskContext: '', slackContext: '' };
  setStatus(document.getElementById('tasks-status'), '', '');
  setStatus(document.getElementById('slack-status'), '', '');
  document.getElementById('task-file').value = '';
  document.getElementById('task-file-name').textContent = 'Choose file…';
  document.getElementById('slack-token').value = '';
  document.getElementById('slack-channel').value = '';
  await refreshBadges();
});

function setStatus(el, cls, text) {
  el.className = `status-msg${cls ? ' ' + cls : ''}`;
  el.textContent = text;
}

// ── Chat ───────────────────────────────────────────────────────────────────
const chatEl = document.getElementById('chat-messages');
const inputEl = document.getElementById('chat-input');
const sendBtn = document.getElementById('btn-send');
let history = [];

// Client-side context store (survives across serverless invocations)
let loadedContext = { taskContext: '', slackContext: '' };

function getContext() {
  const parts = [loadedContext.taskContext, loadedContext.slackContext].filter(Boolean);

  // Append goals context so the AI is aware of the user's goals
  const goals = loadGoals();
  if (goals.length > 0) {
    const goalsCtx = `## Goals\n` + goals.map(g =>
      `- [${g.done ? 'done' : g.progress + '%'}] ${g.title} (${periodLabels[g.period] || g.period})`
    ).join('\n');
    parts.push(goalsCtx);
  }

  // Append focus session data so the AI is aware of tracked focus time
  const sessions = getFocusSessions();
  const trackedSec = getTodayTotalSec() + (focusActive ? Math.floor((Date.now() - focusStartTime) / 1000) : 0);
  if (trackedSec > 0 || sessions.length > 0) {
    const focusCtx = `## Focus Tracker (Today)\nSessions: ${sessions.length}\nTotal focus time: ${formatTotal(trackedSec)}\nCurrently focusing: ${focusActive ? 'Yes' : 'No'}`;
    parts.push(focusCtx);
  }

  return parts.join('\n\n');
}

async function callLLMDirect(message, history, context) {
  const res = await fetch('/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, history: history.slice(-20), context }),
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Server error ${res.status}`);
  }

  const data = await res.json();
  return data.reply;
}

function appendMsg(role, text) {
  const div = document.createElement('div');
  div.className = `msg msg-${role}`;
  div.textContent = text;
  chatEl.appendChild(div);
  chatEl.scrollTop = chatEl.scrollHeight;
  return div;
}

async function sendMessage() {
  const message = inputEl.value.trim();
  if (!message) return;
  inputEl.value = '';
  sendBtn.disabled = true;

  appendMsg('user', message);
  const typing = appendMsg('typing', '⏳ Thinking…');

  try {
    const reply = await callLLMDirect(message, history, getContext());
    typing.remove();
    appendMsg('assistant', reply);
    history.push({ role: 'user', content: message });
    history.push({ role: 'assistant', content: reply });
    if (history.length > 40) history = history.slice(-40);
  } catch (err) {
    typing.remove();
    appendMsg('assistant', `Error: ${err.message}`);
  } finally {
    sendBtn.disabled = false;
    inputEl.focus();
  }
}

sendBtn.addEventListener('click', sendMessage);
inputEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

// ── Load Demo Data ─────────────────────────────────────────────────────────
document.getElementById('btn-load-demo').addEventListener('click', async () => {
  const btn = document.getElementById('btn-load-demo');
  const statusEl = document.getElementById('demo-status');
  btn.disabled = true;
  btn.textContent = 'Loading…';
  setStatus(statusEl, '', '');
  try {
    const res = await fetch('/sources/demo', { method: 'POST' });
    const data = await res.json();
    if (data.ok) {
      if (data.taskContext) loadedContext.taskContext = data.taskContext;
      if (data.slackContext) loadedContext.slackContext = data.slackContext;
      setStatus(statusEl, 'ok', `✓ Loaded ${data.tasks} tasks & ${data.messages} Slack messages. Switch to Chat and ask away!`);
    } else {
      setStatus(statusEl, 'err', `Error: ${data.error}`);
    }
    // Inject demo goals
    injectDemoGoals();
    renderGoals();
    // Inject demo focus sessions for the past 30 days
    injectDemoFocusSessions();
    updateFocusTodayLabel();
    setFocusPeriod(focusHistoryPeriod); // re-render current view

    await refreshBadges();
  } catch (err) {
    setStatus(statusEl, 'err', `Failed: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Load Demo Data';
  }
});

function injectDemoGoals() {
  const existing = loadGoals();
  if (existing.length > 0) return; // don't overwrite existing goals
  const now = Date.now();
  const demoGoals = [
    { id: '1', title: 'Launch Q3 email campaign to 20k subscribers', period: 'week', progress: 80, done: false, createdAt: now - 5 * 86400000 },
    { id: '2', title: 'Complete SEO audit and keyword report', period: 'week', progress: 0, done: false, createdAt: now - 4 * 86400000 },
    { id: '3', title: 'Finalize influencer partnership contracts (10 creators)', period: 'week', progress: 50, done: false, createdAt: now - 3 * 86400000 },
    { id: '4', title: 'Reach 500 webinar registrations', period: 'month', progress: 68, done: false, createdAt: now - 10 * 86400000 },
    { id: '5', title: 'Publish 4 customer case studies', period: 'month', progress: 25, done: false, createdAt: now - 8 * 86400000 },
    { id: '6', title: 'Brand refresh rollout across all channels', period: 'month', progress: 100, done: true, createdAt: now - 12 * 86400000 },
    { id: '7', title: 'Grow email list from 8k to 12k subscribers', period: 'quarter', progress: 45, done: false, createdAt: now - 30 * 86400000 },
    { id: '8', title: 'Achieve 15% increase in organic search traffic', period: 'quarter', progress: 30, done: false, createdAt: now - 25 * 86400000 },
    { id: '9', title: 'Launch new product landing page with A/B tests', period: 'quarter', progress: 60, done: false, createdAt: now - 20 * 86400000 },
  ];
  saveGoals(demoGoals);
}

function injectDemoFocusSessions() {
  const now = new Date();
  // Sessions pattern per weekday (0=Sun): [durationsSec array]
  const weekdayPattern = {
    0: [],                           // Sunday: off
    1: [5400, 3600],                 // Monday: 90m + 60m
    2: [4500, 2700, 1800],           // Tuesday: 75m + 45m + 30m
    3: [3600, 4500],                 // Wednesday: 60m + 75m
    4: [5400, 1800],                 // Thursday: 90m + 30m
    5: [3600, 3000],                 // Friday: 60m + 50m
    6: [],                           // Saturday: off
  };
  // Inject for past 30 days (not today — today user can track themselves)
  for (let i = 30; i >= 1; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const dow = d.getDay();
    const durations = weekdayPattern[dow];
    if (!durations || durations.length === 0) continue;

    // Only inject if no existing data for that day
    const key = dateKey(d);
    const existing = localStorage.getItem(key);
    if (existing && JSON.parse(existing).length > 0) continue;

    // Build sessions: first session starts at ~9am, subsequent ones spaced 1.5h apart
    const sessions = [];
    let startHour = 9 * 3600; // 9:00 AM in seconds from midnight
    durations.forEach((dur, idx) => {
      const dayBase = new Date(d); dayBase.setHours(0, 0, 0, 0);
      const startMs = dayBase.getTime() + (startHour + idx * 5400) * 1000; // +1.5h gap each
      sessions.push({ start: startMs, durationSec: dur });
    });
    localStorage.setItem(key, JSON.stringify(sessions));
  }
}

// ── Focus Tracker ──────────────────────────────────────────────────────────

const FOCUS_KEY_PREFIX = 'focus_sessions_';
const FOCUS_ACTIVE_KEY = 'focus_active_session';

function dateKey(date) {
  return FOCUS_KEY_PREFIX + (date || new Date()).toDateString();
}

let focusActive = false;
let focusStartTime = null;
let focusTimerInterval = null;

function getFocusSessions(date) {
  try { return JSON.parse(localStorage.getItem(dateKey(date)) || '[]'); } catch { return []; }
}

function saveFocusSession(durationSec, startTs) {
  const sessions = getFocusSessions();
  sessions.push({ start: startTs || focusStartTime, durationSec });
  localStorage.setItem(dateKey(), JSON.stringify(sessions));
}

function getTodayTotalSec() {
  return getFocusSessions().reduce((sum, s) => sum + s.durationSec, 0);
}

// Get last N days of focus data
function getWeeklyData(days = 7) {
  const result = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const sessions = getFocusSessions(d);
    const totalSec = sessions.reduce((sum, s) => sum + s.durationSec, 0);
    result.push({ date: d, sessions: sessions.length, totalSec });
  }
  return result;
}

function formatDuration(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatTotal(sec) {
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m`;
  return `${(sec / 3600).toFixed(1)}h`;
}

function updateFocusTodayLabel() {
  const sessions = getFocusSessions();
  const total = getTodayTotalSec();
  document.getElementById('focus-today').textContent =
    `Today: ${sessions.length} session${sessions.length !== 1 ? 's' : ''} · ${formatTotal(total)} total`;
}

// Recover any interrupted session on page load
function recoverInterruptedSession() {
  const saved = localStorage.getItem(FOCUS_ACTIVE_KEY);
  if (!saved) return;
  try {
    const { startTime } = JSON.parse(saved);
    const elapsed = Math.floor((Date.now() - startTime) / 1000);
    if (elapsed > 10 && elapsed < 8 * 3600) {
      // Save as a completed session on the day it started
      const startDate = new Date(startTime);
      const sessions = JSON.parse(localStorage.getItem(dateKey(startDate)) || '[]');
      sessions.push({ start: startTime, durationSec: elapsed });
      localStorage.setItem(dateKey(startDate), JSON.stringify(sessions));
    }
    localStorage.removeItem(FOCUS_ACTIVE_KEY);
  } catch (_) {
    localStorage.removeItem(FOCUS_ACTIVE_KEY);
  }
}

function startFocus() {
  focusActive = true;
  focusStartTime = Date.now();
  // Save to localStorage so crash recovery works
  localStorage.setItem(FOCUS_ACTIVE_KEY, JSON.stringify({ startTime: focusStartTime }));
  const tracker = document.getElementById('focus-tracker');
  const btn = document.getElementById('btn-focus-toggle');
  const statusEl = document.getElementById('focus-status');

  tracker.classList.add('focusing');
  btn.textContent = '⏹ Stop Focus';
  btn.className = 'btn btn-focus-stop';
  statusEl.textContent = 'Focusing…';

  focusTimerInterval = setInterval(() => {
    const elapsed = Math.floor((Date.now() - focusStartTime) / 1000);
    document.getElementById('focus-timer').textContent = formatDuration(elapsed);
  }, 1000);
}

function stopFocus() {
  if (!focusActive) return;
  focusActive = false;
  clearInterval(focusTimerInterval);

  const durationSec = Math.floor((Date.now() - focusStartTime) / 1000);
  localStorage.removeItem(FOCUS_ACTIVE_KEY);
  if (durationSec >= 10) saveFocusSession(durationSec); // only save sessions ≥ 10 seconds

  const tracker = document.getElementById('focus-tracker');
  const btn = document.getElementById('btn-focus-toggle');
  const statusEl = document.getElementById('focus-status');

  tracker.classList.remove('focusing');
  btn.textContent = '🎯 Start Focus';
  btn.className = 'btn btn-focus-start';
  statusEl.textContent = 'Ready to focus';
  document.getElementById('focus-timer').textContent = '00:00:00';

  updateFocusTodayLabel();
  // Refresh dashboard KPIs to reflect new focus hours
  computeDashboard();
}

document.getElementById('btn-focus-toggle').addEventListener('click', () => {
  if (focusActive) stopFocus();
  else startFocus();
});

// ── Focus History period toggle ─────────────────────────────────────────────
let focusHistoryPeriod = 'today'; // 'today' | 'week' | 'month'

function setFocusPeriod(period) {
  focusHistoryPeriod = period;
  ['today', 'week', 'month'].forEach(p => {
    document.getElementById(`btn-period-${p}`).classList.toggle('active', p === period);
  });
  const showTimeline = period === 'today';
  document.getElementById('focus-today-timeline').style.display = showTimeline ? '' : 'none';
  document.getElementById('weekly-focus-history').style.display = showTimeline ? 'none' : '';
  if (period === 'today') renderTodayTimeline();
  else renderWeeklyHistory();
}

document.getElementById('btn-period-today').addEventListener('click', () => {
  document.getElementById('pick-date').value = '';
  document.getElementById('pick-date').classList.remove('active');
  setFocusPeriod('today');
});
document.getElementById('btn-period-week').addEventListener('click', () => {
  document.getElementById('pick-date').value = '';
  document.getElementById('pick-date').classList.remove('active');
  setFocusPeriod('week');
});
document.getElementById('btn-period-month').addEventListener('click', () => {
  document.getElementById('pick-date').value = '';
  document.getElementById('pick-date').classList.remove('active');
  setFocusPeriod('month');
});

document.getElementById('pick-date').addEventListener('change', (e) => {
  const val = e.target.value; // 'YYYY-MM-DD'
  if (!val) return;
  // Deactivate other buttons
  ['today', 'week', 'month'].forEach(p => {
    document.getElementById(`btn-period-${p}`).classList.remove('active');
  });
  e.target.classList.add('active');
  focusHistoryPeriod = 'date';

  // Show timeline for chosen date
  const chosen = new Date(val + 'T00:00:00');
  document.getElementById('focus-today-timeline').style.display = '';
  document.getElementById('weekly-focus-history').style.display = 'none';
  renderDateTimeline(chosen);
});

// Init focus tracker state on page load
recoverInterruptedSession();
updateFocusTodayLabel();
setFocusPeriod('today');

function renderDateTimeline(dateObj) {
  const el = document.getElementById('focus-today-timeline');
  if (!el) return;

  const sessions = getFocusSessions(dateObj);
  const isToday = dateObj.toDateString() === new Date().toDateString();
  const dayStart = new Date(dateObj); dayStart.setHours(8, 0, 0, 0);
  const dayEnd = new Date(dateObj); dayEnd.setHours(20, 0, 0, 0);
  const dayMs = dayEnd - dayStart;
  const label = dateObj.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  if (sessions.length === 0) {
    el.innerHTML = `<div class="focus-timeline-empty">No focus sessions on ${label}.</div>`;
    return;
  }

  const allSessions = [...sessions].sort((a, b) => a.start - b.start);
  const hours = [];
  for (let h = 8; h <= 20; h += 2) hours.push(`${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`);

  const segments = [];
  let cursor = dayStart.getTime();
  allSessions.forEach(s => {
    const sStart = Math.max(s.start, dayStart.getTime());
    const sEnd = Math.min(s.start + s.durationSec * 1000, dayEnd.getTime());
    if (sStart > cursor) segments.push({ type: 'off', startMs: cursor, endMs: sStart });
    if (sEnd > sStart) segments.push({ type: 'on', startMs: sStart, endMs: sEnd });
    cursor = Math.max(cursor, sEnd);
  });
  if (cursor < dayEnd.getTime()) segments.push({ type: 'off', startMs: cursor, endMs: dayEnd.getTime() });

  const trackHtml = segments.map(seg => {
    const pct = ((seg.endMs - seg.startMs) / dayMs * 100).toFixed(2);
    const left = ((seg.startMs - dayStart.getTime()) / dayMs * 100).toFixed(2);
    const dur = formatTotal(Math.round((seg.endMs - seg.startMs) / 1000));
    return `<div class="focus-segment ${seg.type}" style="left:${left}%;width:${pct}%" title="${seg.type === 'on' ? '🎯 ' + dur : '⏸ ' + dur}"></div>`;
  }).join('');

  const totalSec = sessions.reduce((s, x) => s + x.durationSec, 0);
  el.innerHTML = `
    <div style="font-size:11px;color:var(--muted);margin-bottom:4px">${label}</div>
    <div class="focus-timeline-header">${hours.map(h => `<span>${h}</span>`).join('')}</div>
    <div class="focus-timeline-track">${trackHtml}</div>
    <div class="focus-timeline-legend">
      <span><span class="focus-legend-dot" style="background:var(--success)"></span>Focus ON</span>
      <span><span class="focus-legend-dot" style="background:var(--border)"></span>Focus OFF</span>
      <span style="margin-left:auto">${sessions.length} session${sessions.length!==1?'s':''} · ${formatTotal(totalSec)} total</span>
    </div>
  `;
}

function renderTodayTimeline() {
  const el = document.getElementById('focus-today-timeline');
  if (!el) return;

  const sessions = getFocusSessions(); // today's sessions
  const now = new Date();
  const dayStart = new Date(now); dayStart.setHours(8, 0, 0, 0);
  const dayEnd = new Date(now); dayEnd.setHours(20, 0, 0, 0);
  const dayMs = dayEnd - dayStart;

  if (sessions.length === 0 && !focusActive) {
    el.innerHTML = `<div class="focus-timeline-empty">No focus sessions today. Press 🎯 Start Focus to begin!</div>`;
    return;
  }

  // Build segments: sorted sessions + optional active session
  const allSessions = [...sessions];
  if (focusActive && focusStartTime) {
    allSessions.push({ start: focusStartTime, durationSec: Math.floor((Date.now() - focusStartTime) / 1000), active: true });
  }
  allSessions.sort((a, b) => a.start - b.start);

  // Time labels
  const hours = [];
  for (let h = 8; h <= 20; h += 2) hours.push(`${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`);

  // Build segments array covering full day
  const segments = [];
  let cursor = dayStart.getTime();

  allSessions.forEach(s => {
    const sStart = Math.max(s.start, dayStart.getTime());
    const sEnd = Math.min(s.start + s.durationSec * 1000, dayEnd.getTime());
    if (sStart > cursor) {
      segments.push({ type: 'off', startMs: cursor, endMs: sStart });
    }
    if (sEnd > sStart) {
      segments.push({ type: 'on', startMs: sStart, endMs: sEnd, active: s.active });
    }
    cursor = Math.max(cursor, sEnd);
  });

  if (cursor < dayEnd.getTime()) {
    segments.push({ type: 'off', startMs: cursor, endMs: dayEnd.getTime() });
  }

  const trackHtml = segments.map(seg => {
    const pct = ((seg.endMs - seg.startMs) / dayMs * 100).toFixed(2);
    const left = ((seg.startMs - dayStart.getTime()) / dayMs * 100).toFixed(2);
    const label = seg.type === 'on'
      ? formatTotal(Math.round((seg.endMs - seg.startMs) / 1000))
      : '';
    const activeClass = seg.active ? ' style="opacity:0.7;animation:pulse-focus 1.5s infinite"' : '';
    return `<div class="focus-segment ${seg.type}" style="left:${left}%;width:${pct}%"${activeClass} title="${seg.type === 'on' ? '🎯 Focus: ' + label : '⏸ Off: ' + formatTotal(Math.round((seg.endMs - seg.startMs) / 1000))}"></div>`;
  }).join('');

  el.innerHTML = `
    <div class="focus-timeline-header">
      ${hours.map(h => `<span>${h}</span>`).join('')}
    </div>
    <div class="focus-timeline-track">${trackHtml}</div>
    <div class="focus-timeline-legend">
      <span><span class="focus-legend-dot" style="background:var(--success)"></span>Focus ON</span>
      <span><span class="focus-legend-dot" style="background:var(--border)"></span>Focus OFF</span>
      <span style="margin-left:auto">${allSessions.filter(s=>!s.active).length} session${allSessions.filter(s=>!s.active).length!==1?'s':''} · ${formatTotal(getTodayTotalSec())} total</span>
    </div>
  `;
}

function renderWeeklyHistory() {
  const isWeek = focusHistoryPeriod === 'week';
  let days = [];

  if (isWeek) {
    // Mon–Sun of current week
    const now = new Date();
    const dow = now.getDay(); // 0=Sun
    const mon = new Date(now); mon.setDate(now.getDate() - ((dow + 6) % 7));
    for (let i = 0; i < 7; i++) {
      const d = new Date(mon); d.setDate(mon.getDate() + i);
      const sessions = getFocusSessions(d);
      days.push({ date: d, sessions: sessions.length, totalSec: sessions.reduce((s, x) => s + x.durationSec, 0) });
    }
  } else {
    // 1st to last day of current month
    const now = new Date();
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    for (let d = new Date(first); d <= last; d.setDate(d.getDate() + 1)) {
      const dd = new Date(d);
      const sessions = getFocusSessions(dd);
      days.push({ date: new Date(dd), sessions: sessions.length, totalSec: sessions.reduce((s, x) => s + x.durationSec, 0) });
    }
  }

  const maxSec = Math.max(...days.map(d => d.totalSec), 1);
  const el = document.getElementById('weekly-focus-history');
  if (!el) return;

  el.innerHTML = days.map(d => {
    const isToday = d.date.toDateString() === new Date().toDateString();
    const pct = Math.round((d.totalSec / maxSec) * 100);
    const label = isWeek
      ? d.date.toLocaleDateString('en-US', { weekday: 'short' }) + ' ' + d.date.getDate()
      : String(d.date.getDate());
    const dow = d.date.getDay();
    const isWeekend = dow === 0 || dow === 6;
    return `
      <div class="week-day${isToday ? ' week-today' : ''}${isWeekend ? ' week-weekend' : ''}">
        <div class="week-day-label">${label}</div>
        <div class="week-bar-track">
          ${isWeekend
            ? '<div class="week-weekend-label">off</div>'
            : `<div class="week-bar-fill" style="height:${pct}%"></div>`
          }
        </div>
        <div class="week-day-total">${isWeekend ? '' : (d.totalSec > 0 ? formatTotal(d.totalSec) : '—')}</div>
        ${d.sessions > 0 && !isWeekend ? `<div class="week-day-sessions">${isWeek ? `${d.sessions} ${d.sessions === 1 ? 'session' : 'sessions'}` : `${d.sessions}s`}</div>` : ''}
      </div>
    `;
  }).join('');
}

function renderMiniCalendar() {
  const el = document.getElementById('mini-calendar');
  if (!el) return;

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const monthName = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const firstDay = new Date(year, month, 1).getDay(); // 0=Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // Check which days have focus sessions
  const hasFocusDay = {};
  for (let d = 1; d <= daysInMonth; d++) {
    const dd = new Date(year, month, d);
    const sessions = getFocusSessions(dd);
    if (sessions.length > 0) hasFocusDay[d] = true;
  }

  const dows = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  const dowHtml = dows.map(d => `<div class="mini-cal-dow">${d}</div>`).join('');

  // Blank cells before first day
  let cellsHtml = Array(firstDay).fill('<div class="mini-cal-day empty"></div>').join('');
  for (let d = 1; d <= daysInMonth; d++) {
    const isToday = d === now.getDate();
    const hasFocus = hasFocusDay[d];
    cellsHtml += `<div class="mini-cal-day${isToday ? ' is-today' : ''}${hasFocus ? ' has-focus' : ''}">${d}</div>`;
  }

  el.innerHTML = `
    <div class="mini-cal-header">${monthName}</div>
    <div class="mini-cal-grid">${dowHtml}${cellsHtml}</div>
  `;
}

// ── Dashboard ──────────────────────────────────────────────────────────────

function computeDashboard() {
  // Parse tasks from stored context
  const taskCtx = loadedContext.taskContext || '';
  const slackCtx = loadedContext.slackContext || '';

  const hasData = taskCtx.length > 0 || slackCtx.length > 0;
  document.getElementById('dash-empty').style.display = hasData ? 'none' : 'block';
  // KPI grid and task/team sections only show when data is loaded
  document.querySelectorAll('.kpi-grid').forEach(el => { el.style.display = hasData ? '' : 'none'; });
  // Focus History section (#focus-history-section) and focus tracker always stay visible
  document.querySelectorAll('.dash-section:not(#focus-history-section)').forEach(el => {
    el.style.display = hasData ? '' : 'none';
  });
  // Focus History and Focus Tracker are always shown
  document.getElementById('focus-history-section').style.display = '';
  document.getElementById('focus-tracker').style.display = '';
  if (!hasData) return;

  // ── Parse task lines from context ──
  const taskLines = taskCtx.split('\n').filter(l => l.startsWith('- '));
  const total = taskLines.length || 0;

  // Status counts
  const statusCounts = {};
  taskLines.forEach(line => {
    const m = line.match(/\[([\w-]+)\]/);
    const status = m ? m[1].toLowerCase().replace(/[\s-]/g, '') : 'unknown';
    statusCounts[status] = (statusCounts[status] || 0) + 1;
  });

  const done = statusCounts['done'] || 0;
  const inProgress = statusCounts['in-progress'] || statusCounts['inprogress'] || 0;
  const blocked = statusCounts['blocked'] || 0;
  const review = statusCounts['review'] || 0;
  const todo = statusCounts['todo'] || 0;

  // ── KPI calculations ──
  const completionRate = total > 0 ? Math.round((done / total) * 100) : 0;

  // Slack Response Time: parse timestamps from slack context and compute avg gap between msgs from different users
  const slackLines = slackCtx.split('\n').filter(l => l.match(/^\[.+\] <.+>:/));
  let avgResponseTime = '—';
  let avgResponseSub = 'No Slack data';
  if (slackLines.length >= 2) {
    const parsed = slackLines.map(l => {
      const tsMatch = l.match(/^\[([^\]]+)\]/);
      const userMatch = l.match(/\] <([^>]+)>/);
      return { ts: tsMatch ? new Date(tsMatch[1]).getTime() : 0, user: userMatch ? userMatch[1] : '' };
    }).filter(m => m.ts > 0).sort((a, b) => a.ts - b.ts);

    const gaps = [];
    for (let i = 1; i < parsed.length; i++) {
      if (parsed[i].user !== parsed[i - 1].user) {
        const gapMin = (parsed[i].ts - parsed[i - 1].ts) / 60000;
        if (gapMin > 0 && gapMin < 480) gaps.push(gapMin); // ignore gaps > 8h (offline)
      }
    }
    if (gaps.length > 0) {
      const avgMin = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      avgResponseTime = avgMin < 60 ? `${Math.round(avgMin)}m` : `${(avgMin / 60).toFixed(1)}h`;
      avgResponseSub = `from ${gaps.length} reply gaps`;
    } else {
      avgResponseTime = '< 1m';
      avgResponseSub = 'Very fast responses';
    }
  }

  // Work quality: based on done vs blocked ratio
  const qualityScore = total > 0
    ? Math.min(100, Math.round(((done + review * 0.5) / total) * 100 + (blocked === 0 ? 10 : -blocked * 5)))
    : 0;

  // Meeting hours: derived from slack message density (10 msgs ≈ 1h meeting)
  const slackMsgCount = (slackCtx.match(/^\[/gm) || []).length;
  const meetingHours = Math.round(slackMsgCount * 0.12 + inProgress * 0.5);

  // Focus hours: use only real tracked sessions (no task-based estimate)
  const trackedFocusSec = getTodayTotalSec() + (focusActive ? Math.floor((Date.now() - focusStartTime) / 1000) : 0);
  const focusHours = parseFloat((trackedFocusSec / 3600).toFixed(1));

  // AI usage: chat turns
  const aiUsage = history.length > 0 ? `${Math.ceil(history.length / 2)} queries` : '0 queries';

  // Time saved: AI queries save ~15min each, done tasks save 30min vs baseline
  const timeSavedMin = Math.ceil(history.length / 2) * 15 + done * 30;
  const timeSavedH = timeSavedMin >= 60 ? `${(timeSavedMin / 60).toFixed(1)}h` : `${timeSavedMin}m`;

  // Goal completion rate
  const goals = loadGoals();
  const goalDoneCount = goals.filter(g => g.done).length;
  const goalAvgProgress = goals.length > 0
    ? goals.reduce((sum, g) => sum + (g.progress || 0), 0) / goals.length
    : 0;
  const goalScore = goals.length > 0
    ? Math.round((goalDoneCount / goals.length) * 60 + goalAvgProgress * 0.4)
    : 50; // neutral if no goals set

  // Productivity score: weighted formula (includes goal completion)
  const prodScore = Math.min(100, Math.round(
    completionRate * 0.30 +
    qualityScore   * 0.20 +
    Math.min(100, focusHours * 6) * 0.15 +
    Math.min(100, (1 - blocked / Math.max(total, 1)) * 100) * 0.15 +
    goalScore      * 0.20
  ));

  // ── Render KPIs ──
  setText('kpi-tasks-completed', `${done}/${total}`);
  setText('kpi-tasks-sub', `${completionRate}% completion rate`);

  setText('kpi-response-time', avgResponseTime);
  setText('kpi-response-sub', avgResponseSub);

  setText('kpi-work-quality', qualityScore > 0 ? `${qualityScore}%` : '—');
  setText('kpi-quality-sub', blocked > 0 ? `${blocked} blocked tasks` : 'No blockers ✓');

  setText('kpi-meeting-hours', `${meetingHours}h`);
  setText('kpi-meeting-sub', `${slackMsgCount} Slack messages`);

  setText('kpi-focus-hours', trackedFocusSec > 0 ? `${focusHours}h` : '0h');
  setText('kpi-focus-sub', trackedFocusSec > 0
    ? `${getFocusSessions().length} tracked session${getFocusSessions().length !== 1 ? 's' : ''}`
    : '▶ Start tracking');

  setText('kpi-ai-usage', aiUsage);
  setText('kpi-ai-sub', history.length > 0 ? 'Active session' : 'Start chatting');

  setText('kpi-time-saved', timeSavedH);
  setText('kpi-time-sub', 'vs. manual work');

  setText('kpi-productivity', `${prodScore}`);
  const prodLabel = prodScore >= 80 ? '🌟 Excellent' : prodScore >= 60 ? '👍 Good' : prodScore >= 40 ? '⚠️ Fair' : '🔴 Needs attention';
  setText('kpi-prod-sub', prodLabel);

  // ── Status breakdown bars ──
  const statusBarsEl = document.getElementById('status-bars');
  statusBarsEl.innerHTML = '';
  const statusDefs = [
    { key: 'done', label: 'Done', cls: 'bar-done', count: done },
    { key: 'inprogress', label: 'In Progress', cls: 'bar-inprogress', count: inProgress },
    { key: 'review', label: 'Review', cls: 'bar-review', count: review },
    { key: 'blocked', label: 'Blocked', cls: 'bar-blocked', count: blocked },
    { key: 'todo', label: 'Todo', cls: 'bar-todo', count: todo },
  ].filter(s => s.count > 0);

  statusDefs.forEach(s => {
    const pct = total > 0 ? (s.count / total * 100).toFixed(1) : 0;
    const row = document.createElement('div');
    row.className = 'status-bar-row';
    row.innerHTML = `
      <div class="status-bar-label">${s.label}</div>
      <div class="status-bar-track"><div class="status-bar-fill ${s.cls}" style="width:${pct}%"></div></div>
      <div class="status-bar-count">${s.count}</div>
    `;
    statusBarsEl.appendChild(row);
  });

  // ── Team workload ──
  const teamMap = {};
  taskLines.forEach(line => {
    const assigneeM = line.match(/\(([^)]+)\)/);
    const statusM = line.match(/\[([\w-]+)\]/);
    if (!assigneeM) return;
    const assignee = assigneeM[1];
    const status = statusM ? statusM[1].toLowerCase() : 'unknown';
    if (!teamMap[assignee]) teamMap[assignee] = { total: 0, done: 0, blocked: 0, inprogress: 0 };
    teamMap[assignee].total++;
    if (status === 'done') teamMap[assignee].done++;
    if (status === 'blocked') teamMap[assignee].blocked++;
    if (status === 'in-progress') teamMap[assignee].inprogress++;
  });

  const teamGridEl = document.getElementById('team-grid');
  teamGridEl.innerHTML = '';
  Object.entries(teamMap).forEach(([name, data]) => {
    const pct = data.total > 0 ? Math.round(data.done / data.total * 100) : 0;
    const card = document.createElement('div');
    card.className = 'team-card';
    card.innerHTML = `
      <div class="team-name">👤 ${name}</div>
      <div class="team-stats">
        <span class="team-stat-badge">📋 ${data.total} tasks</span>
        <span class="team-stat-badge">✅ ${data.done} done</span>
        ${data.blocked > 0 ? `<span class="team-stat-badge" style="color:var(--error)">🚫 ${data.blocked}</span>` : ''}
      </div>
      <div class="team-progress"><div class="team-progress-fill" style="width:${pct}%"></div></div>
    `;
    teamGridEl.appendChild(card);
  });

  if (Object.keys(teamMap).length === 0) {
    teamGridEl.innerHTML = '<p style="color:var(--muted);font-size:13px">No assignee data found in tasks.</p>';
  }
}

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

document.getElementById('btn-refresh-dash').addEventListener('click', computeDashboard);

// Auto-refresh dashboard when switching to it
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (btn.dataset.tab === 'dashboard') computeDashboard();
  });
});

// ── Goals ──────────────────────────────────────────────────────────────────
const GOALS_KEY = 'perf_goals';

function loadGoals() {
  try { return JSON.parse(localStorage.getItem(GOALS_KEY) || '[]'); } catch { return []; }
}

function saveGoals(goals) {
  localStorage.setItem(GOALS_KEY, JSON.stringify(goals));
}

let activeGoalPeriod = 'all';

const periodLabels = { week: 'This Week', month: 'This Month', quarter: 'This Quarter' };

function renderGoals() {
  const goals = loadGoals();
  const list = document.getElementById('goals-list');
  const emptyEl = document.getElementById('goals-empty');

  const filtered = activeGoalPeriod === 'all' ? goals : goals.filter(g => g.period === activeGoalPeriod);

  if (filtered.length === 0) {
    list.innerHTML = '';
    emptyEl.style.display = 'block';
    return;
  }
  emptyEl.style.display = 'none';

  // Group by period
  const groups = { week: [], month: [], quarter: [] };
  filtered.forEach(g => { if (groups[g.period]) groups[g.period].push(g); });

  let html = '';
  Object.entries(groups).forEach(([period, periodGoals]) => {
    if (periodGoals.length === 0) return;
    html += `<div class="goal-group-label">${periodLabels[period]}</div>`;
    periodGoals.forEach(g => {
      const pct = g.progress || 0;
      const isDone = g.done || pct >= 100;
      html += `
        <div class="goal-card${isDone ? ' done' : ''}" data-id="${g.id}">
          <div class="goal-card-top">
            <div class="goal-card-title">${escapeHtml(g.title)}</div>
            <div class="goal-card-actions">
              <button class="goal-btn done-btn" data-action="done" data-id="${g.id}" title="${isDone ? 'Mark incomplete' : 'Mark done'}">
                ${isDone ? '↩' : '✓'}
              </button>
              <button class="goal-btn del-btn" data-action="delete" data-id="${g.id}" title="Delete">×</button>
            </div>
          </div>
          <div class="goal-progress-row">
            <div class="goal-progress-track">
              <div class="goal-progress-fill" style="width:${pct}%"></div>
            </div>
            <div class="goal-progress-pct">${pct}%</div>
            <div class="goal-progress-controls">
              <button class="goal-pct-btn" data-action="minus" data-id="${g.id}">−</button>
              <button class="goal-pct-btn" data-action="plus" data-id="${g.id}">+</button>
            </div>
          </div>
          <div class="goal-card-meta">${periodLabels[g.period]} · Added ${new Date(g.createdAt).toLocaleDateString()}</div>
        </div>
      `;
    });
  });

  list.innerHTML = html;
}

function escapeHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// Goal period filter tabs
document.querySelectorAll('.goal-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.goal-tab').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    activeGoalPeriod = btn.dataset.period;
    renderGoals();
  });
});

// Add goal form toggle
document.getElementById('btn-add-goal').addEventListener('click', () => {
  const form = document.getElementById('goal-form');
  form.style.display = form.style.display === 'none' ? '' : 'none';
  if (form.style.display !== 'none') document.getElementById('goal-title-input').focus();
});

document.getElementById('btn-cancel-goal').addEventListener('click', () => {
  document.getElementById('goal-form').style.display = 'none';
  document.getElementById('goal-title-input').value = '';
});

document.getElementById('btn-save-goal').addEventListener('click', () => {
  const title = document.getElementById('goal-title-input').value.trim();
  const period = document.getElementById('goal-period-select').value;
  if (!title) return;
  const goals = loadGoals();
  goals.push({ id: Date.now().toString(), title, period, progress: 0, done: false, createdAt: Date.now() });
  saveGoals(goals);
  document.getElementById('goal-title-input').value = '';
  document.getElementById('goal-form').style.display = 'none';
  renderGoals();
});

document.getElementById('goal-title-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('btn-save-goal').click();
  if (e.key === 'Escape') document.getElementById('btn-cancel-goal').click();
});

// Goal card actions (delegated)
document.getElementById('goals-list').addEventListener('click', e => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const { action, id } = btn.dataset;
  const goals = loadGoals();
  const idx = goals.findIndex(g => g.id === id);
  if (idx === -1) return;

  if (action === 'done') {
    goals[idx].done = !goals[idx].done;
    if (goals[idx].done) goals[idx].progress = 100;
  } else if (action === 'delete') {
    goals.splice(idx, 1);
  } else if (action === 'plus') {
    goals[idx].progress = Math.min(100, (goals[idx].progress || 0) + 10);
    if (goals[idx].progress >= 100) goals[idx].done = true;
  } else if (action === 'minus') {
    goals[idx].progress = Math.max(0, (goals[idx].progress || 0) - 10);
    if (goals[idx].progress < 100) goals[idx].done = false;
  }

  saveGoals(goals);
  renderGoals();
});

// Auto-render goals when switching to Goals tab
document.querySelectorAll('.tab-btn').forEach(btn => {
  if (btn.dataset.tab === 'goals') {
    btn.addEventListener('click', renderGoals);
  }
});

// Init goals
renderGoals();

// ── Init ───────────────────────────────────────────────────────────────────
refreshBadges();
