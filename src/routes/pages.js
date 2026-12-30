// Routes des pages publiques.
// Responsable : BACKEND.
const express = require('express');
const { PAGES } = require('../pages');
const { asynchrone, afficher } = require('./outils');

function creerRoutesPages(base) {
  const routeur = express.Router();

  for (const page of PAGES) {
    routeur.get(page.chemin, asynchrone((req, res) => {
      // Après un envoi, ?envoye=1 affiche la confirmation.
      const envoye = ['contact', 'priere'].includes(page.id) && req.query.envoye === '1';
      // Après une connexion ou une inscription, l'accueil affiche un mot de bienvenue.
      const bienvenue = page.id === 'accueil' && ['connexion', 'inscription'].includes(req.query.bienvenue) ? req.query.bienvenue : null;
      return afficher(base, req, res, page.id, page.vue, { bienvenue, formulaire: { envoye, erreurs: {}, valeurs: {} } });
    }));
  }

  // Page affichée par l'application installée quand il n'y a pas de connexion.
  routeur.get('/hors-ligne', asynchrone((req, res) => afficher(base, req, res, 'accueil', 'hors-ligne', { pageActive: null })));

  return routeur;
}

module.exports = { creerRoutesPages };
