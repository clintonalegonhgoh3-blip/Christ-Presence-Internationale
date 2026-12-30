// Connexion des responsables, à leur adresse secrète : mot de passe, puis code à 6 chiffres.
const { adresse } = require('../pages');
const comptes = require('../services/comptes');
const codes = require('../services/code');
const journal = require('../services/journal');
const { limiteDepassee } = require('../services/entretien');
const { asynchrone, texteDe } = require('./outils');
const { creerFormulaire, essayerConnexion } = require('./connexion');
const { lireJeton, connecter, deconnecter } = require('./session');

const ROLE = 'responsable';

// À appeler après chargerMembre(base, 'responsable') et avant le contrôle d'accès.
function ajouterAcces(routeur, base, { limiteConnexions }) {
  const formulaire = creerFormulaire(base);
  const montrerConnexion = (req, res, statut, extra) =>
    formulaire(req, res, statut, 'admin', 'connexion', { responsables: true, action: adresse('admin-connexion'), ...extra });

  routeur.get('/connexion', asynchrone((req, res) => {
    if (req.membre) return res.redirect(303, adresse('admin'));
    return montrerConnexion(req, res, 200);
  }));

  routeur.post('/connexion', asynchrone(async (req, res) => {
    const essai = await essayerConnexion(base, req, ROLE, limiteConnexions);
    if (!essai.membre) return montrerConnexion(req, res, essai.statut, { erreurs: { general: essai.erreur }, valeurs: { courriel: essai.courriel } });
    await connecter(base, res, essai.membre);
    return res.redirect(303, adresse('admin-code'));
  }));

  const montrerCode = async (req, res, statut, erreurs = {}) => {
    const membre = req.enAttente;
    const extra = { membre, installation: null, secours: null };
    if (!membre.code_secret) {
      const cle = await comptes.proposerCle(base, lireJeton(req, ROLE));
      const url = codes.adresseCle(cle, membre.courriel);
      extra.installation = { cle: cle.match(/.{4}/g).join(' '), url, qr: codes.qrPour(url) };
    }
    return formulaire(req, res, statut, 'admin', 'code', { erreurs, ...extra });
  };
  routeur.use('/code', (req, res, next) => {
    if (req.enAttente) return next();
    return res.redirect(303, adresse(req.membre ? 'admin' : 'admin-connexion'));
  });
  routeur.get('/code', asynchrone((req, res) => montrerCode(req, res, 200)));
  routeur.post('/code', asynchrone(async (req, res) => {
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
    await comptes.fermerSession(base, lireJeton(req, ROLE));
    await connecter(base, res, membre, { codeValide: true });
    const ACTIONS = { installation: 'Code à 6 chiffres installé', code: 'Connexion', secours: 'Connexion avec un code de secours' };
    await journal.noter(base, membre, ACTIONS[accepte]);
    if (secours) return formulaire(req, res, 200, 'admin', 'code', { membre, installation: null, secours });
    return res.redirect(303, adresse('admin'));
  }));

  routeur.post('/deconnexion', asynchrone(async (req, res) => {
    await deconnecter(base, req, res, ROLE);
    res.redirect(303, adresse('admin-connexion'));
  }));
}

module.exports = { ajouterAcces };
