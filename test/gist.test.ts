import { describe, expect, it, vi } from 'vitest';
import { GIST_DESCRIPTION, GistRemote } from '../src/lib/remote/gist';
import { RemoteError, type FetchFn } from '../src/lib/remote/types';

function json(body: unknown, init: { status?: number; headers?: Record<string, string> } = {}): Response {
  return new Response(JSON.stringify(body), { status: init.status ?? 200, headers: init.headers });
}

function mockFetch(...responses: Array<Response | Error>) {
  const fn = vi.fn<FetchFn>();
  for (const r of responses) {
    if (r instanceof Error) fn.mockRejectedValueOnce(r);
    else fn.mockResolvedValueOnce(r);
  }
  return fn;
}

describe('GistRemote', () => {
  it('sends auth and API headers', async () => {
    const fetchFn = mockFetch(json({ id: 'g1', description: GIST_DESCRIPTION, files: {} }, { headers: { etag: 'W/"1"' } }));
    await new GistRemote('tok', 'g1', fetchFn).pull();
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe('https://api.github.com/gists/g1');
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer tok', Accept: 'application/vnd.github+json' });
  });

  it('finds the sync gist by description across pages', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => ({ id: `x${i}`, description: 'other', files: {} }));
    const fetchFn = mockFetch(json(page1), json([{ id: 'sync', description: GIST_DESCRIPTION, files: {} }]));
    expect(await GistRemote.find('tok', fetchFn)).toBe('sync');
    expect(fetchFn.mock.calls[1]![0]).toContain('page=2');
  });

  it('returns null when no sync gist exists', async () => {
    expect(await GistRemote.find('tok', mockFetch(json([{ id: 'a', description: 'notes', files: {} }])))).toBeNull();
  });

  it('creates a private gist with the given files', async () => {
    const fetchFn = mockFetch(json({ id: 'new', description: GIST_DESCRIPTION, files: {} }, { status: 201 }));
    expect(await GistRemote.create('tok', { 'tandem.json': '{}' }, fetchFn)).toBe('new');
    const init = fetchFn.mock.calls[0]![1]!;
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      description: GIST_DESCRIPTION,
      public: false,
      files: { 'tandem.json': { content: '{}' } },
    });
  });

  it('pulls files and version, and returns null on 304', async () => {
    const fetchFn = mockFetch(
      json({ id: 'g', description: GIST_DESCRIPTION, files: { 'a.json': { content: 'A' }, 'b.json': { content: 'B' } } }, { headers: { etag: 'W/"v1"' } }),
      new Response(null, { status: 304 }),
    );
    const remote = new GistRemote('tok', 'g', fetchFn);
    expect(await remote.pull()).toEqual({ files: { 'a.json': 'A', 'b.json': 'B' }, version: 'W/"v1"' });
    expect(await remote.pull('W/"v1"')).toBeNull();
    expect(fetchFn.mock.calls[1]![1]?.headers).toMatchObject({ 'If-None-Match': 'W/"v1"' });
  });

  it('refuses truncated files', async () => {
    const fetchFn = mockFetch(json({ id: 'g', description: '', files: { 'big.json': { content: '…', truncated: true } } }));
    await expect(new GistRemote('tok', 'g', fetchFn).pull()).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('writes and deletes only the named file', async () => {
    const fetchFn = mockFetch(json({}), json({}));
    const remote = new GistRemote('tok', 'g', fetchFn);
    await remote.putFile('device-1.json', 'data');
    await remote.removeFile('device-1.json');
    expect(JSON.parse(fetchFn.mock.calls[0]![1]!.body as string)).toEqual({ files: { 'device-1.json': { content: 'data' } } });
    expect(JSON.parse(fetchFn.mock.calls[1]![1]!.body as string)).toEqual({ files: { 'device-1.json': null } });
    expect(fetchFn.mock.calls.every(([, init]) => init?.method === 'PATCH')).toBe(true);
  });

  it.each([
    [new Response('', { status: 401 }), 'auth', false],
    [new Response('', { status: 403 }), 'auth', false],
    [new Response('', { status: 403, headers: { 'x-ratelimit-remaining': '0' } }), 'rate-limit', true],
    [new Response('', { status: 429 }), 'rate-limit', true],
    [new Response('', { status: 404 }), 'not-found', false],
    [new Response('', { status: 502 }), 'server', true],
    [new Response('', { status: 422 }), 'invalid', false],
    [new TypeError('Failed to fetch'), 'network', true],
  ] as const)('maps %s to a %s error (retryable: %s)', async (response, kind, retryable) => {
    const promise = new GistRemote('tok', 'g', mockFetch(response)).putFile('x', 'y');
    await expect(promise).rejects.toBeInstanceOf(RemoteError);
    await expect(promise).rejects.toMatchObject({ kind, retryable });
  });
});
