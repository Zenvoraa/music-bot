class BaseRecognitionProvider {
  constructor(name, displayName, options = {}) {
    this.name = name;
    this.displayName = displayName;
    this.requiresKey = options.requiresKey !== false;
  }

  isConfigured(_config = {}, _envConfig = {}) {
    return false;
  }

  async recognize(_filePath, _options = {}) {
    throw new Error(`recognize() not implemented for ${this.name}`);
  }

  async healthCheck(_options = {}) {
    throw new Error(`healthCheck() not implemented for ${this.name}`);
  }
}

module.exports = { BaseRecognitionProvider };
