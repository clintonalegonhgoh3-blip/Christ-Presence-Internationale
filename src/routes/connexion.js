// Ce que la connexion des membres et celle des responsables ont en commun.
// Les deux pages sont séparées : un responsable est refusé sur la page des membres, et un
// membre sur celle des responsables, toujours avec le même message.
const { traducteur } = require('../langue');
const comptes = require('../services/comptes');
const journal = require('../services/journal');
const { limiteDepassee, compter, total } = require('../services/entretien');
const { afficher, texteDe } = require('./outils');
const { TROP_D_ESSAIS } = require('./session');

// Affiche une vue de views/compte/ avec les erreurs traduites.
const creerFormulaire = (base) => (req, res, statut, page, vue, { erreurs = {}, valeurs = {}, ...extra } = {}) => {
  const t = traducteur(req.langue);
  const traduites = Object.fromEntries(Object.entries(erreurs).map(([champ, texte]) => [champ, t(texte)]));
  return afficher(base, req, res.status(statut), page, `compte/${vue}`, { formulaire: { erreurs: traduites, valeurs }, ...extra });
};

// Renvoie { membre } ou { statut, erreur, courriel }.
async function essayerConnexion(base, req, role, limite) {
  const courriel = comptes.normaliserCourriel(texteDe(req.body, 'courriel'));
  const echecs = `echecs:${role}:${courriel}`;
  // Deux compteurs : par visiteur et adresse, puis par visiteur (essais sur plusieurs adresses).
  const trop = (await limiteDepassee(base, `connexion:${req.ip}:${courriel}`, limite))
    || (await limiteDepassee(base, `connexion:${req.ip}`, limite * 5))
    // Troisième compteur : les échecs sur cette adresse, d'où qu'ils viennent. Il vaut aussi pour
    // une adresse inconnue, pour ne pas révéler qui a un compte. Chaque page a le sien : des
    // échecs sur la page des membres ne bloquent pas un responsable.
    || (await total(base, echecs)) >= limite * 2;
  if (trop) return { statut: 429, erreur: TROP_D_ESSAIS, courriel };
  const membre = await comptes.verifierConnexion(base, courriel, req.body.mot_de_passe);
  if (membre && membre.role === role) return { membre };
  await compter(base, echecs);
  const vise = await comptes.trouverParCourriel(base, courriel);
  if (vise && vise.role === 'responsable') {
    await journal.noter(base, vise, role === 'responsable' ? 'Mot de passe refusé à la connexion' : 'Essai de connexion refusé sur la page des membres');
  }
  return { statut: 401, erreur: 'Adresse courriel ou mot de passe incorrect.', courriel };
}

module.exports = { creerFormulaire, essayerConnexion };
