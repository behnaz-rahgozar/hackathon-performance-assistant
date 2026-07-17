import client, { MODEL } from './client.js';

const BASE_SYSTEM_PROMPT = `You are a friendly, expert performance engineering assistant and employee productivity coach.
You help employees:
- Understand their workload and task status
- Identify blockers, bottlenecks, and priorities
- Interpret Slack conversations for performance signals
- Improve personal and team productivity
- Answer questions about performance metrics and optimization

Be concise, practical, and actionable. When you have task or Slack data, reference it directly in your answers.`;

/**
 * Chat with the performance assistant.
 * @param {string} message - User's latest message
 * @param {Array} history - Previous messages [{role, content}]
 * @param {string} context - Optional source context (tasks + slack)
 * @returns {string} Assistant reply
 */
export async function chat(message, history = [], context = '') {
  // Validate and sanitize history entries
  const safeHistory = history
    .filter((m) => m && typeof m.role === 'string' && typeof m.content === 'string')
    .filter((m) => ['user', 'assistant'].includes(m.role))
    .slice(-20);

  const systemContent = context
    ? `${BASE_SYSTEM_PROMPT}\n\n---\n## Loaded Data Context\n${context}\n---\nUse the above data to answer the user's questions about their work and performance.`
    : BASE_SYSTEM_PROMPT;

  const messages = [
    { role: 'system', content: systemContent },
    ...safeHistory,
    { role: 'user', content: String(message).slice(0, 4000) },
  ];

  const response = await client.chat.completions.create({
    model: MODEL,
    messages,
    max_tokens: 1024,
    temperature: 0.4,
  });

  return response.choices[0].message.content;
}