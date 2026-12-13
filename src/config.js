// Configuration centrale du serveur.
// Responsable : BACKEND. Les valeurs peuvent être surchargées par des variables
// d'environnement (voir .env.example et docs/backend.md).
const path = require('path');

const racine = path.join(__dirname, '..');

// Vercel définit automatiquement la variable VERCEL=1 sur ses serveurs.
const surVercel = Boolean(process.env.VERCEL);

// Nombre de « proxys de confiance » placés devant le serveur (0 = aucun).
// Derrière Vercel (ou tout autre hébergeur), l'adresse IP réelle du visiteur
// est dans l'en-tête X-Forwarded-For : sans ce réglage, tous les visiteurs
// partageraient la même adresse IP et la limite de messages s'appliquerait à
// tout le site à la fois.
function lireProxysDeConfiance() {
  const brut = process.env.TRUST_PROXY;
  if (brut !== undefined && brut !== '') {
    const nombre = Number(brut);
    return Number.isInteger(nombre) && nombre > 0 ? nombre : false;
  }
  return surVercel ? 1 : false;
}

// Choisit où sont enregistrés les messages du formulaire :
//   - STOCKAGE_MESSAGES=blob ou =fichier impose le choix ;
//   - sinon, « blob » dès que BLOB_READ_WRITE_TOKEN existe (Vercel l'ajoute tout seul
//     quand un stockage Blob est relié au projet), « fichier » sinon.
// Le stockage « fichier » ne peut pas fonctionner sur Vercel (disque non durable) :
// le formulaire y répond « indisponible » plutôt que de perdre des messages sans prévenir.
function analyserStockage(env = process.env) {
  const avertissements = [];
  const demande = env.STOCKAGE_MESSAGES;
  const valide = demande === 'fichier' || demande === 'blob';
  const aUnJeton = Boolean(env.BLOB_READ_WRITE_TOKEN);
  const enLigne = Boolean(env.VERCEL);

  if (demande && !valide) {
    avertissements.push(`STOCKAGE_MESSAGES vaut « ${demande} » : attendu « fichier » ou « blob ». Le choix automatique est utilisé.`);
  }
  const type = valide ? demande : aUnJeton ? 'blob' : 'fichier';
  const disponible = type === 'blob' ? aUnJeton : !enLigne;

  if (type === 'blob' && !aUnJeton) {
    avertissements.push(
      'Le stockage « blob » est demandé mais BLOB_READ_WRITE_TOKEN est absent : relier un stockage Blob au projet Vercel (voir docs/backend.md). Le formulaire répondra « indisponible ».'
    );
  }
  if (type === 'fichier' && enLigne) {
    avertissements.push(
      'Vercel détecté sans stockage Blob : les messages du formulaire de contact ne peuvent pas être enregistrés. ' +
        'Le formulaire répondra « indisponible » tant qu\'un stockage Blob n\'est pas relié au projet. Voir docs/backend.md.'
    );
  }
  return { type, disponible, avertissements };
}

const stockage = analyserStockage();

const config = {
  port: Number(process.env.PORT) || 3000,
  enProduction: process.env.NODE_ENV === 'production',
  surVercel,
  trustProxy: lireProxysDeConfiance(),
  racine,
  dossierVues: path.join(racine, 'views'),
  dossierPublic: path.join(racine, 'public'),
  dossierPartage: path.join(racine, 'shared'),
  dossierContenu: process.env.CONTENU_DIR || path.join(racine, 'content'),
  fichierMessages: process.env.MESSAGES_FILE || path.join(racine, 'data', 'messages.json'),
  // Stockage des messages : « fichier » (ordinateur) ou « blob » (Vercel Blob).
  stockageMessages: stockage.type,
  stockageMessagesDisponible: stockage.disponible,
  // Nombre maximal de messages de contact par adresse IP sur la fenêtre ci-dessous.
  limiteMessages: Number(process.env.LIMITE_MESSAGES) || 5,
  fenetreLimiteMs: 15 * 60 * 1000,
};

// Vérifie les variables d'environnement et renvoie la liste des problèmes
// (phrases en français). Affichée au démarrage par src/server.js.
function verifierConfiguration(env = process.env) {
  const avertissements = [];

  function entierPositif(nom) {
    if (env[nom] === undefined || env[nom] === '') return;
    const nombre = Number(env[nom]);
    if (!Number.isInteger(nombre) || nombre <= 0) {
      avertissements.push(`${nom} doit être un nombre entier positif (valeur reçue : « ${env[nom]} »). La valeur par défaut est utilisée.`);
    }
  }
  entierPositif('PORT');
  entierPositif('LIMITE_MESSAGES');
  entierPositif('TRUST_PROXY');

  if (env.NODE_ENV !== undefined && !['development', 'production', 'test'].includes(env.NODE_ENV)) {
    avertissements.push(`NODE_ENV vaut « ${env.NODE_ENV} » : attendu « development » ou « production ».`);
  }
  avertissements.push(...analyserStockage(env).avertissements);
  return avertissements;
}

config.verifierConfiguration = verifierConfiguration;
config.analyserStockage = analyserStockage;

module.exports = config;
