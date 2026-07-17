import 'dotenv/config';
import express from 'express';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';
import multer from 'multer';
import { analyzePerformance } from './analyzer.js';
import { generateReport } from './reporter.js';
import { chat } from './assistant.js';
import { loadTasks, buildTaskContext, clearTasks } from './sources/taskTracker.js';
import { loadSlackMessages, loadDemoMessages, buildSlackContext, clearSlackMessages } from './sources/slack.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

// File upload (in-memory, max 2MB)
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });

app.use(express.json());

// Serve the frontend
app.use(express.static(path.join(__dirname, '..', 'public')));

// ── Sources ────────────────────────────────────────────────────────────────

// Upload a task tracker file (CSV or JSON)
app.post('/sources/tasks', upload.single('file'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const ext = req.file.originalname.split('.').pop().toLowerCase();
    const format = ext === 'json' ? 'json' : 'csv';
    const content = req.file.buffer.toString('utf-8');
    const result = loadTasks(content, format);
    const taskContext = buildTaskContext();
    res.json({ ok: true, ...result, taskContext });
  } catch (err) {
    console.error('Task upload error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Connect Slack (token + channel)
app.post('/sources/slack', async (req, res) => {
  try {
    const { token, channel } = req.body;
    if (!token || !channel) return res.status(400).json({ error: 'Provide token and channel' });
    const result = await loadSlackMessages(token, channel);
    const slackContext = buildSlackContext();
    res.json({ ok: true, ...result, slackContext });
  } catch (err) {
    console.error('Slack error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Get status of loaded sources
app.get('/sources/status', (req, res) => {
  const taskCtx = buildTaskContext();
  const slackCtx = buildSlackContext();
  res.json({
    tasks: taskCtx ? 'loaded' : 'empty',
    slack: slackCtx ? 'loaded' : 'empty',
  });
});

// Clear all sources
app.post('/sources/clear', (req, res) => {
  clearTasks();
  clearSlackMessages();
  res.json({ ok: true });
});

// Load built-in marketing demo data
app.post('/sources/demo', (req, res) => {
  try {
    const demoCSV = `title,status,assignee,due_date,priority
Q3 Campaign Launch — Paid Social,in-progress,Sarah Chen,2026-07-15,high
Email Newsletter — July Edition,review,Marcus Lee,2026-07-10,high
Social Media Calendar — August,todo,Priya Nair,2026-07-18,medium
Influencer Partnership Outreach (10 creators),in-progress,Priya Nair,2026-07-20,high
Brand Refresh Presentation to CMO,done,Sarah Chen,2026-07-05,high
SEO Audit & Keyword Report,blocked,James Okon,2026-07-08,high
Webinar Promotion Assets (email + social),todo,Marcus Lee,2026-07-12,high
Landing Page A/B Test — Hero Section,in-progress,James Okon,2026-07-22,medium
Paid Ads Budget Reallocation Request,blocked,Sarah Chen,2026-07-09,high
Competitor Analysis — Q3 Review,todo,Priya Nair,2026-07-25,medium
YouTube Video Script — Product Demo,in-progress,Marcus Lee,2026-07-19,medium
CRM Segmentation Update — New Cohorts,done,James Okon,2026-07-03,medium
Press Release — Partnership Announcement,review,Sarah Chen,2026-07-11,high
Customer Case Study — Deriv Markets,todo,Priya Nair,2026-08-01,medium
Monthly Marketing Performance Report,todo,Marcus Lee,2026-07-31,medium`;

    const taskResult = loadTasks(demoCSV, 'csv');

    const demoMessages = [
      { text: "Q3 campaign CTR is sitting at 3.2% — above our 2.5% target 🎉 Great work team!", user: "sarah.chen", ts: new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString() },
      { text: "Influencer deals are still pending legal sign-off. I'll follow up with them today.", user: "priya.nair", ts: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString() },
      { text: "Can we push the July newsletter send date to Thursday? Content still needs one more review pass.", user: "marcus.lee", ts: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString() },
      { text: "Landing page bounce rate jumped to 68% this week. We really need to kick off that A/B test ASAP.", user: "james.okon", ts: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString() },
      { text: "Paid ads budget is 80% spent with 3 weeks left in the month. Submitting a top-up request now.", user: "sarah.chen", ts: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString() },
      { text: "SEO audit is blocked — waiting on access to Google Search Console. James, can you ping IT?", user: "priya.nair", ts: new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString() },
      { text: "Webinar registrations are at 340 — target is 500. Need to push harder on email and LinkedIn.", user: "marcus.lee", ts: new Date(Date.now() - 7 * 60 * 60 * 1000).toISOString() },
      { text: "Brand refresh slides are approved by CMO ✅ Moving forward with rollout next week.", user: "sarah.chen", ts: new Date(Date.now() - 8 * 60 * 60 * 1000).toISOString() },
      { text: "YouTube script draft is done. Recording session booked for Friday afternoon.", user: "marcus.lee", ts: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString() },
      { text: "Reminder: Monthly performance report is due end of July. Please share your channel metrics by the 28th.", user: "james.okon", ts: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString() },
    ];

    loadDemoMessages(demoMessages, 'marketing-team');

    const taskContext = buildTaskContext();
    const slackContext = buildSlackContext();
    res.json({ ok: true, tasks: taskResult.count, messages: demoMessages.length, taskContext, slackContext });
  } catch (err) {
    console.error('Demo load error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── Chat ───────────────────────────────────────────────────────────────────

app.post('/chat', async (req, res) => {
  try {
    const { message, history = [] } = req.body;
    if (!message) return res.status(400).json({ error: 'Provide a message' });

    // Use client-provided context if supplied, otherwise fall back to in-memory
    let context = '';
    if (req.body.context) {
      context = String(req.body.context).slice(0, 12000);
    } else {
      const parts = [buildTaskContext(), buildSlackContext()].filter(Boolean);
      context = parts.join('\n\n');
    }

    const reply = await chat(message, history, context);
    res.json({ reply });
  } catch (err) {
    console.error('Chat error:', err.message, err.stack);
    res.status(500).json({ error: err.message || 'Chat failed' });
  }
});

// ── Existing routes ────────────────────────────────────────────────────────

app.post('/analyze', async (req, res) => {
  try {
    const { url, code, type = 'code' } = req.body;
    if (!url && !code) return res.status(400).json({ error: 'Provide either a url or code' });
    const result = await analyzePerformance({ url, code, type });
    res.json(result);
  } catch (err) {
    console.error('Analysis error:', err.message);
    res.status(500).json({ error: 'Analysis failed' });
  }
});

app.post('/report', async (req, res) => {
  try {
    const { metrics } = req.body;
    if (!metrics) return res.status(400).json({ error: 'Provide metrics' });
    const report = await generateReport(metrics);
    res.json({ report });
  } catch (err) {
    console.error('Report error:', err.message);
    res.status(500).json({ error: 'Report generation failed' });
  }
});

// ── Start ──────────────────────────────────────────────────────────────────

// Export for Vercel serverless
export default app;

// Start local server when not running in Vercel
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`🚀 Performance Assistant running on http://localhost:${PORT}`);
  });
}
