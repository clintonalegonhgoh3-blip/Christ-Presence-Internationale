// Règles de validation du formulaire de contact.
// CE FICHIER EST PARTAGÉ : il est utilisé par le serveur (require) ET par le
// navigateur (<script src="/js/shared/validation-contact.js">). Une seule source
// de vérité : modifier une règle ici la change partout.
// Responsables : BACKEND (règles) + TESTS (tests/validation.test.js).
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) {
    module.exports = fabrique();
  } else {
    racine.ValidationContact = fabrique();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var LIMITES = {
    nomMin: 2,
    nomMax: 100,
    emailMax: 254,
    messageMin: 10,
    messageMax: 3000,
  };

  var MOTIF_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  // Caractères de contrôle (retour à la ligne, tabulation, NUL…). Interdits dans le
  // nom et le courriel : ils permettraient plus tard d'injecter des en-têtes dans
  // le courriel de notification envoyé à l'église.
  var MOTIF_CONTROLE = /[\u0000-\u001F\u007F]/;
  // Dans le message, on garde les retours à la ligne mais on retire les autres.
  var MOTIF_CONTROLE_MESSAGE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

  // Seuls les textes sont acceptés : un nombre, une liste ou un objet envoyé
  // directement à l'API (au lieu du formulaire) est traité comme un champ vide.
  function texte(valeur) {
    return typeof valeur === 'string' ? valeur.trim() : '';
  }

  function validerMessage(donnees) {
    donnees = donnees || {};
    var valeurs = {
      nom: texte(donnees.nom),
      email: texte(donnees.email),
      // Un formulaire classique envoie les retours à la ligne en « \r\n » : on les
      // ramène à « \n » pour que la longueur soit la même que dans le navigateur.
      message: texte(donnees.message).replace(/\r\n?/g, '\n').replace(MOTIF_CONTROLE_MESSAGE, ''),
    };
    var erreurs = {};

    if (valeurs.nom.length < LIMITES.nomMin) {
      erreurs.nom = 'Indiquez votre nom.';
    } else if (valeurs.nom.length > LIMITES.nomMax) {
      erreurs.nom = 'Votre nom ne doit pas dépasser ' + LIMITES.nomMax + ' caractères.';
    } else if (MOTIF_CONTROLE.test(valeurs.nom)) {
      erreurs.nom = 'Votre nom contient des caractères non autorisés.';
    }

    if (!valeurs.email) {
      erreurs.email = 'Indiquez votre adresse courriel.';
    } else if (
      valeurs.email.length > LIMITES.emailMax ||
      !MOTIF_EMAIL.test(valeurs.email) ||
      MOTIF_CONTROLE.test(valeurs.email)
    ) {
      erreurs.email = 'Vérifiez votre adresse courriel (exemple : prenom.nom@exemple.fr).';
    }

    if (!valeurs.message) {
      erreurs.message = 'Écrivez votre message.';
    } else if (valeurs.message.length < LIMITES.messageMin) {
      erreurs.message = 'Votre message doit contenir au moins ' + LIMITES.messageMin + ' caractères.';
    } else if (valeurs.message.length > LIMITES.messageMax) {
      erreurs.message = 'Votre message ne doit pas dépasser ' + LIMITES.messageMax + ' caractères.';
    }

    return {
      valide: Object.keys(erreurs).length === 0,
      erreurs: erreurs,
      valeurs: valeurs,
    };
  }

  return { LIMITES: LIMITES, validerMessage: validerMessage };
});
