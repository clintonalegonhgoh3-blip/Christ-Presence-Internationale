// Protections de l'espace des responsables : code, blocage, durée, mot de passe redemandé, journal.
const request = require('supertest');
const { creerApp, verifierAdresseAdmin } = require('../src/app');
const comptes = require('../src/services/comptes');
const codes = require('../src/services/code');
const { preparerTest, connecte, MOT_DE_PASSE } = require('./aide/application');

let base;
let app;
let chef;
let cookie;
beforeAll(async () => { ({ base, app } = await preparerTest()); });
beforeEach(async () => {
  await base.executer('delete from membres; delete from tentatives; delete from contenus; delete from journal;');
  ({ membre: chef, cookie } = await connecte(base, { nom: 'Chef Test', courriel: 'chef@exemple.com', role: 'responsable', statut: 'confirme' }));
});
afterAll(() => base.fermer());

const lire = (chemin, c = cookie) => request(app).get(chemin).set('Cookie', c);
const envoyer = (chemin, donnees = {}, c = cookie, a = app) => request(a).post(chemin).type('form').set('Cookie', c).send(donnees);
const cookieDe = (reponse) => reponse.headers['set-cookie'].at(-1).split(';')[0];
const seConnecter = async () => cookieDe(await envoyer('/connexion', { courriel: 'chef@exemple.com', mot_de_passe: MOT_DE_PASSE }, '').expect(303).expect('location', '/connexion/code'));
const actions = async () => (await base.requete('select action from journal order by le')).map((l) => l.action);

async function installer() {
  const attente = await seConnecter();
  const { text } = await lire('/connexion/code', attente).expect(200);
  const cle = /secret=([A-Z2-7]{32})/.exec(text)[1];
  const reponse = await envoyer('/connexion/code', { code: codes.codePour(cle, codes.pasActuel()) }, attente).expect(200);
  return { cle, attente, session: cookieDe(reponse), secours: [...reponse.text.matchAll(/<li>([A-Z2-7]{5}-[A-Z2-7]{5})<\/li>/g)].map((m) => m[1]) };
}

test('le calcul du code suit la norme RFC 6238', () => {
  const cle = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  expect(codes.codePour(cle, codes.pasActuel(59_000))).toBe('287082');
  expect(codes.codePour(cle, codes.pasActuel(1111111109_000))).toBe('081804');
  expect(codes.verifierCode(cle, '287082', 59_000 + 30_000)).toBe(1);
  expect(codes.verifierCode(cle, '287082', 59_000 + 90_000)).toBeNull();
});

test('le mot de passe seul n’ouvre ni l’espace des responsables ni le compte', async () => {
  const attente = await seConnecter();
  await lire('/admin', attente).expect(303).expect('location', '/connexion/code');
  await lire('/mon-espace', attente).expect(303).expect('location', '/connexion/code');
  await envoyer('/mon-espace/profil', { nom: 'Pirate' }, attente).expect(303);
  await envoyer(`/admin/membres/${chef.id}/supprimer`, { mot_de_passe_actuel: MOT_DE_PASSE }, attente).expect(303);
  expect((await comptes.trouverMembre(base, chef.id)).nom).toBe('Chef Test');
});

test('installation, puis connexion : un code ne sert qu’une fois et le jeton d’attente est fermé', async () => {
  const { cle, attente, session, secours } = await installer();
  expect(secours).toHaveLength(10);
  await lire('/admin', session).expect(200);
  await lire('/admin', attente).expect(303).expect('location', '/connexion');
  const suivante = await seConnecter();
  expect((await lire('/connexion/code', suivante)).text).not.toContain('secret=');
  const { code_dernier_pas: pas } = await comptes.trouverMembre(base, chef.id);
  await envoyer('/connexion/code', { code: codes.codePour(cle, pas) }, suivante).expect(401);
  await envoyer('/connexion/code', { code: codes.codePour(cle, pas + 1) }, suivante).expect(303).expect('location', '/admin');
});

test('un code de secours ne sert qu’une fois', async () => {
  const { secours } = await installer();
  await envoyer('/connexion/code', { code: secours[0].toLowerCase() }, await seConnecter()).expect(303);
  await envoyer('/connexion/code', { code: secours[0] }, await seConnecter()).expect(401);
  expect(await actions()).toEqual(expect.arrayContaining(['Code à 6 chiffres installé', 'Connexion avec un code de secours', 'Code à 6 chiffres refusé']));
});

