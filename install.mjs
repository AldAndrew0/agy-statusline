#!/usr/bin/env node
/**
 * Cross-platform installer for Antigravity CLI (agy) custom status line.
 *
 * Usage:
 *   node install.mjs                        # Install status line into ~/.gemini/antigravity-cli/
 *   node install.mjs --with-team            # Install status line + team (Orchestrator Neon + Helium)
 *   node install.mjs --team-only            # Install only the team config (agents, hook, rules, model)
 *   node install.mjs --team-only --force-rules  # Overwrite existing ~/.gemini/config/GEMINI.md (with backup)
 *   node install.mjs --dry-run              # Print what would change without writing files
 *   node install.mjs --uninstall            # Remove status line config and installed script
 *   node install.mjs --uninstall --with-team # Remove both status line and team config
 *   node install.mjs --uninstall --team-only # Remove only the team config (keeps GEMINI.md and model)
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const SOURCE_SCRIPT = path.join(SCRIPT_DIR, 'statusline.mjs');
const DEFAULT_TEAM_DIR = path.join(SCRIPT_DIR, 'team');
const TEAM_AGENT_FILES = ['cancer.md', 'gemini.md', 'virgo.md', 'libra.md', 'aries.md'];
const DEFAULT_ORCHESTRATOR_MODEL = 'Orchestrator (Neon)';
const COMPACT_GUARD_KEY = 'ctx-compact-guard';

export function resolveInstallPaths(homeDir = os.homedir()) {
  const agyDir = path.join(homeDir, '.gemini', 'antigravity-cli');
  return {
    agyDir,
    targetScript: path.join(agyDir, 'statusline.mjs'),
    targetWrapperCmd: path.join(agyDir, 'statusline.cmd'),
    settingsFile: path.join(agyDir, 'settings.json'),
    backupFile: path.join(agyDir, 'settings.json.bak'),
  };
}

export function resolveTeamPaths(homeDir = os.homedir()) {
  const configDir = path.join(homeDir, '.gemini', 'config');
  const agentsDir = path.join(configDir, 'agents');
  const hooksDir = path.join(configDir, 'hooks');
  const agyDir = path.join(homeDir, '.gemini', 'antigravity-cli');
  return {
    configDir,
    agentsDir,
    hooksDir,
    hooksFile: path.join(configDir, 'hooks.json'),
    hooksBackupFile: path.join(configDir, 'hooks.json.bak'),
    targetHookScript: path.join(hooksDir, 'ctx_compact_guard.mjs'),
    targetHookWrapperCmd: path.join(hooksDir, 'ctx_compact_guard.cmd'),
    rulesFile: path.join(configDir, 'GEMINI.md'),
    rulesBackupFile: path.join(configDir, 'GEMINI.md.bak'),
    agyDir,
    settingsFile: path.join(agyDir, 'settings.json'),
    settingsBackupFile: path.join(agyDir, 'settings.json.bak'),
    agentTargets: TEAM_AGENT_FILES.map((file) => path.join(agentsDir, file)),
  };
}

function buildNodeCommand(targetScript, winCmdRelative, platform = process.platform) {
  const posixPath = targetScript.replace(/\\/g, '/');
  if (platform === 'win32') {
    // agy passes inner quotes literally on Windows; if the path contains spaces,
    // use a companion .cmd launcher invoked via leading ~ expansion.
    if (posixPath.includes(' ')) {
      return {
        command: winCmdRelative,
        needsCmdWrapper: true,
      };
    }
    return {
      command: `node ${posixPath}`,
      needsCmdWrapper: false,
    };
  }
  // macOS / Linux: quote only if path contains spaces.
  const quoted = posixPath.includes(' ') ? `"${posixPath}"` : posixPath;
  return {
    command: `node ${quoted}`,
    needsCmdWrapper: false,
  };
}

export function buildStatusLineCommand(targetScript, platform = process.platform) {
  return buildNodeCommand(targetScript, '~/.gemini/antigravity-cli/statusline.cmd', platform);
}

function readJsonObjectOrEmpty(filePath) {
  if (!fs.existsSync(filePath)) return { data: {}, existed: false };
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  if (!raw) return { data: {}, existed: true };
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Expected JSON object in ${filePath}`);
  }
  return { data: parsed, existed: true };
}

export function installStatusLine(options = {}) {
  const homeDir = options.homeDir ?? os.homedir();
  const platform = options.platform ?? process.platform;
  const dryRun = options.dryRun === true;
  const sourceScript = options.sourceScript ?? SOURCE_SCRIPT;

  if (!fs.existsSync(sourceScript)) {
    throw new Error(`Missing source script: ${sourceScript}`);
  }

  const paths = resolveInstallPaths(homeDir);
  const { command, needsCmdWrapper } = buildStatusLineCommand(paths.targetScript, platform);

  let settings = {};
  let hadExistingSettings = false;
  if (fs.existsSync(paths.settingsFile)) {
    hadExistingSettings = true;
    const raw = fs.readFileSync(paths.settingsFile, 'utf8').trim();
    if (raw) {
      settings = JSON.parse(raw);
      if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
        throw new Error(`Expected JSON object in ${paths.settingsFile}`);
      }
    }
  }

  const updatedSettings = {
    ...settings,
    statusLine: {
      type: 'command',
      command,
      enabled: true,
      padding: 0,
      stack_with_default: false,
    },
  };

  if (!dryRun) {
    fs.mkdirSync(paths.agyDir, { recursive: true });
    fs.copyFileSync(sourceScript, paths.targetScript);

    if (platform !== 'win32') {
      try {
        fs.chmodSync(paths.targetScript, 0o755);
      } catch {
        // Non-fatal on filesystems without POSIX permissions
      }
    }

    if (needsCmdWrapper) {
      fs.writeFileSync(
        paths.targetWrapperCmd,
        '@echo off\r\nnode "%~dp0statusline.mjs"\r\n',
        'utf8',
      );
    }

    if (hadExistingSettings) {
      fs.copyFileSync(paths.settingsFile, paths.backupFile);
    }

    fs.writeFileSync(paths.settingsFile, `${JSON.stringify(updatedSettings, null, 2)}\n`, 'utf8');
  }

  return {
    ...paths,
    command,
    needsCmdWrapper,
    hadExistingSettings,
    dryRun,
    updatedSettings,
  };
}

export function uninstallStatusLine(options = {}) {
  const homeDir = options.homeDir ?? os.homedir();
  const dryRun = options.dryRun === true;
  const paths = resolveInstallPaths(homeDir);

  let removedSettingsKey = false;
  if (fs.existsSync(paths.settingsFile)) {
    const raw = fs.readFileSync(paths.settingsFile, 'utf8').trim();
    if (raw) {
      const settings = JSON.parse(raw);
      if (settings && typeof settings === 'object' && 'statusLine' in settings) {
        delete settings.statusLine;
        removedSettingsKey = true;
        if (!dryRun) {
          fs.copyFileSync(paths.settingsFile, paths.backupFile);
          fs.writeFileSync(paths.settingsFile, `${JSON.stringify(settings, null, 2)}\n`, 'utf8');
        }
      }
    }
  }

  const removedFiles = [];
  for (const file of [paths.targetScript, paths.targetWrapperCmd]) {
    if (fs.existsSync(file)) {
      removedFiles.push(file);
      if (!dryRun) fs.unlinkSync(file);
    }
  }

  return { removedSettingsKey, removedFiles, dryRun };
}

export function installTeam(options = {}) {
  const homeDir = options.homeDir ?? os.homedir();
  const platform = options.platform ?? process.platform;
  const dryRun = options.dryRun === true;
  const forceRules = options.forceRules === true;
  const teamDir = options.teamDir ?? DEFAULT_TEAM_DIR;
  const model = options.model ?? DEFAULT_ORCHESTRATOR_MODEL;

  const sourceAgentsDir = path.join(teamDir, 'agents');
  const sourceHookScript = path.join(teamDir, 'hooks', 'ctx_compact_guard.mjs');
  const sourceRulesFile = path.join(teamDir, 'rules.template.md');

  for (const file of TEAM_AGENT_FILES) {
    const src = path.join(sourceAgentsDir, file);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing team agent source: ${src}`);
    }
  }
  if (!fs.existsSync(sourceHookScript)) {
    throw new Error(`Missing team hook source: ${sourceHookScript}`);
  }
  if (!fs.existsSync(sourceRulesFile)) {
    throw new Error(`Missing team rules template: ${sourceRulesFile}`);
  }

  const paths = resolveTeamPaths(homeDir);
  const { command: hookCommand, needsCmdWrapper } = buildNodeCommand(
    paths.targetHookScript,
    '~/.gemini/config/hooks/ctx_compact_guard.cmd',
    platform,
  );

  const { data: hooks, existed: hadExistingHooks } = readJsonObjectOrEmpty(paths.hooksFile);
  const updatedHooks = {
    ...hooks,
    [COMPACT_GUARD_KEY]: {
      PreInvocation: [
        {
          type: 'command',
          command: hookCommand,
          timeout: 5,
        },
      ],
    },
  };

  const { data: settings, existed: hadExistingSettings } = readJsonObjectOrEmpty(paths.settingsFile);
  const updatedSettings = {
    ...settings,
    model,
  };

  const rulesExisted = fs.existsSync(paths.rulesFile);
  let rulesAction = 'created';
  if (rulesExisted) {
    rulesAction = forceRules ? 'overwritten' : 'skipped-existing';
  }

  if (!dryRun) {
    fs.mkdirSync(paths.agentsDir, { recursive: true });
    for (const file of TEAM_AGENT_FILES) {
      fs.copyFileSync(path.join(sourceAgentsDir, file), path.join(paths.agentsDir, file));
    }

    fs.mkdirSync(paths.hooksDir, { recursive: true });
    fs.copyFileSync(sourceHookScript, paths.targetHookScript);
    if (platform !== 'win32') {
      try {
        fs.chmodSync(paths.targetHookScript, 0o755);
      } catch {
        // Non-fatal on filesystems without POSIX permissions
      }
    }
    if (needsCmdWrapper) {
      fs.writeFileSync(
        paths.targetHookWrapperCmd,
        '@echo off\r\nnode "%~dp0ctx_compact_guard.mjs"\r\n',
        'utf8',
      );
    }

    if (hadExistingHooks) {
      fs.copyFileSync(paths.hooksFile, paths.hooksBackupFile);
    }
    fs.writeFileSync(paths.hooksFile, `${JSON.stringify(updatedHooks, null, 2)}\n`, 'utf8');

    fs.mkdirSync(paths.agyDir, { recursive: true });
    if (hadExistingSettings) {
      fs.copyFileSync(paths.settingsFile, paths.settingsBackupFile);
    }
    fs.writeFileSync(paths.settingsFile, `${JSON.stringify(updatedSettings, null, 2)}\n`, 'utf8');

    if (rulesAction === 'created') {
      fs.copyFileSync(sourceRulesFile, paths.rulesFile);
    } else if (rulesAction === 'overwritten') {
      fs.copyFileSync(paths.rulesFile, paths.rulesBackupFile);
      fs.copyFileSync(sourceRulesFile, paths.rulesFile);
    }
  }

  return {
    ...paths,
    model,
    hookCommand,
    needsCmdWrapper,
    hadExistingHooks,
    hadExistingSettings,
    rulesAction,
    dryRun,
    updatedHooks,
    updatedSettings,
  };
}

export function uninstallTeam(options = {}) {
  const homeDir = options.homeDir ?? os.homedir();
  const dryRun = options.dryRun === true;
  const paths = resolveTeamPaths(homeDir);

  let removedHookKey = false;
  if (fs.existsSync(paths.hooksFile)) {
    const raw = fs.readFileSync(paths.hooksFile, 'utf8').trim();
    if (raw) {
      const hooks = JSON.parse(raw);
      if (hooks && typeof hooks === 'object' && !Array.isArray(hooks) && COMPACT_GUARD_KEY in hooks) {
        delete hooks[COMPACT_GUARD_KEY];
        removedHookKey = true;
        if (!dryRun) {
          fs.copyFileSync(paths.hooksFile, paths.hooksBackupFile);
          fs.writeFileSync(paths.hooksFile, `${JSON.stringify(hooks, null, 2)}\n`, 'utf8');
        }
      }
    }
  }

  const removedFiles = [];
  for (const file of [...paths.agentTargets, paths.targetHookScript, paths.targetHookWrapperCmd]) {
    if (fs.existsSync(file)) {
      removedFiles.push(file);
      if (!dryRun) fs.unlinkSync(file);
    }
  }

  return { removedHookKey, removedFiles, dryRun };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has('--dry-run');
  const uninstall = args.has('--uninstall');
  const withTeam = args.has('--with-team') || args.has('--all');
  const teamOnly = args.has('--team-only');
  const forceRules = args.has('--force-rules');

  const doStatusLine = !teamOnly;
  const doTeam = teamOnly || withTeam;

  try {
    if (uninstall) {
      if (doStatusLine) {
        const res = uninstallStatusLine({ dryRun });
        console.log(dryRun ? '[dry-run] Uninstall status line plan:' : 'Uninstalled Antigravity status line.');
        console.log(`- Removed statusLine from settings.json: ${res.removedSettingsKey}`);
        console.log(`- Removed files: ${res.removedFiles.length ? res.removedFiles.join(', ') : 'none'}`);
      }
      if (doTeam) {
        const res = uninstallTeam({ dryRun });
        console.log(dryRun ? '[dry-run] Uninstall team plan:' : 'Uninstalled Antigravity team config.');
        console.log(`- Removed ${COMPACT_GUARD_KEY} from hooks.json: ${res.removedHookKey}`);
        console.log(`- Removed files: ${res.removedFiles.length ? res.removedFiles.join(', ') : 'none'}`);
        console.log('- Preserved GEMINI.md and model key in settings.json.');
      }
    } else {
      if (doStatusLine) {
        const res = installStatusLine({ dryRun });
        console.log(dryRun ? '[dry-run] Install status line plan:' : 'Installed Antigravity status line!');
        console.log(`- Script:   ${res.targetScript}`);
        if (res.needsCmdWrapper) console.log(`- Wrapper:  ${res.targetWrapperCmd}`);
        console.log(`- Settings: ${res.settingsFile}${res.hadExistingSettings ? ' (backup saved to settings.json.bak)' : ''}`);
        console.log(`- Command:  ${res.command}`);
      }
      if (doTeam) {
        const res = installTeam({ dryRun, forceRules });
        console.log(dryRun ? '[dry-run] Install team plan:' : 'Installed Antigravity team config!');
        console.log(`- Agents:   ${res.agentsDir} (${TEAM_AGENT_FILES.join(', ')})`);
        console.log(`- Hook:     ${res.targetHookScript}`);
        if (res.needsCmdWrapper) console.log(`- Wrapper:  ${res.targetHookWrapperCmd}`);
        console.log(`- Hooks:    ${res.hooksFile}${res.hadExistingHooks ? ' (backup saved to hooks.json.bak)' : ''}`);
        console.log(`- Rules:    ${res.rulesFile} (${res.rulesAction})`);
        console.log(`- Model:    ${res.model} in ${res.settingsFile}`);
      }
      console.log('\nRestart agy (or run /statusline enable) to activate changes.');
    }
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}
