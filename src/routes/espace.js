// Profil, mot de passe et suppression du compte : /mon-espace pour un membre, « Mon compte »
// dans l'espace des responsables. L'appelant vérifie d'abord que la personne est connectée.
const { LANGUES } = require('../langue');
const { adresse } = require('../pages');
const { validerProfil } = require('../services/profil');
const comptes = require('../services/comptes');
const journal = require('../services/journal');
const { asynchrone } = require('./outils');
const { creerFormulaire } = require('./connexion');
const { connecter, deconnecter, motDePasseRefuse } = require('./session');

// chemin : adresse dans le routeur ; page : page du site ; lien : adresse publique selon la langue.
function ajouterEspace(routeur, base, { chemin, page, lien, limiteConnexions }) {
  const formulaire = creerFormulaire(base);
  const estResponsable = (req) => req.membre.role === 'responsable';
  const montrer = (req, res, statut, erreurs, valeurs) =>
    formulaire(req, res, statut, page, 'espace', { erreurs, valeurs: valeurs || req.membre, membre: req.membre, fait: req.query.fait, racine: lien(req.langue) });

  routeur.get(chemin, asynchrone((req, res) => montrer(req, res, 200, {})));

  routeur.post(`${chemin}/profil`, asynchrone(async (req, res) => {
    const { valeurs, erreurs } = validerProfil({ ...req.body, courriel: req.membre.courriel });
    if (Object.keys(erreurs).length) return montrer(req, res, 400, erreurs, { ...req.membre, ...valeurs });
    await base.requete('update membres set nom = $2, telephone = $3, langue = $4 where id = $1',
      [req.membre.id, valeurs.nom, valeurs.telephone, valeurs.langue]);
    const langue = LANGUES.includes(valeurs.langue) ? valeurs.langue : req.langue;
    return res.redirect(303, `${lien(langue)}?fait=profil`);
  }));

  routeur.post(`${chemin}/mot-de-passe`, asynchrone(async (req, res) => {
    const refus = await motDePasseRefuse(base, req, limiteConnexions);
    if (refus) return montrer(req, res, 400, { actuel: refus });
    const erreur = comptes.erreurMotDePasse(req.body.mot_de_passe);
    if (erreur) return montrer(req, res, 400, { mot_de_passe: erreur });
    await comptes.changerMotDePasse(base, req.membre.id, req.body.mot_de_passe);
    if (estResponsable(req)) await journal.noter(base, req.membre, 'Mot de passe changé');
    await connecter(base, res, req.membre, { codeValide: req.membre.code_valide });
    return res.redirect(303, `${lien(req.langue)}?fait=mot-de-passe`);
  }));

  // Nouveau téléphone, ou nouveaux codes de secours : on recommence l'installation.
  routeur.post(`${chemin}/code`, asynchrone(async (req, res, next) => {
    if (!estResponsable(req)) return next('router');
    const refus = await motDePasseRefuse(base, req, limiteConnexions);
    if (refus) return montrer(req, res, 400, { code: refus });
    await comptes.oublierCode(base, req.membre.id);
    await journal.noter(base, req.membre, 'Changement de téléphone demandé');
    await connecter(base, res, req.membre);
    return res.redirect(303, adresse('admin-code'));
  }));

  routeur.post(`${chemin}/supprimer`, asynchrone(async (req, res) => {
    const refus = await motDePasseRefuse(base, req, limiteConnexions);
    if (refus) return montrer(req, res, 400, { suppression: refus });
    if (!(await comptes.supprimerMembre(base, req.membre.id))) {
      return montrer(req, res, 400, { suppression: 'Vous êtes le seul responsable. Nommez-en un autre avant de supprimer votre compte.' });
    }
    if (estResponsable(req)) await journal.noter(base, req.membre, 'Compte responsable supprimé par son titulaire');
    await deconnecter(base, req, res, req.membre.role);
    return res.redirect(303, adresse('accueil', req.langue));
  }));
}

module.exports = { ajouterEspace };
