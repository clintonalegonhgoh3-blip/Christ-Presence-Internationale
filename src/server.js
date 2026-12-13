// Point d'entrée : lance le serveur web.
//   npm start   → mode normal
//   npm run dev → redémarre automatiquement quand un fichier change
//
// Sur Vercel, ce fichier est chargé comme une fonction : l'application Express
// est alors exportée (module.exports) et c'est Vercel qui reçoit les requêtes,
// sans appeler listen().
const config = require('./config');
const { creerApp } = require('./app');
const { verifierContenusPrincipaux } = require('./services/schema-contenu');

const app = creerApp();

// Signale au démarrage les réglages douteux et les erreurs de structure dans content/.
// Ce ne sont que des avertissements : le site démarre quand même.
for (const avertissement of config.verifierConfiguration()) {
  console.warn(`[configuration] ${avertissement}`);
}
try {
  for (const ligne of verifierContenusPrincipaux()) {
    console.warn(`[contenu] ${ligne}`);
  }
} catch (erreur) {
  console.warn(`[contenu] Vérification impossible : ${erreur.message}`);
}

if (require.main === module) {
  app.listen(config.port, () => {
    console.log(`Site disponible sur http://localhost:${config.port}`);
  });
}

module.exports = app;
