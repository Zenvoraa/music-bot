class SessionStore {
  constructor(ttlMs = 30 * 60 * 1000) {
    this.ttlMs = ttlMs;
    this.store = new Map();
  }

  _getEntry(userId) {
    const key = String(userId);
    let entry = this.store.get(key);
    if (!entry) {
      entry = { updatedAt: Date.now(), data: {} };
      this.store.set(key, entry);
    }
    entry.updatedAt = Date.now();
    return entry;
  }

  get(userId, prop, fallback = null) {
    const entry = this.store.get(String(userId));
    if (!entry) return fallback;
    if (Date.now() - entry.updatedAt > this.ttlMs) {
      this.store.delete(String(userId));
      return fallback;
    }
    return prop in entry.data ? entry.data[prop] : fallback;
  }

  set(userId, prop, value) {
    const entry = this._getEntry(userId);
    entry.data[prop] = value;
  }

  clearStep(userId) {
    this.set(userId, 'step', null);
  }

  setStep(userId, step, payload = null) {
    this.set(userId, 'step', { name: step, payload, createdAt: Date.now() });
  }

  getStep(userId) {
    return this.get(userId, 'step', null);
  }

  sweepExpired() {
    const now = Date.now();
    for (const [key, entry] of this.store.entries()) {
      if (now - entry.updatedAt > this.ttlMs) {
        this.store.delete(key);
      }
    }
  }
}

module.exports = { SessionStore };
