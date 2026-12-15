import type { BrowserFamily } from './browser';

// Check both store listings before adding a pair. AMO /api/v5/addons/addon/<slug>/
// supplies the installed Firefox GUID. Only the slug belongs in the store link.
export const storePairs = [
  { chrome: 'aeblfdkhhhdcdjpifhhbdiojplfjncoa', firefox: '{d634138d-c276-4fc8-924b-40a0ea21d284}', slug: '1password-x-password-manager' },
  { chrome: 'ajopnjidmegmdimjlfnijceegpefgped', firefox: 'firefox@betterttv.net', slug: 'betterttv' },
  { chrome: 'nngceckbapebfimnlniiiahkandclblb', firefox: '{446900e4-71c2-419f-a6a7-df9c091e268b}', slug: 'bitwarden-password-manager' },
  { chrome: 'eimadpbcbfnmbkopoojfekhnkhdbieeh', firefox: 'addon@darkreader.org', slug: 'darkreader' },
  { chrome: 'ldpochfccmkkmhdbclfhpagapcfdljkj', firefox: 'jid1-BoFifL9Vbdl2zQ@jetpack', slug: 'decentraleyes' },
  { chrome: 'ponfpcnoihfmfllpaingbgckeeldkhle', firefox: 'enhancerforyoutube@maximerf.addons.mozilla.org', slug: 'enhancer-for-youtube' },
  { chrome: 'kbfnbcaeplbcioakkpcpgfkobkghlhen', firefox: '87677a2c52b84ad3a151a4a72f5bd3c4@jetpack', slug: 'grammarly-1' },
  { chrome: 'oboonakemofpalcgghocfoadofidjkkk', firefox: 'keepassxc-browser@keepassxc.org', slug: 'keepassxc-browser' },
  { chrome: 'oldceeleldhonbafppcapldpdifcinji', firefox: 'languagetool-webextension@languagetool.org', slug: 'languagetool' },
  { chrome: 'pkehgijcmpdhfbdbbnkijodmdjhbjlgp', firefox: 'jid1-MnnxcxisBPnSXQ@jetpack', slug: 'privacy-badger17' },
  { chrome: 'fmkadmapgofadopljbjfkapdkoienihi', firefox: '@react-devtools', slug: 'react-devtools' },
  { chrome: 'gebbhagfogifgggkldgodflihgfeippi', firefox: '{762f9885-5a13-4abd-9c77-433dcd38b8fd}', slug: 'return-youtube-dislikes' },
  { chrome: 'ddkjiahejlhfcafbddmgiahcphecmpfh', firefox: 'uBOLiteRedux@raymondhill.net', slug: 'ublock-origin-lite' },
  { chrome: 'dbepggeogbaibhgnhhndojpepiihcmeb', firefox: '{d7742d87-e61d-4b78-b8a1-b469842139fa}', slug: 'vimium-ff' },
] as const;

export function storePair(browser: BrowserFamily, id: string) {
  if (browser === 'other') return undefined;
  return storePairs.find((pair) => pair[browser] === id);
}
