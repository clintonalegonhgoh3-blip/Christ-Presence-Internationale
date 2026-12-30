// Configuration centrale du serveur.
// Responsable : BACKEND. Les valeurs peuvent être surchargées par des variables
// d'environnement (voir .env.example).
const path = require('path');

const racine = path.join(__dirname, '..');

module.exports = {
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
  // Durée de conservation des messages et des demandes de prière. Si vous la changez,
  // corrigez aussi la page Mentions légales.
  conservationMois: 12,
};
