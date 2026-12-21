const { loadConfig } = require('../src/config/env');
const { initDatabase } = require('../src/database');

const config = loadConfig();
const { db, repos } = initDatabase(config);

const providers = repos.providers.listAll();
const settings = repos.settings.getAll();

console.log(`Database initialized successfully at: ${config.databasePath}`);
console.log(`SQLite driver: ${db.driver}`);
console.log(`Seeded providers: ${providers.map((p) => p.name).join(', ')}`);
console.log(`Force subscription default: ${settings.force_sub_enabled === '1' ? 'ENABLED' : 'DISABLED'}`);

db.close();
