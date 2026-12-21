const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config/env');
const { initDatabase } = require('../src/database');
const { createForceSubscriptionMiddleware } = require('../src/bot/middleware/forceSubscription');
const { createAdminAuthMiddleware } = require('../src/bot/middleware/adminAuth');
const { createMaintenanceMiddleware } = require('../src/bot/middleware/maintenanceCheck');
const { createRateLimiterMiddleware } = require('../src/bot/middleware/rateLimiter');
const { AdminService } = require('../src/admin/adminService');
const { MusicProviderManager } = require('../src/services/music/providerManager');
const { RecognitionService } = require('../src/services/recognition/recognitionService');
const { SETTING_KEYS } = require('../src/config/constants');

test('forceSubscription is disabled by default, enforces when enabled, and always allows admins', async () => {
  const cfg = loadConfig({ DATABASE_PATH: ':memory:', ADMIN_IDS: '9001' });
  const { db, repos } = initDatabase(cfg);
  const mw = createForceSubscriptionMiddleware({ repos });

  repos.channels.addChannel({
    channelId: '@my_music_channel',
    channelUsername: 'my_music_channel',
    channelTitle: 'My Music Channel'
  });

  // 1. Disabled by default -> regular user passes without getChatMember calls
  let nextCalled = false;
  await mw(
    { from: { id: 1001 }, state: { isAdmin: false }, telegram: { getChatMember: () => { throw new Error('Should not be called'); } } },
    async () => { nextCalled = true; }
  );
  assert.equal(nextCalled, true);

  // 2. Enable force subscription
  repos.settings.set(SETTING_KEYS.FORCE_SUB_ENABLED, '1');

  // 2a. Admin always bypasses
  nextCalled = false;
  await mw(
    { from: { id: 9001 }, state: { isAdmin: true }, telegram: {} },
    async () => { nextCalled = true; }
  );
  assert.equal(nextCalled, true);

  // 2b. Non-member regular user is prompted with join keyboard
  nextCalled = false;
  let repliedText = '';
  let repliedExtra = null;
  await mw(
    {
      from: { id: 1001 },
      state: { isAdmin: false },
      telegram: {
        async getChatMember() {
          return { status: 'left' };
        }
      },
      async reply(text, extra) {
        repliedText = text;
        repliedExtra = extra;
      }
    },
    async () => { nextCalled = true; }
  );
  assert.equal(nextCalled, false);
  assert.ok(repliedText.includes('Channel Membership Required'));
  assert.ok(repliedExtra.reply_markup.inline_keyboard.length >= 2);

  // 2c. Joined member passes
  nextCalled = false;
  await mw(
    {
      from: { id: 1001 },
      state: { isAdmin: false },
      telegram: {
        async getChatMember() {
          return { status: 'member' };
        }
      }
    },
    async () => { nextCalled = true; }
  );
  assert.equal(nextCalled, true);

  db.close();
});

test('adminAuth rejects unauthorized users and permits configured admins', async () => {
  const cfg = loadConfig({ DATABASE_PATH: ':memory:', ADMIN_IDS: '9001' });
  const { db, repos } = initDatabase(cfg);
  const adminMw = createAdminAuthMiddleware({ repos, config: cfg });

  let deniedReply = '';
  let nextCalled = false;
  await adminMw(
    {
      from: { id: 2002, username: 'intruder' },
      state: {},
      message: { text: '/admin' },
      async reply(t) { deniedReply = t; }
    },
    async () => { nextCalled = true; }
  );
  assert.equal(nextCalled, false);
  assert.ok(deniedReply.includes('not authorized'));

  nextCalled = false;
  await adminMw(
    { from: { id: 9001 }, state: {}, message: { text: '/admin' } },
    async () => { nextCalled = true; }
  );
  assert.equal(nextCalled, true);

  db.close();
});

test('rateLimiter, maintenanceCheck, and AdminService enforce limits and settings', async () => {
  const cfg = loadConfig({ DATABASE_PATH: ':memory:', ADMIN_IDS: '9001', RATE_LIMIT_MAX_REQUESTS: 2 });
  const { db, repos } = initDatabase(cfg);
  const musicMgr = new MusicProviderManager({ repos, config: cfg });
  const recSvc = new RecognitionService({ repos, config: cfg, ffmpegService: {} });
  const adminSvc = new AdminService({ repos, config: cfg, musicProviderManager: musicMgr, recognitionService: recSvc });

  // Rate limiter allows 2 requests then blocks 3rd
  const rl = createRateLimiterMiddleware({ repos, config: cfg });
  let allowedCount = 0;
  let rateMsg = '';
  const fakeCtx = {
    from: { id: 3003 },
    state: { isAdmin: false },
    message: { text: 'song' },
    async reply(t) { rateMsg = t; }
  };
  await rl(fakeCtx, async () => { allowedCount++; });
  await rl(fakeCtx, async () => { allowedCount++; });
  await rl(fakeCtx, async () => { allowedCount++; });
  assert.equal(allowedCount, 2);
  assert.ok(rateMsg.includes('wait'));

  // Maintenance mode blocks regular user but not admin
  assert.equal(adminSvc.toggleMaintenanceMode(), true);
  const maint = createMaintenanceMiddleware({ repos });
  let maintBlocked = false;
  await maint({ from: { id: 3003 }, state: { isAdmin: false }, message: {}, async reply() { maintBlocked = true; } }, async () => {});
  assert.equal(maintBlocked, true);

  let adminPassed = false;
  await maint({ from: { id: 9001 }, state: { isAdmin: true }, message: {} }, async () => { adminPassed = true; });
  assert.equal(adminPassed, true);

  // Admin cannot block another admin
  const blockAdminRes = adminSvc.blockUser(9001, 9001);
  assert.equal(blockAdminRes.ok, false);

  db.close();
});
