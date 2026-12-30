// Mode hors connexion de l'application installée.
//  - Pages publiques : toujours la version en ligne ; sans connexion, la dernière version vue.
//  - Styles, scripts, polices, images : affichés tout de suite, puis mis à jour pour la visite suivante.
//  - Pages liées à un compte et formulaires : jamais gardés sur le téléphone (le serveur
//    les marque « no-store »).
const CACHE = 'cpi-v1';
const HORS_LIGNE = { fr: '/hors-ligne', en: '/en/hors-ligne' };
const DE_BASE = [
  ...Object.values(HORS_LIGNE), '/', '/en',
  '/css/polices.css', '/css/base.css', '/css/mise-en-page.css', '/css/composants.css', '/css/pages.css',
  '/js/menu.js', '/js/application.js', '/img/favicon.svg',
  '/fonts/literata-latin-wght-normal.woff2', '/fonts/atkinson-hyperlegible-latin-400-normal.woff2', '/fonts/atkinson-hyperlegible-latin-700-normal.woff2',
];

self.addEventListener('install', (evenement) => {
  evenement.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(DE_BASE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (evenement) => {
  evenement.waitUntil(
    caches.keys()
      .then((noms) => Promise.all(noms.filter((nom) => nom !== CACHE).map((nom) => caches.delete(nom))))
      .then(() => self.clients.claim())
  );
});

async function garder(requete, reponse) {
  const interdit = (reponse.headers.get('cache-control') || '').includes('no-store');
  if (reponse.ok && !reponse.redirected && !interdit) await (await caches.open(CACHE)).put(requete, reponse);
}

async function page(evenement, url) {
  try {
    const reponse = await fetch(evenement.request);
    // Une adresse avec « ? » (confirmation, lien de connexion) n'est pas gardée.
    if (!url.search) evenement.waitUntil(garder(evenement.request, reponse.clone()));
    return reponse;
  } catch {
    const anglais = url.pathname === '/en' || url.pathname.startsWith('/en/');
    return (await caches.match(evenement.request, { ignoreSearch: true })) || (await caches.match(HORS_LIGNE[anglais ? 'en' : 'fr'])) || Response.error();
  }
}

async function fichier(evenement) {
  const connu = await caches.match(evenement.request);
  const actuel = fetch(evenement.request).then((reponse) => {
    evenement.waitUntil(garder(evenement.request, reponse.clone()));
    return reponse;
  });
  if (!connu) return actuel;
  evenement.waitUntil(actuel.catch(() => {}));
  return connu;
}

self.addEventListener('fetch', (evenement) => {
  const url = new URL(evenement.request.url);
  if (evenement.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (evenement.request.mode === 'navigate') evenement.respondWith(page(evenement, url));
  else if (/^\/(css|js|img|fonts)\//.test(url.pathname)) evenement.respondWith(fichier(evenement));
});
