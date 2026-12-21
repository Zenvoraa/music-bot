const fs = require('fs');
const path = require('path');

function runMigrations(db, migrationsDir = path.join(__dirname, 'migrations')) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all();
  const appliedVersions = new Set(appliedRows.map((row) => Number(row.version)));

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => /^\d+_.*\.js$/.test(f))
    .sort();

  const appliedNow = [];

  for (const file of files) {
    const migration = require(path.join(migrationsDir, file));
    if (appliedVersions.has(migration.version)) {
      continue;
    }

    const applyMigration = db.transaction(() => {
      migration.up(db);
      db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(
        migration.version,
        migration.name || file
      );
    });

    applyMigration();
    appliedNow.push(migration.name || file);
  }

  return appliedNow;
}

module.exports = {
  runMigrations
};
