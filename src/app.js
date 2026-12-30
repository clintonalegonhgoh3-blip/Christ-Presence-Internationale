// Application Express.
// Responsable : BACKEND.
// L'application est créée par une fonction pour que les tests puissent en
// lancer une copie avec leur propre base de données.
const express = require('express');
const helmet = require('helmet');
const config = require('./config');
const { PAGES, cheminDepuisAnglais } = require('./pages');
const { traducteur } = require('./langue');
const { creerCourriel } = require('./services/courriel');
const { afficher, memeOrigine } = require('./routes/outils');
const { creerRoutesPages } = require('./routes/pages');
const { creerRoutesFormulaires } = require('./routes/formulaires');
const { creerRoutesCompte } = require('./routes/compte');
const { creerRoutesAdmin } = require('./routes/admin');

// En ligne, l'adresse de l'espace des responsables doit être choisie, longue et libre.
function verifierAdresseAdmin(chemin = config.adresseAdmin, enProduction = config.enProduction) {
  const libre = !PAGES.some((p) => p.chemin === chemin || p.cheminEn === chemin);
  if (libre && (/^\/[a-z0-9-]{12,60}$/.test(chemin) || (!enProduction && chemin === '/admin'))) return;
  throw new Error('ADRESSE_ADMIN est obligatoire en production : 12 à 60 lettres minuscules, chiffres ou tirets, différente des pages du site.');
}

// options.base est obligatoire (voir src/base/index.js).
function creerApp(options) {
  const { base } = options;
  const reglages = {
    limiteMessages: options.limiteMessages || config.limiteMessages,
    limiteConnexions: options.limiteConnexions || config.limiteConnexions,
  };
  verifierAdresseAdmin();
  reglages.courriel = options.courriel || creerCourriel();
  reglages.delaiOubli = options.delaiOubli ?? config.delaiOubli;
  const app = express();

  app.set('view engine', 'ejs');
  app.set('views', config.dossierVues);
  app.set('trust proxy', config.proxys);
  app.disable('x-powered-by');

  // En-têtes de sécurité HTTP (dont la politique de sécurité du contenu, CSP).
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'style-src': ["'self'"],
          'font-src': ["'self'"],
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

  // /en/about → page « /a-propos » en anglais.
  app.use((req, res, next) => {
    req.langue = 'fr';
    if (req.path === '/en' || req.path.startsWith('/en/')) {
      req.langue = 'en';
      const recherche = req.url.slice(req.path.length);
      req.url = cheminDepuisAnglais(req.path.slice(3) || '/') + recherche;
    }
    next();
  });

  app.use(memeOrigine);
  // L'éditeur de textes envoie une page entière : sa limite est plus haute.
  app.use(`${config.adresseAdmin}/textes`, express.urlencoded({ extended: false, limit: '300kb' }));
  app.use(express.urlencoded({ extended: false, limit: '20kb' }));
  app.use(express.json({ limit: '20kb' }));

  app.use(creerRoutesPages(base));
  app.use(creerRoutesFormulaires(base, reglages));
  app.use(creerRoutesCompte(base, reglages));
  app.use(config.adresseAdmin, creerRoutesAdmin(base, reglages));

  // Page introuvable
  app.use((req, res, next) => {
    afficher(base, req, res.status(404), 'accueil', '404', { titrePage: traducteur(req.langue)('Page introuvable'), pageActive: null }).catch(next);
  });

  // Erreurs
  // eslint-disable-next-line no-unused-vars
  app.use((erreur, req, res, next) => {
    const t = traducteur(req.langue);
    // Requête illisible ou trop grosse : c'est l'envoi qui est en cause, pas le serveur.
    const statut = erreur.status >= 400 && erreur.status < 500 ? erreur.status : 500;
    // On n'écrit jamais le contenu envoyé dans les journaux (données personnelles).
    if (statut === 500) console.error(erreur.stack);
    const texte = statut === 500
      ? t('Une erreur est survenue sur le serveur. Réessayez plus tard.')
      : t('Cette demande n’a pas pu être lue.');
    if (req.path.startsWith('/api/')) return res.status(statut).json({ ok: false, erreur: texte });
    return res.status(statut).type('text').send(texte);
  });

  return app;
}

module.exports = { creerApp, verifierAdresseAdmin };
