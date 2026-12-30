// Cookie de connexion et contrôle d'accès.
const config = require('../config');
const { adresse } = require('../pages');
const comptes = require('../services/comptes');
const { asynchrone } = require('./outils');

const NOM = 'cpi_session';

// Le jeton ne contient que des lettres, chiffres, « - » et « _ » (voir services/comptes.js).
const lireJeton = (req) => (new RegExp(`(?:^|;\\s*)${NOM}=([\\w-]+)`).exec(req.get('cookie') || '') || [])[1];
const REGLAGES = { path: '/', httpOnly: true, sameSite: 'lax', secure: config.enProduction };

async function connecter(base, res, membre) {
  res.cookie(NOM, await comptes.ouvrirSession(base, membre.id), { ...REGLAGES, maxAge: comptes.JOURS_SESSION * 24 * 3600 * 1000 });
}

async function deconnecter(base, req, res) {
  const jeton = lireJeton(req);
  if (jeton) await comptes.fermerSession(base, jeton);
  res.clearCookie(NOM, REGLAGES);
}

// Charge req.membre et interdit toute copie de la page (navigateur, application, hébergeur).
const chargerMembre = (base) => asynchrone(async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  req.membre = await comptes.membreDeSession(base, lireJeton(req));
  next();
});

function exigerMembre(req, res, next) {
  if (req.membre) return next();
  return res.redirect(303, adresse('connexion', req.langue));
}

module.exports = { connecter, deconnecter, chargerMembre, exigerMembre };
