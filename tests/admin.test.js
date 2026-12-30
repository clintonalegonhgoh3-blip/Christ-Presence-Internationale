// Espace des responsables, demandes de prière et ménage automatique.
const request = require('supertest');
const comptes = require('../src/services/comptes');
const { purger } = require('../src/services/entretien');
const { RUBRIQUES } = require('../src/services/editeur');
const { preparerTest, connecte, MOT_DE_PASSE } = require('./aide/application');

let base;
let app;
let chef;
let cookie;
beforeAll(async () => { ({ base, app } = await preparerTest()); });
beforeEach(async () => {
  await base.executer('delete from membres; delete from tentatives; delete from prieres; delete from messages; delete from contenus;');
  ({ membre: chef, cookie } = await connecte(base, { nom: 'Chef Test', courriel: 'chef@exemple.com', role: 'responsable', statut: 'confirme' }));
});
afterAll(() => base.fermer());

const lire = (chemin, c = cookie) => request(app).get(chemin).set('Cookie', c);
const envoyer = (chemin, donnees = {}, c = cookie) => request(app).post(chemin).type('form').set('Cookie', c).send(donnees);
const CONFIRMER = { mot_de_passe_actuel: MOT_DE_PASSE };
const priere = { sujet: 'Pour ma famille', nom: '', contact: '', accord: 'oui' };

// Remplit le formulaire de textes comme le ferait un navigateur.
async function formulaireTextes(nom) {
  const { text } = await lire(`/admin/textes/${nom}`).expect(200);
  return { version: /name="version" value="([^"]+)"/.exec(text)[1] };
}

const ECRANS = ['', '/prieres', '/messages', '/membres', '/membres/nouveau', '/evenements', '/evenements/nouveau', '/predications', '/predications/nouveau', '/textes', '/journal', '/compte', ...Object.keys(RUBRIQUES).map((r) => `/textes/${r}`)];

test.each(ECRANS)('/admin%s : visible par un responsable, refusé aux autres', async (chemin) => {
  await lire(`/admin${chemin}`).expect(200).expect('cache-control', 'no-store');
  await lire(`/admin${chemin}`, '').expect(303).expect('location', '/admin/connexion');
  const simple = await connecte(base);
  await lire(`/admin${chemin}`, simple.cookie).expect(303).expect('location', '/admin/connexion');
  // Même un jeton de membre glissé dans le cookie des responsables n'ouvre rien.
  await lire(`/admin${chemin}`, simple.cookie.replace('cpi_session', 'cpi_responsable')).expect(303).expect('location', '/admin/connexion');
});

test('un simple membre ne peut rien modifier', async () => {
  const simple = await connecte(base);
  await envoyer(`/admin/membres/${simple.membre.id}`, { nom: 'Awa', role: 'responsable' }, simple.cookie).expect(303);
  await envoyer(`/admin/membres/${chef.id}/lien`, {}, simple.cookie).expect(303);
  expect((await comptes.trouverMembre(base, simple.membre.id)).role).toBe('membre');
});

test('une demande de prière anonyme arrive chez les responsables, jamais sur le site', async () => {
  await request(app).post('/priere').type('form').send(priere).expect(303).expect('location', '/priere?envoye=1#formulaire');
  const { text } = await lire('/admin/prieres');
  expect(text).toContain('Pour ma famille');
  expect(text).toContain('Anonyme');
  expect((await request(app).get('/priere')).text).not.toContain('Pour ma famille');
  const [{ id }] = await base.requete('select id from prieres');
  await envoyer(`/admin/prieres/${id}/traite`, { traite: 'oui' }).expect(303);
  expect(await base.requete('select traite from prieres')).toEqual([{ traite: true }]);
  await envoyer(`/admin/prieres/${id}/supprimer`).expect(303);
  expect(await base.requete('select id from prieres')).toHaveLength(0);
});

test('une demande de prière sans accord n’est pas enregistrée et garde le texte saisi', async () => {
  const reponse = await request(app).post('/priere').type('form').send({ ...priere, accord: '' });
  expect(reponse.status).toBe(400);
  expect(reponse.text).toContain('Pour ma famille');
  expect(await base.requete('select id from prieres')).toHaveLength(0);
});

test('un événement ajouté, modifié puis supprimé suit sur le site', async () => {
  const evenement = { titre_fr: 'Veillée test', titre_en: 'Test vigil', date: '2099-05-01', heure_debut: '20:00' };
  await envoyer('/admin/evenements/nouveau', { ...evenement, date: '2099-02-31' }).expect(400);
  await envoyer('/admin/evenements/nouveau', evenement).expect(303);
  expect((await request(app).get('/en/services-events')).text).toContain('Test vigil');
  const [{ id }] = await base.requete("select id from evenements where titre_fr = 'Veillée test'");
  await envoyer(`/admin/evenements/${id}`, { ...evenement, titre_fr: 'Veillée changée' }).expect(303);
  expect((await request(app).get('/horaires-activites')).text).toContain('Veillée changée');
  await envoyer(`/admin/evenements/${id}/supprimer`).expect(303);
  expect((await request(app).get('/horaires-activites')).text).not.toContain('Veillée changée');
});

test('un lien dangereux est refusé dans une prédication', async () => {
  await envoyer('/admin/predications/nouveau', { titre_fr: 'T', orateur: 'O', date: '2026-01-04', video: 'javascript:alert(1)' }).expect(400);
});

test('un identifiant mal écrit ou inconnu donne une page introuvable', async () => {
  await lire('/admin/membres/abc').expect(404);
  await lire('/admin/evenements/00000000-0000-0000-0000-000000000000').expect(404);
  await lire('/admin/textes/constructor').expect(404);
});

