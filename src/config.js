// Configuration centrale du serveur.
// Responsable : BACKEND. Les valeurs peuvent être surchargées par des variables
// d'environnement (voir .env.example).
const path = require('path');

const racine = path.join(__dirname, '..');

module.exports = {
  // Adresse de l'espace des responsables. En ligne elle est secrète (variable ADRESSE_ADMIN),
  // car ce code est public. Sur un ordinateur : /admin.
  adresseAdmin: `/${process.env.ADRESSE_ADMIN || 'admin'}`,
  port: Number(process.env.PORT) || 3000,
  enProduction: process.env.NODE_ENV === 'production',
  racine,
  dossierVues: path.join(racine, 'views'),
  dossierPublic: path.join(racine, 'public'),
  dossierPartage: path.join(racine, 'shared'),
  dossierContenu: process.env.CONTENU_DIR || path.join(racine, 'content'),
  urlBase: process.env.DATABASE_URL || '',
  dossierBase: path.join(racine, 'data', 'base'),
  // Nombre de serveurs intermédiaires entre le visiteur et l'application. Chez un
  // hébergeur il y en a un : sans ce réglage, tous les visiteurs auraient la même adresse IP.
  proxys: process.env.PROXYS === undefined ? (process.env.NODE_ENV === 'production' ? 1 : 0) : Number(process.env.PROXYS),
  // Envois autorisés par visiteur et par formulaire toutes les 15 minutes.
  limiteMessages: Number(process.env.LIMITE_MESSAGES) || 5,
  limiteConnexions: Number(process.env.LIMITE_CONNEXIONS) || 10,
  fenetreLimiteMinutes: 15,
  // Un responsable est déconnecté après 2 heures sans activité, et au plus tard après 24 heures.
  heuresInactivite: 2,
  heuresSession: 24,
  // Temps laissé pour donner le code à 6 chiffres après le mot de passe.
  minutesCode: 30,
  // Envoi de courriels (mot de passe oublié). L'adresse du site vient d'un réglage, jamais de
  // la demande du visiteur : personne ne peut faire partir un lien vers un autre site.
  courriel: {
    cle: process.env.BREVO_CLE || '',
    expediteur: process.env.COURRIEL_EXPEDITEUR || '',
    site: (process.env.ADRESSE_SITE || '').replace(/\/$/, ''),
  },
  // Durée minimale de la réponse, pour ne pas révéler si une adresse a un compte.
  delaiOubli: 2500,
  // Durée de conservation des messages, des demandes de prière et du journal. Si vous la changez,
  // corrigez aussi la page Mentions légales.
  conservationMois: 12,
};
