const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');

const PROXY_CONFIG_PATH = path.resolve(__dirname, '..', 'proxy.conf.json');
const DEFAULT_PORT = 8000;
const PROBE_PATH = '/api/jobs/';
const PROBE_TIMEOUT_MS = 600;
const BATCH_SIZE = 50;

function readProxyConfig(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw);
}

function writeProxyTarget(filePath, proxyConfig, targetUrl) {
  proxyConfig['/api'] = proxyConfig['/api'] || {};
  if (proxyConfig['/api'].target === targetUrl) {
    return;
  }
  proxyConfig['/api'].target = targetUrl;
  fs.writeFileSync(filePath, JSON.stringify(proxyConfig, null, 2) + '\n', 'utf8');
}

function probeServer(baseUrl, timeoutMs = PROBE_TIMEOUT_MS) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok) => {
      if (!settled) {
        settled = true;
        resolve(ok);
      }
    };

    let parsed;
    try {
      parsed = new URL(PROBE_PATH, baseUrl);
    } catch {
      finish(false);
      return;
    }

    const req = https.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || DEFAULT_PORT,
        path: parsed.pathname,
        method: 'GET',
        rejectUnauthorized: false,
        timeout: timeoutMs
      },
      (res) => {
        res.resume();
        finish(res.statusCode >= 200 && res.statusCode < 500);
      }
    );

    req.on('timeout', () => {
      req.destroy();
      finish(false);
    });

    req.on('error', () => {
      finish(false);
    });

    req.end();
  });
}

function getLocalSubnets() {
  const interfaces = os.networkInterfaces();
  const prefixes = new Set();

  for (const entries of Object.values(interfaces)) {
    if (!Array.isArray(entries)) continue;
    for (const info of entries) {
      if (
        info.family === 'IPv4' &&
        !info.internal &&
        !info.address.startsWith('169.254.')
      ) {
        const parts = info.address.split('.');
        if (parts.length === 4) {
          prefixes.add(`${parts[0]}.${parts[1]}.${parts[2]}`);
        }
      }
    }
  }

  return Array.from(prefixes);
}

async function scanCandidates(urls) {
  for (let i = 0; i < urls.length; i += BATCH_SIZE) {
    const batch = urls.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      batch.map(async (url) => ((await probeServer(url)) ? url : null))
    );
    const match = results.find(Boolean);
    if (match) {
      return match;
    }
  }
  return null;
}

async function discoverServerUrl(currentTarget) {
  const candidates = [];

  if (currentTarget) {
    candidates.push(currentTarget);
  }
  candidates.push(`https://127.0.0.1:${DEFAULT_PORT}`);

  const prefixes = getLocalSubnets();
  for (const prefix of prefixes) {
    for (let host = 1; host <= 254; host++) {
      const url = `https://${prefix}.${host}:${DEFAULT_PORT}`;
      if (url !== currentTarget) {
        candidates.push(url);
      }
    }
  }

  return scanCandidates(candidates);
}

async function main() {
  if (!fs.existsSync(PROXY_CONFIG_PATH)) {
    console.warn(`[proxy] Missing ${PROXY_CONFIG_PATH}, skipping auto-discovery.`);
    return;
  }

  const proxyConfig = readProxyConfig(PROXY_CONFIG_PATH);
  const currentTarget = proxyConfig?.['/api']?.target || '';

  const envUrl = process.env.VERISURE_SERVER_URL?.trim();
  if (envUrl) {
    const normalized = envUrl.replace(/\/+$/, '');
    writeProxyTarget(PROXY_CONFIG_PATH, proxyConfig, normalized);
    console.log(`[proxy] Using VERISURE_SERVER_URL -> ${normalized}`);
    return;
  }

  if (currentTarget && (await probeServer(currentTarget, 800))) {
    console.log(`[proxy] Backend server reachable at ${currentTarget}`);
    return;
  }

  console.log(
    `[proxy] ${currentTarget || 'No target'} not reachable. Scanning local network on port ${DEFAULT_PORT}...`
  );

  const discovered = await discoverServerUrl(currentTarget);
  if (discovered) {
    writeProxyTarget(PROXY_CONFIG_PATH, proxyConfig, discovered);
    console.log(`[proxy] Auto-detected backend server -> ${discovered} (updated proxy.conf.json)`);
  } else {
    console.warn(
      `[proxy] Could not auto-detect backend server on port ${DEFAULT_PORT}. Keeping ${currentTarget || 'existing target'}.`
    );
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.warn('[proxy] Auto-discovery error:', err.message);
  });
}

module.exports = {
  probeServer,
  getLocalSubnets,
  discoverServerUrl,
  writeProxyTarget
};
