// Connexion, création de compte et espace personnel des membres.
// Responsable : BACKEND.
const express = require('express');
const { adresse } = require('../pages');
const { traducteur, LANGUES } = require('../langue');
const { validerProfil } = require('../services/profil');
const comptes = require('../services/comptes');
const codes = require('../services/code');
const journal = require('../services/journal');
const { limiteDepassee, compter, total } = require('../services/entretien');
const { asynchrone, afficher, texteDe } = require('./outils');
const { TROP_D_ESSAIS, lireJeton, connecter, deconnecter, chargerMembre, exigerMembre, motDePasseRefuse } = require('./session');

function creerRoutesCompte(base, { limiteConnexions }) {
  const routeur = express.Router();
  routeur.use(['/connexion', '/inscription', '/activer', '/mon-espace', '/deconnexion'], chargerMembre(base));

  const formulaire = (req, res, statut, page, erreurs, valeurs = {}, extra = {}) => {
    const t = traducteur(req.langue);
    const traduites = Object.fromEntries(Object.entries(erreurs).map(([champ, texte]) => [champ, t(texte)]));
    return afficher(base, req, res.status(statut), page, `compte/${page}`, { formulaire: { erreurs: traduites, valeurs }, ...extra });
  };
  // Après le mot de passe, un responsable passe toujours par la page du code.
  const suiteDe = (req, membre) => adresse(membre.role === 'responsable' ? 'code' : 'espace', req.langue);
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
      || (await limiteDepassee(base, `connexion:${req.ip}`, limiteConnexions * 5))
      // Troisième compteur : les échecs sur cette adresse, d'où qu'ils viennent. Il vaut aussi
      // pour une adresse inconnue, pour ne pas révéler qui a un compte.
      || (await total(base, `echecs:${courriel}`)) >= limiteConnexions * 2;
    if (trop) return formulaire(req, res, 429, 'connexion', { general: TROP_D_ESSAIS }, valeurs);
    const membre = await comptes.verifierConnexion(base, courriel, req.body.mot_de_passe);
    if (!membre) {
      await compter(base, `echecs:${courriel}`);
      const vise = await comptes.trouverParCourriel(base, courriel);
      if (vise && vise.role === 'responsable') await journal.noter(base, vise, 'Mot de passe refusé à la connexion');
      return formulaire(req, res, 401, 'connexion', { general: 'Adresse courriel ou mot de passe incorrect.' }, valeurs);
    }
    await connecter(base, res, membre);
    return res.redirect(303, suiteDe(req, membre));
  }));

  // --- Code à 6 chiffres des responsables ---
  const montrerCode = async (req, res, statut, erreurs = {}) => {
    const membre = req.enAttente;
    const extra = { membre, installation: null, secours: null };
    if (!membre.code_secret) {
      const cle = await comptes.proposerCle(base, lireJeton(req));
      const url = codes.adresseCle(cle, membre.courriel);
      extra.installation = { cle: cle.match(/.{4}/g).join(' '), url, qr: codes.qrPour(url) };
    }
    return formulaire(req, res, statut, 'code', erreurs, {}, extra);
  };
  routeur.use('/connexion/code', (req, res, next) => {
    if (req.enAttente) return next();
    return res.redirect(303, req.membre ? accueilDe(req, req.membre) : adresse('connexion', req.langue));
  });
  routeur.get('/connexion/code', asynchrone((req, res) => montrerCode(req, res, 200)));
  routeur.post('/connexion/code', asynchrone(async (req, res) => {
    const membre = req.enAttente;
    const trop = (await limiteDepassee(base, `code:${membre.id}`, limiteConnexions))
      || (await limiteDepassee(base, `code-jour:${membre.id}`, limiteConnexions * 3, 24 * 60));
    if (trop) return montrerCode(req, res, 429, { code: 'Trop d’essais. Réessayez plus tard.' });
    const saisie = texteDe(req.body, 'code');
    const premier = !membre.code_secret;
    const secours = premier ? await comptes.installerCode(base, membre, codes.nettoyer(saisie)) : null;
    const accepte = premier ? secours && 'installation' : await comptes.verifierSecondFacteur(base, membre, saisie);
    if (!accepte) {
      await journal.noter(base, membre, 'Code à 6 chiffres refusé');
      return montrerCode(req, res, 401, { code: 'Ce code n’est pas le bon. Attendez le code suivant et réessayez.' });
    }
    // Nouveau jeton : celui d'avant le code ne donne accès à rien.
    await comptes.fermerSession(base, lireJeton(req));
    await connecter(base, res, membre, { codeValide: true });
    const ACTIONS = { installation: 'Code à 6 chiffres installé', code: 'Connexion', secours: 'Connexion avec un code de secours' };
    await journal.noter(base, membre, ACTIONS[accepte]);
    if (secours) return formulaire(req, res, 200, 'code', {}, {}, { membre, installation: null, secours, suite: accueilDe(req, membre) });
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
    if (membre.role === 'responsable') await journal.noter(base, membre, 'Mot de passe choisi avec un lien');
    await connecter(base, res, membre);
    return res.redirect(303, suiteDe(req, membre));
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

  routeur.post('/mon-espace/mot-de-passe', asynchrone(async (req, res) => {
    const refus = await motDePasseRefuse(base, req, limiteConnexions);
    if (refus) return montrerEspace(req, res, 400, { actuel: refus });
    const erreur = comptes.erreurMotDePasse(req.body.mot_de_passe);
    if (erreur) return montrerEspace(req, res, 400, { mot_de_passe: erreur });
    await comptes.changerMotDePasse(base, req.membre.id, req.body.mot_de_passe);
    if (req.membre.role === 'responsable') await journal.noter(base, req.membre, 'Mot de passe changé');
    await connecter(base, res, req.membre, { codeValide: req.membre.code_valide });
    return res.redirect(303, `${adresse('espace', req.langue)}?fait=mot-de-passe`);
  }));

  // Nouveau téléphone, ou nouveaux codes de secours : on recommence l'installation.
  routeur.post('/mon-espace/code', asynchrone(async (req, res, next) => {
    if (req.membre.role !== 'responsable') return next('router');
    const refus = await motDePasseRefuse(base, req, limiteConnexions);
    if (refus) return montrerEspace(req, res, 400, { code: refus });
    await comptes.oublierCode(base, req.membre.id);
    await journal.noter(base, req.membre, 'Changement de téléphone demandé');
    await connecter(base, res, req.membre);
    return res.redirect(303, adresse('code', req.langue));
  }));

  routeur.post('/mon-espace/supprimer', asynchrone(async (req, res) => {
    const refus = await motDePasseRefuse(base, req, limiteConnexions);
    if (refus) return montrerEspace(req, res, 400, { suppression: refus });
    if (!(await comptes.supprimerMembre(base, req.membre.id))) {
      return montrerEspace(req, res, 400, { suppression: 'Vous êtes le seul responsable. Nommez-en un autre avant de supprimer votre compte.' });
    }
    if (req.membre.role === 'responsable') await journal.noter(base, req.membre, 'Compte responsable supprimé par son titulaire');
    await deconnecter(base, req, res);
    return res.redirect(303, adresse('accueil', req.langue));
  }));

  return routeur;
}

module.exports = { creerRoutesCompte };
