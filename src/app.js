// Application Express.
// Responsable : BACKEND.
// L'application est créée par une fonction pour que les tests puissent en
// lancer une copie avec leurs propres réglages (fichier de messages temporaire, etc.).
const express = require('express');
const helmet = require('helmet');
const config = require('./config');
const routesPages = require('./routes/pages');
const { creerRoutesContact } = require('./routes/contact');
const { donneesPage } = require('./rendu');

// Messages d'erreur affichés au visiteur (jamais le détail technique).
const MESSAGE_ERREUR_SERVEUR = 'Une erreur est survenue sur le serveur. Réessayez plus tard.';
const MESSAGES_ERREUR_CLIENT = {
  400: "Votre demande n'a pas pu être lue. Vérifiez les informations saisies puis réessayez.",
  413: 'Votre envoi est trop volumineux.',
};
const MESSAGE_ERREUR_CLIENT_PAR_DEFAUT = "Votre demande n'a pas pu être traitée.";

function creerApp(options = {}) {
  const app = express();

  app.set('view engine', 'ejs');
  app.set('views', config.dossierVues);
  app.disable('x-powered-by');

  // Derrière Vercel (ou un autre proxy), lit la vraie adresse IP du visiteur.
  const proxys = options.trustProxy !== undefined ? options.trustProxy : config.trustProxy;
  if (proxys) app.set('trust proxy', proxys);

  // En-têtes de sécurité HTTP (dont la politique de sécurité du contenu, CSP).
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'style-src': ["'self'", 'https://fonts.googleapis.com'],
          'font-src': ["'self'", 'https://fonts.gstatic.com'],
          'img-src': ["'self'", 'data:'],
          'media-src': ["'self'", 'https:'],
          'frame-src': ['https://www.openstreetmap.org'],
          'form-action': ["'self'"],
          'upgrade-insecure-requests': config.enProduction ? [] : null,
        },
      },
    })
  );

  app.use(express.static(config.dossierPublic));
  app.use('/js/shared', express.static(config.dossierPartage));
  app.use(express.urlencoded({ extended: false, limit: '20kb' }));
  app.use(express.json({ limit: '20kb' }));

  app.use(routesPages);
  app.use(creerRoutesContact(options));

  // Adresse /api/… inconnue : réponse JSON (et non la page HTML 404).
  app.use('/api', (req, res) => {
    res.status(404).json({ ok: false, erreur: 'Ressource introuvable.' });
  });

  // Page introuvable
  app.use((req, res) => {
    res.status(404).render('404', donneesPage('accueil', { extra: { titrePage: 'Page introuvable', pageActive: null } }));
  });

  // Erreurs. Une erreur causée par le visiteur (JSON illisible, envoi trop gros…)
  // garde son code 4xx ; seules les vraies pannes du serveur répondent 500.
  // eslint-disable-next-line no-unused-vars
  app.use((erreur, req, res, next) => {
    if (res.headersSent) return next(erreur);

    const statut =
      Number.isInteger(erreur.status) && erreur.status >= 400 && erreur.status < 500 ? erreur.status : 500;

    if (statut === 500) {
      console.error(erreur);
    } else {
      // On n'écrit jamais le contenu de la requête dans les journaux : il peut
      // contenir des données personnelles (nom, courriel, message).
      console.warn(`[http] Requête refusée (${statut}) : ${erreur.type || 'erreur client'}`);
    }

    const message =
      statut === 500 ? MESSAGE_ERREUR_SERVEUR : MESSAGES_ERREUR_CLIENT[statut] || MESSAGE_ERREUR_CLIENT_PAR_DEFAUT;
    if (req.path.startsWith('/api/')) {
      return res.status(statut).json({ ok: false, erreur: message });
    }
    return res.status(statut).send(message);
  });

  return app;
}

module.exports = { creerApp };
