// Réception des messages du formulaire de contact.
// Responsable : BACKEND.
//
// Deux façons d'envoyer un message :
//  - POST /api/contact (JSON) : utilisé par public/js/formulaire-contact.js,
//    la page affiche la confirmation sans se recharger ;
//  - POST /contact (formulaire classique) : fonctionne même si JavaScript est
//    désactivé ; le serveur redirige vers /contact?envoye=1.
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const config = require('../config');
const { validerMessage } = require('../../shared/validation-contact');
const { creerStockageFichier, stockageParDefaut } = require('../services/messages');
const { notifierNouveauMessage } = require('../services/notification');
const { donneesPage } = require('../rendu');

const MESSAGE_LIMITE = 'Vous avez envoyé plusieurs messages en peu de temps. Réessayez dans quelques minutes.';
const MESSAGE_INDISPONIBLE =
  "La réception des messages n'est pas encore activée sur ce site. Contactez-nous par téléphone ou par courriel.";

function creerRoutesContact(options = {}) {
  const routeur = express.Router();
  // Où enregistrer les messages : un stockage fourni (tests), un fichier précis (tests),
  // sinon celui choisi par la configuration (fichier en local, Vercel Blob en ligne).
  const stockage =
    options.stockage || (options.fichierMessages ? creerStockageFichier(options.fichierMessages) : stockageParDefaut());
  const stockageDisponible = options.stockageDisponible !== undefined ? options.stockageDisponible : stockage.disponible;

  // Anti-abus : nombre de messages limité par adresse IP.
  // Les envois refusés (formulaire mal rempli, erreur) ne comptent pas : une
  // faute de frappe dans le courriel ne doit pas consommer le quota du visiteur.
  const limiteur = rateLimit({
    windowMs: options.fenetreLimiteMs || config.fenetreLimiteMs,
    limit: options.limiteMessages || config.limiteMessages,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipFailedRequests: true,
    handler(req, res) {
      if (req.path.startsWith('/api/')) {
        return res.status(429).json({ ok: false, erreur: MESSAGE_LIMITE });
      }
      return res.status(429).render(
        'contact',
        donneesPage('contact', { extra: { formulaire: { envoye: false, erreurs: { general: MESSAGE_LIMITE }, valeurs: req.body || {} } } })
      );
    },
  });

  // Traite un message. Renvoie { statut, erreurs, valeurs }.
  async function traiterMessage(corps = {}) {
    // Piège à robots : ce champ est caché aux humains. S'il est rempli, on fait
    // comme si tout allait bien, sans rien enregistrer.
    if (corps.site_web) {
      return { statut: 'ignore' };
    }
    // Pas de stockage durable : on le dit tout de suite plutôt que de laisser le
    // visiteur remplir le formulaire pour rien (et sans perdre son message en silence).
    if (!stockageDisponible) {
      return { statut: 'indisponible' };
    }
    const { valide, erreurs, valeurs } = validerMessage(corps);
    if (!valide) return { statut: 'invalide', erreurs, valeurs };

    const entree = await stockage.enregistrer(valeurs);
    await notifierNouveauMessage(entree);
    return { statut: 'enregistre' };
  }

  routeur.post('/api/contact', limiteur, async (req, res, next) => {
    try {
      const resultat = await traiterMessage(req.body);
      if (resultat.statut === 'indisponible') {
        return res.status(503).json({ ok: false, erreur: MESSAGE_INDISPONIBLE });
      }
      if (resultat.statut === 'invalide') {
        return res.status(400).json({ ok: false, erreurs: resultat.erreurs });
      }
      return res.status(201).json({ ok: true });
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.post('/contact', limiteur, async (req, res, next) => {
    try {
      const resultat = await traiterMessage(req.body);
      if (resultat.statut === 'indisponible') {
        return res
          .status(503)
          .render(
            'contact',
            donneesPage('contact', { extra: { formulaire: { envoye: false, erreurs: { general: MESSAGE_INDISPONIBLE }, valeurs: {} } } })
          );
      }
      if (resultat.statut === 'invalide') {
        return res.status(400).render(
          'contact',
          donneesPage('contact', { extra: { formulaire: { envoye: false, erreurs: resultat.erreurs, valeurs: resultat.valeurs } } })
        );
      }
      return res.redirect(303, '/contact?envoye=1#formulaire');
    } catch (erreur) {
      next(erreur);
    }
  });

  return routeur;
}

module.exports = { creerRoutesContact };
