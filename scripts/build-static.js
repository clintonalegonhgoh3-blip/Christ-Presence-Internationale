// Export statique : génère les pages publiques en fichiers HTML dans le dossier dist/.
//   npm run build
// Utile pour montrer un aperçu du site sans serveur (ouvrir dist/index.html).
// Les pages utilisent les textes de content/. Les formulaires n'envoient rien et les
// comptes n'existent pas : le vrai site a besoin du serveur (npm start).
// Responsable : INTÉGRATION (chef de projet)
const fs = require('fs');
const path = require('path');
const ejs = require('ejs');
const config = require('../src/config');
const { PAGES } = require('../src/pages');
const { LANGUES, traducteur } = require('../src/langue');
const { chargerContenu } = require('../src/services/contenu');
const { versLigne } = require('../src/base');
const { donneesPage } = require('../src/rendu');

const dossierSortie = path.join(config.racine, 'dist');

async function construire() {
  fs.rmSync(dossierSortie, { recursive: true, force: true });
  fs.mkdirSync(dossierSortie, { recursive: true });
  fs.cpSync(config.dossierPublic, dossierSortie, { recursive: true });
  fs.cpSync(config.dossierPartage, path.join(dossierSortie, 'js', 'shared'), { recursive: true });

  const noms = ['site', ...PAGES.map((p) => p.contenu).filter(Boolean)];
  const contenus = Object.fromEntries(noms.map((nom) => [nom, chargerContenu(nom)]));
  const sources = {
    contenus,
    evenements: contenus.activites.evenements.map(versLigne),
    predications: contenus.enseignements.predications.map(versLigne),
  };
  const ecrire = async (fichier, vue, page, options) => {
    const html = await ejs.renderFile(path.join(config.dossierVues, `${vue}.ejs`), donneesPage(page, sources, { statique: true, ...options }), {
      views: [config.dossierVues],
    });
    fs.writeFileSync(path.join(dossierSortie, fichier), html);
    console.log(`  ✓ ${fichier}`);
  };

  for (const langue of LANGUES) {
    const prefixe = langue === 'fr' ? '' : `${langue}-`;
    for (const page of PAGES) await ecrire(`${prefixe}${page.fichier}`, page.vue, page.id, { langue });
    await ecrire(`${prefixe}404.html`, '404', 'accueil', { langue, extra: { titrePage: traducteur(langue)('Page introuvable'), pageActive: null } });
  }
  console.log(`Site exporté dans ${path.relative(process.cwd(), dossierSortie) || 'dist'}/`);
}

construire().catch((erreur) => {
  console.error(erreur);
  process.exit(1);
});
