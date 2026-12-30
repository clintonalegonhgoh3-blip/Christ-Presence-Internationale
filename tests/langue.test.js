// Vérifie qu'aucune phrase du site n'est oubliée en anglais.
const fs = require('fs');
const path = require('path');
const config = require('../src/config');
const anglais = require('../locales/en.json');
const { PAGES, PAGES_PRIVEES } = require('../src/pages');
const { chargerContenu } = require('../src/services/contenu');
const { estBilingue, localiser, heureLisible } = require('../src/langue');

const lire = (...morceaux) => fs.readFileSync(path.join(config.racine, ...morceaux), 'utf8');
const fichiers = (dossier) => fs.readdirSync(path.join(config.racine, dossier), { recursive: true })
  .filter((f) => /\.(js|ejs)$/.test(f)).map((f) => path.join(dossier, f));
const PHRASE = /'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g;

test('chaque phrase t(…) des pages publiques est traduite', () => {
  const phrases = new Set();
  for (const fichier of [...fichiers('views').filter((f) => !f.includes('admin')), ...fichiers('src')]) {
    for (const [, morceau] of lire(fichier).matchAll(/\bt\(\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g)) phrases.add(morceau.slice(1, -1));
  }
  for (const page of [...PAGES, ...PAGES_PRIVEES]) for (const titre of [page.titre, page.titreMenu]) if (titre) phrases.add(titre);
  expect(phrases.size).toBeGreaterThan(80);
  expect([...phrases].filter((p) => !anglais[p])).toEqual([]);
});

test('chaque message d’erreur montré aux visiteurs est traduit', () => {
  // Phrases terminées par un point dans les fichiers qui produisent ces messages.
  const sources = ['src/routes/formulaires.js', 'src/routes/compte.js', 'src/services/comptes.js', 'src/services/profil.js', 'public/js/formulaire-contact.js'];
  const phrases = sources.flatMap((fichier) => {
    const code = lire(fichier).split('\n').filter((ligne) => !ligne.trim().startsWith('//')).join('\n');
    return [...code.matchAll(PHRASE)].map((m) => m[1] ?? m[2]).filter((p) => /^[A-ZÀ-Ý].* .*\.$/.test(p));
  });
  const { validerMessage } = require('../shared/validation-contact');
  for (const essai of [{}, { nom: 'a'.repeat(101), email: 'faux', message: 'court' }, { message: 'a'.repeat(3001) }]) {
    phrases.push(...Object.values(validerMessage(essai).erreurs));
  }
  expect(phrases.length).toBeGreaterThan(15);
  expect(phrases.filter((p) => !anglais[p])).toEqual([]);
});

test('les textes de content/ ont tous une version anglaise', () => {
  const manquants = [];
  const parcourir = (valeur, chemin) => {
    if (estBilingue(valeur)) { if (!valeur.en.trim()) manquants.push(chemin); } else if (valeur && typeof valeur === 'object') {
      for (const [cle, v] of Object.entries(valeur)) parcourir(v, `${chemin}.${cle}`);
    }
  };
  for (const f of fs.readdirSync(config.dossierContenu)) parcourir(chargerContenu(path.basename(f, '.json')), f);
  expect(manquants).toEqual([]);
});

test('un texte sans anglais s’affiche en français', () => {
  expect(localiser({ a: [{ fr: 'Oui', en: '' }] }, 'en')).toEqual({ a: ['Oui'] });
});

test('les heures suivent l’usage de chaque langue', () => {
  expect(heureLisible('18:30', 'fr')).toBe('18 h 30');
  expect(heureLisible('18:30', 'en')).toBe('6:30 pm');
  expect(heureLisible('00:00', 'en')).toBe('12 am');
});