test('les essais de code sont limités', async () => {
  const limitee = creerApp({ base, limiteConnexions: 2 });
  await installer();
  await base.executer('delete from tentatives');
  const attente = await seConnecter();
  await envoyer('/connexion/code', { code: '000000' }, attente, limitee).expect(401);
  await envoyer('/connexion/code', { code: '000000' }, attente, limitee).expect(401);
  await envoyer('/connexion/code', { code: '000000' }, attente, limitee).expect(429);
});

test('changer de connexion internet ne contourne pas le blocage des essais', async () => {
  const limitee = creerApp({ base, limiteConnexions: 2 });
  limitee.set('trust proxy', 1);
  const essayer = (ip, mdp) => request(limitee).post('/connexion').set('X-Forwarded-For', ip).type('form').send({ courriel: 'chef@exemple.com', mot_de_passe: mdp });
  for (const n of [1, 2, 3, 4]) await essayer(`10.0.0.${n}`, 'faux').expect(401);
  await essayer('10.0.0.5', MOT_DE_PASSE).expect(429);
  expect((await actions()).filter((a) => a === 'Mot de passe refusé à la connexion')).toHaveLength(4);
});

test('un responsable est déconnecté après 2 heures sans activité et après 24 heures, pas un membre', async () => {
  const { cookie: membre } = await connecte(base);
  await base.executer("update sessions set vu_le = now() - interval '110 minutes'");
  await lire('/admin').expect(200);
  await base.executer("update sessions set vu_le = now() - interval '121 minutes'");
  await lire('/admin').expect(303).expect('location', '/connexion');
  await base.executer("update sessions set vu_le = now(), cree_le = now() - interval '25 hours'");
  await lire('/admin').expect(303);
  await lire('/mon-espace', membre).expect(200);
});

test('les actions graves redemandent le mot de passe', async () => {
  const { membre } = await connecte(base);
  const fiche = { nom: membre.nom, courriel: membre.courriel, statut: 'confirme' };
  await envoyer(`/admin/membres/${membre.id}`, { ...fiche, role: 'responsable' }).expect(400);
  await envoyer(`/admin/membres/${membre.id}/lien`).expect(400);
  await envoyer(`/admin/membres/${membre.id}/supprimer`, { mot_de_passe_actuel: 'faux' }).expect(400);
  await envoyer(`/admin/membres/${chef.id}/code`).expect(400);
  await envoyer(`/admin/membres/${chef.id}`, { nom: chef.nom, courriel: 'autre@exemple.com', role: 'responsable' }).expect(400);
  expect((await comptes.trouverMembre(base, membre.id)).role).toBe('membre');
  // Une modification simple ne le demande pas.
  await envoyer(`/admin/membres/${membre.id}`, { ...fiche, role: 'membre' }).expect(303);
  await envoyer(`/admin/membres/${membre.id}`, { ...fiche, role: 'responsable', mot_de_passe_actuel: MOT_DE_PASSE }).expect(303);
  expect((await comptes.trouverMembre(base, membre.id)).role).toBe('responsable');
});

test('un membre nommé responsable doit se reconnecter avec un code', async () => {
  const { membre } = await connecte(base);
  const session = `cpi_session=${await comptes.ouvrirSession(base, membre.id)}`;
  await base.requete("update membres set role = 'responsable' where id = $1", [membre.id]);
  await lire('/admin', session).expect(303).expect('location', '/connexion/code');
});

test('changer un numéro de don demande le mot de passe et garde la saisie en cas de refus', async () => {
  const version = async () => /name="version" value="([^"]+)"/.exec((await lire('/admin/textes/dons')).text)[1];
  const saisie = { version: await version(), 'moyens.0.numero': '+228 12 34 56 78' };
  const refus = await envoyer('/admin/textes/dons', saisie).expect(400);
  expect(refus.text).toContain('+228 12 34 56 78');
  expect(await base.requete('select nom from contenus')).toHaveLength(0);
  await envoyer('/admin/textes/dons', { ...saisie, action: 'retirer:moyens.1' }).expect(400);
  await envoyer('/admin/textes/dons', { version: await version(), 'introduction.fr': 'Merci' }).expect(303);
  await envoyer('/admin/textes/dons', { ...saisie, version: await version(), mot_de_passe_actuel: MOT_DE_PASSE }).expect(303);
  expect(await actions()).toEqual(['Textes modifiés', 'Numéros de don modifiés']);
});

