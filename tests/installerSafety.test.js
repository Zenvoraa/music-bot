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
