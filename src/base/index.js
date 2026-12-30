// Accès à la base de données PostgreSQL.
//  - En ligne : la base indiquée par DATABASE_URL.
//  - Sur un ordinateur de développement et dans les tests : PGlite, un PostgreSQL
//    embarqué qui ne demande aucune installation.
// Les deux offrent les mêmes fonctions : requete(), executer(), transaction(), fermer().
const fs = require('fs');
const path = require('path');
const config = require('../config');
const { chargerContenu } = require('../services/contenu');

function ouvrirPostgres(url) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 30_000 });
  // Une connexion inactive coupée par l'hébergeur ne doit pas arrêter le serveur.
  pool.on('error', (erreur) => console.error('[base] connexion perdue :', erreur.message));
  const outils = (client) => ({
    requete: async (sql, valeurs = []) => (await client.query(sql, valeurs)).rows,
    executer: async (sql) => { await client.query(sql); },
  });
  return {
    ...outils(pool),
    async transaction(action) {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const resultat = await action(outils(client));
        await client.query('commit');
        return resultat;
      } catch (erreur) {
        await client.query('rollback').catch(() => {});
        throw erreur;
      } finally {
        client.release();
      }
    },
    fermer: () => pool.end(),
  };
}

function ouvrirPglite(dossier) {
  const { PGlite } = require('@electric-sql/pglite');
  if (dossier) fs.mkdirSync(dossier, { recursive: true });
  const base = new PGlite(dossier);
  const outils = (client) => ({
    requete: async (sql, valeurs = []) => (await client.query(sql, valeurs)).rows,
    executer: async (sql) => { await client.exec(sql); },
  });
  return {
    ...outils(base),
    transaction: (action) => base.transaction((tx) => action(outils(tx))),
    fermer: () => base.close(),
  };
}

// Enregistre une ligne à partir d'un objet. Les noms de colonnes viennent
// toujours du code, jamais d'un visiteur.
async function inserer(base, table, ligne) {
  const colonnes = Object.keys(ligne);
  const [resultat] = await base.requete(
    `insert into ${table} (${colonnes.join(', ')}) values (${colonnes.map((_, i) => `$${i + 1}`).join(', ')}) returning *`,
    Object.values(ligne)
  );
  return resultat;
}

// { titre: { fr, en } } → { titre_fr, titre_en }
function versLigne(objet) {
  const ligne = {};
  for (const [cle, valeur] of Object.entries(objet)) {
    if (cle.startsWith('_')) continue;
    if (valeur && typeof valeur === 'object') {
      ligne[`${cle}_fr`] = valeur.fr;
      ligne[`${cle}_en`] = valeur.en || '';
    } else {
      ligne[cle] = valeur;
    }
  }
  return ligne;
}

// Fichiers de structure, dans l'ordre. Netlify les applique lui-même avant chaque mise en
// ligne ; ailleurs, c'est la fonction preparer() ci-dessous. Ne jamais modifier un
// fichier déjà appliqué : en ajouter un nouveau, avec une date plus récente.
const DOSSIER_MIGRATIONS = path.join(config.racine, 'netlify', 'database', 'migrations');

async function appliquerMigrations(tx) {
  await tx.executer('create table if not exists migrations_appliquees (nom text primary key)');
  const faites = new Set((await tx.requete('select nom from migrations_appliquees')).map((l) => l.nom));
  for (const nom of fs.readdirSync(DOSSIER_MIGRATIONS).sort()) {
    if (faites.has(nom)) continue;
    await tx.executer(fs.readFileSync(path.join(DOSSIER_MIGRATIONS, nom, 'migration.sql'), 'utf8'));
    await tx.requete('insert into migrations_appliquees (nom) values ($1)', [nom]);
  }
}

// Met la structure à jour, puis copie une seule fois les événements et prédications
// provisoires de content/ pour que le site ne démarre pas vide.
async function preparer(base, { migrationsFaites }) {
  await base.transaction(async (tx) => {
    // Si deux serveurs démarrent en même temps, le second attend le premier.
    await tx.requete('select pg_advisory_xact_lock(7418529)');
    if (!migrationsFaites) await appliquerMigrations(tx);
    const [dejaFait] = await tx.requete("select 1 from reglages where cle = 'contenu_initial'");
    if (dejaFait) return;
    for (const evenement of chargerContenu('activites').evenements) {
      await inserer(tx, 'evenements', versLigne(evenement));
    }
    for (const predication of chargerContenu('enseignements').predications) {
      await inserer(tx, 'predications', versLigne(predication));
    }
    await tx.requete("insert into reglages (cle, valeur) values ('contenu_initial', 'fait')");
  });
}

// options.url : base PostgreSQL ; options.dossier : base embarquée enregistrée sur
// le disque ; aucun des deux : base embarquée en mémoire (tests).
// options.migrationsFaites : l'hébergeur a déjà appliqué les migrations.
async function ouvrirBase({ url, dossier, migrationsFaites = false } = {}) {
  const base = url ? ouvrirPostgres(url) : ouvrirPglite(dossier);
  await preparer(base, { migrationsFaites });
  return base;
}

module.exports = { ouvrirBase, inserer, versLigne };