test('téléphone perdu : le code est remis à zéro et les connexions sont fermées', async () => {
  const { session } = await installer();
  await envoyer(`/admin/membres/${chef.id}/code`, { mot_de_passe_actuel: MOT_DE_PASSE }).expect(303);
  await lire('/admin', session).expect(303);
  expect((await lire('/connexion/code', await seConnecter())).text).toContain('secret=');
});

test('le journal montre qui a fait quoi, sans garder le nom d’un membre supprimé', async () => {
  const { membre } = await connecte(base, { nom: 'Kossi Parti', courriel: 'k@exemple.com' });
  await envoyer(`/admin/membres/${membre.id}/lien`, { mot_de_passe_actuel: MOT_DE_PASSE }).expect(200);
  expect((await lire('/admin/journal')).text).toContain('Lien de connexion créé : Kossi Parti');
  await envoyer(`/admin/membres/${membre.id}/supprimer`, { mot_de_passe_actuel: MOT_DE_PASSE }).expect(303);
  const { text } = await lire('/admin/journal');
  expect(text).toContain('Chef Test');
  expect(text).toContain('Membre supprimé');
  expect(text).not.toContain('Kossi Parti');
});

test('en production, l’adresse secrète est obligatoire et ne peut pas être une page du site', () => {
  expect(() => verifierAdresseAdmin('/admin', true)).toThrow('ADRESSE_ADMIN');
  expect(() => verifierAdresseAdmin('/horaires-activites', true)).toThrow();
  expect(() => verifierAdresseAdmin('/Adresse avec espace', true)).toThrow();
  expect(() => verifierAdresseAdmin('/porte-du-jardin-42', true)).not.toThrow();
});

test('avec une adresse secrète, /admin est une page introuvable et seuls les responsables voient l’adresse', async () => {
  const secrete = 'porte-du-jardin-42';
  process.env.ADRESSE_ADMIN = secrete;
  let cachee;
  jest.isolateModules(() => { cachee = require('../src/app').creerApp({ base, limiteConnexions: 100 }); });
  delete process.env.ADRESSE_ADMIN;
  const { cookie: simple } = await connecte(base);
  const voir = (chemin, c) => request(cachee).get(chemin).set('Cookie', c);
  for (const c of ['', simple, cookie]) {
    const reponse = await voir('/admin', c).expect(404);
    expect(reponse.text).not.toContain(secrete);
  }
  const refus = await voir(`/${secrete}`, simple).expect(404);
  expect(refus.text).toBe((await voir('/inconnu', simple)).text);
  const menu = await voir(`/${secrete}`, cookie).expect(200);
  expect(menu.text).toContain(`href="/${secrete}/membres"`);
  expect(menu.text).not.toContain('"/admin');
  expect((await voir('/mon-espace', cookie)).text).toContain(`href="/${secrete}"`);
  expect((await voir('/mon-espace', simple)).text).not.toContain(secrete);
  for (const chemin of ['/', '/connexion', '/robots.txt', '/sw.js']) expect((await voir(chemin, '')).text).not.toContain(secrete);
});

test('la première adresse remplace l’adresse d’exemple, même après activation', async () => {
  const { ouvrirPremierAcces } = comptes;
  await base.executer('delete from membres');
  await ouvrirPremierAcces(base, 'code-secret');
  await ouvrirPremierAcces(base, 'code-secret', 'Vrai@exemple.com');
  await ouvrirPremierAcces(base, 'code-secret', 'Vrai@exemple.com');
  expect(await base.requete('select courriel, role from membres')).toEqual([{ courriel: 'vrai@exemple.com', role: 'responsable' }]);
  await envoyer('/activer', { jeton: 'code-secret', mot_de_passe: MOT_DE_PASSE }, '').expect(303);
});
