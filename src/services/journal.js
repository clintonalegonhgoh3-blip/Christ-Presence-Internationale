// Journal des actions des responsables. On n'y écrit jamais le texte d'une prière ou d'un
// message, ni une adresse IP, ni ce qu'un visiteur a tapé.
const { inserer } = require('../base');

const MAXIMUM = 300;

const noter = (base, auteur, action, { detail = '', cible = null } = {}) =>
  inserer(base, 'journal', { auteur: auteur.nom, action, detail: String(detail).slice(0, 200), cible_id: cible });

const lire = (base) => base.requete(
  `select j.*, m.nom as cible from journal j left join membres m on m.id = j.cible_id order by j.le desc, j.id limit ${MAXIMUM}`);

module.exports = { MAXIMUM, noter, lire };
