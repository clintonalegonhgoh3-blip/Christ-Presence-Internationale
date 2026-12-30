// Envoi de courriels avec Brevo (gratuit, 300 par jour), par son API : aucun paquet à installer.
// Sans les trois réglages ci-dessous, le site fonctionne mais n'envoie rien.
const config = require('../config');

const ADRESSE_API = 'https://api.brevo.com/v3/smtp/email';

function creerCourriel({ cle, expediteur, site } = config.courriel, envoyerRequete = fetch) {
  return {
    actif: Boolean(cle && expediteur && site),
    site,
    async envoyer({ a, sujet, texte }) {
      const reponse = await envoyerRequete(ADRESSE_API, {
        method: 'POST',
        headers: { 'api-key': cle, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: { name: 'Christ Présence Internationale', email: expediteur },
          to: [{ email: a }],
          subject: sujet,
          textContent: texte,
        }),
        signal: AbortSignal.timeout(8000),
      });
      // Le corps de la réponse n'est pas noté : il peut contenir l'adresse du destinataire.
      if (!reponse.ok) throw new Error(`Brevo a répondu ${reponse.status}`);
    },
  };
}

module.exports = { creerCourriel };
