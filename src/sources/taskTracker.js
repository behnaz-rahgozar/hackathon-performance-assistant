// In-memory store for loaded tasks
let loadedTasks = [];

/**
 * Parse CSV text into task objects.
 * Expects a header row; common columns: title/name, status, assignee, due_date, priority
 */
function parseCSV(text) {
  const lines = text.trim().split('\n').filter(Boolean);
  if (lines.length < 2) return [];

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/"/g, ''));
  return lines.slice(1).map((line) => {
    const values = line.split(',').map((v) => v.trim().replace(/"/g, ''));
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = values[i] ?? '';
    });
    return obj;
  });
}

/**
 * Load tasks from a CSV or JSON string.
 * @param {string} content - Raw file content
 * @param {string} format - 'csv' | 'json'
 * @returns {{ count: number, sample: Object[] }}
 */
export function loadTasks(content, format = 'csv') {
  if (format === 'json') {
    const parsed = JSON.parse(content);
    loadedTasks = Array.isArray(parsed) ? parsed : [parsed];
  } else {
    loadedTasks = parseCSV(content);
  }
  return { count: loadedTasks.length, sample: loadedTasks.slice(0, 3) };
}

/**
 * Get all loaded tasks.
 */
export function getTasks() {
  return loadedTasks;
}

/**
 * Build a concise text summary of loaded tasks for AI context.
 */
export function buildTaskContext() {
  if (!loadedTasks.length) return '';
  const total = loadedTasks.length;
  // Summarise by status
  const byStatus = {};
  loadedTasks.forEach((t) => {
    const s = (t.status || t.state || 'unknown').toLowerCase();
    byStatus[s] = (byStatus[s] || 0) + 1;
  });
  const statusSummary = Object.entries(byStatus)
    .map(([s, n]) => `${s}: ${n}`)
    .join(', ');

  // List first 20 tasks
  const taskList = loadedTasks
    .slice(0, 20)
    .map((t) => {
      const name = t.title || t.name || t.task || t.summary || JSON.stringify(t);
      const status = t.status || t.state || '';
      const assignee = t.assignee || t.owner || '';
      const due = t.due_date || t.due || t.deadline || '';
      return `- ${name}${status ? ` [${status}]` : ''}${assignee ? ` (${assignee})` : ''}${due ? ` due:${due}` : ''}`;
    })
    .join('\n');

  return `## Task Tracker (${total} tasks)\nStatus breakdown: ${statusSummary}\n\n${taskList}`;
}

/**
 * Clear all loaded tasks.
 */
export function clearTasks() {
  loadedTasks = [];
}