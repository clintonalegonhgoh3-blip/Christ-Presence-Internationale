// Boutons « Copier » (numéro de don, lien de connexion). Restent cachés si le navigateur ne sait pas copier.
(function () {
  'use strict';
  if (!navigator.clipboard) return;
  document.querySelectorAll('[data-copier]').forEach(function (bouton) {
    var texte = bouton.textContent;
    bouton.hidden = false;
    bouton.addEventListener('click', function () {
      navigator.clipboard.writeText(bouton.getAttribute('data-copier')).then(function () {
        bouton.textContent = bouton.getAttribute('data-copie');
        setTimeout(function () { bouton.textContent = texte; }, 2500);
      }).catch(function () {});
    });
  });
})();
