# Troubleshooting Tandem Sync

Start on the browser that owns the missing data. Open Tandem Sync, select **Sync now**,
then do the same on the receiving browser. Check the last upload and download in Settings.

## I see local tabs but no other devices

- **Sync is off** means this installation has no active connection. Open **Set up sync**
  and connect with a token for the same GitHub account and the original passphrase.
  A new profile or a different unpacked folder can have separate extension storage.
- Give each browser a distinct device name. If the Gist contains only `tandem.json`,
  setup created the encryption metadata, but there are no device snapshots.
  Expect one `device-<id>.json` per synced profile. The contents should look encrypted.
- A successful upload with missing tabs can mean the tabs are private, use a browser-specific
  URL, or match a site exclusion. Try a regular HTTPS tab on a site you allow.

## GitHub rejected the token

Check that the token belongs to the right account and has Gist read and write access.
For an expired or revoked token, follow the [replacement steps](../README.md#-set-up-sync).
Disconnecting attempts to remove this device's remote snapshot. If the token already
expired, the old snapshot may remain. Keep the original passphrase for reconnection.

## A network or rate-limit error appears

Check access to `api.github.com` and the extension's site permission. For a rate limit,
wait before retrying. Temporary failures trigger retries with increasing delays.
A cached device can still appear while offline. Check its timestamp.

## The passphrase fails

Check the GitHub account, keyboard layout and original passphrase. Keep connected browsers
connected while investigating. There is no passphrase recovery. Deleting the Gist removes
the shared snapshots for every device. A settings export includes local tab URLs and titles
in plain text. Import restores settings and extension choices only.

## Firefox says the add-on is unverified

For a development build, open `about:debugging#/runtime/this-firefox`, choose
**Load Temporary Add-on**, and select the Firefox ZIP or its extracted `manifest.json`.
Repeat after restarting Firefox. Use a signed build for permanent installation.

## Chrome still shows an old version

Check the version at the bottom of the popup. For an unpacked build, update the files
in the same directory and reload its card at `chrome://extensions`. Avoid running two
copies in the same profile. Removing a copy erases its local settings.

## Bookmarks or extensions are missing

Enable the corresponding option on the sending browser and grant the requested permissions.
Enable the extension inventory on the receiving browser to compare installed extensions.
Bookmark sync shares up to 5,000 HTTP(S) links per profile. An oversized snapshot may
contain only the count. Copying is manual and skips URLs already saved locally.
Unknown extension pairs open a store search. Check the publisher before installing.

## Still stuck?

[Report a bug](https://github.com/thlaure/tandem-sync/issues/new?template=bug_report.yml)
with the browser, extension version, steps and redacted error message. Remove tokens,
passphrases, keys, Gist links, private URLs and titles from screenshots and logs.
For vulnerabilities, use the [security policy](../SECURITY.md).
