const { adresseAdmin } = require('./config');

// Liste unique des pages du site.
// Utilisée par les routes Express, le menu, le pied de page et l'export statique.
// Pour ajouter une page : ajoutez une entrée ici, une vue dans views/, un fichier
// de contenu dans content/ et la traduction du titre dans locales/en.json.
// « cheminEn » est l'adresse anglaise, précédée de /en (exemple : /en/about).
const PAGES = [
  { id: 'accueil', chemin: '/', cheminEn: '/', fichier: 'index.html', vue: 'accueil', contenu: 'accueil', titreMenu: 'Accueil', titre: null },
  { id: 'a-propos', chemin: '/a-propos', cheminEn: '/about', fichier: 'a-propos.html', vue: 'a-propos', contenu: 'a-propos', titreMenu: 'À propos', titre: 'À propos' },
  { id: 'horaires-activites', chemin: '/horaires-activites', cheminEn: '/services-events', fichier: 'horaires-activites.html', vue: 'horaires-activites', contenu: 'activites', titreMenu: 'Activités', titre: 'Horaires et activités' },
  { id: 'enseignements', chemin: '/enseignements', cheminEn: '/sermons', fichier: 'enseignements.html', vue: 'enseignements', contenu: 'enseignements', titreMenu: 'Enseignements', titre: 'Enseignements' },
  { id: 'priere', chemin: '/priere', cheminEn: '/prayer', fichier: 'priere.html', vue: 'priere', contenu: 'priere', titreMenu: 'Prière', titre: 'Demande de prière' },
  { id: 'dons', chemin: '/dons', cheminEn: '/give', fichier: 'dons.html', vue: 'dons', contenu: 'dons', titreMenu: 'Dons', titre: 'Faire un don' },
  { id: 'contact', chemin: '/contact', cheminEn: '/contact', fichier: 'contact.html', vue: 'contact', contenu: 'contact', titreMenu: 'Contact', titre: 'Contact et accès' },
  // Sans titreMenu : la page n'est liée que dans le pied de page.
  { id: 'installer', chemin: '/installer', cheminEn: '/install', fichier: 'installer.html', vue: 'installer', contenu: null, titreMenu: null, titre: "Installer l'application" },
  { id: 'mentions-legales', chemin: '/mentions-legales', cheminEn: '/legal', fichier: 'mentions-legales.html', vue: 'mentions-legales', contenu: 'mentions-legales', titreMenu: null, titre: 'Mentions légales et confidentialité' },
];

// Pages liées à un compte : jamais dans le menu public ni dans l'export statique.
const PAGES_PRIVEES = [
  { id: 'connexion', chemin: '/connexion', cheminEn: '/sign-in', titre: 'Connexion' },
  { id: 'inscription', chemin: '/inscription', cheminEn: '/sign-up', titre: 'Créer un compte' },
  { id: 'oubli', chemin: '/mot-de-passe-oublie', cheminEn: '/forgot-password', titre: 'Mot de passe oublié' },
  { id: 'activer', chemin: '/activer', cheminEn: '/activate', titre: 'Choisir un mot de passe' },
  { id: 'espace', chemin: '/mon-espace', cheminEn: '/my-account', titre: 'Mon espace' },
  { id: 'admin', chemin: adresseAdmin, cheminEn: adresseAdmin, titre: 'Espace des responsables' },
  // En français seulement, à l'adresse secrète.
  ...['connexion', 'code', 'compte'].map((nom) => ({ id: `admin-${nom}`, chemin: `${adresseAdmin}/${nom}`, cheminEn: `${adresseAdmin}/${nom}`, titre: 'Espace des responsables' })),
];

const TOUTES = [...PAGES, ...PAGES_PRIVEES];

function trouverPage(id) {
  const page = TOUTES.find((p) => p.id === id);
  if (!page) throw new Error(`Page inconnue : ${id}`);
  return page;
}

function adresse(id, langue = 'fr') {
  const page = trouverPage(id);
  if (langue === 'fr') return page.chemin;
  return page.cheminEn === '/' ? '/en' : `/en${page.cheminEn}`;
}

// « /about » (sans /en) → « /a-propos ». Une adresse inconnue est rendue telle quelle.
function cheminDepuisAnglais(chemin) {
  const page = TOUTES.find((p) => p.cheminEn === chemin);
  return page ? page.chemin : chemin;
}

module.exports = { PAGES, PAGES_PRIVEES, trouverPage, adresse, cheminDepuisAnglais };
