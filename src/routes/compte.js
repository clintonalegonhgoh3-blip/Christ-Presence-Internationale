// Connexion, création de compte et espace personnel des membres.
// Responsable : BACKEND.
const express = require('express');
const { adresse } = require('../pages');
const { traducteur, LANGUES } = require('../langue');
const { validerProfil } = require('../services/profil');
const comptes = require('../services/comptes');
const { limiteDepassee } = require('../services/entretien');
const { asynchrone, afficher, texteDe } = require('./outils');
const { connecter, deconnecter, chargerMembre, exigerMembre } = require('./session');

const TROP_D_ESSAIS = 'Trop d’essais. Réessayez dans 15 minutes.';

function creerRoutesCompte(base, { limiteConnexions }) {
  const routeur = express.Router();
  routeur.use(['/connexion', '/inscription', '/activer', '/mon-espace', '/deconnexion'], chargerMembre(base));

  const formulaire = (req, res, statut, page, erreurs, valeurs = {}, extra = {}) => {
    const t = traducteur(req.langue);
    const traduites = Object.fromEntries(Object.entries(erreurs).map(([champ, texte]) => [champ, t(texte)]));
    return afficher(base, req, res.status(statut), page, `compte/${page}`, { formulaire: { erreurs: traduites, valeurs }, ...extra });
  };
  const accueilDe = (req, membre) => (membre.role === 'responsable' ? adresse('admin') : adresse('espace', req.langue));

  // --- Connexion ---
  routeur.get('/connexion', asynchrone((req, res) => {
    if (req.membre) return res.redirect(303, accueilDe(req, req.membre));
    return formulaire(req, res, 200, 'connexion', {});
  }));

  routeur.post('/connexion', asynchrone(async (req, res) => {
    const courriel = comptes.normaliserCourriel(texteDe(req.body, 'courriel'));
    const valeurs = { courriel };
    // Deux compteurs : par visiteur et adresse, puis par visiteur (essais sur plusieurs adresses).
    const trop = (await limiteDepassee(base, `connexion:${req.ip}:${courriel}`, limiteConnexions))
      || (await limiteDepassee(base, `connexion:${req.ip}`, limiteConnexions * 5));
    if (trop) return formulaire(req, res, 429, 'connexion', { general: TROP_D_ESSAIS }, valeurs);
    const membre = await comptes.verifierConnexion(base, courriel, req.body.mot_de_passe);
    if (!membre) return formulaire(req, res, 401, 'connexion', { general: 'Adresse courriel ou mot de passe incorrect.' }, valeurs);
    await connecter(base, res, membre);
    return res.redirect(303, accueilDe(req, membre));
  }));

  routeur.post('/deconnexion', asynchrone(async (req, res) => {
    await deconnecter(base, req, res);
    res.redirect(303, adresse('accueil', req.langue));
  }));

  // --- Création de compte ---
  routeur.get('/inscription', asynchrone((req, res) => {
    if (req.membre) return res.redirect(303, accueilDe(req, req.membre));
    return formulaire(req, res, 200, 'inscription', {});
  }));

  routeur.post('/inscription', asynchrone(async (req, res) => {
    const { valeurs, erreurs } = validerProfil({ ...req.body, langue: req.langue }, { courrielObligatoire: true });
    const erreurMdp = comptes.erreurMotDePasse(req.body.mot_de_passe);
    if (erreurMdp) erreurs.mot_de_passe = erreurMdp;
    if (texteDe(req.body, 'accord') !== 'oui') erreurs.accord = 'Votre accord est nécessaire pour créer le compte.';
    if (Object.keys(erreurs).length) return formulaire(req, res, 400, 'inscription', erreurs, valeurs);
    if (await limiteDepassee(base, `inscription:${req.ip}`, limiteConnexions)) {
      return formulaire(req, res, 429, 'inscription', { general: TROP_D_ESSAIS }, valeurs);
    }
    const membre = await comptes.creerMembre(base, { ...valeurs, motDePasse: req.body.mot_de_passe });
    if (!membre) {
      return formulaire(req, res, 409, 'inscription', {
        general: 'Impossible de créer un compte avec cette adresse. Si vous êtes déjà inscrit, connectez-vous ou demandez un lien à un responsable.',
      }, valeurs);
    }
    await connecter(base, res, membre);
    return res.redirect(303, adresse('espace', req.langue));
  }));

  // --- Lien reçu d'un responsable pour choisir un mot de passe ---
  const montrerActivation = async (req, res, statut, erreurs) => {
    const jeton = String(req.query.jeton || texteDe(req.body, 'jeton'));
    const membre = await comptes.membreDActivation(base, jeton);
    return formulaire(req, res, membre ? statut : 404, 'activer', erreurs, {}, { jeton, invite: membre });
  };
  routeur.get('/activer', asynchrone((req, res) => montrerActivation(req, res, 200, {})));
  routeur.post('/activer', asynchrone(async (req, res) => {
    const membre = await comptes.membreDActivation(base, texteDe(req.body, 'jeton'));
    const erreur = comptes.erreurMotDePasse(req.body.mot_de_passe);
    if (!membre || erreur) return montrerActivation(req, res, 400, erreur ? { mot_de_passe: erreur } : {});
    await comptes.changerMotDePasse(base, membre.id, req.body.mot_de_passe);
    await connecter(base, res, membre);
    return res.redirect(303, accueilDe(req, membre));
  }));

  // --- Espace personnel ---
  routeur.use('/mon-espace', exigerMembre);
  const montrerEspace = (req, res, statut, erreurs, valeurs) =>
    formulaire(req, res, statut, 'espace', erreurs, valeurs || req.membre, { membre: req.membre, fait: req.query.fait });

  routeur.get('/mon-espace', asynchrone((req, res) => montrerEspace(req, res, 200, {})));

  routeur.post('/mon-espace/profil', asynchrone(async (req, res) => {
    const { valeurs, erreurs } = validerProfil({ ...req.body, courriel: req.membre.courriel });
    if (Object.keys(erreurs).length) return montrerEspace(req, res, 400, erreurs, { ...req.membre, ...valeurs });
    await base.requete('update membres set nom = $2, telephone = $3, langue = $4 where id = $1',
      [req.membre.id, valeurs.nom, valeurs.telephone, valeurs.langue]);
    const langue = LANGUES.includes(valeurs.langue) ? valeurs.langue : req.langue;
    return res.redirect(303, `${adresse('espace', langue)}?fait=profil`);
  }));

  // Avant une action sensible, on redemande le mot de passe (avec limite d'essais).
  const motDePasseRefuse = async (req) => {
    if (await limiteDepassee(base, `verification:${req.membre.id}`, limiteConnexions)) return TROP_D_ESSAIS;
    const correct = await comptes.correspond(req.body.mot_de_passe_actuel, req.membre.mot_de_passe);
    return correct ? null : 'Mot de passe incorrect.';
  };

  routeur.post('/mon-espace/mot-de-passe', asynchrone(async (req, res) => {
    const refus = await motDePasseRefuse(req);
    if (refus) return montrerEspace(req, res, 400, { actuel: refus });
    const erreur = comptes.erreurMotDePasse(req.body.mot_de_passe);
    if (erreur) return montrerEspace(req, res, 400, { mot_de_passe: erreur });
    await comptes.changerMotDePasse(base, req.membre.id, req.body.mot_de_passe);
    await connecter(base, res, req.membre);
    return res.redirect(303, `${adresse('espace', req.langue)}?fait=mot-de-passe`);
  }));

  routeur.post('/mon-espace/supprimer', asynchrone(async (req, res) => {
    const refus = await motDePasseRefuse(req);
    if (refus) return montrerEspace(req, res, 400, { suppression: refus });
    if (!(await comptes.supprimerMembre(base, req.membre.id))) {
      return montrerEspace(req, res, 400, { suppression: 'Vous êtes le seul responsable. Nommez-en un autre avant de supprimer votre compte.' });
    }
    await deconnecter(base, req, res);
    return res.redirect(303, adresse('accueil', req.langue));
  }));

  return routeur;
}

module.exports = { creerRoutesCompte };
