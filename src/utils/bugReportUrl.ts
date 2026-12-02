/**
 * Builds a privacy-safe GitHub Issues URL pre-filled with the crash log template.
 * Intentionally excludes device identifiers, API keys, and user/chat data.
 */
const GITHUB_ISSUES_NEW_URL = 'https://github.com/JustBadThinker/nekochat/issues/new';

export interface BugReportPayload {
  errorName?: string;
  errorMessage?: string;
  stack?: string;
  componentStack?: string;
  appVersion: string;
  platform: string;
}

export function formatBugSummary(payload: Omit<BugReportPayload, 'appVersion' | 'platform'>): string {
  const name = (payload.errorName || 'Error').trim();
  const msg = (payload.errorMessage || 'Unknown error').trim();
  return [
    `NekoChat Error: ${name} - ${msg}`,
    payload.stack ? `\nStack:\n${payload.stack.slice(0, 1200)}` : '',
    payload.componentStack ? `\nComponent Stack:\n${payload.componentStack.slice(0, 800)}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildGitHubBugIssueUrl(payload: BugReportPayload): string {
  const shortMsg = (payload.errorMessage || 'Unexpected UI error')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  const title = `[Bug]: ${shortMsg}`;

  const logBlock = formatBugSummary(payload).slice(0, 2200);
  const body = [
    '### App Info',
    `- **Version:** v${payload.appVersion}`,
    `- **Platform:** ${payload.platform}`,
    '',
    '### Steps to Reproduce',
    '1. ',
    '',
    '### Crash Log (auto-captured, no device info)',
    '```text',
    logBlock,
    '```',
  ].join('\n');

  const query = new URLSearchParams({
    title,
    labels: 'bug',
    body,
  });

  return `${GITHUB_ISSUES_NEW_URL}?${query.toString()}`;
}
