// Tests de la sécurité du formulaire de contact et de la configuration du serveur.
// Responsable : BACKEND, tests ajoutés avec le code (les tests de base sont dans contact.test.js).
const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const { creerApp } = require('../src/app');
const { lireMessages } = require('../src/services/messages');
const { validerMessage } = require('../shared/validation-contact');
const config = require('../src/config');

const messageValide = {
  nom: 'Marie Durand',
  email: 'marie.durand@exemple.fr',
  message: 'Bonjour, à quelle heure commence le culte ?',
};

let dossierTemporaire;
let fichierMessages;

beforeEach(() => {
  dossierTemporaire = fs.mkdtempSync(path.join(os.tmpdir(), 'cpi-securite-'));
  fichierMessages = path.join(dossierTemporaire, 'messages.json');
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  fs.rmSync(dossierTemporaire, { recursive: true, force: true });
  jest.restoreAllMocks();
});

describe('erreurs causées par le visiteur', () => {
  const app = () => creerApp({ fichierMessages, limiteMessages: 100 });

  test('un JSON illisible répond 400 (et non 500) sans recopier son contenu dans les journaux', async () => {
    const reponse = await request(app())
      .post('/api/contact')
      .set('Content-Type', 'application/json')
      .send('{"nom":"Secret Personne", pas du json');
    expect(reponse.status).toBe(400);
    expect(reponse.body.ok).toBe(false);
    const journaux = [...console.warn.mock.calls, ...console.error.mock.calls].flat().join(' ');
    expect(journaux).not.toContain('Secret Personne');
  });

  test('un envoi trop volumineux répond 413', async () => {
    const reponse = await request(app())
      .post('/api/contact')
      .send({ ...messageValide, message: 'a'.repeat(30000) });
    expect(reponse.status).toBe(413);
    expect(reponse.body.ok).toBe(false);
  });

  test('une adresse /api/ inconnue répond en JSON 404', async () => {
    const reponse = await request(app()).get('/api/inconnu');
    expect(reponse.status).toBe(404);
    expect(reponse.headers['content-type']).toMatch(/json/);
  });

  test('une vraie panne du serveur répond 500 sans montrer le détail', async () => {
    // Le « fichier » de messages est en réalité un dossier : l'écriture échoue.
    const appCassee = creerApp({ fichierMessages: dossierTemporaire, limiteMessages: 100 });
    const reponse = await request(appCassee).post('/api/contact').send(messageValide);
    expect(reponse.status).toBe(500);
    expect(JSON.stringify(reponse.body)).not.toMatch(/EISDIR|EPERM|EACCES|at /);
  });
});

describe('limite de messages', () => {
  test('les envois refusés ne consomment pas le quota du visiteur', async () => {
    const app = creerApp({ fichierMessages, limiteMessages: 2 });
    for (let i = 0; i < 4; i += 1) {
      await request(app).post('/api/contact').send({ nom: '', email: 'faux', message: 'court' }).expect(400);
    }
    await request(app).post('/api/contact').send(messageValide).expect(201);
    await request(app).post('/api/contact').send(messageValide).expect(201);
    await request(app).post('/api/contact').send(messageValide).expect(429);
  });

  test('derrière un proxy, chaque visiteur a son propre quota (trust proxy)', async () => {
    const app = creerApp({ fichierMessages, limiteMessages: 1, trustProxy: 1 });
    await request(app).post('/api/contact').set('X-Forwarded-For', '203.0.113.1').send(messageValide).expect(201);
    await request(app).post('/api/contact').set('X-Forwarded-For', '203.0.113.2').send(messageValide).expect(201);
    await request(app).post('/api/contact').set('X-Forwarded-For', '203.0.113.1').send(messageValide).expect(429);
  });
});

describe('stockage indisponible (Vercel sans stockage durable)', () => {
  const app = () => creerApp({ fichierMessages, limiteMessages: 100, stockageDisponible: false });

  test('l’API répond 503 avec un message clair et n’écrit rien', async () => {
    const reponse = await request(app()).post('/api/contact').send(messageValide);
    expect(reponse.status).toBe(503);
    expect(reponse.body.erreur).toMatch(/pas encore activée/);
    expect(fs.existsSync(fichierMessages)).toBe(false);
  });

  test('le formulaire sans JavaScript réaffiche la page avec le message', async () => {
    const reponse = await request(app()).post('/contact').type('form').send(messageValide);
    expect(reponse.status).toBe(503);
    expect(reponse.text).toContain('pas encore activée');
  });

  test('les robots du champ piège restent ignorés comme avant', async () => {
    const reponse = await request(app()).post('/api/contact').send({ ...messageValide, site_web: 'x' });
    expect(reponse.status).toBe(201);
  });
});

describe('enregistrement des messages', () => {
  test('le fichier reste un JSON complet et sans fichier temporaire après plusieurs envois', async () => {
    const app = creerApp({ fichierMessages, limiteMessages: 100 });
    await Promise.all(
      [1, 2, 3, 4, 5, 6].map((n) => request(app).post('/api/contact').send({ ...messageValide, nom: `Personne ${n}` }))
    );
    expect(await lireMessages(fichierMessages)).toHaveLength(6);
    expect(fs.readdirSync(dossierTemporaire)).toEqual(['messages.json']);
  });
});

describe('validation : champs détournés', () => {
  test('un nom ou un courriel qui n’est pas un texte est refusé', () => {
    const resultat = validerMessage({ nom: { a: 1 }, email: ['x@exemple.fr'], message: messageValide.message });
    expect(Object.keys(resultat.erreurs).sort()).toEqual(['email', 'nom']);
    expect(validerMessage({ ...messageValide, nom: 12345 }).erreurs.nom).toBeDefined();
  });

  test('un retour à la ligne dans le nom ou le courriel (injection d’en-têtes) est refusé', () => {
    expect(validerMessage({ ...messageValide, nom: 'Marie\r\nBcc: pirate@exemple.fr' }).erreurs.nom).toBeDefined();
    expect(validerMessage({ ...messageValide, email: 'a@exemple.fr\nBcc: b@exemple.fr' }).erreurs.email).toBeDefined();
  });

  test('les retours à la ligne du message sont gardés, les caractères de contrôle retirés', () => {
    const { valeurs } = validerMessage({ ...messageValide, message: 'Bonjour\r\nMerci\u0000 beaucoup' });
    expect(valeurs.message).toBe('Bonjour\nMerci beaucoup');
  });

  test('un message de 3 000 caractères avec retours à la ligne « \\r\\n » est accepté', () => {
    const ligne = 'a'.repeat(98);
    const message = Array.from({ length: 30 }, () => ligne).join('\r\n'); // 30 × 98 + 29 = 2 969 caractères
    expect(validerMessage({ ...messageValide, message }).valide).toBe(true);
  });
});

describe('configuration', () => {
  test('signale les réglages invalides', () => {
    const avertissements = config.verifierConfiguration({ PORT: 'abc', LIMITE_MESSAGES: '-3', NODE_ENV: 'prod' });
    expect(avertissements).toHaveLength(3);
    expect(avertissements.join(' ')).toMatch(/PORT/);
    expect(avertissements.join(' ')).toMatch(/LIMITE_MESSAGES/);
    expect(avertissements.join(' ')).toMatch(/NODE_ENV/);
  });

  test('ne signale rien quand tout est correct ou absent', () => {
    expect(config.verifierConfiguration({})).toEqual([]);
    expect(config.verifierConfiguration({ PORT: '8080', LIMITE_MESSAGES: '10', NODE_ENV: 'production' })).toEqual([]);
  });
});
