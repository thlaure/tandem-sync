/**
 * Remote store abstraction (SPEC §4.3). A remote is a flat set of named text files.
 * Each device only ever writes its own file, so there are no write conflicts.
 */

export type RemoteErrorKind = 'auth' | 'not-found' | 'rate-limit' | 'network' | 'server' | 'invalid';

const RETRYABLE: ReadonlySet<RemoteErrorKind> = new Set(['rate-limit', 'network', 'server']);

export class RemoteError extends Error {
  override name = 'RemoteError';
  constructor(
    readonly kind: RemoteErrorKind,
    message: string,
  ) {
    super(message);
  }

  get retryable(): boolean {
    return RETRYABLE.has(this.kind);
  }
}

export interface RemoteFiles {
  files: Record<string, string>;
  /** Opaque version (ETag) to pass back to `pull` for a cheap "unchanged" check. */
  version: string;
}

export interface Remote {
  /** Human-facing location of the store (e.g. the gist page). */
  readonly url: string;
  /** All files, or `null` if nothing changed since `sinceVersion`. */
  pull(sinceVersion?: string): Promise<RemoteFiles | null>;
  putFile(name: string, content: string): Promise<void>;
  removeFile(name: string): Promise<void>;
}

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

/** Calls the global fetch lazily (unbound `fetch` throws "Illegal invocation" in browsers). */
export const defaultFetch: FetchFn = (input, init) => fetch(input, init);
