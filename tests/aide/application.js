// Prépare une application de test avec sa propre base de données en mémoire.
const { creerApp } = require('../../src/app');
const { ouvrirBase } = require('../../src/base');
const comptes = require('../../src/services/comptes');

const MOT_DE_PASSE = 'motdepasse-test';

// Par défaut, base embarquée en mémoire. Avec TEST_DATABASE_URL, les mêmes tests
// tournent sur un vrai PostgreSQL (npm test -- --runInBand). LA BASE EST EFFACÉE :
// son nom doit donc finir par « _test ».
async function ouvrirBaseDeTest() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return ouvrirBase();
  if (!new URL(url).pathname.endsWith('_test')) throw new Error('Le nom de la base de test doit finir par « _test ».');
  const { Client } = require('pg');
  const client = new Client({ connectionString: url });
  await client.connect();
  await client.query('drop schema public cascade; create schema public;');
  await client.end();
  return ouvrirBase({ url });
}

async function preparerTest(options = {}) {
  const base = await ouvrirBaseDeTest();
  return { base, app: creerApp({ base, limiteMessages: 100, limiteConnexions: 100, ...options }) };
}

// Crée un membre et renvoie le cookie de sa session.
async function connecte(base, infos = {}) {
  const membre = await comptes.creerMembre(base, { nom: 'Awa Test', courriel: 'awa@exemple.com', motDePasse: MOT_DE_PASSE, ...infos });
  return { membre, cookie: `${membre.role === 'responsable' ? 'cpi_responsable' : 'cpi_session'}=${await comptes.ouvrirSession(base, membre.id, { codeValide: true })}` };
}

module.exports = { preparerTest, connecte, MOT_DE_PASSE };
