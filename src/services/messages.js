// Enregistrement des messages reçus par le formulaire de contact.
// Responsable : BACKEND.
//
// Un « stockage » est un objet avec deux fonctions :
//   enregistrer({ nom, email, message }) → l'entrée enregistrée { id, recuLe, nom, email, message, traite }
//   lire()                               → tous les messages, du plus ancien au plus récent
// Deux stockages existent ; le reste du code ne sait pas lequel est utilisé :
//   - « fichier » : data/messages.json. Pour travailler sur son ordinateur. Ne
//     fonctionne PAS sur Vercel (disque non durable) ;
//   - « blob » : Vercel Blob (stockage privé), un fichier JSON par message. C'est
//     le stockage du site en ligne.
// Le choix se fait dans src/config.js (variables STOCKAGE_MESSAGES et BLOB_READ_WRITE_TOKEN,
// voir docs/backend.md). Les fichiers de data/ et le stockage Blob contiennent des
// données personnelles : jamais sur GitHub, jamais dans un stockage public.
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const config = require('../config');

function nouvelleEntree({ nom, email, message }) {
  return {
    id: crypto.randomUUID(),
    recuLe: new Date().toISOString(),
    nom,
    email,
    message,
    traite: false,
  };
}

// ---------- Stockage « fichier » ----------

// File d'attente : deux messages envoyés en même temps ne s'écrasent pas.
let fileAttente = Promise.resolve();

async function lireMessages(fichier) {
  try {
    const brut = await fs.readFile(fichier, 'utf8');
    return JSON.parse(brut);
  } catch (erreur) {
    if (erreur.code === 'ENOENT') return [];
    throw erreur;
  }
}

function enregistrerMessage(valeurs, fichier) {
  const tache = fileAttente.then(async () => {
    await fs.mkdir(path.dirname(fichier), { recursive: true });
    const messages = await lireMessages(fichier);
    const entree = nouvelleEntree(valeurs);
    messages.push(entree);
    // Écriture en deux temps : si le serveur s'arrête en plein milieu, l'ancien
    // fichier reste intact au lieu d'être tronqué.
    const temporaire = `${fichier}.${process.pid}.tmp`;
    await fs.writeFile(temporaire, JSON.stringify(messages, null, 2), 'utf8');
    await fs.rename(temporaire, fichier);
    return entree;
  });
  // La file continue même si une écriture échoue.
  fileAttente = tache.catch(() => {});
  return tache;
}

function creerStockageFichier(fichier = config.fichierMessages) {
  return {
    type: 'fichier',
    disponible: true,
    enregistrer: (valeurs) => enregistrerMessage(valeurs, fichier),
    lire: () => lireMessages(fichier),
  };
}

// ---------- Stockage « blob » (Vercel Blob) ----------

const PREFIXE_BLOB = 'messages/';
const LECTURES_SIMULTANEES = 10;

// Chaque message est un petit fichier JSON : aucun risque que deux messages
// reçus en même temps (sur deux instances du serveur) s'écrasent.
// Le nom du fichier ne contient AUCUNE donnée personnelle (ni nom, ni courriel) :
// la date d'abord, pour que l'ordre alphabétique soit l'ordre d'arrivée.
function cheminBlob(entree, prefixe) {
  return `${prefixe}${entree.recuLe.replace(/[:.]/g, '-')}_${entree.id}.json`;
}

// client : le module « @vercel/blob » (ou un faux client dans les tests).
function creerStockageBlob({ client, prefixe = PREFIXE_BLOB } = {}) {
  // Chargé seulement si on s'en sert : en local, le SDK n'est jamais lu.
  const blob = () => client || require('@vercel/blob');

  async function lireUn(chemin) {
    const resultat = await blob().get(chemin, { access: 'private', useCache: false });
    if (!resultat || resultat.statusCode !== 200) return null;
    const texte = await new Response(resultat.stream).text();
    try {
      return JSON.parse(texte);
    } catch {
      throw new Error(`Le message ${chemin} du stockage Blob n'est pas un JSON valide.`);
    }
  }

  return {
    type: 'blob',
    disponible: true,

    async enregistrer(valeurs) {
      const entree = nouvelleEntree(valeurs);
      await blob().put(cheminBlob(entree, prefixe), JSON.stringify(entree, null, 2), {
        access: 'private', // le stockage doit aussi être créé en « Private » sur Vercel
        contentType: 'application/json',
        addRandomSuffix: false,
        allowOverwrite: false,
      });
      return entree;
    },

    async lire() {
      const chemins = [];
      let curseur;
      do {
        const page = await blob().list({ prefix: prefixe, cursor: curseur, limit: 1000 });
        chemins.push(...page.blobs.map((fichier) => fichier.pathname));
        curseur = page.hasMore ? page.cursor : undefined;
      } while (curseur);

      chemins.sort();
      const messages = [];
      for (let debut = 0; debut < chemins.length; debut += LECTURES_SIMULTANEES) {
        const lot = await Promise.all(chemins.slice(debut, debut + LECTURES_SIMULTANEES).map(lireUn));
        messages.push(...lot.filter(Boolean));
      }
      return messages;
    },
  };
}

// ---------- Choix du stockage ----------

let stockageParDefautCache;

// Le stockage choisi par la configuration (créé une seule fois).
function stockageParDefaut() {
  if (!stockageParDefautCache) {
    const stockage = config.stockageMessages === 'blob' ? creerStockageBlob() : creerStockageFichier(config.fichierMessages);
    stockageParDefautCache = { ...stockage, disponible: config.stockageMessagesDisponible };
  }
  return stockageParDefautCache;
}

module.exports = {
  lireMessages,
  enregistrerMessage,
  creerStockageFichier,
  creerStockageBlob,
  stockageParDefaut,
  PREFIXE_BLOB,
};
