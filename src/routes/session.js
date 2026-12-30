// Cookie de connexion et contrôle d'accès.
const config = require('../config');
const { adresse } = require('../pages');
const comptes = require('../services/comptes');
const { limiteDepassee } = require('../services/entretien');
const { asynchrone, texteDe } = require('./outils');

// Deux cookies séparés. Celui des responsables n'est envoyé qu'à l'adresse secrète : le reste
// du site ne voit jamais qu'un responsable est connecté.
const COOKIES = {
  membre: { nom: 'cpi_session', path: '/' },
  responsable: { nom: 'cpi_responsable', path: adresse('admin') },
};
const TROP_D_ESSAIS = 'Trop d’essais. Réessayez dans 15 minutes.';

// Le jeton ne contient que des lettres, chiffres, « - » et « _ » (voir services/comptes.js).
const lireJeton = (req, role) => (new RegExp(`(?:^|;\\s*)${COOKIES[role].nom}=([\\w-]+)`).exec(req.get('cookie') || '') || [])[1];
const REGLAGES = { httpOnly: true, sameSite: 'lax', secure: config.enProduction };

async function connecter(base, res, membre, options) {
  const heures = membre.role === 'responsable' ? config.heuresSession : comptes.JOURS_SESSION * 24;
  const { nom, path } = COOKIES[membre.role];
  res.cookie(nom, await comptes.ouvrirSession(base, membre.id, options), { ...REGLAGES, path, maxAge: heures * 3600 * 1000 });
}

async function deconnecter(base, req, res, role) {
  const jeton = lireJeton(req, role);
  if (jeton) await comptes.fermerSession(base, jeton);
  res.clearCookie(COOKIES[role].nom, { ...REGLAGES, path: COOKIES[role].path });
}

// role : le côté du site concerné. Une connexion de l'autre côté est ignorée.
// Charge req.membre et interdit toute copie de la page (navigateur, application, hébergeur).
// Un responsable qui n'a pas encore donné son code n'est pas connecté : il est seulement
// dans req.enAttente, que seule la page du code utilise.
const chargerMembre = (base, role) => asynchrone(async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const trouve = await comptes.membreDeSession(base, lireJeton(req, role));
  const membre = trouve && trouve.role === role ? trouve : null;
  const attente = Boolean(membre) && role === 'responsable' && !membre.code_valide;
  req.membre = attente ? null : membre;
  req.enAttente = attente ? membre : null;
  next();
});

function exigerMembre(req, res, next) {
  if (req.membre) return next();
  return res.redirect(303, adresse('connexion', req.langue));
}

// Avant une action sensible, on redemande le mot de passe (avec limite d'essais).
// Renvoie le message d'erreur, ou null si le mot de passe est juste.
async function motDePasseRefuse(base, req, limite) {
  if (!texteDe(req.body, 'mot_de_passe_actuel')) return 'Saisissez votre mot de passe pour confirmer.';
  if (await limiteDepassee(base, `verification:${req.membre.id}`, limite)) return TROP_D_ESSAIS;
  const correct = await comptes.correspond(req.body.mot_de_passe_actuel, req.membre.mot_de_passe);
  return correct ? null : 'Mot de passe incorrect.';
}

module.exports = { TROP_D_ESSAIS, lireJeton, connecter, deconnecter, chargerMembre, exigerMembre, motDePasseRefuse };
