// Tests du stockage des messages sur Vercel Blob et du choix du stockage.
// Responsable : BACKEND, tests ajoutés avec le code.
// La plupart des tests utilisent un FAUX client Blob (en mémoire) : aucun compte Vercel
// ni connexion internet n'est nécessaire. Un test facultatif utilise le vrai stockage :
//   TEST_BLOB_REEL=1 node --env-file=.env node_modules/jest/bin/jest.js tests/stockage-blob.test.js
// (il écrit puis supprime quelques fichiers dans un dossier de test du stockage relié).
const request = require('supertest');
const { creerApp } = require('../src/app');
const config = require('../src/config');
const { creerStockageBlob, PREFIXE_BLOB } = require('../src/services/messages');

const messageValide = {
  nom: 'Marie Durand',
  email: 'marie.durand@exemple.fr',
  message: 'Bonjour, à quelle heure commence le culte ?',
};

// Faux client : mêmes fonctions put / list / get que @vercel/blob, mais en mémoire.
function creerFauxClientBlob({ taillePage = 2 } = {}) {
  const objets = new Map();
  const client = {
    objets,
    appelsPut: [],
    async put(chemin, corps, options) {
      client.appelsPut.push({ chemin, options });
      if (objets.has(chemin) && !options.allowOverwrite) throw new Error(`existe déjà : ${chemin}`);
      objets.set(chemin, corps);
      return { pathname: chemin };
    },
    async list({ prefix = '', cursor } = {}) {
      const chemins = [...objets.keys()].filter((c) => c.startsWith(prefix)).sort();
      const debut = cursor ? Number(cursor) : 0;
      const page = chemins.slice(debut, debut + taillePage);
      const suite = debut + taillePage;
      return {
        blobs: page.map((pathname) => ({ pathname })),
        hasMore: suite < chemins.length,
        cursor: suite < chemins.length ? String(suite) : undefined,
      };
    },
    async get(chemin, options) {
      if (options.access !== 'private') throw new Error('accès privé attendu');
      if (!objets.has(chemin)) return null;
      return { statusCode: 200, stream: new Response(objets.get(chemin)).body, headers: {} };
    },
  };
  return client;
}

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('stockage Blob (faux client)', () => {
  test('enregistre un message dans un fichier JSON privé, sans donnée personnelle dans le nom', async () => {
    const client = creerFauxClientBlob();
    const stockage = creerStockageBlob({ client });
    const entree = await stockage.enregistrer(messageValide);

    expect(entree).toMatchObject({ ...messageValide, traite: false });
    expect(entree.id).toBeDefined();
    expect(client.appelsPut).toHaveLength(1);

    const { chemin, options } = client.appelsPut[0];
    expect(chemin.startsWith(PREFIXE_BLOB)).toBe(true);
    expect(chemin.endsWith('.json')).toBe(true);
    expect(chemin).toContain(entree.id);
    expect(chemin.toLowerCase()).not.toContain('marie');
    expect(chemin).not.toContain('exemple.fr');
    expect(options).toMatchObject({ access: 'private', contentType: 'application/json', allowOverwrite: false });
    expect(JSON.parse(client.objets.get(chemin))).toEqual(entree);
  });

  test('relit tous les messages, du plus ancien au plus récent, sur plusieurs pages', async () => {
    const client = creerFauxClientBlob({ taillePage: 2 });
    const stockage = creerStockageBlob({ client });
    const noms = ['Un', 'Deux', 'Trois', 'Quatre', 'Cinq'];
    for (const nom of noms) {
      await stockage.enregistrer({ ...messageValide, nom });
      await new Promise((resoudre) => setTimeout(resoudre, 3)); // dates d'arrivée différentes
    }
    const messages = await stockage.lire();
    expect(messages.map((m) => m.nom)).toEqual(noms);
  });

  test('ne lit que son propre dossier', async () => {
    const client = creerFauxClientBlob();
    client.objets.set('autre/fichier.json', JSON.stringify({ nom: 'Intrus' }));
    const stockage = creerStockageBlob({ client });
    await stockage.enregistrer(messageValide);
    expect((await stockage.lire()).map((m) => m.nom)).toEqual(['Marie Durand']);
  });

  test('signale un fichier de message illisible au lieu de l’ignorer', async () => {
    const client = creerFauxClientBlob();
    client.objets.set(`${PREFIXE_BLOB}2026-01-01_abc.json`, '{pas du json');
    await expect(creerStockageBlob({ client }).lire()).rejects.toThrow(/n'est pas un JSON valide/);
  });

  test('plusieurs messages simultanés donnent autant de fichiers distincts', async () => {
    const client = creerFauxClientBlob();
    const stockage = creerStockageBlob({ client });
    await Promise.all([1, 2, 3, 4, 5, 6].map((n) => stockage.enregistrer({ ...messageValide, nom: `Personne ${n}` })));
    expect(client.objets.size).toBe(6);
    expect(await stockage.lire()).toHaveLength(6);
  });
});

describe('formulaire de contact branché sur le stockage Blob', () => {
  test('POST /api/contact enregistre le message dans le stockage', async () => {
    const client = creerFauxClientBlob();
    const stockage = creerStockageBlob({ client });
    const app = creerApp({ stockage, limiteMessages: 100 });

    const reponse = await request(app).post('/api/contact').send(messageValide);
    expect(reponse.status).toBe(201);
    expect(reponse.body).toEqual({ ok: true });
    expect((await stockage.lire())[0]).toMatchObject(messageValide);
  });

  test('POST /contact (sans JavaScript) enregistre aussi le message', async () => {
    const client = creerFauxClientBlob();
    const stockage = creerStockageBlob({ client });
    const app = creerApp({ stockage, limiteMessages: 100 });

    const reponse = await request(app).post('/contact').type('form').send(messageValide);
    expect(reponse.status).toBe(303);
    expect(await stockage.lire()).toHaveLength(1);
  });

  test('une panne du stockage répond 500 sans montrer le détail technique', async () => {
    const client = creerFauxClientBlob();
    client.put = async () => {
      throw new Error('BLOB_READ_WRITE_TOKEN invalide : vercel_blob_rw_SECRET');
    };
    const app = creerApp({ stockage: creerStockageBlob({ client }), limiteMessages: 100 });

    const reponse = await request(app).post('/api/contact').send(messageValide);
    expect(reponse.status).toBe(500);
    expect(JSON.stringify(reponse.body)).not.toContain('SECRET');
  });

  test('un message refusé par la validation n’écrit rien dans le stockage', async () => {
    const client = creerFauxClientBlob();
    const app = creerApp({ stockage: creerStockageBlob({ client }), limiteMessages: 100 });
    await request(app).post('/api/contact').send({ nom: '', email: 'faux', message: 'court' }).expect(400);
    expect(client.objets.size).toBe(0);
  });
});

describe('choix du stockage (config.analyserStockage)', () => {
  test('sur son ordinateur : fichier, disponible', () => {
    expect(config.analyserStockage({})).toMatchObject({ type: 'fichier', disponible: true, avertissements: [] });
  });

  test('sur Vercel avec un stockage Blob relié : blob, disponible', () => {
    expect(config.analyserStockage({ VERCEL: '1', BLOB_READ_WRITE_TOKEN: 'jeton' })).toMatchObject({
      type: 'blob',
      disponible: true,
      avertissements: [],
    });
  });

  test('sur Vercel sans stockage Blob : fichier impossible, formulaire indisponible, avertissement', () => {
    const analyse = config.analyserStockage({ VERCEL: '1' });
    expect(analyse).toMatchObject({ type: 'fichier', disponible: false });
    expect(analyse.avertissements.join(' ')).toMatch(/Blob/);
  });

  test('blob demandé sans jeton : indisponible, avertissement', () => {
    const analyse = config.analyserStockage({ STOCKAGE_MESSAGES: 'blob' });
    expect(analyse).toMatchObject({ type: 'blob', disponible: false });
    expect(analyse.avertissements.join(' ')).toMatch(/BLOB_READ_WRITE_TOKEN/);
  });

  test('on peut forcer le fichier même quand un jeton existe (essais en local)', () => {
    expect(config.analyserStockage({ STOCKAGE_MESSAGES: 'fichier', BLOB_READ_WRITE_TOKEN: 'jeton' })).toMatchObject({
      type: 'fichier',
      disponible: true,
    });
  });

  test('une valeur inconnue est signalée', () => {
    const analyse = config.analyserStockage({ STOCKAGE_MESSAGES: 'mongo' });
    expect(analyse.type).toBe('fichier');
    expect(analyse.avertissements.join(' ')).toMatch(/STOCKAGE_MESSAGES/);
  });

  test('le jeton n’apparaît jamais dans les avertissements', () => {
    const analyse = config.analyserStockage({ STOCKAGE_MESSAGES: 'mongo', BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_SECRET' });
    expect(analyse.avertissements.join(' ')).not.toContain('SECRET');
  });
});

describe('SDK @vercel/blob', () => {
  test('expose les fonctions utilisées par le stockage (put, list, get)', () => {
    // Si une mise à jour du SDK renomme une fonction, ce test échoue avant la mise en ligne.
    const sdk = require('@vercel/blob');
    expect(typeof sdk.put).toBe('function');
    expect(typeof sdk.list).toBe('function');
    expect(typeof sdk.get).toBe('function');
    expect(typeof sdk.del).toBe('function');
  });
});

// Test facultatif avec le VRAI stockage Blob (voir l'en-tête du fichier).
const avecVraiStockage = process.env.TEST_BLOB_REEL === '1' && process.env.BLOB_READ_WRITE_TOKEN;
(avecVraiStockage ? describe : describe.skip)('vrai stockage Vercel Blob (TEST_BLOB_REEL=1)', () => {
  test('écrit, relit puis supprime un message de test', async () => {
    const sdk = require('@vercel/blob');
    const prefixe = `tests-automatiques-${Date.now()}/`;
    const stockage = creerStockageBlob({ prefixe });
    const entree = await stockage.enregistrer({ nom: 'Test Automatique', email: 'test@exemple.fr', message: 'Message de test du backend.' });
    try {
      const messages = await stockage.lire();
      expect(messages).toHaveLength(1);
      expect(messages[0]).toEqual(entree);
    } finally {
      const { blobs } = await sdk.list({ prefix: prefixe });
      await sdk.del(blobs.map((b) => b.url));
    }
  }, 30000);
});
