// Français et anglais.
//  - Les phrases fixes des pages sont écrites en français dans le code : t('Menu').
//    Leur traduction se trouve dans locales/en.json (phrase française → anglaise).
//  - Les textes de content/ et de la base contiennent les deux langues : { "fr": …, "en": … }.
//    Si l'anglais est vide, le français s'affiche.
const anglais = require('../locales/en.json');

const LANGUES = ['fr', 'en'];
const REGIONS = { fr: 'fr-FR', en: 'en-GB' };

function traducteur(langue) {
  return (phrase) => (langue === 'en' ? anglais[phrase] || phrase : phrase);
}

function estBilingue(valeur) {
  return Boolean(valeur) && typeof valeur === 'object' && !Array.isArray(valeur) && typeof valeur.fr === 'string' && typeof valeur.en === 'string';
}

// Remplace partout { fr, en } par le texte de la langue demandée.
function localiser(valeur, langue) {
  if (estBilingue(valeur)) return (langue === 'en' && valeur.en.trim()) || valeur.fr;
  if (Array.isArray(valeur)) return valeur.map((element) => localiser(element, langue));
  if (valeur && typeof valeur === 'object') {
    return Object.fromEntries(Object.entries(valeur).map(([cle, v]) => [cle, localiser(v, langue)]));
  }
  return valeur;
}

// « 18:30 » → « 18 h 30 » ou « 6:30 pm »
function heureLisible(texte, langue = 'fr') {
  const [, h, m] = /^(\d{2}):(\d{2})$/.exec(texte || '') || [];
  if (h === undefined) return '';
  if (langue === 'fr') return `${Number(h)} h${m === '00' ? '' : ` ${m}`}`;
  return `${Number(h) % 12 || 12}${m === '00' ? '' : `:${m}`} ${Number(h) < 12 ? 'am' : 'pm'}`;
}

module.exports = { LANGUES, REGIONS, traducteur, estBilingue, localiser, heureLisible };
