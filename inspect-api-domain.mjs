import { readFile } from 'node:fs/promises';
import path from 'node:path';

// Read Wrangler's existing OAuth credential only to authenticate read-only API requests.
// Never print the credential or headers.
const configPath = path.join(process.env.APPDATA, 'xdg.config', '.wrangler', 'config', 'default.toml');
const config = await readFile(configPath, 'utf8');
const token = config.match(/^oauth_token\s*=\s*"([^"]+)"/m)?.[1];
if (!token) throw new Error('Wrangler OAuth credential unavailable');
const accountId = 'fe978eb1ac63562529e551f2d0470bda';
async function get(resource) {
  const response = await fetch(`https://api.cloudflare.com/client/v4${resource}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.json();
  if (!response.ok || !body.success) throw new Error(`Cloudflare metadata request failed: HTTP ${response.status}, codes ${(body.errors || []).map(e => e.code).join(',')}`);
  return body.result;
}
for (const [label, resource, select] of [
  ['domains', `/accounts/${accountId}/workers/domains`, rows => rows.map(row => ({ hostname: row.hostname, service: row.service, environment: row.environment, zone_name: row.zone_name }))],
  ['worker', `/accounts/${accountId}/workers/scripts/wlw/settings`, row => ({ bindings: row.bindings?.map(b => ({ type: b.type, name: b.name, id: b.id })), compatibility_date: row.compatibility_date })],
  ['zones', '/zones?name=wtest.online', rows => rows.map(row => ({ id: row.id, name: row.name, status: row.status, name_servers: row.name_servers, original_name_servers: row.original_name_servers, original_registrar: row.original_registrar }))],
  ['worker-entry', `/accounts/${accountId}/workers/scripts/wlw/subdomain`, row => ({ enabled: row.enabled, previews_enabled: row.previews_enabled })],
  ['public-dns', '/zones/0fcc6571605c3225cc490377fa559566/dns_records?name=api.wtest.online', rows => rows.map(row => ({ type: row.type, name: row.name, content: row.content, proxied: row.proxied }))],
]) {
  try { console.log(label, JSON.stringify(select(await get(resource)))); }
  catch (error) { console.log(label, error.message); process.exitCode = 1; }
}
