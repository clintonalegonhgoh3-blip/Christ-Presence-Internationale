// Définition des données du site : coordonnées, événements et annonces.
// Responsable : BACKEND.
//
// Ce fichier décrit la forme attendue de content/site.json (coordonnées) et de
// content/activites.json (cultes, groupes, événements, annonces), et vérifie
// qu'un fichier la respecte. Il sert :
//   - au démarrage du serveur (avertissements dans la console) ;
//   - aux tests automatiques (tests/donnees.test.js) : une erreur de structure
//     dans content/ fait échouer la pull request avant d'arriver sur le site.
// Le détail de chaque champ est expliqué dans docs/backend.md.
//
// Règles communes :
//   - une valeur peut toujours être « [À COMPLÉTER : …] » : le site l'affiche en jaune ;
//   - les clés qui commencent par « _ » (_aide, _statut) sont des notes, ignorées ;
//   - les clés inconnues sont tolérées (le contenu peut s'enrichir sans casser le site).
const config = require('../config');
const { MARQUEUR, lireDate, chargerContenu } = require('./contenu');

// ---------- Vérifications de base : chacune renvoie un message d'erreur ou null ----------

const estACompleter = (valeur) => typeof valeur === 'string' && valeur.includes(MARQUEUR);
// Une valeur « réelle » : ni vide, ni encore à compléter.
const estReelle = (valeur) => typeof valeur === 'string' && valeur.trim() !== '' && !estACompleter(valeur);

function texte(valeur) {
  return typeof valeur === 'string' ? null : 'doit être un texte entre guillemets';
}

function texteObligatoire(valeur) {
  if (texte(valeur)) return texte(valeur);
  return valeur.trim() === '' ? `ne doit pas être vide (écrire « ${MARQUEUR} : … » si l'information manque)` : null;
}

// Vérifie un format seulement quand la valeur est réelle (le vide et « À COMPLÉTER » restent permis).
function format(motif, explication) {
  return (valeur) => {
    if (texte(valeur)) return texte(valeur);
    if (!estReelle(valeur)) return null;
    return motif.test(valeur.trim()) ? null : explication;
  };
}

