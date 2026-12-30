// Tests des pages du site (routes, menu, pied de page, sécurité).
// Responsable : TESTS
const request = require('supertest');
const { PAGES, adresse } = require('../src/pages');
const { echapper } = require('../src/rendu');
const { preparerTest } = require('./aide/application');

let base;
let app;
beforeAll(async () => { ({ base, app } = await preparerTest()); });
afterAll(() => base.fermer());

describe('pages du site', () => {
  test.each(PAGES.map((p) => [p.chemin, p]))('GET %s répond 200 en HTML', async (chemin, page) => {
    const reponse = await request(app).get(chemin);
    expect(reponse.status).toBe(200);
    expect(reponse.headers['content-type']).toMatch(/text\/html/);
    expect(reponse.text).toMatch(/<html lang="fr"/);
    expect(reponse.text).toMatch(/<title>[^<]+<\/title>/);
    if (page.titre) expect(reponse.text).toContain(echapper(page.titre));
  });

  test.each(PAGES.filter((p) => p.titreMenu).map((p) => [p.chemin, p.id]))(
    'le lien de %s est marqué comme page active dans le menu',
    async (chemin) => {
      const reponse = await request(app).get(chemin);
      expect(reponse.text).toMatch(new RegExp(`href="${chemin}" aria-current="page"`));
    }
  );

  test('chaque page a un menu, un pied de page et les boutons Nous rendre visite / Nous contacter', async () => {
    for (const page of PAGES) {
      const { text } = await request(app).get(page.chemin);
      expect(text).toContain('id="menu-principal"');
      expect(text).toContain('class="pied"');
      expect(text).toContain('Nous rendre visite');
      expect(text).toContain('Nous contacter');
    }
  });

  test('l’accueil propose de découvrir les prochaines activités', async () => {
    const { text } = await request(app).get('/');
    expect(text).toContain('Découvrir les prochaines activités');
    expect(text).toContain('href="/horaires-activites"');
  });

  test('l’accueil propose d’installer l’application', async () => {
    expect((await request(app).get('/')).text).toMatch(/bloc-installation[\s\S]*href="\/installer"/);
    expect((await request(app).get('/en')).text).toMatch(/bloc-installation[\s\S]*href="\/en\/install"/);
  });

  test('la page contact contient le formulaire avec nom, courriel et message', async () => {
    const { text } = await request(app).get('/contact');
    expect(text).toContain('data-formulaire-contact');
    expect(text).toMatch(/<label for="nom">/);
    expect(text).toMatch(/<label for="email">/);
    expect(text).toMatch(/<label for="message">/);
  });

  test.each(PAGES.map((p) => [adresse(p.id, 'en'), p]))('GET %s répond 200 en anglais', async (chemin, page) => {
    const { text } = await request(app).get(chemin).expect(200);
    expect(text).toMatch(/<html lang="en"/);
    expect(text).toContain('Contact us');
    expect(text).not.toContain('Nous contacter');
    // Le lien de langue mène à la même page en français.
    expect(text).toContain(`href="${page.chemin}" lang="fr"`);
  });

  test('les événements et prédications provisoires s’affichent dans les deux langues', async () => {
    expect((await request(app).get('/enseignements')).text).toContain('Apprendre à prier');
    expect((await request(app).get('/en/sermons')).text).toContain('Learning to pray');
  });

  test('un numéro de don provisoire n’est jamais affiché', async () => {
    const { text } = await request(app).get('/dons');
    expect(text).toContain('N&#39;envoyez pas d&#39;argent');
    expect(text).not.toContain('data-copier');
    expect(text).not.toMatch(/<p class="don__numero">[^<]*\d/);
  });

  test('une adresse inconnue renvoie la page 404', async () => {
    const reponse = await request(app).get('/cette-page-n-existe-pas');
    expect(reponse.status).toBe(404);
    expect(reponse.text).toContain('Page introuvable');
  });
});

describe('application installable', () => {
  test.each(['manifest', 'manifest-en'])('%s.webmanifest et ses icônes existent', async (nom) => {
    const reponse = await request(app).get(`/${nom}.webmanifest`).expect(200);
    const manifeste = JSON.parse(reponse.text ?? reponse.body.toString());
    for (const icone of manifeste.icons) await request(app).get(icone.src).expect(200);
    for (const raccourci of [...manifeste.shortcuts, { url: manifeste.start_url }]) await request(app).get(raccourci.url).expect(200);
  });

  test('tous les fichiers gardés hors connexion existent', async () => {
    const { text } = await request(app).get('/sw.js').expect(200);
    const chemins = text.slice(text.indexOf('const DE_BASE'), text.indexOf('];')).match(/'\/[^']*'/g);
    for (const chemin of [...chemins, "'/hors-ligne'", "'/en/hors-ligne'"]) await request(app).get(chemin.slice(1, -1)).expect(200);
  });
});

describe('sécurité', () => {
  test('les en-têtes de sécurité sont présents', async () => {
    const reponse = await request(app).get('/');
    expect(reponse.headers['content-security-policy']).toBeDefined();
    expect(reponse.headers['x-content-type-options']).toBe('nosniff');
    expect(reponse.headers['x-powered-by']).toBeUndefined();
  });

  test('les fichiers CSS et JavaScript sont servis', async () => {
    await request(app).get('/css/base.css').expect(200);
    await request(app).get('/js/formulaire-contact.js').expect(200);
    await request(app).get('/js/shared/validation-contact.js').expect(200);
  });
});
