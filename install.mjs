#!/usr/bin/env node
/**
 * Cross-platform installer for Antigravity CLI (agy) custom status line.
 *
 * Usage:
 *   node install.mjs              # Install into ~/.gemini/antigravity-cli/ and update settings.json
 *   node install.mjs --dry-run    # Print what would change without writing files
 *   node install.mjs --uninstall  # Remove statusLine config and installed script
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const SOURCE_SCRIPT = path.join(SCRIPT_DIR, 'statusline.mjs');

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

export function buildStatusLineCommand(targetScript, platform = process.platform) {
  const posixPath = targetScript.replace(/\\/g, '/');
  if (platform === 'win32') {
    // agy passes inner quotes literally on Windows; if the path contains spaces,
    // use a companion .cmd launcher invoked via leading ~ expansion.
    if (posixPath.includes(' ')) {
      return {
        command: '~/.gemini/antigravity-cli/statusline.cmd',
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

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has('--dry-run');

  try {
    if (args.has('--uninstall')) {
      const res = uninstallStatusLine({ dryRun });
      console.log(dryRun ? '[dry-run] Uninstall plan:' : 'Uninstalled Antigravity status line.');
      console.log(`- Removed statusLine from settings.json: ${res.removedSettingsKey}`);
      console.log(`- Removed files: ${res.removedFiles.length ? res.removedFiles.join(', ') : 'none'}`);
    } else {
      const res = installStatusLine({ dryRun });
      console.log(dryRun ? '[dry-run] Install plan:' : 'Installed Antigravity status line!');
      console.log(`- Script:   ${res.targetScript}`);
      if (res.needsCmdWrapper) console.log(`- Wrapper:  ${res.targetWrapperCmd}`);
      console.log(`- Settings: ${res.settingsFile}${res.hadExistingSettings ? ' (backup saved to settings.json.bak)' : ''}`);
      console.log(`- Command:  ${res.command}`);
      console.log('\nRestart agy (or run /statusline enable) to activate it.');
    }
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}
