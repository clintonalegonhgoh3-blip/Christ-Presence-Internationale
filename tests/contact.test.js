// Tests de la réception des messages (API /api/contact et formulaire /contact).
// Responsable : TESTS (avec le BACKEND)
const request = require('supertest');
const { creerApp } = require('../src/app');
const { lireBoite } = require('../src/services/messages');
const { preparerTest } = require('./aide/application');

const messageValide = {
  nom: 'Marie Durand',
  email: 'marie.durand@exemple.fr',
  message: 'Bonjour, à quelle heure commence le culte ?',
};

let base;
let app;
const lireMessages = () => lireBoite(base, 'messages');

beforeAll(async () => { ({ base, app } = await preparerTest()); });
beforeEach(() => base.executer('delete from messages; delete from tentatives;'));
afterAll(() => base.fermer());

describe('POST /api/contact', () => {
  test('enregistre un message valide et répond 201', async () => {
    const reponse = await request(app).post('/api/contact').send(messageValide);
    expect(reponse.status).toBe(201);
    expect(reponse.body).toEqual({ ok: true });

    const messages = await lireMessages();
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ ...messageValide, traite: false });
    expect(messages[0].id).toBeDefined();
    expect(messages[0].recu_le).toBeDefined();
  });

  test('refuse un message invalide avec les erreurs de chaque champ', async () => {
    const reponse = await request(app).post('/api/contact').send({ nom: '', email: 'faux', message: 'court' });
    expect(reponse.status).toBe(400);
    expect(Object.keys(reponse.body.erreurs).sort()).toEqual(['email', 'message', 'nom']);
    expect(await lireMessages()).toHaveLength(0);
  });

  test('ignore les robots qui remplissent le champ piège', async () => {
    const reponse = await request(app).post('/api/contact').send({ ...messageValide, site_web: 'http://spam.example' });
    expect(reponse.status).toBe(201);
    expect(await lireMessages()).toHaveLength(0);
  });

  test('ne garde que les champs attendus', async () => {
    await request(app).post('/api/contact').send({ ...messageValide, admin: true }).expect(201);
    const [message] = await lireMessages();
    expect(message.admin).toBeUndefined();
  });

  test('enregistre correctement plusieurs messages envoyés en même temps', async () => {
    await Promise.all(
      [1, 2, 3, 4, 5].map((n) =>
        request(app).post('/api/contact').send({ ...messageValide, nom: `Personne ${n}` })
      )
    );
    expect(await lireMessages()).toHaveLength(5);
  });

  test('limite le nombre de messages par visiteur', async () => {
    const appLimitee = creerApp({ base, limiteMessages: 2 });
    await request(appLimitee).post('/api/contact').send(messageValide).expect(201);
    await request(appLimitee).post('/api/contact').send(messageValide).expect(201);
    const reponse = await request(appLimitee).post('/api/contact').send(messageValide);
    expect(reponse.status).toBe(429);
    expect(reponse.body.erreur).toMatch(/Réessayez/);
  });
});

describe('envois incorrects', () => {
  test('un JSON illisible répond 400, un envoi trop gros 413', async () => {
    await request(app).post('/api/contact').type('json').send('{"nom":').expect(400);
    await request(app).post('/api/contact').send({ ...messageValide, message: 'a'.repeat(30000) }).expect(413);
  });

  test('un formulaire envoyé depuis un autre site est refusé', async () => {
    await request(app).post('/contact').set('Sec-Fetch-Site', 'cross-site').type('form').send(messageValide).expect(403);
    await request(app).post('/contact').set('Origin', 'https://pirate.example').type('form').send(messageValide).expect(403);
    expect(await lireMessages()).toHaveLength(0);
  });

  test('les erreurs sont traduites en anglais', async () => {
    const reponse = await request(app).post('/en/api/contact').send({ ...messageValide, nom: '' });
    expect(reponse.body.erreurs.nom).toBe('Enter your name.');
  });

  test('une faute de frappe ne consomme pas la limite d’envois', async () => {
    const appLimitee = creerApp({ base, limiteMessages: 1 });
    await request(appLimitee).post('/api/contact').send({ ...messageValide, email: 'faux' }).expect(400);
    await request(appLimitee).post('/api/contact').send(messageValide).expect(201);
  });
});

describe('POST /contact (formulaire sans JavaScript)', () => {
  test('redirige vers la confirmation après un envoi valide', async () => {
    const reponse = await request(app).post('/contact').type('form').send(messageValide);
    expect(reponse.status).toBe(303);
    expect(reponse.headers.location).toBe('/contact?envoye=1#formulaire');
    expect(await lireMessages()).toHaveLength(1);
  });

  test('réaffiche le formulaire avec les erreurs et les valeurs saisies', async () => {
    const reponse = await request(app)
      .post('/contact')
      .type('form')
      .send({ nom: 'Marie', email: 'pas-une-adresse', message: messageValide.message });
    expect(reponse.status).toBe(400);
    expect(reponse.text).toContain('Vérifiez votre adresse courriel');
    expect(reponse.text).toContain('value="Marie"');
  });

  test('la page de confirmation affiche le message de remerciement', async () => {
    const { text } = await request(app).get('/contact?envoye=1');
    expect(text).toMatch(/<div class="confirmation" id="confirmation" tabindex="-1"\s*>/);
    expect(text).toContain('Merci pour votre message');
  });

  test('le texte saisi est échappé (pas d’injection de code dans la page)', async () => {
    const reponse = await request(app)
      .post('/contact')
      .type('form')
      .send({ nom: '<script>alert(1)</script>', email: 'faux', message: 'court' });
    expect(reponse.text).not.toContain('<script>alert(1)</script>');
    expect(reponse.text).toContain('&lt;script&gt;');
  });
});
