const fs = require('fs');
const path = require('path');

function createSqliteDatabase(dbPath) {
  const isMemory = dbPath === ':memory:';
  if (!isMemory) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  let rawDb;
  let driver = 'better-sqlite3';

  try {
    const BetterSqlite3 = require('better-sqlite3');
    rawDb = new BetterSqlite3(dbPath);
    rawDb.pragma('journal_mode = WAL');
    rawDb.pragma('foreign_keys = ON');
    rawDb.pragma('busy_timeout = 5000');

    return {
      driver,
      raw: rawDb,
      exec: (sql) => rawDb.exec(sql),
      prepare: (sql) => rawDb.prepare(sql),
      transaction: (fn) => rawDb.transaction(fn),
      close: () => rawDb.close()
    };
  } catch (betterErr) {
    // Fallback to Node.js built-in node:sqlite (Node >= 22.5) if native addon isn't available
    try {
      const { DatabaseSync } = require('node:sqlite');
      driver = 'node:sqlite';
      rawDb = new DatabaseSync(dbPath);
      rawDb.exec('PRAGMA journal_mode = WAL;');
      rawDb.exec('PRAGMA foreign_keys = ON;');
      rawDb.exec('PRAGMA busy_timeout = 5000;');

      return {
        driver,
        raw: rawDb,
        exec: (sql) => rawDb.exec(sql),
        prepare: (sql) => rawDb.prepare(sql),
        transaction: (fn) => (...args) => {
          rawDb.exec('BEGIN IMMEDIATE');
          try {
            const result = fn(...args);
            rawDb.exec('COMMIT');
            return result;
          } catch (err) {
            try {
              rawDb.exec('ROLLBACK');
            } catch {
              // Ignore rollback failure
            }
            throw err;
          }
        },
        close: () => rawDb.close()
      };
    } catch (nodeSqliteErr) {
      const combined = new Error(
        `Failed to open SQLite database. better-sqlite3 error: ${betterErr.message}; node:sqlite error: ${nodeSqliteErr.message}`
      );
      throw combined;
    }
  }
}

module.exports = {
  createSqliteDatabase
};
