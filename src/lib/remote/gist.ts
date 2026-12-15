/**
 * GitHub Gist remote: one private gist, one file per device + `tandem.json` (SPEC §4.3).
 * Auth: personal access token with the `gist` scope (classic) or "Gists: read & write" (fine-grained).
 */
import { defaultFetch, RemoteError, type FetchFn, type Remote, type RemoteFiles } from './types';

const API = 'https://api.github.com';
export const GIST_DESCRIPTION = 'tandem:v1';
export const GIST_ORIGIN = 'https://api.github.com/*';
const MAX_LIST_PAGES = 10;

interface GistFile {
  content?: string;
  truncated?: boolean;
}

interface GistJson {
  id: string;
  description: string | null;
  files: Record<string, GistFile | null>;
}

async function request(
  fetchFn: FetchFn,
  token: string,
  method: string,
  path: string,
  options: { body?: unknown; etag?: string } = {},
): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.etag) headers['If-None-Match'] = options.etag;

  let res: Response;
  try {
    res = await fetchFn(`${API}${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
    });
  } catch (err) {
    throw new RemoteError('network', `GitHub unreachable: ${String(err)}`);
  }

  if (res.ok || res.status === 304) return res;
  if (res.status === 401) throw new RemoteError('auth', 'GitHub rejected the token (expired or revoked?)');
  if (res.status === 429 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0')) {
    throw new RemoteError('rate-limit', 'GitHub rate limit reached');
  }
  if (res.status === 403) throw new RemoteError('auth', 'The token is not allowed to access gists (needs the "gist" scope)');
  if (res.status === 404) throw new RemoteError('not-found', 'Sync gist not found (deleted, or token lacks the "gist" scope)');
  if (res.status >= 500) throw new RemoteError('server', `GitHub error ${res.status}`);
  throw new RemoteError('invalid', `Unexpected GitHub response ${res.status}`);
}

export class GistRemote implements Remote {
  constructor(
    private readonly token: string,
    readonly gistId: string,
    private readonly fetchFn: FetchFn = defaultFetch,
  ) {}

  get url(): string {
    return `https://gist.github.com/${this.gistId}`;
  }

  /** Find the user's sync gist by its description. */
  static async find(token: string, fetchFn: FetchFn = defaultFetch): Promise<string | null> {
    for (let page = 1; page <= MAX_LIST_PAGES; page++) {
      const res = await request(fetchFn, token, 'GET', `/gists?per_page=100&page=${page}`);
      const gists = (await res.json()) as GistJson[];
      const match = gists.find((g) => g.description === GIST_DESCRIPTION);
      if (match) return match.id;
      if (gists.length < 100) return null;
    }
    return null;
  }

  /** Create the private sync gist with its initial files; returns the gist id. */
  static async create(token: string, files: Record<string, string>, fetchFn: FetchFn = defaultFetch): Promise<string> {
    const body = {
      description: GIST_DESCRIPTION,
      public: false,
      files: Object.fromEntries(Object.entries(files).map(([name, content]) => [name, { content }])),
    };
    const res = await request(fetchFn, token, 'POST', '/gists', { body });
    return ((await res.json()) as GistJson).id;
  }

  async pull(sinceVersion?: string): Promise<RemoteFiles | null> {
    const res = await request(this.fetchFn, this.token, 'GET', `/gists/${this.gistId}`, { etag: sinceVersion });
    if (res.status === 304) return null;
    const gist = (await res.json()) as GistJson;
    const files: Record<string, string> = {};
    for (const [name, file] of Object.entries(gist.files)) {
      if (!file) continue;
      if (file.truncated) throw new RemoteError('invalid', `Gist file ${name} is too large`);
      files[name] = file.content ?? '';
    }
    return { files, version: res.headers.get('etag') ?? '' };
  }

  async putFile(name: string, content: string): Promise<void> {
    await request(this.fetchFn, this.token, 'PATCH', `/gists/${this.gistId}`, { body: { files: { [name]: { content } } } });
  }

  async removeFile(name: string): Promise<void> {
    await request(this.fetchFn, this.token, 'PATCH', `/gists/${this.gistId}`, { body: { files: { [name]: null } } });
  }
}
