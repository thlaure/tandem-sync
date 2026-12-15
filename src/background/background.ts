import { api, detectBrowser } from '../lib/browser';

// Runs as a service worker on Chrome and as an event page on Firefox.
// Listeners must be registered synchronously at top level so the browser can wake us up.

api.runtime.onInstalled.addListener((details) => {
  console.info(`[tandem] installed (${details.reason}) on ${detectBrowser()}`);
});

api.runtime.onStartup.addListener(() => {
  console.info('[tandem] browser startup');
});
