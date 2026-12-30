// Point d'entrée sur Netlify (Netlify Server). Ailleurs, c'est src/server.js.
// Les fichiers de public/ sont servis directement par Netlify.
import { createServer } from 'node:http';
import { onShutdown } from '@netlify/server';
// Chargé par Express au moment d'afficher une page : l'import l'inclut dans la mise en ligne.
import 'ejs';

process.env.NODE_ENV = 'production';
// Netlify donne directement l'adresse du visiteur : aucun intermédiaire à ignorer.
process.env.PROXYS ??= '0';

const { creerApp } = (await import('../../src/app.js')).default;
const { ouvrirBase } = (await import('../../src/base/index.js')).default;
const { purger } = (await import('../../src/services/entretien.js')).default;
const { ouvrirPremierAcces } = (await import('../../src/services/comptes.js')).default;

if (!process.env.NETLIFY_DB_URL) throw new Error('NETLIFY_DB_URL est absente : la base de données Netlify n’est pas reliée.');
const base = await ouvrirBase({ url: process.env.NETLIFY_DB_URL, migrationsFaites: true });
await purger(base);
if (process.env.PREMIER_ACCES) await ouvrirPremierAcces(base, process.env.PREMIER_ACCES);

onShutdown(async ({ drained }) => {
  await drained;
  await base.fermer();
});

export default createServer(creerApp({ base }));
