const crypto = require('crypto');
const fs = require('fs');
const axios = require('axios');
const FormData = require('form-data');
const { BaseRecognitionProvider } = require('./baseRecognitionProvider');

function buildAcrSignature({ httpMethod = 'POST', httpUri = '/v1/identify', accessKey, dataType = 'audio', signatureVersion = '1', timestamp, accessSecret }) {
  const stringToSign = [
    httpMethod,
    httpUri,
    accessKey,
    dataType,
    signatureVersion,
    String(timestamp)
  ].join('\n');

  return crypto
    .createHmac('sha1', accessSecret)
    .update(Buffer.from(stringToSign, 'utf8'))
    .digest('base64');
}

class ACRCloudProvider extends BaseRecognitionProvider {
  constructor(options = {}) {
    super('acrcloud', 'ACRCloud Recognition', { requiresKey: true });
    this.timeoutMs = options.timeoutMs || 20000;
    this.http = options.http || axios.create({ timeout: this.timeoutMs });
  }

  getCredentials(config = {}, envConfig = {}) {
    const envAcr = envConfig.acrcloud || {};
    return {
      accessKey: (config.accessKey || config.access_key || envAcr.accessKey || '').trim(),
      accessSecret: (config.accessSecret || config.access_secret || envAcr.accessSecret || '').trim(),
      host: (config.host || envAcr.host || 'identify-eu-west-1.acrcloud.com').trim()
    };
  }

  isConfigured(config = {}, envConfig = {}) {
    const creds = this.getCredentials(config, envConfig);
    return Boolean(creds.accessKey && creds.accessSecret && creds.host);
  }

  async recognize(filePath, { config = {}, envConfig = {} } = {}) {
    const { accessKey, accessSecret, host } = this.getCredentials(config, envConfig);
    if (!accessKey || !accessSecret || !host) {
      throw new Error('ACRCloud credentials are not configured.');
    }

    const stat = await fs.promises.stat(filePath);
    if (stat.size > 5 * 1024 * 1024) {
      throw new Error('Audio sample exceeds ACRCloud 5 MB limit.');
    }

    const timestamp = Math.floor(Date.now() / 1000).toString();
    const httpUri = '/v1/identify';
    const dataType = 'audio';
    const signatureVersion = '1';

    const signature = buildAcrSignature({
      httpMethod: 'POST',
      httpUri,
      accessKey,
      dataType,
      signatureVersion,
      timestamp,
      accessSecret
    });

    const form = new FormData();
    form.append('sample', fs.createReadStream(filePath));
    form.append('sample_bytes', String(stat.size));
    form.append('access_key', accessKey);
    form.append('data_type', dataType);
    form.append('signature_version', signatureVersion);
    form.append('signature', signature);
    form.append('timestamp', timestamp);

    const url = `https://${host.replace(/^https?:\/\//, '')}${httpUri}`;
    const response = await this.http.post(url, form, {
      headers: form.getHeaders()
    });

    const data = response.data || {};
    const statusCode = data.status?.code;

    if (statusCode === 1001) {
      return { recognized: false, provider: this.name };
    }

    if (statusCode !== 0) {
      throw new Error(data.status?.msg || `ACRCloud error code ${statusCode}`);
    }

    const music = data.metadata?.music?.[0];
    if (!music) {
      return { recognized: false, provider: this.name };
    }

    const artist = Array.isArray(music.artists) && music.artists.length > 0
      ? music.artists.map((a) => a.name).join(', ')
      : 'Unknown Artist';

    return {
      recognized: true,
      provider: this.name,
      title: music.title || 'Unknown Title',
      artist,
      album: music.album?.name || null,
      releaseDate: music.release_date || null,
      label: music.label || null,
      confidence: Number(((music.score ?? 90) / 100).toFixed(2)),
      externalLinks: null
    };
  }

  async healthCheck({ config = {}, envConfig = {} } = {}) {
    const creds = this.getCredentials(config, envConfig);
    if (!creds.accessKey || !creds.accessSecret || !creds.host) {
      return {
        ok: false,
        status: 'missing_key',
        message: 'ACRCloud keys not configured (14-day free trial at acrcloud.com).'
      };
    }

    try {
      const host = creds.host.replace(/^https?:\/\//, '');
      await this.http.get(`https://${host}/`, { timeout: 8000 });
      return { ok: true, status: 'ok', message: `Credentials configured & ${host} reachable.` };
    } catch (err) {
      if (err.response && err.response.status < 500) {
        return { ok: true, status: 'ok', message: `Credentials configured & ${creds.host} reachable.` };
      }
      return { ok: false, status: 'error', message: err.message };
    }
  }
}

module.exports = {
  ACRCloudProvider,
  buildAcrSignature
};
