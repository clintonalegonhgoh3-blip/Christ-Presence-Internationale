// Point d'entrée sur Netlify (Netlify Server). Ailleurs, c'est src/server.js.
// Les fichiers de public/ sont servis directement par Netlify.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { onShutdown } from '@netlify/server';

// Avec « require », Netlify garde les fichiers de src/ à leur place au lieu de les fondre
// en un seul : l'application y cherche ses vues et ses textes. Les fichiers et paquets
// nécessaires sont listés dans netlify.toml.
const require = createRequire(import.meta.url);

process.env.NODE_ENV = 'production';
// Netlify donne directement l'adresse du visiteur : aucun intermédiaire à ignorer.
process.env.PROXYS ??= '0';

const { creerApp } = require('../../src/app.js');
const { ouvrirBase } = require('../../src/base/index.js');
const { purger } = require('../../src/services/entretien.js');
const { ouvrirPremierAcces } = require('../../src/services/comptes.js');

if (!process.env.NETLIFY_DB_URL) throw new Error('NETLIFY_DB_URL est absente : la base de données Netlify n’est pas reliée.');
const base = await ouvrirBase({ url: process.env.NETLIFY_DB_URL, migrationsFaites: true });
await purger(base);
if (process.env.PREMIER_ACCES) await ouvrirPremierAcces(base, process.env.PREMIER_ACCES, process.env.PREMIERE_ADRESSE);

onShutdown(async ({ drained }) => {
  await drained;
  await base.fermer();
});

export default createServer(creerApp({ base }));
