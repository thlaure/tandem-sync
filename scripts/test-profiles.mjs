// Isolated extension copies and a loopback-only Gist API. Never use real credentials here.
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const executablePath = process.env.CHROME_PATH;
assert(executablePath, 'Set CHROME_PATH to Chrome for Testing');
export const token = 'synthetic-e2e-token';
export const pass = 'synthetic-e2e-passphrase';
export async function profiles({ firefox = false } = {}) {
  const gist = { id: 'test', files: {} };
  let revision = 0;
  const fault = { status: 0 };
  const server = createServer(async (req, res) => {
    const path = req.url.split('?')[0];
    if (['/alpha', '/beta'].includes(path)) {
      res.setHeader('Content-Type', 'text/html');
      return res.end(`<title>Tab ${path.slice(1)}</title>`);
    }
    if (fault.status) return res.writeHead(fault.status).end();
    if (req.headers.authorization !== `Bearer ${token}`) return res.writeHead(401).end();
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'GET' && path === '/gists') return res.end(JSON.stringify(revision ? [gist] : []));
    if (req.method === 'GET' && path === '/gists/test') {
      const etag = `"${revision}"`;
      if (req.headers['if-none-match'] === etag) return res.writeHead(304).end();
      res.setHeader('ETag', etag);
      return res.end(JSON.stringify(gist));
    }
    const create = req.method === 'POST' && path === '/gists' && !revision;
    if (!create && !(req.method === 'PATCH' && path === '/gists/test' && revision)) return res.writeHead(404).end();
    let body = '';
    for await (const chunk of req) body += chunk;
    const data = JSON.parse(body);
    if (create) {
      gist.description = data.description;
      gist.public = data.public;
    }
    for (const [key, file] of Object.entries(data.files)) {
      if (file === null) delete gist.files[key];
      else gist.files[key] = file;
    }
    revision++;
    res.end(JSON.stringify(gist));
  });

  const root = await mkdtemp(join(tmpdir(), 'tandem-e2e-'));
  const browsers = [];
  async function prepare(origin, family) {
    const dir = join(root, family);
    await cp('dist/' + family, dir, { recursive: true });
    const file = join(dir, 'manifest.json');
    const manifest = JSON.parse(await readFile(file, 'utf8'));
    manifest.host_permissions = ['http://127.0.0.1/*'];
    delete manifest.optional_host_permissions;
    manifest.permissions.push('bookmarks');
    manifest.optional_permissions = manifest.optional_permissions.filter((p) => p !== 'bookmarks');
    if (family === 'firefox') {
      const consent = manifest.browser_specific_settings.gecko.data_collection_permissions;
      consent.required.push('bookmarksInfo');
      consent.optional = consent.optional.filter((key) => key !== 'bookmarksInfo');
    }
    await writeFile(file, JSON.stringify(manifest));
    for (const entry of ['options', 'background']) {
      const path = join(dir, entry, entry + '.js');
      const js = await readFile(path, 'utf8');
      assert(js.includes('https://api.github.com'));
      await writeFile(path, js.replaceAll('https://api.github.com/*', manifest.host_permissions[0])
        .replaceAll('https://api.github.com', origin));
    }
  }

  async function openChrome() {
    const dir = join(root, 'chrome');
    const browser = await puppeteer.launch({
      executablePath, headless: true, pipe: true, enableExtensions: true,
      args: [`--load-extension=${dir}`, ...(process.env.CI ? ['--no-sandbox'] : [])],
    });
    browsers.push(browser);
    const target = await browser.waitForTarget((t) => t.url().endsWith('/options/options.html'));
    return target.page();
  }

  async function openFirefox() {
    assert(process.env.FIREFOX_PATH, 'Set FIREFOX_PATH for cross-browser tests');
    const browser = await puppeteer.launch({
      browser: 'firefox', executablePath: process.env.FIREFOX_PATH, headless: true,
      env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
    });
    browsers.push(browser);
    await browser.installExtension(join(root, 'firefox'));
    // BiDi reports moz-extension tabs as about:blank. Inspect the document instead.
    for (const end = Date.now() + 20000; Date.now() < end;) {
      for (const page of await browser.pages()) {
        if (await page.evaluate(() => location.protocol === 'moz-extension:' && !!document.querySelector('#connect')).catch(() => false)) return page;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('Firefox settings page did not open');
  }

  async function connect(name, family = 'chrome', credentials = {}) {
    const page = await (family === 'firefox' ? openFirefox() : openChrome());
    // The target can exist before sync-setup registers the submit handler.
    // The initial storage read reveals the form only after registration.
    await page.waitForFunction(() => document.querySelector('#sync-setup')?.hidden === false, { polling: 100 });
    const browser = page.browser();
    const tab = await browser.newPage();
    await tab.goto(`${origin}/${name}`);
    if (family === 'chrome') await page.bringToFront();
    else {
      // BiDi cannot generate a trusted gesture in a Firefox extension tab.
      // Verify the granted host instead of prompting. Other permissions stay untouched.
      await page.evaluate(() => {
        const permissions = globalThis.browser.permissions;
        permissions.request = (request) => permissions.contains(request);
      });
    }
    await page.evaluate(async (label) => {
      await (globalThis.browser ?? chrome).bookmarks.create({ title: label, url: `https://example.org/${label}` });
    }, name);
    // Firefox BiDi cannot activate privileged extension tabs. Submit the real
    // form from its document, with the loopback host already granted.
    await page.evaluate(({ secret, key }) => {
      document.querySelector('#token').value = secret;
      document.querySelector('#passphrase').value = key;
      document.querySelector('#passphrase2').value = key;
      document.querySelector('#sync-setup').requestSubmit();
    }, { secret: credentials.token ?? token, key: credentials.pass ?? pass });
    // Extension tabs may be backgrounded, where animation frames can pause.
    await page.waitForFunction(() => !document.querySelector('#sync-connected').hidden || document.querySelector('#setup-error').textContent,
      { polling: 100 });
    if (credentials.expectError) return page;
    assert.equal(await page.$eval('#setup-error', (el) => el.textContent), '');
    await page.waitForFunction(async () => !!(await (globalThis.browser ?? chrome).storage.local.get('syncStatus')).syncStatus,
      { polling: 100 });
    return page;
  }

  async function close() {
    await Promise.allSettled(browsers.map((browser) => browser.close()));
    server.close();
    await rm(root, { recursive: true, force: true });
  }

  let origin;
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${server.address().port}`;
    await prepare(origin, 'chrome');
    if (firefox) await prepare(origin, 'firefox');
    return { connect, close, origin, fault, gist };
  } catch (error) {
    await close();
    throw error;
  }
}
