// Connexion, création de compte et espace personnel des membres.
// Responsable : BACKEND.
const express = require('express');
const { adresse } = require('../pages');
const { validerProfil } = require('../services/profil');
const comptes = require('../services/comptes');
const journal = require('../services/journal');
const { limiteDepassee } = require('../services/entretien');
const { asynchrone, texteDe } = require('./outils');
const { creerFormulaire, essayerConnexion } = require('./connexion');
const { ajouterOubli } = require('./oubli');
const { ajouterEspace } = require('./espace');
const { TROP_D_ESSAIS, connecter, deconnecter, chargerMembre, exigerMembre } = require('./session');

function creerRoutesCompte(base, reglages) {
  const { limiteConnexions, courriel } = reglages;
  const routeur = express.Router();
  routeur.use(['/connexion', '/inscription', '/mot-de-passe-oublie', '/activer', '/mon-espace', '/deconnexion'], chargerMembre(base, 'membre'));

  const formulaire = creerFormulaire(base);
  // Après la connexion, on arrive sur l'accueil du site, avec un mot de bienvenue.
  const accueillir = (req, res, raison) => res.redirect(303, `${adresse('accueil', req.langue)}?bienvenue=${raison}`);
  const montrerConnexion = (req, res, statut, extra) =>
    formulaire(req, res, statut, 'connexion', 'connexion', { responsables: false, courrielActif: courriel.actif, action: adresse('connexion', req.langue), ...extra });

  // --- Connexion (membres seulement ; responsables : voir acces.js) ---
  routeur.get('/connexion', asynchrone((req, res) => {
    if (req.membre) return res.redirect(303, adresse('espace', req.langue));
    return montrerConnexion(req, res, 200);
  }));

  routeur.post('/connexion', asynchrone(async (req, res) => {
    const essai = await essayerConnexion(base, req, 'membre', limiteConnexions);
    if (!essai.membre) return montrerConnexion(req, res, essai.statut, { erreurs: { general: essai.erreur }, valeurs: { courriel: essai.courriel } });
    await connecter(base, res, essai.membre);
    return accueillir(req, res, 'connexion');
  }));

  routeur.post('/deconnexion', asynchrone(async (req, res) => {
    await deconnecter(base, req, res, 'membre');
    res.redirect(303, adresse('accueil', req.langue));
  }));

  // --- Création de compte ---
  routeur.get('/inscription', asynchrone((req, res) => {
    if (req.membre) return res.redirect(303, adresse('espace', req.langue));
    return formulaire(req, res, 200, 'inscription', 'inscription');
  }));

  routeur.post('/inscription', asynchrone(async (req, res) => {
    const { valeurs, erreurs } = validerProfil({ ...req.body, langue: req.langue }, { courrielObligatoire: true });
    const erreurMdp = comptes.erreurMotDePasse(req.body.mot_de_passe);
    if (erreurMdp) erreurs.mot_de_passe = erreurMdp;
    if (texteDe(req.body, 'accord') !== 'oui') erreurs.accord = 'Votre accord est nécessaire pour créer le compte.';
    if (Object.keys(erreurs).length) return formulaire(req, res, 400, 'inscription', 'inscription', { erreurs, valeurs });
    if (await limiteDepassee(base, `inscription:${req.ip}`, limiteConnexions)) {
      return formulaire(req, res, 429, 'inscription', 'inscription', { erreurs: { general: TROP_D_ESSAIS }, valeurs });
    }
    const membre = await comptes.creerMembre(base, { ...valeurs, motDePasse: req.body.mot_de_passe });
    if (!membre) {
      return formulaire(req, res, 409, 'inscription', 'inscription', {
        valeurs,
        erreurs: { general: 'Impossible de créer un compte avec cette adresse. Si vous êtes déjà inscrit, connectez-vous ou demandez un lien à un responsable.' },
      });
    }
    await connecter(base, res, membre);
    return accueillir(req, res, 'inscription');
  }));

  ajouterOubli(routeur, base, reglages);

  // --- Lien reçu d'un responsable pour choisir un mot de passe ---
  const montrerActivation = async (req, res, statut, erreurs) => {
    const jeton = String(req.query.jeton || texteDe(req.body, 'jeton'));
    const membre = await comptes.membreDActivation(base, jeton);
    return formulaire(req, res, membre ? statut : 404, 'activer', 'activer', { erreurs, jeton, invite: membre });
  };
  routeur.get('/activer', asynchrone((req, res) => montrerActivation(req, res, 200, {})));
  routeur.post('/activer', asynchrone(async (req, res) => {
    const membre = await comptes.membreDActivation(base, texteDe(req.body, 'jeton'));
    const erreur = comptes.erreurMotDePasse(req.body.mot_de_passe);
    if (!membre || erreur) return montrerActivation(req, res, 400, erreur ? { mot_de_passe: erreur } : {});
    await comptes.changerMotDePasse(base, membre.id, req.body.mot_de_passe);
    await connecter(base, res, membre);
    if (membre.role !== 'responsable') return accueillir(req, res, 'connexion');
    // Seul le porteur du lien personnel est conduit vers l'adresse secrète.
    await journal.noter(base, membre, 'Mot de passe choisi avec un lien');
    return res.redirect(303, adresse('admin-code'));
  }));

  // --- Espace personnel ---
  routeur.use('/mon-espace', exigerMembre);
  ajouterEspace(routeur, base, { chemin: '/mon-espace', page: 'espace', lien: (langue) => adresse('espace', langue), limiteConnexions });

  return routeur;
}

module.exports = { creerRoutesCompte };