const MOTIF_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MOTIF_TELEPHONE = /^\+?[\d\s.()-]{6,25}$/;
const MOTIF_CODE_POSTAL = /^[0-9A-Za-z][0-9A-Za-z -]{1,9}$/;
const MOTIF_HTTPS = /^https:\/\/[^\s"<>]+$/;
// La politique de sécurité du site (CSP, src/app.js) n'autorise que cette carte.
const MOTIF_CARTE = /^https:\/\/www\.openstreetmap\.org\/export\/embed\.html[^\s"<>]*$/;

const courriel = format(MOTIF_EMAIL, 'doit être une adresse courriel valide (exemple : contact@exemple.fr)');
const telephone = format(MOTIF_TELEPHONE, 'doit être un numéro de téléphone (chiffres, espaces, points, tirets ou « + »)');
const codePostal = format(MOTIF_CODE_POSTAL, 'doit être un code postal (lettres, chiffres, espaces ou tirets)');
const urlHttps = format(MOTIF_HTTPS, 'doit être vide ou une adresse complète commençant par https://');
const urlCarte = format(
  MOTIF_CARTE,
  'doit être vide ou l\'adresse d\'intégration OpenStreetMap (https://www.openstreetmap.org/export/embed.html?…)'
);

// Date au format AAAA-MM-JJ, ou texte vide quand elle n'est pas connue.
function dateOuVide(valeur) {
  if (texte(valeur)) return texte(valeur);
  if (valeur === '') return null;
  return lireDate(valeur) ? null : 'doit être vide ou une date réelle au format AAAA-MM-JJ (exemple : 2026-12-24)';
}

// ---------- Description des fichiers ----------

// liste(...) : tableau dont chaque élément respecte le schéma donné.
const liste = (schema) => ({ type: 'liste', schema });
// optionnel(...) : la rubrique peut être absente (elle est vérifiée si elle existe).
const optionnel = (schema) => ({ type: 'optionnel', schema });

const SCHEMAS = {
  // Coordonnées de l'église (en-tête, pied de page, page Contact, carte).
  site: {
    nom: texteObligatoire,
    nomCourt: texte,
    slogan: texte,
    descriptionCourte: texte,
    adresse: {
      rue: texte,
      codePostal,
      ville: texte,
      complement: texte,
    },
    telephone,
    courriel,
    carte: {
      urlIntegration: urlCarte,
      lienItineraire: urlHttps,
    },
    cultePrincipal: {
      jour: texte,
      heure: texte,
    },
    reseaux: liste({
      nom: texte,
      url: urlHttps,
    }),
  },

  // Horaires, événements et annonces.
  activites: {
    introduction: texte,
    cultes: liste({
      nom: texteObligatoire,
      jour: texte,
      heure: texte,
      lieu: texte,
      description: texte,
    }),
    groupes: liste({
      nom: texteObligatoire,
      public: texte,
      frequence: texte,
      description: texte,
    }),
    evenements: liste({
      titre: texteObligatoire,
      date: dateOuVide,
      heure: texte,
      lieu: texte,
      description: texte,
    }),
    annonces: optionnel(
      liste({
        titre: texteObligatoire,
        texte,
        dateDebut: dateOuVide,
        dateFin: dateOuVide,
      })
    ),
  },
};

// ---------- Vérification ----------

function estObjet(valeur) {
  return valeur !== null && typeof valeur === 'object' && !Array.isArray(valeur);
}

function verifierValeur(valeur, schema, chemin, erreurs) {
  if (typeof schema === 'function') {
    const message = schema(valeur);
    if (message) erreurs.push({ chemin, message });
    return;
  }

  if (schema.type === 'optionnel') {
    if (valeur !== undefined) verifierValeur(valeur, schema.schema, chemin, erreurs);
    return;
  }

  if (schema.type === 'liste') {
    if (!Array.isArray(valeur)) {
      erreurs.push({ chemin, message: 'doit être une liste entre crochets [ … ]' });
      return;
    }
    valeur.forEach((element, index) => verifierValeur(element, schema.schema, `${chemin}[${index}]`, erreurs));
    return;
  }

  // Bloc de champs
  if (!estObjet(valeur)) {
    erreurs.push({ chemin, message: 'doit être un bloc entre accolades { … }' });
    return;
  }
  for (const [cle, sousSchema] of Object.entries(schema)) {
    const sousChemin = chemin ? `${chemin}.${cle}` : cle;
    if (valeur[cle] === undefined) {
      if (sousSchema.type !== 'optionnel') erreurs.push({ chemin: sousChemin, message: 'est manquant' });
      continue;
    }
    verifierValeur(valeur[cle], sousSchema, sousChemin, erreurs);
  }
}

// Vérifications qui comparent plusieurs champs entre eux.
function verifierCoherence(nom, donnees, erreurs) {
  if (nom !== 'activites' || !Array.isArray(donnees.annonces)) return;
  donnees.annonces.forEach((annonce, index) => {
    const debut = lireDate(annonce && annonce.dateDebut);
    const fin = lireDate(annonce && annonce.dateFin);
    if (debut && fin && fin < debut) {
      erreurs.push({
        chemin: `annonces[${index}].dateFin`,
        message: 'ne peut pas être avant dateDebut',
      });
    }
  });
}

// Renvoie la liste des problèmes d'un fichier de contenu : [{ chemin, message }].
// Liste vide = le fichier est correct. Les fichiers sans schéma ne sont pas vérifiés.
function verifierContenu(nom, donnees) {
  const schema = SCHEMAS[nom];
  if (!schema) return [];
  const erreurs = [];
  verifierValeur(donnees, schema, '', erreurs);
  if (erreurs.length === 0) verifierCoherence(nom, donnees, erreurs);
  return erreurs;
}

// Vérifie les fichiers qui ont un schéma et renvoie des lignes lisibles
// (tableau vide si tout est correct).
function verifierContenusPrincipaux(dossier = config.dossierContenu) {
  const lignes = [];
  for (const nom of Object.keys(SCHEMAS)) {
    let donnees;
    try {
      donnees = chargerContenu(nom, dossier);
    } catch (erreur) {
      lignes.push(`content/${nom}.json : ${erreur.message}`);
      continue;
    }
    for (const { chemin, message } of verifierContenu(nom, donnees)) {
      lignes.push(`content/${nom}.json › ${chemin || '(fichier)'} ${message}`);
    }
  }
  return lignes;
}

module.exports = { SCHEMAS, verifierContenu, verifierContenusPrincipaux };
