# Tandem Sync — Privacy Policy

*Last updated: 2026-12-15 · [Version française plus bas](#politique-de-confidentialité)*

Tandem Sync shows the open tabs, bookmarks and installed extensions of your other browsers. It has **no server**: the developer never receives, stores or sees any of your data. There is no analytics, no tracking and no advertising.

## What the extension reads

| Data | Why | When |
|------|-----|------|
| URLs and titles of your open tabs, and which ones are pinned | To show them on your other devices | Always (core feature). Private/incognito windows, browser pages (`chrome://`, `about:`, local files) and sites you exclude in settings are never read into the snapshot. |
| Names, versions, ids and enabled state of your installed extensions | To show which extensions are missing on a device | Only if you turn on "Include my installed extensions" (optional `management` permission). Tandem Sync never installs, removes or changes extensions. |
| Titles, URLs and folders of your bookmarks | To let you browse and open them from your other devices | Only if you turn on "Include my bookmarks" (optional `bookmarks` permission). Only web links (`http`, `https`) are read; sites you exclude are left out. Tandem Sync never changes or deletes your bookmarks: it creates one only when you click "+ add here" on a bookmark from another device. |
| Your GitHub token | To read and write your own private sync gist | Only once you set up sync. |

## Where the data goes

- **On your device** (`storage.local` of the browser profile): your settings, the GitHub token, the encryption key derived from your passphrase, this device's snapshot (tabs, and bookmarks and extensions if enabled) and a cached copy of your other devices' snapshots. Your passphrase itself is never stored.
- **Your own GitHub account**: each device writes one file to a *private* gist that the extension creates in **your** account. Before leaving your device, the content is compressed and **encrypted with AES-256-GCM**, using a key derived from your passphrase (PBKDF2-SHA256, 600,000 iterations). GitHub, and anyone else without your passphrase, only sees encrypted data, random device ids, file sizes and timestamps.
- **Sync requests go only to `api.github.com`**, using your token. GitHub's own [privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) applies to your GitHub account (for example, GitHub sees the IP address of the requests).
- When you click "get" or "search" for a missing extension, the Chrome Web Store or addons.mozilla.org opens in a normal tab. Nothing is sent there by the extension beyond opening that page.

The optional GitHub Sponsors and Ko-fi links open in your browser when you click them. Tandem Sync sends no sync data to either support page.

No data is sold, shared with third parties, or used for anything other than the feature described above.

## Your control

- **Disconnect this device** (settings) deletes this device's file from the gist and removes the token and key from the device.
- **Remove** (popup) deletes another device's file from the gist.
- Deleting the gist on github.com removes all synced data. Uninstalling the extension removes all local data.
- **Export JSON** (settings) gives you a copy of your settings and this device's tabs. It never contains the token or the key.

## Contact

Questions or issues: open an issue on the project's GitHub repository.

---

# Politique de confidentialité

*Dernière mise à jour : 15/12/2026*

Tandem Sync affiche les onglets ouverts, les favoris et les extensions installées sur vos autres navigateurs. Il n'y a **aucun serveur** : le développeur ne reçoit, ne stocke et ne voit aucune de vos données. Pas de statistiques, pas de pistage, pas de publicité.

## Ce que l'extension lit

| Donnée | Pourquoi | Quand |
|--------|----------|-------|
| Adresses et titres de vos onglets ouverts, et lesquels sont épinglés | Pour les afficher sur vos autres appareils | Toujours (fonction principale). Les fenêtres privées, les pages du navigateur (`chrome://`, `about:`, fichiers locaux) et les sites exclus dans les paramètres ne sont jamais lus dans l'instantané. |
| Noms, versions, identifiants et état de vos extensions installées | Pour indiquer les extensions manquantes sur un appareil | Seulement si vous activez « Inclure mes extensions installées » (autorisation facultative `management`). Tandem Sync n'installe, ne supprime et ne modifie jamais d'extension. |
| Titres, adresses et dossiers de vos favoris | Pour les parcourir et les ouvrir depuis vos autres appareils | Seulement si vous activez « Inclure mes favoris » (autorisation facultative `bookmarks`). Seuls les liens web (`http`, `https`) sont lus ; les sites exclus sont ignorés. Tandem Sync ne modifie ni ne supprime jamais vos favoris : il n'en crée un que lorsque vous cliquez sur « + ajouter ici » sur un favori d'un autre appareil. |
| Votre jeton GitHub | Pour lire et écrire votre propre gist privé de synchro | Seulement après avoir configuré la synchro. |

## Où vont les données

- **Sur votre appareil** (`storage.local` du profil) : vos paramètres, le jeton GitHub, la clé de chiffrement dérivée de votre phrase secrète, l'instantané de cet appareil (onglets, plus favoris et extensions si activés) et une copie en cache de ceux de vos autres appareils. La phrase secrète elle-même n'est jamais enregistrée.
- **Votre propre compte GitHub** : chaque appareil écrit un fichier dans un gist *privé* créé par l'extension sur **votre** compte. Avant de quitter l'appareil, le contenu est compressé puis **chiffré en AES-256-GCM** avec une clé dérivée de votre phrase secrète (PBKDF2-SHA256, 600 000 itérations). GitHub, comme toute personne sans votre phrase secrète, ne voit que des données chiffrées, des identifiants d'appareil aléatoires, des tailles de fichiers et des dates.
- **Les requêtes de synchronisation ne vont qu'à `api.github.com`**, avec votre jeton. La [déclaration de confidentialité de GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) s'applique à votre compte GitHub (GitHub voit par exemple l'adresse IP des requêtes).
- Quand vous cliquez sur « installer » ou « chercher » pour une extension manquante, le Chrome Web Store ou addons.mozilla.org s'ouvre dans un onglet normal. L'extension n'y envoie rien d'autre que l'ouverture de cette page.

Les liens facultatifs vers GitHub Sponsors et Ko-fi s’ouvrent dans votre navigateur lorsque vous cliquez dessus. Tandem Sync ne transmet aucune donnée de synchronisation à ces pages de soutien.

Aucune donnée n'est vendue, partagée avec des tiers ni utilisée à d'autres fins que la fonction décrite ci-dessus.

## Vos contrôles

- **Déconnecter cet appareil** (paramètres) supprime le fichier de cet appareil du gist et efface le jeton et la clé de l'appareil.
- **Supprimer** (popup) efface le fichier d'un autre appareil du gist.
- Supprimer le gist sur github.com efface toutes les données synchronisées. Désinstaller l'extension efface toutes les données locales.
- **Exporter en JSON** (paramètres) vous donne une copie de vos paramètres et des onglets de cet appareil, sans jamais le jeton ni la clé.

## Contact

Questions ou problèmes : ouvrez une issue sur le dépôt GitHub du projet.
