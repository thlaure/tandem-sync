#!/usr/bin/env node
/**
 * Upload a new version to the Chrome Web Store and submit it for review (Chrome Web Store API v2).
 * The item must already exist: the API cannot create one, the first version goes through the
 * Developer Dashboard.
 *
 * Usage: node scripts/publish-chrome.mjs artifacts/tandem-sync-chrome-1.2.3.zip
 * Environment:
 *   CWS_SERVICE_ACCOUNT_JSON  service account key (JSON); its email must be added in the dashboard
 *                             (Account → Service account)
 *   CWS_PUBLISHER_ID          dashboard → Publisher → Settings
 *   CWS_EXTENSION_ID          the item id (32 letters)
 * No dependency: the OAuth token is a JWT signed with node:crypto.
 */
import { createSign } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const [zipPath] = process.argv.slice(2);
const { CWS_SERVICE_ACCOUNT_JSON, CWS_PUBLISHER_ID, CWS_EXTENSION_ID } = process.env;
if (!zipPath || !CWS_SERVICE_ACCOUNT_JSON || !CWS_PUBLISHER_ID || !CWS_EXTENSION_ID) {
  console.error('Usage: publish-chrome.mjs <zip>, with CWS_SERVICE_ACCOUNT_JSON, CWS_PUBLISHER_ID, CWS_EXTENSION_ID set.');
  process.exit(2);
}

const API = 'https://chromewebstore.googleapis.com';
const ITEM = `publishers/${CWS_PUBLISHER_ID}/items/${CWS_EXTENSION_ID}`;
const b64url = (data) => Buffer.from(data).toString('base64url');

async function accessToken() {
  const key = JSON.parse(CWS_SERVICE_ACCOUNT_JSON);
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(
    JSON.stringify({
      iss: key.client_email,
      scope: 'https://www.googleapis.com/auth/chromewebstore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 600,
    }),
  );
  const signature = createSign('RSA-SHA256').update(`${header}.${claims}`).sign(key.private_key, 'base64url');
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claims}.${signature}`,
    }),
  });
  if (!response.ok) throw new Error(`OAuth token: HTTP ${response.status} ${await response.text()}`);
  return (await response.json()).access_token;
}

async function call(token, method, url, body, contentType) {
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(contentType ? { 'Content-Type': contentType } : {}) },
    body,
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${url}: HTTP ${response.status} ${text}`);
  return text ? JSON.parse(text) : {};
}

const token = await accessToken();

console.log(`Uploading ${zipPath}…`);
// The reference spells the pending state both IN_PROGRESS (enum) and UPLOAD_IN_PROGRESS (field doc).
const pending = (state) => state === 'IN_PROGRESS' || state === 'UPLOAD_IN_PROGRESS';
let upload = await call(token, 'POST', `${API}/upload/v2/${ITEM}:upload`, await readFile(zipPath), 'application/zip');
for (let i = 0; pending(upload.uploadState) && i < 60; i++) {
  await new Promise((r) => setTimeout(r, 5000));
  const status = await call(token, 'GET', `${API}/v2/${ITEM}:fetchStatus`);
  upload = { ...upload, uploadState: status.lastAsyncUploadState ?? upload.uploadState };
}
if (upload.uploadState !== 'SUCCEEDED') throw new Error(`Upload did not succeed: ${JSON.stringify(upload)}`);
console.log(`Uploaded version ${upload.crxVersion ?? ''}`.trim());

const published = await call(token, 'POST', `${API}/v2/${ITEM}:publish`, '{}', 'application/json');
for (const warning of published.warningInfo?.warnings ?? []) console.warn(`warning: ${warning.reason}: ${warning.description}`);
console.log(`Publish request accepted, state: ${published.state}`);
