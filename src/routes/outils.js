// Petites fonctions communes à toutes les routes.
const { preparerPage } = require('../rendu');
const { traducteur } = require('../langue');

// Transmet les erreurs des fonctions asynchrones à Express.
const asynchrone = (action) => (req, res, next) => Promise.resolve(action(req, res, next)).catch(next);

async function afficher(base, req, res, idPage, vue, extra = {}) {
  res.render(vue, await preparerPage(base, idPage, { langue: req.langue, extra }));
}

// Refuse les formulaires envoyés depuis un autre site (attaque CSRF). S'ajoute au
// réglage SameSite du cookie de connexion.
function memeOrigine(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const site = req.get('sec-fetch-site');
  let accepte = true;
  if (site) {
    accepte = site === 'same-origin' || site === 'none';
  } else if (req.get('origin')) {
    try {
      accepte = new URL(req.get('origin')).host === req.get('host');
    } catch {
      accepte = false;
    }
  }
  if (accepte) return next();
  return res.status(403).type('text').send(traducteur(req.langue)('Cette demande vient d’un autre site.'));
}

// Lit un champ de formulaire : toujours du texte, sans espaces autour.
const texteDe = (corps, nom) => (corps && typeof corps[nom] === 'string' ? corps[nom].trim() : '');

const estIdentifiant = (texte) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(texte);

module.exports = { asynchrone, afficher, memeOrigine, texteDe, estIdentifiant };