test('un responsable ajoute un membre et lui crée un lien de connexion', async () => {
  const reponse = await envoyer('/admin/membres/nouveau', { nom: 'Yao Test', courriel: 'yao@exemple.com' }).expect(303);
  const id = reponse.headers.location.split('/').pop().split('?')[0];
  expect((await lire('/admin/membres?q=yao')).text).toContain('Yao Test');
  expect((await lire('/admin/membres?q=%25')).text).not.toContain('Yao Test');
  const { text } = await envoyer(`/admin/membres/${id}/lien`, CONFIRMER).expect(200);
  const jeton = /activer\?jeton=([\w-]+)/.exec(text)[1];
  await request(app).post('/activer').type('form').send({ jeton, mot_de_passe: MOT_DE_PASSE }).expect(303);
  await request(app).post('/connexion').type('form').send({ courriel: 'yao@exemple.com', mot_de_passe: MOT_DE_PASSE }).expect(303);
});

test('il reste toujours au moins un responsable', async () => {
  await envoyer(`/admin/membres/${chef.id}`, { nom: chef.nom, courriel: chef.courriel, role: 'membre', ...CONFIRMER }).expect(400);
  await envoyer(`/admin/membres/${chef.id}/supprimer`, CONFIRMER).expect(400);
  expect((await comptes.trouverMembre(base, chef.id)).role).toBe('responsable');
});

test('un texte modifié apparaît sur le site ; un champ inventé est ignoré', async () => {
  const { version } = await formulaireTextes('accueil');
  await envoyer('/admin/textes/accueil', { version, 'hero.titre.fr': 'Titre modifié', 'hero.titre.en': 'Changed title', 'hero.pirate': 'x' }).expect(303);
  expect((await request(app).get('/')).text).toContain('Titre modifié');
  expect((await request(app).get('/en')).text).toContain('Changed title');
  const [{ donnees }] = await base.requete('select donnees from contenus');
  expect(donnees).not.toContain('pirate');
});

test('une version dépassée ne remplace pas le travail d’un autre responsable', async () => {
  const { version } = await formulaireTextes('accueil');
  await envoyer('/admin/textes/accueil', { version, 'hero.titre.fr': 'Premier' }).expect(303);
  await envoyer('/admin/textes/accueil', { version, 'hero.titre.fr': 'Second' }).expect(409);
  expect((await request(app).get('/')).text).toContain('Premier');
});

test('on ajoute et on retire un moyen de don, et un vrai numéro devient visible', async () => {
  let { version } = await formulaireTextes('dons');
  await envoyer('/admin/textes/dons', { version, action: 'ajouter:moyens' }).expect(303);
  ({ version } = await formulaireTextes('dons'));
  await envoyer('/admin/textes/dons', { version, 'moyens.2.nom': 'Autre', action: 'retirer:moyens.0', ...CONFIRMER }).expect(303);
  ({ version } = await formulaireTextes('dons'));
  await envoyer('/admin/textes/dons', { version, 'moyens.0.numero': '+228 12 34 56 78', 'moyens.1.numero': '+228 12 34 56 79', ...CONFIRMER }).expect(303);
  const { text } = await request(app).get('/dons');
  expect(text).toContain('data-copier="+22812345678"');
  expect(text).toContain('Autre');
  expect(text).not.toContain('Mixx');
  expect(text).not.toContain('envoyez pas d&#39;argent');
});

test('le bandeau provisoire disparaît quand on décoche la case', async () => {
  expect((await request(app).get('/')).text).toContain('bandeau-provisoire');
  const { version } = await formulaireTextes('site');
  await envoyer('/admin/textes/site', { version, 'contenuProvisoire.present': '1' }).expect(303);
  expect((await request(app).get('/')).text).not.toContain('bandeau-provisoire');
});

test('un lien non sécurisé est refusé dans les textes', async () => {
  const { version } = await formulaireTextes('site');
  await envoyer('/admin/textes/site', { version, 'reseaux.0.url': 'javascript:alert(1)' }).expect(400);
  expect(await base.requete('select nom from contenus')).toHaveLength(0);
});

test('les prières et messages de plus de 12 mois sont supprimés', async () => {
  await base.requete("insert into prieres (sujet, recu_le) values ('vieille', now() - interval '13 months'), ('récente', now() - interval '11 months')");
  await purger(base);
  expect(await base.requete('select sujet from prieres')).toEqual([{ sujet: 'récente' }]);
});

test('la pastille « Culte en direct » apparaît dès qu’un lien est enregistré', async () => {
  expect((await request(app).get('/')).text).not.toContain('class="direct"');
  const { version } = await formulaireTextes('site');
  await envoyer('/admin/textes/site', { version, 'direct.url': 'https://www.youtube.com/@exemple/live' }).expect(303);
  expect((await request(app).get('/')).text).toContain('data-texte-attente="Direct dans"');
  expect((await request(app).get('/en')).text).toContain('data-texte-attente="Live in"');
});

test('le premier accès responsable ne se rouvre pas une fois utilisé', async () => {
  const { ouvrirPremierAcces } = require('../src/services/comptes');
  await ouvrirPremierAcces(base, 'code-secret-de-test');
  await request(app).get('/activer?jeton=code-secret-de-test').expect(404);
  await base.executer('delete from membres');
  await ouvrirPremierAcces(base, 'code-secret-de-test');
  await ouvrirPremierAcces(base, 'code-secret-de-test');
  await request(app).post('/activer').type('form').send({ jeton: 'code-secret-de-test', mot_de_passe: MOT_DE_PASSE }).expect(303).expect('location', '/admin/code');
  await ouvrirPremierAcces(base, 'code-secret-de-test');
  await request(app).get('/activer?jeton=code-secret-de-test').expect(404);
});
