import assert from 'node:assert/strict';
import test from 'node:test';

import {
  extractContextUsage,
  extractModelAndEffort,
  extractQuotas,
  extractRemoteControl,
  extractTeamAgents,
  formatDuration,
  formatPath,
  formatTokens,
  renderStatusLine,
  stripAnsi,
} from './statusline.mjs';

test('formatTokens formats values across ranges', () => {
  assert.equal(formatTokens(-10), '0');
  assert.equal(formatTokens(0), '0');
  assert.equal(formatTokens(950), '950');
  assert.equal(formatTokens(1500), '1.5k');
  assert.equal(formatTokens(125_000), '125k');
  assert.equal(formatTokens(1_200_000), '1.2M');
  assert.equal(formatTokens(12_000_000), '12M');
});

test('formatDuration formats seconds into compact countdowns', () => {
  assert.equal(formatDuration(0), 'now');
  assert.equal(formatDuration(-5), 'now');
  assert.equal(formatDuration(30), '<1m');
  assert.equal(formatDuration(125), '2m');
  assert.equal(formatDuration(3660), '1h 1m');
  assert.equal(formatDuration(7200), '2h');
  assert.equal(formatDuration(90_000), '1d 1h');
  assert.equal(formatDuration(172_800), '2d');
});

test('formatPath collapses home directory and truncates long paths', () => {
  assert.equal(formatPath('/home/user/projects/app', '/home/user'), '~/projects/app');
  assert.equal(
    formatPath('C:\\Users\\Alice\\projects\\my-app', 'C:\\Users\\Alice'),
    '~/projects/my-app',
  );
  const shortened = formatPath('/home/user/a/very/deep/nested/directory/project', '/home/user', 24);
  assert.ok(shortened.startsWith('~/…/'));
  assert.ok(shortened.endsWith('project'));
});

test('extractModelAndEffort extracts parenthesized effort without duplication', () => {
  assert.deepEqual(
    extractModelAndEffort({ model: { display_name: 'Gemini Neon (High)' } }),
    { model: 'Gemini Neon', effort: 'High' },
  );
  assert.deepEqual(
    extractModelAndEffort({ model: { name: 'Model X', effort: 'medium' } }),
    { model: 'Model X', effort: 'Medium' },
  );
  assert.deepEqual(extractModelAndEffort({}), { model: 'unknown', effort: '' });
});

test('extractContextUsage computes used tokens and percentage', () => {
  assert.deepEqual(
    extractContextUsage({
      context_window: { context_window_size: 200_000, used_percentage: 42 },
    }),
    { usedTokens: 84_000, maxTokens: 200_000, usedPct: 42 },
  );
  assert.equal(extractContextUsage({}), null);
});

test('extractQuotas normalizes and sorts 5h and weekly buckets', () => {
  const nowMs = Date.parse('2026-12-22T12:00:00Z');
  const quotas = extractQuotas(
    {
      quota: {
        '3p-weekly': { used_percentage: 60, reset_in_seconds: 86_400 },
        'gemini-weekly': { remaining_fraction: 0.75, reset_time: '2026-12-23T12:00:00Z' },
        'gemini-5h': { remaining_fraction: 0.7, reset_in_seconds: 3600 },
        '3p-5h': { used_fraction: 0.2, reset_in_seconds: 7200 },
      },
    },
    nowMs,
  );

  assert.deepEqual(
    quotas.map((q) => q.label),
    ['Gemini 5h', 'Gemini 7d', '3P 5h', '3P 7d'],
  );
  assert.equal(Math.round(quotas[0].usedPct), 30);
  assert.equal(quotas[0].resetSeconds, 3600);
  assert.equal(Math.round(quotas[1].usedPct), 25);
  assert.equal(quotas[1].resetSeconds, 86_400);
  assert.equal(Math.round(quotas[2].usedPct), 20);
  assert.equal(Math.round(quotas[3].usedPct), 60);
});

test('extractRemoteControl handles booleans, strings, and objects', () => {
  assert.equal(extractRemoteControl({ remote_control: true }), 'on');
  assert.equal(extractRemoteControl({ remote_control: false }), 'off');
  assert.equal(extractRemoteControl({ remote_control: 'connected' }), 'on');
  assert.equal(extractRemoteControl({ remote_control: 'offline' }), 'off');
  assert.equal(extractRemoteControl({ remote: { active: true } }), 'on');
  assert.equal(extractRemoteControl({}), null);
});

test('extractTeamAgents filters allowed team names and sorts in fixed order', () => {
  const result = extractTeamAgents({
    subagents: [
      { name: 'virgo', status: 'running' },
      { role: 'Context Scout gemini', status: 'done' },
      { name: 'ignored-agent', status: 'running' },
    ],
  });

  assert.equal(result.runningCount, 1);
  assert.deepEqual(result.entries, [
    { name: 'gemini', state: 'done' },
    { name: 'virgo', state: 'running' },
  ]);
});

test('renderStatusLine renders CTX, quotas, and ORCH/team lines', () => {
  const nowMs = Date.parse('2026-12-22T12:00:00Z');
  const rendered = renderStatusLine(
    {
      cwd: '/home/dev/project',
      vcs: { branch: 'main', dirty: true },
      model: { display_name: 'Gemini Neon (High)' },
      cycle_mode: 'auto',
      agent_state: 'working',
      remote_control: 'on',
      context_window: {
        context_window_size: 200_000,
        used_percentage: 42,
      },
      quota: {
        'gemini-5h': { remaining_fraction: 0.72, reset_in_seconds: 3600 },
        'gemini-weekly': { remaining_fraction: 0.56, reset_in_seconds: 172_800 },
      },
      subagents: [
        { name: 'gemini', status: 'done' },
        { name: 'virgo', status: 'running' },
      ],
    },
    { nowMs, homeDir: '/home/dev', terminalWidth: 160, detectGit: false },
  );

  const lines = stripAnsi(rendered).split('\n');
  assert.equal(lines.length, 3);
  assert.match(lines[0], /~\/project \(main\*\)/);
  assert.match(lines[0], /Gemini Neon · High/);
  assert.match(lines[0], /mode: auto/);
  assert.match(lines[0], /remote/);
  assert.match(lines[0], /CTX .* 42% \(84\.0k\/200k\)/);
  assert.match(lines[1], /Gemini 5h .* 28%/);
  assert.match(lines[1], /Gemini 7d .* 44%/);
  assert.match(lines[2], /ORCH: CANCER/);
  assert.match(lines[2], /gemini ✓/);
  assert.match(lines[2], /virgo ●/);
});
