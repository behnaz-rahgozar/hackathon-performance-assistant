import axios from 'axios';
import client, { MODEL } from './client.js';

/**
 * Analyzes code or a URL for performance issues using AI.
 * @param {Object} options
 * @param {string} [options.url]
 * @param {string} [options.code]
 * @param {string} [options.type] - 'code' | 'url'
 */
export async function analyzePerformance({ url, code, type }) {
  let content = '';

  if (type === 'url' && url) {
    content = await fetchUrlContent(url);
  } else if (code) {
    content = code;
  }

  const systemPrompt = `You are an expert software performance engineer. 
Analyze the provided code or webpage content for performance issues.
Return a structured JSON response with the following fields:
- score: number 0-100 (100 = excellent performance)
- issues: array of { severity: 'critical'|'high'|'medium'|'low', title: string, description: string, fix: string }
- summary: short text summary
- recommendations: array of quick win suggestions`;

  const response = await client.chat.completions.create({
    model: MODEL,
    messages: [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: `Analyze this ${type === 'url' ? 'webpage content from ' + url : 'code snippet'} for performance issues:\n\n${content}`,
      },
    ],
    response_format: { type: 'json_object' },
  });

  const result = JSON.parse(response.choices[0].message.content);
  return {
    source: url || 'code-snippet',
    type,
    ...result,
    analyzedAt: new Date().toISOString(),
  };
}

/**
 * Fetch raw content from a URL (HTML, text).
 */
async function fetchUrlContent(url) {
  const response = await axios.get(url, {
    timeout: 10000,
    headers: { 'User-Agent': 'PerformanceAssistant/1.0' },
    maxContentLength: 100_000,
  });
  // Return first 8000 chars to stay within token limits
  return String(response.data).slice(0, 8000);
}