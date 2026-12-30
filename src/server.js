// Point d'entrée : lance le serveur web.
//   npm start   → mode normal
//   npm run dev → redémarre automatiquement quand un fichier change
const config = require('./config');
const { creerApp } = require('./app');
const { ouvrirBase } = require('./base');
const { purger } = require('./services/entretien');

async function demarrer() {
  if (config.enProduction && !config.urlBase) {
    throw new Error("DATABASE_URL est obligatoire en production : sans elle, les données seraient perdues à chaque redémarrage de l'hébergeur.");
  }
  const base = await ouvrirBase(config.urlBase ? { url: config.urlBase } : { dossier: config.dossierBase });
  await purger(base);
  const serveur = creerApp({ base }).listen(config.port, () => {
    console.log(`Site disponible sur http://localhost:${config.port}`);
  });

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      serveur.close(() => base.fermer().finally(() => process.exit(0)));
      serveur.closeIdleConnections();
    });
  }
}

demarrer().catch((erreur) => {
  console.error(erreur);
  process.exit(1);
});
