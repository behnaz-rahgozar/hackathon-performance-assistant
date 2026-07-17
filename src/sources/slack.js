import axios from 'axios';

// In-memory store for loaded Slack messages
let loadedMessages = [];
let loadedChannel = '';

/**
 * Fetch recent messages from a Slack channel using the Bot Token.
 * @param {string} token - Slack Bot Token (xoxb-...)
 * @param {string} channel - Channel ID or name (e.g. #general or C12345)
 * @param {number} limit - Number of messages to fetch (default 30)
 * @returns {{ count: number, channel: string, sample: Object[] }}
 */
export async function loadSlackMessages(token, channel, limit = 30) {
  // Resolve channel name to ID if prefixed with #
  const channelId = channel.startsWith('#') ? channel.slice(1) : channel;

  const response = await axios.get('https://slack.com/api/conversations.history', {
    headers: { Authorization: `Bearer ${token}` },
    params: { channel: channelId, limit },
    timeout: 10000,
  });

  if (!response.data.ok) {
    throw new Error(`Slack API error: ${response.data.error}`);
  }

  loadedMessages = (response.data.messages || []).map((m) => ({
    text: m.text || '',
    user: m.user || m.username || 'unknown',
    ts: m.ts ? new Date(parseFloat(m.ts) * 1000).toISOString() : '',
  }));

  loadedChannel = channelId;

  return {
    count: loadedMessages.length,
    channel: channelId,
    sample: loadedMessages.slice(0, 3),
  };
}

/**
 * Get all loaded Slack messages.
 */
export function getSlackMessages() {
  return loadedMessages;
}

/**
 * Build a concise text summary of Slack messages for AI context.
 */
export function buildSlackContext() {
  if (!loadedMessages.length) return '';

  const msgList = loadedMessages
    .slice(0, 30)
    .map((m) => `[${m.ts}] <${m.user}>: ${m.text}`)
    .join('\n');

  return `## Slack Channel: #${loadedChannel} (${loadedMessages.length} messages)\n\n${msgList}`;
}

/**
 * Load demo Slack messages directly (no API call).
 * @param {Array<{text, user, ts}>} messages
 * @param {string} channel
 */
export function loadDemoMessages(messages, channel = 'demo') {
  loadedMessages = messages.map((m) => ({
    text: m.text || '',
    user: m.user || 'unknown',
    ts: m.ts || new Date().toISOString(),
  }));
  loadedChannel = channel;
}

/**
 * Clear all loaded Slack messages.
 */
export function clearSlackMessages() {
  loadedMessages = [];
  loadedChannel = '';
}
