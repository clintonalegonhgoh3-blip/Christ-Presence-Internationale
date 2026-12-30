// Installation sur téléphone : active le mode hors connexion et le bouton « Installer maintenant ».
(function () {
  'use strict';
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(function () {});

  // Seuls Chrome et les navigateurs proches proposent ce bouton ; sur iPhone, la page explique les étapes.
  var zone = document.querySelector('[data-installation]');
  if (!zone) return;
  var proposition = null;
  window.addEventListener('beforeinstallprompt', function (evenement) {
    evenement.preventDefault();
    proposition = evenement;
    zone.hidden = false;
  });
  zone.querySelector('[data-installer]').addEventListener('click', function () {
    if (!proposition) return;
    proposition.prompt();
    proposition = null;
    zone.hidden = true;
  });
})();
