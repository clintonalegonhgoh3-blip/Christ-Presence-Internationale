// Comptes des membres : inscription, connexion, profil, suppression.
const request = require('supertest');
const { creerApp } = require('../src/app');
const comptes = require('../src/services/comptes');
const { preparerTest, connecte, MOT_DE_PASSE } = require('./aide/application');

let base;
let app;
beforeAll(async () => { ({ base, app } = await preparerTest()); });
beforeEach(() => base.executer('delete from membres; delete from tentatives;'));
afterAll(() => base.fermer());

const envoyer = (chemin, donnees, cookie = '') => request(app).post(chemin).type('form').set('Cookie', cookie).send(donnees);
const inscription = { nom: 'Kossi Test', courriel: 'Kossi@Exemple.com', telephone: '+228 90 00 00 00', mot_de_passe: MOT_DE_PASSE, accord: 'oui' };

test('l’inscription crée un simple membre à confirmer et le connecte', async () => {
  const reponse = await envoyer('/inscription', { ...inscription, role: 'responsable', statut: 'confirme' });
  expect(reponse.status).toBe(303);
  expect(reponse.headers['set-cookie'][0]).toMatch(/HttpOnly.*SameSite=Lax/i);
  const membre = await comptes.trouverParCourriel(base, 'kossi@exemple.com');
  expect(membre).toMatchObject({ role: 'membre', statut: 'a_confirmer', nom: 'Kossi Test' });
  expect(membre.mot_de_passe).not.toContain(MOT_DE_PASSE);
  const espace = await request(app).get('/mon-espace').set('Cookie', reponse.headers['set-cookie'][0].split(';')[0]);
  expect(espace.text).toContain('Kossi Test');
  expect(espace.headers['cache-control']).toBe('no-store');
});

test('l’inscription refuse un mot de passe court, l’absence d’accord et une adresse déjà prise', async () => {
  await envoyer('/inscription', { ...inscription, mot_de_passe: 'court' }).expect(400);
  await envoyer('/inscription', { ...inscription, accord: '' }).expect(400);
  await envoyer('/inscription', inscription).expect(303);
  await envoyer('/inscription', { ...inscription, nom: 'Autre' }).expect(409);
  expect(await base.requete('select nom from membres')).toEqual([{ nom: 'Kossi Test' }]);
});

test('une personne ajoutée par un responsable ne peut pas être usurpée par une inscription', async () => {
  await comptes.creerMembre(base, { nom: 'Sans compte', courriel: 'kossi@exemple.com' });
  await envoyer('/inscription', inscription).expect(409);
  await envoyer('/connexion', { courriel: 'kossi@exemple.com', mot_de_passe: '' }).expect(401);
});

test('la connexion accepte le bon mot de passe et refuse le mauvais', async () => {
  await connecte(base);
  await envoyer('/connexion', { courriel: ' AWA@exemple.com ', mot_de_passe: MOT_DE_PASSE }).expect(303).expect('location', '/?bienvenue=connexion');
  const refus = await envoyer('/connexion', { courriel: 'awa@exemple.com', mot_de_passe: 'mauvais-mot' });
  expect(refus.status).toBe(401);
  expect(refus.headers['set-cookie']).toBeUndefined();
});

test('les essais de connexion sont limités', async () => {
  await connecte(base);
  const limitee = creerApp({ base, limiteConnexions: 2 });
  const essayer = (mdp) => request(limitee).post('/connexion').type('form').send({ courriel: 'awa@exemple.com', mot_de_passe: mdp });
  await essayer('faux-1').expect(401);
  await essayer('faux-2').expect(401);
  await essayer(MOT_DE_PASSE).expect(429);
});

test('sans connexion, l’espace personnel renvoie vers la page de connexion de la même langue', async () => {
  await request(app).get('/mon-espace').expect(303).expect('location', '/connexion');
  await request(app).get('/en/my-account').expect(303).expect('location', '/en/sign-in');
});

test('la déconnexion ferme la session sur le serveur', async () => {
  const { cookie } = await connecte(base);
  await envoyer('/deconnexion', {}, cookie).expect(303);
  await request(app).get('/mon-espace').set('Cookie', cookie).expect(303);
});

test('le membre modifie son profil mais ni son rôle ni son adresse', async () => {
  const { membre, cookie } = await connecte(base);
  await envoyer('/mon-espace/profil', { nom: 'Awa Nouveau', telephone: '', langue: 'en', role: 'responsable', courriel: 'x@y.com' }, cookie)
    .expect(303).expect('location', '/en/my-account?fait=profil');
  expect(await comptes.trouverMembre(base, membre.id)).toMatchObject({ nom: 'Awa Nouveau', langue: 'en', role: 'membre', courriel: 'awa@exemple.com' });
});

test('changer de mot de passe demande l’ancien et déconnecte les autres appareils', async () => {
  const { membre, cookie } = await connecte(base);
  const autre = `cpi_session=${await comptes.ouvrirSession(base, membre.id)}`;
  await envoyer('/mon-espace/mot-de-passe', { mot_de_passe_actuel: 'faux', mot_de_passe: 'nouveau-mot-de-passe' }, cookie).expect(400);
  await envoyer('/mon-espace/mot-de-passe', { mot_de_passe_actuel: MOT_DE_PASSE, mot_de_passe: 'nouveau-mot-de-passe' }, cookie).expect(303);
  await request(app).get('/mon-espace').set('Cookie', autre).expect(303);
  await envoyer('/connexion', { courriel: 'awa@exemple.com', mot_de_passe: 'nouveau-mot-de-passe' }).expect(303);
});

