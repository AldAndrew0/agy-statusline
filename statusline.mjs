#!/usr/bin/env node
/**
 * Antigravity CLI (agy) Custom Status Line
 * Based on FranDeSa456/agy-statusline + Team Agents row underneath.
 *
 * Zero-dependency, zero-token, real-time status bar powered by agy's native
 * `statusLine` JSON stdin payload.
 *
 * Cross-platform: works on Windows, macOS, and Linux with Node.js >= 18.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ---------------------------------------------------------------------------
// ANSI helpers (respects NO_COLOR)
// ---------------------------------------------------------------------------
const USE_COLOR = !process.env.NO_COLOR;

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  gray: '\x1b[90m',
  brightGreen: '\x1b[92m',
  brightYellow: '\x1b[93m',
  brightCyan: '\x1b[96m',
};

function style(text, ...codes) {
  if (!USE_COLOR || codes.length === 0) return String(text);
  return `${codes.join('')}${text}${ANSI.reset}`;
}

export function stripAnsi(str) {
  return String(str).replace(/\x1b\[[0-9;]*m/g, '');
}

// ---------------------------------------------------------------------------
// Formatting utilities
// ---------------------------------------------------------------------------
export function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function formatTokens(n) {
  if (!Number.isFinite(n) || n < 0) return '0';
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    return `${m >= 10 ? m.toFixed(0) : m.toFixed(1)}M`;
  }
  if (n >= 1_000) {
    const k = n / 1_000;
    return `${k >= 100 ? Math.round(k) : k.toFixed(1)}k`;
  }
  return String(Math.round(n));
}

export function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return '';
  if (seconds <= 0) return 'now';
  if (seconds < 60) return '<1m';

  const totalMinutes = Math.floor(seconds / 60);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;

  if (days > 0) {
    return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  }
  if (hours > 0) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  return `${mins}m`;
}

export function formatPath(rawPath, homeDir = os.homedir(), maxLen = 36) {
  if (!rawPath || typeof rawPath !== 'string') return '~';
  let normalized = rawPath.replace(/\\/g, '/').replace(/\/+$/, '');
  const normHome = (homeDir || '').replace(/\\/g, '/').replace(/\/+$/, '');

  if (normHome) {
    const isWin = process.platform === 'win32' || /^[a-zA-Z]:\//.test(normHome);
    const matchesHome = isWin
      ? normalized.toLowerCase() === normHome.toLowerCase() ||
        normalized.toLowerCase().startsWith(`${normHome.toLowerCase()}/`)
      : normalized === normHome || normalized.startsWith(`${normHome}/`);
    if (matchesHome) {
      normalized = '~' + normalized.slice(normHome.length);
    }
  }

  if (normalized.length <= maxLen) return normalized || '/';

  const parts = normalized.split('/').filter(Boolean);
  if (parts.length <= 2) return normalized;

  const prefix = normalized.startsWith('~')
    ? '~'
    : normalized.startsWith('/')
      ? ''
      : parts[0];

  const twoTail = `${prefix}/…/${parts.slice(-2).join('/')}`;
  if (parts.length > 3 && twoTail.length < normalized.length && twoTail.length <= maxLen) {
    return twoTail;
  }

  const oneTail = `${prefix}/…/${parts[parts.length - 1]}`;
  return oneTail.length < normalized.length ? oneTail : normalized;
}

export function usageColor(pct) {
  if (pct >= 85) return ANSI.red;
  if (pct >= 60) return ANSI.yellow;
  return ANSI.green;
}

export function renderBar(pct, width = 9) {
  const clamped = clamp(pct, 0, 100);
  const filled = Math.round((clamped / 100) * width);
  const empty = Math.max(0, width - filled);
  const color = usageColor(clamped);
  return `${style('█'.repeat(filled), color)}${style('░'.repeat(empty), ANSI.gray)}`;
}

// ---------------------------------------------------------------------------
// Fast Git branch lookup (pure filesystem, <1ms, no subprocess spawning)
// ---------------------------------------------------------------------------
export function detectGitBranchFast(startDir) {
  if (!startDir || typeof startDir !== 'string') return null;
  try {
    let dir = path.resolve(startDir);
    for (let depth = 0; depth < 32; depth++) {
      const gitPath = path.join(dir, '.git');
      if (fs.existsSync(gitPath)) {
        const stat = fs.statSync(gitPath);
        let gitDir = gitPath;
        if (stat.isFile()) {
          const content = fs.readFileSync(gitPath, 'utf8').trim();
          const match = content.match(/^gitdir:\s*(.+)$/i);
          if (!match) return null;
          gitDir = path.resolve(dir, match[1].trim());
        }
        const headPath = path.join(gitDir, 'HEAD');
        if (!fs.existsSync(headPath)) return null;
        const head = fs.readFileSync(headPath, 'utf8').trim();
        if (head.startsWith('ref:')) {
          return head.replace(/^ref:\s*refs\/heads\//, '').replace(/^ref:\s*/, '');
        }
        // Detached HEAD: short commit hash
        return head.slice(0, 7) || null;
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  } catch {
    return null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Payload extractors (defensive across agy CLI versions)
// ---------------------------------------------------------------------------
export function extractModelAndEffort(data) {
  const rawModel = data?.model;
  let displayName = '';
  let effort =
    (typeof rawModel === 'object' && rawModel?.effort) ||
    data?.effort ||
    data?.reasoning_effort ||
    '';

  if (typeof rawModel === 'string') {
    displayName = rawModel;
  } else if (rawModel && typeof rawModel === 'object') {
    displayName = rawModel.display_name || rawModel.name || rawModel.id || '';
  }

  // Avoid duplicating effort if display_name already ends with "(High)", "(Medium)", etc.
  const parenEffort = displayName.match(/\s*\((low|medium|high|xhigh|max|minimal|none)\)\s*$/i);
  if (parenEffort) {
    if (!effort) effort = parenEffort[1];
    displayName = displayName.slice(0, parenEffort.index).trim();
  }

  const normalizedEffort = effort
    ? effort.charAt(0).toUpperCase() + effort.slice(1).toLowerCase()
    : '';

  return {
    model: displayName || 'unknown',
    effort: normalizedEffort,
  };
}

export function extractAgentMode(data) {
  const raw =
    data?.cycle_mode || data?.mode || data?.agent_mode || data?.permission_mode || '';
  if (!raw || typeof raw !== 'string') return 'default';
  const normalized = raw.trim().toLowerCase();
  return normalized === 'accept_edits' ? 'accept-edits' : normalized;
}

export function extractContextUsage(data) {
  const cw = data?.context_window;
  if (!cw || typeof cw !== 'object') return null;

  const maxTokens =
    Number.isFinite(cw.context_window_size) && cw.context_window_size > 0
      ? cw.context_window_size
      : Number.isFinite(cw.max_tokens) && cw.max_tokens > 0
        ? cw.max_tokens
        : null;

  let usedPct = null;
  if (Number.isFinite(cw.used_percentage)) {
    usedPct = clamp(cw.used_percentage, 0, 100);
  } else if (Number.isFinite(cw.remaining_percentage)) {
    usedPct = clamp(100 - cw.remaining_percentage, 0, 100);
  }

  let usedTokens = null;
  if (Number.isFinite(cw.used_tokens)) {
    usedTokens = cw.used_tokens;
  } else if (Number.isFinite(cw.total_input_tokens)) {
    // If maxTokens & usedPct exist and total_input_tokens disagrees heavily
    // (e.g., cumulative multi-turn sum > active window), prefer window fill estimate.
    if (maxTokens && usedPct !== null) {
      const derived = Math.round((usedPct / 100) * maxTokens);
      const inputPct = (cw.total_input_tokens / maxTokens) * 100;
      usedTokens =
        cw.total_input_tokens <= maxTokens && Math.abs(inputPct - usedPct) <= 3
          ? cw.total_input_tokens
          : derived;
    } else {
      usedTokens = cw.total_input_tokens;
    }
  } else if (maxTokens && usedPct !== null) {
    usedTokens = Math.round((usedPct / 100) * maxTokens);
  } else if (cw.current_usage && typeof cw.current_usage === 'object') {
    const cu = cw.current_usage;
    const sum =
      (cu.input_tokens || 0) +
      (cu.cache_read_input_tokens || 0) +
      (cu.cache_creation_input_tokens || 0);
    if (sum > 0) usedTokens = sum;
  }

  if (usedPct === null && usedTokens !== null && maxTokens) {
    usedPct = clamp((usedTokens / maxTokens) * 100, 0, 100);
  }

  if (usedTokens === null && usedPct === null) return null;

  return { usedTokens, maxTokens, usedPct: usedPct ?? 0 };
}

export function formatBucketLabel(key) {
  const lower = String(key).toLowerCase();
  const known = {
    'gemini-5h': 'Gemini 5h',
    'gemini-weekly': 'Gemini 7d',
    'gemini-7d': 'Gemini 7d',
    '3p-5h': '3P 5h',
    '3p-weekly': '3P 7d',
    '3p-7d': '3P 7d',
    'claude-5h': 'Claude 5h',
    'claude-weekly': 'Claude 7d',
    'claude-7d': 'Claude 7d',
    'five_hour': '5h',
    'seven_day': '7d',
  };
  if (known[lower]) return known[lower];

  return lower
    .replace(/[_-]+/g, ' ')
    .replace(/\bweekly\b/g, '7d')
    .replace(/\bfive hour\b/g, '5h')
    .replace(/\bseven day\b/g, '7d')
    .replace(/\b3p\b/g, '3P')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function bucketSortKey(key) {
  const lower = String(key).toLowerCase();
  let groupRank = 50;
  if (lower.includes('gemini')) groupRank = 10;
  else if (lower.includes('claude')) groupRank = 20;
  else if (lower.includes('3p')) groupRank = 30;
  else if (lower === 'five_hour' || lower === 'seven_day') groupRank = 5;

  let windowRank = 5;
  if (lower.includes('5h') || lower.includes('five_hour')) windowRank = 1;
  else if (lower.includes('weekly') || lower.includes('7d') || lower.includes('seven_day')) {
    windowRank = 2;
  }
  return `${String(groupRank).padStart(2, '0')}:${windowRank}:${lower}`;
}

export function computeResetSeconds(entry, nowMs = Date.now()) {
  if (!entry || typeof entry !== 'object') return null;
  if (Number.isFinite(entry.reset_in_seconds)) {
    return Math.max(0, Math.round(entry.reset_in_seconds));
  }
  if (typeof entry.reset_time === 'string' && entry.reset_time) {
    const target = Date.parse(entry.reset_time);
    if (Number.isFinite(target)) {
      return Math.max(0, Math.round((target - nowMs) / 1000));
    }
  }
  if (Number.isFinite(entry.resets_at)) {
    const targetMs = entry.resets_at > 1e12 ? entry.resets_at : entry.resets_at * 1000;
    return Math.max(0, Math.round((targetMs - nowMs) / 1000));
  }
  return null;
}

export function extractQuotas(data, nowMs = Date.now()) {
  const rawQuota =
    (data?.quota && typeof data.quota === 'object' ? data.quota : null) ||
    (data?.rate_limits && typeof data.rate_limits === 'object' ? data.rate_limits : null);

  if (!rawQuota) return [];

  const buckets = [];
  for (const [key, entry] of Object.entries(rawQuota)) {
    if (!entry || typeof entry !== 'object') continue;

    let usedPct = null;
    if (Number.isFinite(entry.remaining_fraction)) {
      usedPct = clamp((1 - entry.remaining_fraction) * 100, 0, 100);
    } else if (Number.isFinite(entry.used_percentage)) {
      usedPct = clamp(entry.used_percentage, 0, 100);
    } else if (Number.isFinite(entry.used_fraction)) {
      usedPct = clamp(entry.used_fraction * 100, 0, 100);
    } else if (Number.isFinite(entry.remaining_percentage)) {
      usedPct = clamp(100 - entry.remaining_percentage, 0, 100);
    }

    if (usedPct === null) continue;

    buckets.push({
      key,
      label: formatBucketLabel(key),
      usedPct,
      resetSeconds: computeResetSeconds(entry, nowMs),
    });
  }

  buckets.sort((a, b) => bucketSortKey(a.key).localeCompare(bucketSortKey(b.key)));
  return buckets;
}

export function extractRemoteControl(data) {
  const raw = data?.remote_control ?? data?.remoteControl ?? data?.remote;
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'boolean') return raw ? 'on' : 'off';

  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase();
    if (!lower) return null;
    if (['on', 'true', 'active', 'connected', 'enabled', 'ready', 'listening', 'online'].includes(lower)) {
      return 'on';
    }
    if (['off', 'false', 'inactive', 'disconnected', 'disabled', 'offline', 'none'].includes(lower)) {
      return 'off';
    }
    return lower;
  }

  if (typeof raw === 'object') {
    if (typeof raw.connected === 'boolean') return raw.connected ? 'on' : 'off';
    if (typeof raw.active === 'boolean') return raw.active ? 'on' : 'off';
    if (typeof raw.enabled === 'boolean') return raw.enabled ? 'on' : 'off';
    if (typeof raw.available === 'boolean') return raw.available ? 'on' : 'off';
    if (typeof raw.status === 'string' && raw.status.trim()) {
      return extractRemoteControl({ remote_control: raw.status });
    }
    if (typeof raw.state === 'string' && raw.state.trim()) {
      return extractRemoteControl({ remote_control: raw.state });
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Team Agents tracking & CTX guard cache (for Line 3 underneath)
// ---------------------------------------------------------------------------
const CLI_DIR = path.join(os.homedir(), '.gemini', 'antigravity-cli');
const CACHE_DIR = path.join(CLI_DIR, 'cache');
const STATE_FILE = path.join(CACHE_DIR, 'statusline_state.json');
const FIXED_TEAM_ORDER = ['gemini', 'virgo', 'libra', 'aries'];
const ALLOWED_TEAM_RE = /\b(gemini|virgo|libra|aries)\b/i;

function readJsonSafe(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function writeJsonAtomic(filePath, obj) {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    const data = JSON.stringify(obj);
    const tmp = `${filePath}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(tmp, data, 'utf8');
      fs.renameSync(tmp, filePath);
    } catch {
      try { fs.unlinkSync(tmp); } catch {}
      fs.writeFileSync(filePath, data, 'utf8');
    }
  } catch {}
}

function normalizeAgentKey(role, name) {
  for (const raw of [String(name || '').trim(), String(role || '').trim()]) {
    if (!raw) continue;
    const m = raw.match(ALLOWED_TEAM_RE);
    if (m) return m[1].toLowerCase();
  }
  return '';
}

export function extractTeamAgents(data) {
  const statusMap = Object.create(null); // name -> 'running' | 'done' | 'stopped'
  let runningCount = 0;

  const sub = data?.subagents;
  if (Array.isArray(sub)) {
    for (const item of sub) {
      if (!item || typeof item !== 'object') continue;
      const st = String(item.status || '').toLowerCase();
      const key = normalizeAgentKey(item.role, item.name);
      if (!key) continue;
      if (st === 'running' || st === 'working' || st === 'active') {
        statusMap[key] = 'running';
        runningCount += 1;
      } else if (st === 'completed' || st === 'done' || st === 'idle') {
        if (statusMap[key] !== 'running') statusMap[key] = 'done';
      } else if (!statusMap[key]) {
        statusMap[key] = 'stopped';
      }
    }
  }

  const keys = Object.keys(statusMap);
  keys.sort((a, b) => FIXED_TEAM_ORDER.indexOf(a) - FIXED_TEAM_ORDER.indexOf(b));

  return {
    entries: keys.map((name) => ({ name, state: statusMap[name] })),
    runningCount,
  };
}

// ---------------------------------------------------------------------------
// Segment renderers & responsive line packer
// ---------------------------------------------------------------------------
function renderModeSegment(mode) {
  const colors = {
    auto: ANSI.magenta,
    'accept-edits': ANSI.yellow,
    plan: ANSI.blue,
    default: ANSI.gray,
  };
  const color = colors[mode] || ANSI.cyan;
  return `${style('mode:', ANSI.dim)} ${style(mode, color, mode !== 'default' ? ANSI.bold : '')}`;
}

function renderStateSegment(state) {
  if (!state || typeof state !== 'string') return '';
  const lower = state.toLowerCase();
  if (lower === 'idle') return style('○ idle', ANSI.gray);
  if (lower === 'thinking') return style('● thinking', ANSI.magenta);
  if (lower === 'tool_use' || lower === 'tool') return style('● tool', ANSI.yellow);
  return style(`● ${lower}`, ANSI.brightGreen);
}

function renderRemoteControlSegment(status) {
  if (!status) return '';
  if (status === 'on') return style('◉ remote', ANSI.brightCyan);
  if (status === 'off') return style('○ remote', ANSI.gray);
  return style(`◉ remote:${status}`, ANSI.yellow);
}

function packSegments(segments, maxWidth, sep = style(' │ ', ANSI.gray)) {
  const sepLen = stripAnsi(sep).length;
  const lines = [];
  let current = [];
  let currentLen = 0;

  for (const seg of segments) {
    if (!seg) continue;
    const segLen = stripAnsi(seg).length;
    if (current.length > 0 && currentLen + sepLen + segLen > maxWidth) {
      lines.push(current.join(sep));
      current = [seg];
      currentLen = segLen;
    } else {
      current.push(seg);
      currentLen += (current.length > 1 ? sepLen : 0) + segLen;
    }
  }

  if (current.length > 0) lines.push(current.join(sep));
  return lines;
}

export function renderAgentsLine(data, options = {}) {
  const termWidth = options.termWidth ?? 120;
  const sep = options.sep ?? style(' │ ', ANSI.gray);
  const { entries, runningCount } = extractTeamAgents(data);

  const rawState = String(data?.agent_state || '').toLowerCase();
  const orchActive =
    runningCount > 0 ||
    ['working', 'thinking', 'tool_use', 'tool', 'reviewing'].includes(rawState);

  const orchSeg = `${style('ORCH:', ANSI.dim)} ${style(
    'CANCER',
    orchActive ? ANSI.brightCyan : ANSI.white,
    ANSI.bold,
  )}`;

  let teamSeg;
  if (entries.length > 0) {
    const formatted = entries.map((e) => {
      if (e.state === 'running') return style(`${e.name} ●`, ANSI.brightCyan, ANSI.bold);
      if (e.state === 'done') return `${style(e.name, ANSI.white)} ${style('✓', ANSI.green)}`;
      return style(`${e.name} -`, ANSI.gray);
    });
    teamSeg = formatted.join(style(' | ', ANSI.gray));
  } else {
    teamSeg = style('team idle', ANSI.gray);
  }

  return packSegments([orchSeg, teamSeg], termWidth, sep);
}

// ---------------------------------------------------------------------------
// Main render function
// ---------------------------------------------------------------------------
export function renderStatusLine(data, options = {}) {
  const safeData = data && typeof data === 'object' ? data : {};
  const nowMs = options.nowMs ?? Date.now();
  const homeDir = options.homeDir ?? os.homedir();
  const termWidth =
    (Number.isFinite(safeData.terminal_width) && safeData.terminal_width > 20
      ? safeData.terminal_width
      : null) ||
    options.terminalWidth ||
    process.stdout.columns ||
    120;

  const sep = style(' │ ', ANSI.gray);

  // --- Line 1: Path + Git branch │ Model · Effort │ Mode │ State & extras ---
  const cwd = safeData.workspace?.current_dir || safeData.cwd || process.cwd();
  const pathText = style(formatPath(cwd, homeDir, termWidth < 90 ? 24 : 38), ANSI.brightCyan, ANSI.bold);

  const branch =
    safeData.vcs?.branch ||
    (options.detectGit !== false ? detectGitBranchFast(cwd) : null);
  const dirty = safeData.vcs?.dirty === true;
  const locationSeg = branch
    ? `${pathText} ${style('(', ANSI.gray)}${style(branch, ANSI.magenta)}${dirty ? style('*', ANSI.yellow) : ''}${style(')', ANSI.gray)}`
    : pathText;

  const { model, effort } = extractModelAndEffort(safeData);
  const modelSeg = effort
    ? `${style(model, ANSI.white, ANSI.bold)} ${style('·', ANSI.gray)} ${style(effort, ANSI.cyan)}`
    : style(model, ANSI.white, ANSI.bold);

  const modeSeg = renderModeSegment(extractAgentMode(safeData));

  const extras = [];
  const stateSeg = renderStateSegment(safeData.agent_state);
  if (stateSeg) extras.push(stateSeg);

  const subagentCount = Array.isArray(safeData.subagents)
    ? safeData.subagents.length
    : Number.isFinite(safeData.subagents)
      ? safeData.subagents
      : 0;
  if (subagentCount > 0) {
    extras.push(style(`${subagentCount} sub`, ANSI.brightYellow));
  }

  if (safeData.sandbox?.enabled === true) {
    extras.push(style('sbx', ANSI.green));
  }

  const remoteSeg = renderRemoteControlSegment(extractRemoteControl(safeData));
  if (remoteSeg) extras.push(remoteSeg);

  if (Number.isFinite(safeData.task_count) && safeData.task_count > 0) {
    extras.push(style(`tasks:${safeData.task_count}`, ANSI.dim));
  }

  const costVal = safeData.cost?.total_usd ?? safeData.cost?.estimated;
  if (Number.isFinite(costVal) && costVal > 0) {
    extras.push(style(`$${costVal < 0.01 ? costVal.toFixed(4) : costVal.toFixed(2)}`, ANSI.dim));
  }

  const barWidth = termWidth < 90 ? 7 : 9;

  const ctx = extractContextUsage(safeData);
  let ctxSeg;
  if (ctx) {
    const pctNum = Math.round(ctx.usedPct);
    const pctStr = style(`${pctNum}%`, usageColor(ctx.usedPct), ANSI.bold);
    let tokenStr = '';
    if (ctx.usedTokens !== null && ctx.maxTokens !== null) {
      tokenStr = style(` (${formatTokens(ctx.usedTokens)}/${formatTokens(ctx.maxTokens)})`, ANSI.dim);
    } else if (ctx.usedTokens !== null) {
      tokenStr = style(` (${formatTokens(ctx.usedTokens)})`, ANSI.dim);
    }
    ctxSeg = `${style('CTX', ANSI.bold)} ${renderBar(ctx.usedPct, barWidth)} ${pctStr}${tokenStr}`;
  } else {
    ctxSeg = `${style('CTX', ANSI.bold)} ${style('—', ANSI.gray)}`;
  }

  const line1Segments = [locationSeg, modelSeg, modeSeg];
  if (extras.length > 0) line1Segments.push(extras.join(' '));
  line1Segments.push(ctxSeg);
  const topLines = packSegments(line1Segments, termWidth, sep);

  // --- Line 2+: All 5h / weekly quota bars ---
  const quotas = extractQuotas(safeData, nowMs);
  const buildQuotaSegments = (width) =>
    quotas.map((q) => {
      const pctNum = Math.round(q.usedPct);
      const pctStr = style(`${pctNum}%`, usageColor(q.usedPct), ANSI.bold);
      const resetText =
        q.resetSeconds !== null ? style(` ↻ ${formatDuration(q.resetSeconds)}`, ANSI.dim) : '';
      return `${style(q.label, ANSI.white)} ${renderBar(q.usedPct, width)} ${pctStr}${resetText}`;
    });

  let quotaLines = packSegments(buildQuotaSegments(barWidth), termWidth, sep);
  // If slightly tightening the bar width keeps all quotas on one clean line, prefer that.
  if (quotaLines.length > 1 && barWidth > 7) {
    for (let w = barWidth - 1; w >= 7; w--) {
      const compactLines = packSegments(buildQuotaSegments(w), termWidth, sep);
      if (compactLines.length === 1) {
        quotaLines = compactLines;
        break;
      }
    }
  }

  // --- Line 3: Team Agents underneath ---
  const agentLines = renderAgentsLine(safeData, { ...options, termWidth, sep });

  return [...topLines, ...quotaLines, ...agentLines].join('\n');
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------
function readStdinSync() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function updateLocalCache(parsed) {
  const convId = parsed?.conversation_id || parsed?.session_id || '';
  if (!convId) return;

  const ctx = extractContextUsage(parsed);
  if (!ctx) return;

  const now = Date.now();
  const rawState = readJsonSafe(STATE_FILE);
  const state = {
    ctxByConv: rawState?.ctxByConv && typeof rawState.ctxByConv === 'object' ? rawState.ctxByConv : {},
  };

  const prevCtx = state.ctxByConv[convId];
  if (
    !prevCtx ||
    rawState?.transcripts ||
    Math.round(prevCtx.usedPct) !== Math.round(ctx.usedPct) ||
    prevCtx.currentIn !== ctx.usedTokens
  ) {
    state.ctxByConv[convId] = {
      usedPct: ctx.usedPct,
      currentIn: ctx.usedTokens ?? 0,
      cwSize: ctx.maxTokens ?? 0,
      updatedAt: now,
    };
    const keys = Object.keys(state.ctxByConv);
    if (keys.length > 20) {
      keys
        .sort((a, b) => (state.ctxByConv[b]?.updatedAt || 0) - (state.ctxByConv[a]?.updatedAt || 0))
        .slice(20)
        .forEach((k) => delete state.ctxByConv[k]);
    }
    writeJsonAtomic(STATE_FILE, state);
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  try {
    const raw = readStdinSync().trim();
    if (process.env.AGY_STATUSLINE_DEBUG === '1' && raw) {
      try {
        const scriptDir = path.dirname(fileURLToPath(import.meta.url));
        fs.writeFileSync(path.join(scriptDir, 'last-payload.json'), raw, 'utf8');
      } catch {
        // Never fail status line rendering on debug write errors
      }
    }
    const parsed = raw ? JSON.parse(raw) : {};
    updateLocalCache(parsed);
    process.stdout.write(`${renderStatusLine(parsed)}\n`);
  } catch {
    // Circuit-breaker protection: never exit non-zero
    process.stdout.write(`${renderStatusLine({})}\n`);
  }
}
