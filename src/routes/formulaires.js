// Réception des messages de contact et des demandes de prière.
// Responsable : BACKEND.
//
// Contact, deux façons d'envoyer :
//  - POST /api/contact (JSON) : utilisé par public/js/formulaire-contact.js,
//    la page affiche la confirmation sans se recharger ;
//  - POST /contact (formulaire classique) : fonctionne même sans JavaScript.
const express = require('express');
const { adresse } = require('../pages');
const { traducteur } = require('../langue');
const { validerMessage } = require('../../shared/validation-contact');
const { enregistrerMessage, enregistrerPriere } = require('../services/messages');
const { limiteDepassee } = require('../services/entretien');
const { asynchrone, afficher, texteDe } = require('./outils');

const TROP_DE_MESSAGES = 'Vous avez envoyé plusieurs messages en peu de temps. Réessayez dans quelques minutes.';

function validerPriere(corps) {
  const valeurs = {
    nom: texteDe(corps, 'nom'),
    contact: texteDe(corps, 'contact'),
    sujet: texteDe(corps, 'sujet'),
    accord: texteDe(corps, 'accord'),
  };
  const erreurs = {};
  if (valeurs.nom.length > 100) erreurs.nom = 'Votre nom ne doit pas dépasser 100 caractères.';
  if (valeurs.contact.length > 254) erreurs.contact = 'Ce champ ne doit pas dépasser 254 caractères.';
  if (valeurs.sujet.length < 5) erreurs.sujet = 'Écrivez votre sujet de prière.';
  if (valeurs.sujet.length > 3000) erreurs.sujet = 'Votre demande ne doit pas dépasser 3000 caractères.';
  if (valeurs.accord !== 'oui') erreurs.accord = 'Votre accord est nécessaire pour enregistrer la demande.';
  return { valeurs, erreurs, valide: Object.keys(erreurs).length === 0 };
}

function creerRoutesFormulaires(base, { limiteMessages }) {
  const routeur = express.Router();
  const trop = (req, nom) => limiteDepassee(base, `${nom}:${req.ip}`, limiteMessages);
  const traduire = (req, erreurs) => {
    const t = traducteur(req.langue);
    return Object.fromEntries(Object.entries(erreurs).map(([champ, texte]) => [champ, t(texte)]));
  };

  // Le quota n'est compté que pour un envoi correct : une faute de frappe ne le consomme pas.
  async function traiterMessage(req) {
    // Piège à robots : champ caché aux humains. S'il est rempli, on fait comme si
    // tout allait bien, sans rien enregistrer.
    if (texteDe(req.body, 'site_web')) return { statut: 201 };
    const { valide, erreurs, valeurs } = validerMessage(req.body);
    if (!valide) return { statut: 400, erreurs: traduire(req, erreurs), valeurs };
    if (await trop(req, 'contact')) return { statut: 429, erreurs: traduire(req, { general: TROP_DE_MESSAGES }), valeurs };
    await enregistrerMessage(base, valeurs);
    return { statut: 201 };
  }

  routeur.post('/api/contact', asynchrone(async (req, res) => {
    const { statut, erreurs } = await traiterMessage(req);
    if (statut === 201) return res.status(201).json({ ok: true });
    if (statut === 429) return res.status(429).json({ ok: false, erreur: erreurs.general });
    return res.status(400).json({ ok: false, erreurs });
  }));

  routeur.post('/contact', asynchrone(async (req, res) => {
    const { statut, erreurs, valeurs } = await traiterMessage(req);
    if (statut === 201) return res.redirect(303, `${adresse('contact', req.langue)}?envoye=1#formulaire`);
    return afficher(base, req, res.status(statut), 'contact', 'contact', { formulaire: { envoye: false, erreurs, valeurs } });
  }));

  routeur.post('/priere', asynchrone(async (req, res) => {
    const reussite = () => res.redirect(303, `${adresse('priere', req.langue)}?envoye=1#formulaire`);
    if (texteDe(req.body, 'site_web')) return reussite();
    const { valide, valeurs, ...resultat } = validerPriere(req.body);
    let { erreurs } = resultat;
    let statut = 400;
    if (valide) {
      if (!(await trop(req, 'priere'))) {
        await enregistrerPriere(base, valeurs);
        return reussite();
      }
      statut = 429;
      erreurs = { general: TROP_DE_MESSAGES };
    }
    return afficher(base, req, res.status(statut), 'priere', 'priere', { formulaire: { envoye: false, erreurs: traduire(req, erreurs), valeurs } });
  }));

  return routeur;
}

module.exports = { creerRoutesFormulaires };