test('le membre supprime son compte avec son mot de passe', async () => {
  const { cookie } = await connecte(base);
  await envoyer('/mon-espace/supprimer', { mot_de_passe_actuel: 'faux' }, cookie).expect(400);
  await envoyer('/mon-espace/supprimer', { mot_de_passe_actuel: MOT_DE_PASSE }, cookie).expect(303);
  expect(await base.requete('select id from membres')).toHaveLength(0);
  expect(await base.requete('select empreinte from sessions')).toHaveLength(0);
});

test('le dernier responsable ne peut pas supprimer son compte', async () => {
  const { cookie } = await connecte(base, { role: 'responsable' });
  const reponse = await envoyer('/admin/compte/supprimer', { mot_de_passe_actuel: MOT_DE_PASSE }, cookie);
  expect(reponse.status).toBe(400);
  expect(await base.requete('select id from membres')).toHaveLength(1);
});

test('un lien d’activation ne sert qu’une fois et expire', async () => {
  const membre = await comptes.creerMembre(base, { nom: 'Invité', courriel: 'invite@exemple.com' });
  const jeton = await comptes.creerActivation(base, membre.id);
  await request(app).get(`/activer?jeton=${jeton}`).expect(200);
  await envoyer('/activer', { jeton, mot_de_passe: MOT_DE_PASSE }).expect(303);
  await envoyer('/activer', { jeton, mot_de_passe: 'encore-un-autre' }).expect(404);
  const vieux = await comptes.creerActivation(base, membre.id);
  await base.requete("update activations set expire_le = now() - interval '1 minute'");
  await request(app).get(`/activer?jeton=${vieux}`).expect(404);
});

test('après la connexion ou l’inscription, l’accueil salue la personne dans sa langue', async () => {
  const reponse = await envoyer('/en/inscription', inscription).expect(303).expect('location', '/en?bienvenue=inscription');
  expect((await request(app).get(reponse.headers.location)).text).toContain('still needs to confirm');
  expect((await request(app).get('/?bienvenue=connexion')).text).toContain('Vous êtes connecté.');
  expect((await request(app).get('/')).text).not.toContain('class="conteneur bienvenue"');
});

describe('mot de passe oublié', () => {
  const { creerCourriel } = require('../src/services/courriel');
  const reglages = { cle: 'cle-test', expediteur: 'eglise@exemple.com', site: 'https://site.exemple' };
  let envois;
  let panne;
  let avecCourriel;
  const demander = (courriel, chemin = '/mot-de-passe-oublie') => request(avecCourriel).post(chemin).set('Host', 'pirate.exemple').type('form').send({ courriel });
  beforeEach(() => {
    envois = [];
    panne = false;
    const faux = async (url, { headers, body }) => { envois.push({ url, headers, ...JSON.parse(body) }); return { ok: !panne, status: panne ? 500 : 201 }; };
    avecCourriel = creerApp({ base, limiteMessages: 100, limiteConnexions: 100, delaiOubli: 0, courriel: creerCourriel(reglages, faux) });
  });

  test('le membre reçoit un lien d’une heure, vers le vrai site, qui ne sert qu’une fois', async () => {
    const { cookie } = await connecte(base, { langue: 'en' });
    await demander(' AWA@exemple.com ').expect(200);
    expect(envois).toHaveLength(1);
    expect(envois[0]).toMatchObject({ url: 'https://api.brevo.com/v3/smtp/email', to: [{ email: 'awa@exemple.com' }], subject: 'Choose a new password' });
    const [, jeton] = /https:\/\/site\.exemple\/en\/activate\?jeton=([\w-]+)/.exec(envois[0].textContent);
    expect(envois[0].textContent).not.toContain('pirate');
    const [{ minutes }] = await base.requete('select round(extract(epoch from expire_le - now()) / 60)::int as minutes from activations');
    expect(minutes).toBe(60);
    await envoyer('/activer', { jeton, mot_de_passe: 'nouveau-mot-de-passe' }).expect(303).expect('location', '/?bienvenue=connexion');
    await envoyer('/activer', { jeton, mot_de_passe: 'encore-un-autre' }).expect(404);
    await request(app).get('/mon-espace').set('Cookie', cookie).expect(303);
    await envoyer('/connexion', { courriel: 'awa@exemple.com', mot_de_passe: 'nouveau-mot-de-passe' }).expect(303);
  });

  test('la réponse est la même pour un membre, un inconnu, un responsable et une panne d’envoi', async () => {
    await connecte(base);
    await connecte(base, { courriel: 'chef@exemple.com', role: 'responsable' });
    const reference = (await demander('awa@exemple.com').expect(200)).text;
    expect((await demander('inconnu@exemple.com').expect(200)).text).toBe(reference);
    expect((await demander('chef@exemple.com').expect(200)).text).toBe(reference);
    expect(envois).toHaveLength(1);
    const erreurs = jest.spyOn(console, 'error').mockImplementation(() => {});
    panne = true;
    expect((await demander('awa@exemple.com').expect(200)).text).toBe(reference);
    expect(erreurs.mock.calls.flat().join(' ')).not.toContain('awa@');
    erreurs.mockRestore();
  });

  test('une même adresse reçoit au plus 3 courriels par heure', async () => {
    await connecte(base);
    for (let i = 0; i < 5; i += 1) await demander('awa@exemple.com').expect(200);
    expect(envois).toHaveLength(3);
    await demander('pas-une-adresse').expect(400);
  });

  test('sans service d’envoi, la page n’existe pas et la connexion renvoie vers un responsable', async () => {
    await request(app).get('/mot-de-passe-oublie').expect(404);
    expect((await request(app).get('/connexion')).text).toContain('Demandez à un responsable');
    expect((await request(avecCourriel).get('/en/sign-in')).text).toContain('href="/en/forgot-password"');
    await request(avecCourriel).get('/en/forgot-password').expect(200);
  });
});
