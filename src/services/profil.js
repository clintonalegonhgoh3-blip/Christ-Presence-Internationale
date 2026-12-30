// Vérifie les informations d'un membre (création de compte, profil, espace des responsables).
const { LANGUES } = require('../langue');
const { MOTIF_EMAIL } = require('../../shared/validation-contact');

function validerProfil(corps, { courrielObligatoire = false } = {}) {
  const lire = (nom) => (typeof corps[nom] === 'string' ? corps[nom].trim() : '');
  const valeurs = {
    nom: lire('nom'),
    courriel: lire('courriel').toLowerCase(),
    telephone: lire('telephone'),
    langue: LANGUES.includes(corps.langue) ? corps.langue : 'fr',
  };
  const erreurs = {};
  if (valeurs.nom.length < 2) erreurs.nom = 'Indiquez votre nom.';
  else if (valeurs.nom.length > 100) erreurs.nom = 'Votre nom ne doit pas dépasser 100 caractères.';
  if (valeurs.courriel ? valeurs.courriel.length > 254 || !MOTIF_EMAIL.test(valeurs.courriel) : courrielObligatoire) {
    erreurs.courriel = 'Vérifiez votre adresse courriel.';
  }
  if (valeurs.telephone && !/^\+?[\d\s.()-]{6,25}$/.test(valeurs.telephone)) erreurs.telephone = 'Vérifiez votre numéro de téléphone.';
  return { valeurs, erreurs };
}

module.exports = { validerProfil };
