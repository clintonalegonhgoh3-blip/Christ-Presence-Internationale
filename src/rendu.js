// Prépare les données envoyées aux vues EJS.
// Utilisé à la fois par le serveur Express et par l'export statique
// (scripts/build-static.js), pour que les deux produisent exactement les mêmes pages.
const { PAGES, trouverPage, adresse } = require('./pages');
const contenu = require('./services/contenu');
const agenda = require('./services/agenda');
const { traducteur, localiser, REGIONS } = require('./langue');

// Échappe le HTML (protection contre l'injection de code dans les pages).
function echapper(valeur) {
  return String(valeur ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Affiche une valeur de contenu. Si elle est encore temporaire, elle est
// surlignée pour que l'équipe la repère tout de suite sur le site.
function champ(valeur) {
  const texte = echapper(valeur);
  if (contenu.estACompleter(valeur)) {
    return `<span class="a-completer" title="Information à compléter">${texte}</span>`;
  }
  return texte;
}

// Un numéro sans indicatif composé uniquement de zéros est un numéro provisoire.
function numeroProvisoire(numero) {
  return /^0*$/.test(String(numero ?? '').replace(/^\s*(\+|00)\s*228/, '').replace(/\D/g, ''));
}

function creerOutils({ statique, langue }) {
  const lienDans = (id, l) => {
    if (statique) return `${l === 'en' ? 'en-' : ''}${trouverPage(id).fichier}`;
    return adresse(id, l);
  };
  return {
    champ,
    numeroProvisoire,
    langue,
    t: traducteur(langue),
    estRempli: contenu.estRempli,
    estACompleter: contenu.estACompleter,
    // Lien vers une page du site, dans la langue du visiteur.
    lien: (id) => lienDans(id, langue),
    lienDans,
    // Chemin d'un fichier du dossier public/ (CSS, JS, images).
    ressource: (chemin) => (statique ? chemin : `/${chemin}`),
    // Lien téléphone utilisable : retire les espaces et points.
    lienTelephone: (numero) => `tel:${String(numero).replace(/[^\d+]/g, '')}`,
    // Initiales affichées quand un membre de l'équipe n'a pas de photo.
    initiales(nom) {
      if (!contenu.estRempli(nom)) return '?';
      return nom.split(/\s+/).filter(Boolean).slice(0, 2).map((mot) => mot[0].toUpperCase()).join('');
    },
    // « 2026-11-08 » → « dimanche 8 novembre 2026 » (null si la date est vide ou invalide).
    dateLisible(texte) {
      const date = contenu.formaterDate(contenu.lireDate(texte), langue);
      return date ? date.complet : null;
    },
    // Moment enregistré en base → « 30/12/2026 12:35 »
    momentLisible: (date) => new Intl.DateTimeFormat(REGIONS[langue], { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Lome' }).format(date),
  };
}

// sources : { contenus, evenements, predications } — textes bilingues et lignes d'agenda.
function donneesPage(idPage, sources, { langue = 'fr', statique = false, maintenant = new Date(), extra = {} } = {}) {
  const page = trouverPage(idPage);
  const outils = creerOutils({ statique, langue });
  const site = localiser(sources.contenus.site, langue);

  return {
    ...outils,
    statique,
    site,
    contenu: page.contenu ? localiser(sources.contenus[page.contenu], langue) : {},
    evenements: agenda.presenterEvenements(sources.evenements || [], langue, maintenant),
    predications: agenda.presenterPredications(sources.predications || [], langue),
    page,
    pageActive: page.id,
    menu: PAGES.filter((p) => p.titreMenu),
    titrePage: page.titre ? `${outils.t(page.titre)} · ${site.nom}` : site.nom,
    descriptionPage: contenu.estRempli(site.descriptionCourte) ? site.descriptionCourte : site.nom,
    annee: maintenant.getFullYear(),
    formulaire: { envoye: false, erreurs: {}, valeurs: {} },
    ...extra,
  };
}

// Même chose à partir de la base : ne lit que ce dont la page a besoin.
async function preparerPage(base, idPage, options = {}) {
  const page = trouverPage(idPage);
  const [contenus, evenements, predications] = await Promise.all([
    contenu.lireContenus(base, ['site', ...(page.contenu ? [page.contenu] : [])]),
    ['accueil', 'horaires-activites'].includes(idPage) ? agenda.lister(base, 'evenements') : [],
    idPage === 'enseignements' ? agenda.lister(base, 'predications') : [],
  ]);
  return donneesPage(idPage, { contenus, evenements, predications }, options);
}

module.exports = { donneesPage, preparerPage, echapper, champ, numeroProvisoire };
