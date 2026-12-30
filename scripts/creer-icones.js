// Crée les icônes de l'application à partir du symbole provisoire (croix dorée sur fond nuit).
//   node scripts/creer-icones.js
// À relancer si le symbole change. Demande Playwright (absent des dépendances du projet).
const path = require('path');
const { chromium } = require('playwright');

const croix = '<rect x="14" y="6" width="4" height="20" rx="1.2" fill="#e3ab3f"/><rect x="9" y="11.5" width="14" height="4" rx="1.2" fill="#e3ab3f"/>';
const ronde = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="#1c1f45"/>${croix}</svg>`;
// Fond plein : le téléphone découpe lui-même la forme de l'icône.
const pleine = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 40 40"><rect x="-4" y="-4" width="40" height="40" fill="#1c1f45"/>${croix}</svg>`;

(async () => {
  const navigateur = await chromium.launch();
  for (const [nom, taille, svg] of [['icone-192', 192, ronde], ['icone-512', 512, ronde], ['icone-masque-512', 512, pleine], ['icone-apple', 180, pleine]]) {
    const page = await navigateur.newPage({ viewport: { width: taille, height: taille } });
    await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`);
    await page.screenshot({ path: path.join(__dirname, '..', 'public', 'img', `${nom}.png`), omitBackground: true });
  }
  await navigateur.close();
})();
