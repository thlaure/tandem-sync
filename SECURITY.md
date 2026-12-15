# Security policy

Tandem Sync handles a GitHub token and end-to-end encrypts your tabs, so security reports are taken seriously.

## Reporting a vulnerability

Please **do not open a public issue**. Use GitHub's private reporting instead: **Security → Report a vulnerability** on this repository.

Include what you found, how to reproduce it, and the impact you expect. You will get an answer within a week.

## Scope

In scope: the extension code in `src/` — encryption (`src/lib/crypto.ts`), key derivation and gist format (`src/lib/sync.ts`), token handling, the GitHub client (`src/lib/remote/`), message handling between pages and the background (`src/background/background.ts`), and anything that could leak tab data, the token or the key.

Known, documented trade-offs (not vulnerabilities by themselves):

- The derived key and the token are stored unencrypted in the browser's `storage.local` (a non-extractable `CryptoKey` cannot be persisted). Anyone with access to the browser profile can read them.
- GitHub sees metadata: gist and file names (random device ids), sizes, timestamps, request IPs.

## Supported versions

Only the latest release receives fixes.
