'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const installer = fs.readFileSync(path.join(root, 'scripts/install.sh'), 'utf8');
const uninstaller = fs.readFileSync(path.join(root, 'scripts/uninstall.sh'), 'utf8');

test('installer and uninstaller have valid Bash syntax', () => {
  for (const [name, source] of [['install.sh', installer], ['uninstall.sh', uninstaller]]) {
    const result = spawnSync('bash', ['-n'], { input: source, encoding: 'utf8' });
    assert.equal(result.status, 0, `${name}: ${result.stderr || result.stdout}`);
  }
});

test('installer records ownership of packages and shared tools', () => {
  assert.match(installer, /NEWLY_INSTALLED_PKGS=\(\)/);
  assert.match(installer, /NODEJS_PACKAGE_PREINSTALLED=/);
  assert.match(installer, /PM2_PREINSTALLED=/);
  assert.match(installer, /NODE_REPO_ADDED=/);
  assert.match(installer, /Preserve ownership information from earlier runs/);
  assert.match(installer, /NEWLY_INSTALLED_PKGS=\$\{NEWLY_INSTALLED_PKGS\[\*\]:-/);
});

test('uninstaller removes only recorded apt packages', () => {
  assert.match(uninstaller, /for pkg in \$NEWLY_INSTALLED_PKGS/);
  assert.match(uninstaller, /case "\$pkg" in/);
  assert.match(uninstaller, /NODEJS_PACKAGE_PREINSTALLED" = "0"/);
  assert.doesNotMatch(uninstaller, /PURGE_PKGS=\(ffmpeg libchromaprint-tools sqlite3 libsqlite3-dev nodejs\)/);
});

test('uninstaller protects pre-existing and shared PM2 installations', () => {
  assert.match(uninstaller, /PM2_PREINSTALLED" = "0"/);
  assert.match(uninstaller, /Other PM2 apps exist/);
  assert.match(uninstaller, /pm2 jlist/);
  assert.match(uninstaller, /pm2 unstartup/);
});

test('uninstaller validates project directory before recursive deletion', () => {
  assert.match(uninstaller, /realpath "\$APP_DIR"/);
  assert.match(uninstaller, /Refusing to remove unsafe directory/);
});

function makeUninstallSandbox(t, { pm2Apps = '[]', pm2Preinstalled = '0', nodePreinstalled = '1', nodejsPackagePreinstalled = '1' } = {}) {
  const os = require('node:os');
  const { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } = fs;
  const { spawnSync } = require('node:child_process');
  const home = mkdtempSync(path.join(os.tmpdir(), 'music-bot-uninstall-test-'));
  const mockBin = path.join(home, 'mock-bin');
  const appDir = path.join(home, 'music-bot');
  mkdirSync(mockBin);
  mkdirSync(appDir);
  writeFileSync(path.join(appDir, 'package.json'), '{}');
  writeFileSync(path.join(home, '.music-bot-install.manifest'), [
    `INSTALL_DIR=${appDir}`,
    `NODE_PREINSTALLED=${nodePreinstalled}`,
    `PM2_PREINSTALLED=${pm2Preinstalled}`,
    `NODEJS_PACKAGE_PREINSTALLED=${nodejsPackagePreinstalled}`,
    'NODE_REPO_ADDED=0',
    'NEWLY_INSTALLED_PKGS=ffmpeg sqlite3',
    ''
  ].join('\\n'));
  const pm2Log = path.join(home, 'pm2.log');
  const sudoLog = path.join(home, 'sudo.log');
  const npmLog = path.join(home, 'npm.log');
  const mocks = {
    sudo: '#!/bin/sh\\nprintf "%s\\n" "$*" >> "$SUDO_LOG"\\nexit 0\\n',
    dpkg: '#!/bin/sh\\nexit 0\\n',
    aptget: '#!/bin/sh\\nprintf "apt-get %s\\n" "$*" >> "$SUDO_LOG"\\nexit 0\\n',
    npm: '#!/bin/sh\\nprintf "%s\\n" "$*" >> "$NPM_LOG"\\nexit 0\\n',
    pm2: '#!/bin/sh\\nprintf "%s\\n" "$*" >> "$PM2_LOG"\\nif [ "$1" = "jlist" ]; then printf "%s\\n" "$PM2_APPS_JSON"; fi\\nexit 0\\n'
  };
  for (const [name, body] of Object.entries(mocks)) {
    const file = name === 'aptget' ? 'apt-get' : name;
    writeFileSync(path.join(mockBin, file), body, { mode: 0o755 });
  }
  const result = spawnSync('bash', [path.join(root, 'scripts/uninstall.sh'), '--yes'], {
    cwd: home,
    encoding: 'utf8',
    env: {
      ...process.env,
      HOME: home,
      INSTALL_DIR: appDir,
      FORCE: '1',
      PATH: `${mockBin}:${process.env.PATH}`,
      PM2_APPS_JSON: pm2Apps,
      PM2_LOG: pm2Log,
      SUDO_LOG: sudoLog,
      NPM_LOG: npmLog
    }
  });
  const read = file => existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const output = { home, appDir, result, pm2Log: read(pm2Log), sudoLog: read(sudoLog), npmLog: read(npmLog) };
  t.after(() => rmSync(home, { recursive: true, force: true }));
  return output;
}

test('uninstaller removes only recorded packages and project-owned PM2 when unused', t => {
  const x = makeUninstallSandbox(t);
  assert.equal(x.result.status, 0, x.result.stderr || x.result.stdout);
  assert.equal(fs.existsSync(x.appDir), false, 'project directory should be removed');
  assert.match(x.sudoLog, /apt-get purge -y ffmpeg sqlite3/);
  assert.doesNotMatch(x.sudoLog, /apt-get purge -y .*nodejs/);
  assert.match(x.pm2Log, /unstartup/);
  assert.match(x.npmLog, /uninstall -g pm2/);
});

test('uninstaller keeps shared PM2 when another app is still registered', t => {
  const x = makeUninstallSandbox(t, { pm2Apps: '[{"name":"another-service"}]' });
  assert.equal(x.result.status, 0, x.result.stderr || x.result.stdout);
  assert.doesNotMatch(x.pm2Log, /unstartup|kill/);
  assert.doesNotMatch(x.npmLog, /uninstall -g pm2/);
  assert.match(x.result.stdout, /Other PM2 apps exist/);
});

test('uninstaller keeps PM2 when it was present before this project', t => {
  const x = makeUninstallSandbox(t, { pm2Preinstalled: '1' });
  assert.equal(x.result.status, 0, x.result.stderr || x.result.stdout);
  assert.doesNotMatch(x.npmLog, /uninstall -g pm2/);
  assert.doesNotMatch(x.pm2Log, /unstartup|kill/);
});
