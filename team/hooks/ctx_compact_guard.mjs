#!/usr/bin/env node
// Antigravity CLI Global Hook — CTX >= 60% Compact Guard (PreInvocation)
// Zero external dependencies, Node v24 ESM, <10ms, zero model token overhead, always valid JSON & exit 0.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

let responded = false;
function reply(obj) {
  if (responded) return;
  responded = true;
  try {
    process.stdout.write(JSON.stringify(obj) + '\n');
  } catch {
    try {
      process.stdout.write('{}\n');
    } catch {}
  }
  process.exit(0);
}

process.on('uncaughtException', () => reply({}));
process.on('unhandledRejection', () => reply({}));

const CLI_DIR = path.join(os.homedir(), '.gemini', 'antigravity-cli');
const CACHE_DIR = path.join(CLI_DIR, 'cache');
const STATUSLINE_CACHE = path.join(CACHE_DIR, 'statusline_state.json');
const GUARD_STATE_FILE = path.join(CACHE_DIR, 'compact_guard_state.json');

const WARN_THRESHOLD_PCT = 60;
const RESET_THRESHOLD_PCT = 55;
const REWARN_STEP_PCT = 10;
const DEFAULT_CONTEXT_WINDOW = 1_000_000;
const TAIL_BYTES = 256 * 1024;

async function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch (err) {
    if (err && (err.code === 'EAGAIN' || err.code === 'EWOULDBLOCK')) {
      return await new Promise((resolve) => {
        let data = '';
        process.stdin.setEncoding('utf8');
        process.stdin.on('data', (chunk) => {
          data += chunk;
        });
        process.stdin.on('end', () => resolve(data));
        process.stdin.on('error', () => resolve(data));
      });
    }
    return '';
  }
}

function num(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

function readCtxPctFromStatuslineCache(conversationId) {
  if (!conversationId) return null;
  try {
    const raw = fs.readFileSync(STATUSLINE_CACHE, 'utf8');
    const parsed = JSON.parse(raw);
    const entry = parsed?.ctxByConv?.[conversationId];
    if (entry && typeof entry.usedPct === 'number' && Number.isFinite(entry.usedPct)) {
      return Math.max(0, Math.min(100, entry.usedPct));
    }
  } catch {}
  return null;
}

function estimateCtxPctFromTranscript(transcriptPath, conversationId) {
  let targetPath = typeof transcriptPath === 'string' && transcriptPath ? transcriptPath : '';
  if (!targetPath || !fs.existsSync(targetPath)) {
    if (conversationId && /^[a-zA-Z0-9_-]{8,80}$/.test(conversationId)) {
      targetPath = path.join(CLI_DIR, 'brain', conversationId, '.system_generated', 'logs', 'transcript.jsonl');
    } else {
      return null;
    }
  }

  try {
    const st = fs.statSync(targetPath);
    if (!st.isFile() || st.size === 0) return null;

    const readLen = Math.min(st.size, TAIL_BYTES);
    const startOffset = st.size - readLen;
    const fd = fs.openSync(targetPath, 'r');
    let text = '';
    try {
      const buf = Buffer.allocUnsafe(readLen);
      const bytesRead = fs.readSync(fd, buf, 0, readLen, startOffset);
      text = buf.subarray(0, bytesRead).toString('utf8');
    } finally {
      fs.closeSync(fd);
    }

    const lines = text.split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (!line || !line.includes('PLANNER_RESPONSE')) continue;
      let obj;
      try {
        obj = JSON.parse(line);
      } catch {
        continue;
      }
      if (obj.type !== 'PLANNER_RESPONSE') continue;
      const totalIn =
        num(obj.input_tokens) +
        num(obj.cache_read_tokens) +
        num(obj.cache_read_input_tokens) +
        num(obj.cache_creation_tokens) +
        num(obj.cache_creation_input_tokens);
      if (totalIn > 0) {
        return Math.max(0, Math.min(100, (totalIn / DEFAULT_CONTEXT_WINDOW) * 100));
      }
    }
  } catch {}
  return null;
}

function loadGuardState() {
  try {
    const raw = fs.readFileSync(GUARD_STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed;
    }
  } catch {}
  return {};
}

function saveGuardState(state) {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    const keys = Object.keys(state);
    if (keys.length > 40) {
      keys
        .sort((a, b) => (state[b]?.updatedAt || 0) - (state[a]?.updatedAt || 0))
        .slice(40)
        .forEach((k) => delete state[k]);
    }
    const payload = JSON.stringify(state);
    const tmpFile = path.join(CACHE_DIR, `compact_guard_state.${process.pid}.tmp`);
    try {
      fs.writeFileSync(tmpFile, payload, 'utf8');
      fs.renameSync(tmpFile, GUARD_STATE_FILE);
    } catch {
      try { fs.unlinkSync(tmpFile); } catch {}
      fs.writeFileSync(GUARD_STATE_FILE, payload, 'utf8');
    }
  } catch {}
}

async function main() {
  const raw = await readStdin();
  if (!raw || !raw.trim()) return reply({});

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return reply({});
  }

  if (!payload || typeof payload !== 'object') return reply({});

  // Only evaluate at the beginning of a user turn (never mid-turn between tool calls)
  if (payload.invocationNum !== 0) return reply({});

  const conversationId = typeof payload.conversationId === 'string' ? payload.conversationId : '';
  if (!conversationId) return reply({});

  let ctxPct = readCtxPctFromStatuslineCache(conversationId);
  if (ctxPct === null) {
    ctxPct = estimateCtxPctFromTranscript(payload.transcriptPath, conversationId);
  }
  if (ctxPct === null || !Number.isFinite(ctxPct)) return reply({});

  const state = loadGuardState();

  // Reset debounce flag after /compact brings CTX back below 55%
  if (ctxPct < RESET_THRESHOLD_PCT) {
    if (Object.prototype.hasOwnProperty.call(state, conversationId)) {
      delete state[conversationId];
      saveGuardState(state);
    }
    return reply({});
  }

  // Notify at >= 60%, then only again if context climbs by +10% (e.g. 60% -> 70% -> 80%)
  if (ctxPct >= WARN_THRESHOLD_PCT) {
    const prev = state[conversationId];
    const prevPct = typeof prev?.lastNotifiedPct === 'number' ? prev.lastNotifiedPct : null;

    if (prevPct === null || ctxPct >= prevPct + REWARN_STEP_PCT) {
      const displayPct = Math.round(ctxPct);
      state[conversationId] = {
        lastNotifiedPct: displayPct,
        updatedAt: Date.now(),
      };
      saveGuardState(state);

      return reply({
        injectSteps: [
          {
            systemMessage: {
              systemMessage: '',
              metadata: {
                user_markdown: `> **CTX al ${displayPct}% (soglia 60% superata)** — Esegui \`/compact\` per liberare contesto e ridurre consumi.`,
              },
            },
          },
        ],
      });
    }
  }

  return reply({});
}

main().catch(() => reply({}));
