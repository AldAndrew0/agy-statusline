#!/usr/bin/env node
/**
 * Preview the Antigravity CLI custom status line using a sample payload.
 */

import { renderStatusLine } from './statusline.mjs';

const nowMs = Date.now();

const samplePayload = {
  cwd: 'C:/workspace/Personal/agy-statusline',
  workspace: { current_dir: 'C:/workspace/Personal/agy-statusline' },
  vcs: { branch: 'main', dirty: true },
  model: { display_name: 'Gemini Neon (High)' },
  cycle_mode: 'auto',
  agent_state: 'working',
  remote_control: 'on',
  context_window: {
    context_window_size: 200_000,
    used_percentage: 42,
    used_tokens: 84_000,
  },
  quota: {
    'gemini-5h': { remaining_fraction: 0.72, reset_in_seconds: 2 * 3600 + 18 * 60 },
    'gemini-weekly': { remaining_fraction: 0.56, reset_in_seconds: 3 * 86400 + 6 * 3600 },
    '3p-5h': { remaining_fraction: 0.85, reset_in_seconds: 4 * 3600 + 5 * 60 },
    '3p-weekly': { remaining_fraction: 0.35, reset_in_seconds: 5 * 86400 },
  },
  subagents: [
    { name: 'gemini', role: 'Context Scout', status: 'done' },
    { name: 'virgo', role: 'Core Developer', status: 'running' },
  ],
};

console.log('=== Standard (120 cols) ===');
console.log(renderStatusLine(samplePayload, { nowMs, terminalWidth: 120, detectGit: false }));
console.log('');
console.log('=== Compact (80 cols) ===');
console.log(renderStatusLine(samplePayload, { nowMs, terminalWidth: 80, detectGit: false }));
