// Mot de passe oublié : le membre reçoit par courriel un lien valable une heure.
const { setTimeout: attendre } = require('timers/promises');
const { adresse } = require('../pages');
const { traducteur } = require('../langue');
const { MOTIF_EMAIL } = require('../../shared/validation-contact');
const comptes = require('../services/comptes');
const { limiteDepassee } = require('../services/entretien');
const { asynchrone, texteDe } = require('./outils');
const { creerFormulaire } = require('./connexion');
const { TROP_D_ESSAIS } = require('./session');

const PAR_ADRESSE = 3; // par heure
const PAR_JOUR = 250; // l'offre gratuite de Brevo s'arrête à 300

function ajouterOubli(routeur, base, { limiteMessages, courriel, delaiOubli }) {
  if (!courriel.actif) return;
  const formulaire = creerFormulaire(base);

  async function envoyerLien(destinataire) {
    if (await limiteDepassee(base, `oubli:${destinataire}`, PAR_ADRESSE, 60)) return;
    const membre = await comptes.trouverParCourriel(base, destinataire);
    // Un responsable passe par un autre responsable : son lien montrerait l'adresse secrète.
    if (!membre || membre.role !== 'membre') return;
    if (await limiteDepassee(base, 'oubli-jour', PAR_JOUR, 24 * 60)) throw new Error('limite de courriels par jour atteinte');
    const jeton = await comptes.creerActivation(base, membre.id, { minutes: 60 });
    const t = traducteur(membre.langue);
    await courriel.envoyer({
      a: membre.courriel,
      sujet: t('Choisir un nouveau mot de passe'),
      texte: [
        `${t('Bonjour')} ${membre.nom},`,
        t('Pour choisir un nouveau mot de passe, ouvrez ce lien. Il est valable une heure et ne sert qu’une fois :'),
        `${courriel.site}${adresse('activer', membre.langue)}?jeton=${jeton}`,
        t('Si vous n’avez rien demandé, ignorez ce message : votre mot de passe ne change pas.'),
        'Christ Présence Internationale',
      ].join('\n\n'),
    });
  }

  routeur.get('/mot-de-passe-oublie', asynchrone((req, res) => formulaire(req, res, 200, 'oubli', 'oubli', { envoye: false })));

  routeur.post('/mot-de-passe-oublie', asynchrone(async (req, res) => {
    const saisie = comptes.normaliserCourriel(texteDe(req.body, 'courriel'));
    const refuser = (statut, erreurs) => formulaire(req, res, statut, 'oubli', 'oubli', { envoye: false, erreurs, valeurs: { courriel: saisie } });
    if (saisie.length > 254 || !MOTIF_EMAIL.test(saisie)) return refuser(400, { courriel: 'Vérifiez votre adresse courriel.' });
    if (await limiteDepassee(base, `oubli-visiteur:${req.ip}`, limiteMessages)) return refuser(429, { general: TROP_D_ESSAIS });
    // Même réponse et même durée, que l'adresse ait un compte ou non.
    await Promise.all([
      envoyerLien(saisie).catch((erreur) => console.error('[courriel] envoi impossible :', erreur.message)),
      attendre(delaiOubli),
    ]);
    return formulaire(req, res, 200, 'oubli', 'oubli', { envoye: true });
  }));
}

module.exports = { ajouterOubli };
