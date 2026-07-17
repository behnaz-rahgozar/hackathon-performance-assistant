import client, { MODEL } from './client.js';

/**
 * Generates a human-readable performance report from raw metrics.
 * @param {Object} metrics - Performance metrics object (e.g. from browser, Lighthouse, custom)
 * @returns {string} Markdown-formatted report
 */
export async function generateReport(metrics) {
  const systemPrompt = `You are a performance reporting expert.
Given raw performance metrics, generate a clear, concise Markdown report for a technical audience.
Include:
1. Executive Summary
2. Key Metrics Table (format as Markdown table)
3. Performance Grade (A-F)
4. Top 3 Issues
5. Actionable Recommendations
Keep the report under 600 words.`;

  const response = await client.chat.completions.create({
    model: MODEL,
    messages: [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: `Generate a performance report for these metrics:\n\n${JSON.stringify(metrics, null, 2)}`,
      },
    ],
  });

  return response.choices[0].message.content;
}

/**
 * Formats raw analysis results as a Markdown summary.
 * @param {Object} analysis - Result from analyzePerformance()
 * @returns {string}
 */
export function formatAnalysisSummary(analysis) {
  const severityEmoji = { critical: '🔴', high: '🟠', medium: '🟡', low: '🟢' };

  const issueLines = (analysis.issues || [])
    .map(
      (i) =>
        `${severityEmoji[i.severity] || '⚪'} **${i.severity.toUpperCase()}** — ${i.title}\n   ${i.description}\n   > Fix: ${i.fix}`
    )
    .join('\n\n');

  const recLines = (analysis.recommendations || []).map((r) => `- ${r}`).join('\n');

  return `## Performance Analysis Report

**Source:** ${analysis.source}  
**Score:** ${analysis.score}/100  
**Analyzed At:** ${analysis.analyzedAt}

### Summary
${analysis.summary}

### Issues Found
${issueLines || '_No issues found._'}

### Recommendations
${recLines || '_No recommendations._'}
`;
}