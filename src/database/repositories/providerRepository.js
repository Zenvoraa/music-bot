const { encryptSecret, decryptSecret } = require('../../utils/crypto');

class ProviderRepository {
  constructor(db, encryptionSecret = '') {
    this.db = db;
    this.encryptionSecret = encryptionSecret;
  }

  seedDefaults(defaults = []) {
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO api_providers
      (name, display_name, provider_type, enabled, priority, requires_key, config_json)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    for (const item of defaults) {
      stmt.run(
        item.name,
        item.displayName,
        item.providerType,
        item.enabled ? 1 : 0,
        item.priority ?? 10,
        item.requiresKey ? 1 : 0,
        JSON.stringify(item.config || {})
      );
    }
  }

  _parseConfig(row) {
    if (!row) return null;
    let parsed = {};
    try {
      parsed = JSON.parse(row.config_json || '{}');
    } catch {
      parsed = {};
    }

    const decrypted = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.startsWith('enc:v1:')) {
        decrypted[k] = decryptSecret(v, this.encryptionSecret);
      } else {
        decrypted[k] = v;
      }
    }

    return {
      ...row,
      enabled: Boolean(row.enabled),
      requires_key: Boolean(row.requires_key),
      config: decrypted
    };
  }

  getByName(name) {
    const row = this.db.prepare('SELECT * FROM api_providers WHERE name = ?').get(name);
    return this._parseConfig(row);
  }

  listByType(providerType) {
    const rows = this.db
      .prepare('SELECT * FROM api_providers WHERE provider_type = ? ORDER BY priority ASC, name ASC')
      .all(providerType);
    return rows.map((r) => this._parseConfig(r));
  }

  listAll() {
    const rows = this.db
      .prepare('SELECT * FROM api_providers ORDER BY provider_type ASC, priority ASC, name ASC')
      .all();
    return rows.map((r) => this._parseConfig(r));
  }

  setEnabled(name, enabled) {
    this.db
      .prepare("UPDATE api_providers SET enabled = ?, updated_at = datetime('now') WHERE name = ?")
      .run(enabled ? 1 : 0, name);
    return this.getByName(name);
  }

  setPriority(name, priority) {
    this.db
      .prepare("UPDATE api_providers SET priority = ?, updated_at = datetime('now') WHERE name = ?")
      .run(Number(priority), name);
    return this.getByName(name);
  }

  updateConfig(name, newConfig = {}) {
    const existing = this.getByName(name);
    if (!existing) return null;

    const merged = { ...existing.config, ...newConfig };
    const stored = {};
    for (const [k, v] of Object.entries(merged)) {
      if (v === undefined || v === null || v === '') continue;
      if (/(key|token|secret|clientId|client_id|accessKey|accessSecret)/i.test(k)) {
        stored[k] = encryptSecret(String(v), this.encryptionSecret);
      } else {
        stored[k] = v;
      }
    }

    this.db
      .prepare("UPDATE api_providers SET config_json = ?, updated_at = datetime('now') WHERE name = ?")
      .run(JSON.stringify(stored), name);

    return this.getByName(name);
  }

  recordUsage(name, success = true, statusText = null) {
    if (success) {
      this.db
        .prepare(
          `UPDATE api_providers
           SET request_count = request_count + 1,
               last_status = COALESCE(?, 'ok'),
               last_checked_at = datetime('now'),
               updated_at = datetime('now')
           WHERE name = ?`
        )
        .run(statusText, name);
    } else {
      this.db
        .prepare(
          `UPDATE api_providers
           SET request_count = request_count + 1,
               error_count = error_count + 1,
               last_status = COALESCE(?, 'error'),
               last_checked_at = datetime('now'),
               updated_at = datetime('now')
           WHERE name = ?`
        )
        .run(statusText, name);
    }
  }

  updateHealthStatus(name, statusText) {
    this.db
      .prepare(
        `UPDATE api_providers
         SET last_status = ?, last_checked_at = datetime('now'), updated_at = datetime('now')
         WHERE name = ?`
      )
      .run(statusText, name);
  }
}

module.exports = { ProviderRepository };
