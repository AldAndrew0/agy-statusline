import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  buildStatusLineCommand,
  installStatusLine,
  installTeam,
  resolveInstallPaths,
  resolveTeamPaths,
  uninstallStatusLine,
  uninstallTeam,
} from './install.mjs';

function withTempHome(fn) {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-statusline-test-'));
  try {
    fn(tmpHome);
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
}

test('buildStatusLineCommand handles win32 and POSIX paths with and without spaces', () => {
  assert.deepEqual(
    buildStatusLineCommand('C:\\Users\\Alice\\.gemini\\antigravity-cli\\statusline.mjs', 'win32'),
    {
      command: 'node C:/Users/Alice/.gemini/antigravity-cli/statusline.mjs',
      needsCmdWrapper: false,
    },
  );
  assert.deepEqual(
    buildStatusLineCommand('C:\\Users\\Alice Smith\\.gemini\\antigravity-cli\\statusline.mjs', 'win32'),
    {
      command: '~/.gemini/antigravity-cli/statusline.cmd',
      needsCmdWrapper: true,
    },
  );
  assert.deepEqual(
    buildStatusLineCommand('/home/alice/.gemini/antigravity-cli/statusline.mjs', 'linux'),
    {
      command: 'node /home/alice/.gemini/antigravity-cli/statusline.mjs',
      needsCmdWrapper: false,
    },
  );
  assert.deepEqual(
    buildStatusLineCommand('/Users/Alice Smith/.gemini/antigravity-cli/statusline.mjs', 'darwin'),
    {
      command: 'node "/Users/Alice Smith/.gemini/antigravity-cli/statusline.mjs"',
      needsCmdWrapper: false,
    },
  );
});

test('installStatusLine copies script, creates backup, preserves existing settings', () => {
  withTempHome((homeDir) => {
    const paths = resolveInstallPaths(homeDir);
    fs.mkdirSync(paths.agyDir, { recursive: true });
    const initial = { model: 'Orchestrator (Neon)', trustedWorkspaces: ['C:\\workspace'] };
    fs.writeFileSync(paths.settingsFile, `${JSON.stringify(initial, null, 2)}\n`, 'utf8');

    const res = installStatusLine({ homeDir, platform: 'linux' });
    assert.equal(res.hadExistingSettings, true);
    assert.equal(fs.existsSync(paths.targetScript), true);
    assert.equal(fs.existsSync(paths.backupFile), true);

    const backup = JSON.parse(fs.readFileSync(paths.backupFile, 'utf8'));
    assert.deepEqual(backup, initial);

    const updated = JSON.parse(fs.readFileSync(paths.settingsFile, 'utf8'));
    assert.equal(updated.model, initial.model);
    assert.deepEqual(updated.trustedWorkspaces, initial.trustedWorkspaces);
    assert.equal(updated.statusLine.enabled, true);
    assert.equal(updated.statusLine.type, 'command');
    assert.equal(updated.statusLine.padding, 0);
    assert.equal(updated.statusLine.stack_with_default, false);
    assert.equal(updated.statusLine.command, res.command);
  });
});

test('installStatusLine creates .cmd wrapper on Windows when path has spaces', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-statusline-space-'));
  const homeDir = path.join(base, 'User Name');
  try {
    const paths = resolveInstallPaths(homeDir);
    const res = installStatusLine({ homeDir, platform: 'win32' });
    assert.equal(res.needsCmdWrapper, true);
    assert.equal(res.command, '~/.gemini/antigravity-cli/statusline.cmd');
    assert.equal(fs.existsSync(paths.targetWrapperCmd), true);
    const wrapperContent = fs.readFileSync(paths.targetWrapperCmd, 'utf8');
    assert.match(wrapperContent, /node "%~dp0statusline\.mjs"/);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('installStatusLine dryRun does not write any files', () => {
  withTempHome((homeDir) => {
    const paths = resolveInstallPaths(homeDir);
    const res = installStatusLine({ homeDir, platform: 'linux', dryRun: true });
    assert.equal(res.dryRun, true);
    assert.equal(fs.existsSync(paths.agyDir), false);
    assert.equal(fs.existsSync(paths.targetScript), false);
    assert.equal(fs.existsSync(paths.settingsFile), false);
  });
});

test('uninstallStatusLine removes statusLine key and installed files while preserving other settings', () => {
  withTempHome((homeDir) => {
    const paths = resolveInstallPaths(homeDir);
    fs.mkdirSync(paths.agyDir, { recursive: true });
    fs.writeFileSync(
      paths.settingsFile,
      `${JSON.stringify({ model: 'Keep Me' }, null, 2)}\n`,
      'utf8',
    );
    installStatusLine({ homeDir, platform: 'linux' });

    const dry = uninstallStatusLine({ homeDir, dryRun: true });
    assert.equal(dry.removedSettingsKey, true);
    assert.equal(fs.existsSync(paths.targetScript), true);

    const res = uninstallStatusLine({ homeDir });
    assert.equal(res.removedSettingsKey, true);
    assert.equal(fs.existsSync(paths.targetScript), false);
    const remaining = JSON.parse(fs.readFileSync(paths.settingsFile, 'utf8'));
    assert.deepEqual(remaining, { model: 'Keep Me' });
  });
});

test('installTeam installs 5 agents with Neon/Helium, hook, rules, and preserves existing settings/hooks', () => {
  withTempHome((homeDir) => {
    const paths = resolveTeamPaths(homeDir);
    fs.mkdirSync(paths.configDir, { recursive: true });
    fs.mkdirSync(paths.agyDir, { recursive: true });

    const existingHooks = { 'custom-hook': { PreInvocation: [{ type: 'command', command: 'echo ok' }] } };
    fs.writeFileSync(paths.hooksFile, `${JSON.stringify(existingHooks, null, 2)}\n`, 'utf8');

    const existingSettings = { trustedWorkspaces: ['/repo'] };
    fs.writeFileSync(paths.settingsFile, `${JSON.stringify(existingSettings, null, 2)}\n`, 'utf8');

    const res = installTeam({ homeDir, platform: 'linux' });
    assert.equal(res.rulesAction, 'created');
    assert.equal(fs.existsSync(paths.rulesFile), true);
    assert.equal(fs.existsSync(paths.targetHookScript), true);
    assert.equal(fs.existsSync(paths.hooksBackupFile), true);
    assert.equal(fs.existsSync(paths.settingsBackupFile), true);

    const cancer = fs.readFileSync(path.join(paths.agentsDir, 'cancer.md'), 'utf8');
    assert.match(cancer, /model:\s*Orchestrator \(Neon\)/);

    for (const sub of ['gemini.md', 'virgo.md', 'libra.md', 'aries.md']) {
      const content = fs.readFileSync(path.join(paths.agentsDir, sub), 'utf8');
      assert.match(content, /model:\s*Gemini Helium \(High\)/);
    }

    const hooks = JSON.parse(fs.readFileSync(paths.hooksFile, 'utf8'));
    assert.deepEqual(hooks['custom-hook'], existingHooks['custom-hook']);
    assert.equal(hooks['ctx-compact-guard'].PreInvocation[0].command, res.hookCommand);

    const settings = JSON.parse(fs.readFileSync(paths.settingsFile, 'utf8'));
    assert.equal(settings.model, 'Orchestrator (Neon)');
    assert.deepEqual(settings.trustedWorkspaces, ['/repo']);
  });
});

test('installTeam skips existing GEMINI.md unless forceRules is true (with backup)', () => {
  withTempHome((homeDir) => {
    const paths = resolveTeamPaths(homeDir);
    fs.mkdirSync(paths.configDir, { recursive: true });
    fs.writeFileSync(paths.rulesFile, '# Custom Rules\n', 'utf8');

    const skipped = installTeam({ homeDir, platform: 'linux' });
    assert.equal(skipped.rulesAction, 'skipped-existing');
    assert.equal(fs.readFileSync(paths.rulesFile, 'utf8'), '# Custom Rules\n');
    assert.equal(fs.existsSync(paths.rulesBackupFile), false);

    const overwritten = installTeam({ homeDir, platform: 'linux', forceRules: true });
    assert.equal(overwritten.rulesAction, 'overwritten');
    assert.equal(fs.existsSync(paths.rulesBackupFile), true);
    assert.equal(fs.readFileSync(paths.rulesBackupFile, 'utf8'), '# Custom Rules\n');
    assert.match(fs.readFileSync(paths.rulesFile, 'utf8'), /Orchestrator \(Neon\)/);
  });
});

test('installTeam creates .cmd hook wrapper on Windows when path has spaces and dryRun writes nothing', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-team-space-'));
  const homeDir = path.join(base, 'User Name');
  try {
    const paths = resolveTeamPaths(homeDir);

    const dry = installTeam({ homeDir, platform: 'win32', dryRun: true });
    assert.equal(dry.needsCmdWrapper, true);
    assert.equal(fs.existsSync(paths.configDir), false);
    assert.equal(fs.existsSync(paths.agyDir), false);

    const res = installTeam({ homeDir, platform: 'win32' });
    assert.equal(res.needsCmdWrapper, true);
    assert.equal(res.hookCommand, '~/.gemini/config/hooks/ctx_compact_guard.cmd');
    assert.equal(fs.existsSync(paths.targetHookWrapperCmd), true);
    assert.match(
      fs.readFileSync(paths.targetHookWrapperCmd, 'utf8'),
      /node "%~dp0ctx_compact_guard\.mjs"/,
    );
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('uninstallTeam removes agents and hook while preserving GEMINI.md, model, and other hooks', () => {
  withTempHome((homeDir) => {
    const paths = resolveTeamPaths(homeDir);
    fs.mkdirSync(paths.configDir, { recursive: true });
    fs.writeFileSync(
      paths.hooksFile,
      `${JSON.stringify({ keep: { PreInvocation: [] } }, null, 2)}\n`,
      'utf8',
    );
    installTeam({ homeDir, platform: 'linux' });

    const res = uninstallTeam({ homeDir });
    assert.equal(res.removedHookKey, true);
    assert.equal(res.removedFiles.length, 6);
    assert.equal(fs.existsSync(paths.rulesFile), true);
    for (const file of paths.agentTargets) {
      assert.equal(fs.existsSync(file), false);
    }
    assert.equal(fs.existsSync(paths.targetHookScript), false);

    const hooks = JSON.parse(fs.readFileSync(paths.hooksFile, 'utf8'));
    assert.deepEqual(hooks, { keep: { PreInvocation: [] } });
    const settings = JSON.parse(fs.readFileSync(paths.settingsFile, 'utf8'));
    assert.equal(settings.model, 'Orchestrator (Neon)');
  });
});
