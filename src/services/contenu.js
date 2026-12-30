// Lecture des fichiers de contenu (dossier content/).
// Responsable : BACKEND. Le contenu lui-même est géré par l'équipe CONTENU.
//
// content/ contient la version de départ. Dès qu'un responsable modifie des textes
// en ligne, sa version est gardée en base et remplace celle du fichier.
const fs = require('fs');
const path = require('path');
const config = require('../config');
const { REGIONS } = require('../langue');

const MARQUEUR = '[À COMPLÉTER';

function chargerContenu(nom, dossier = config.dossierContenu) {
  const fichier = path.join(dossier, `${nom}.json`);
  const brut = fs.readFileSync(fichier, 'utf8');
  try {
    return JSON.parse(brut);
  } catch (erreur) {
    throw new Error(`Le fichier content/${nom}.json contient une erreur de syntaxe JSON : ${erreur.message}`);
  }
}

// Ajoute à une version enregistrée les rubriques apparues depuis dans le fichier.
function completer(defaut, donnees) {
  if (!defaut || typeof defaut !== 'object' || Array.isArray(defaut)) return donnees === undefined ? defaut : donnees;
  if (!donnees || typeof donnees !== 'object') return defaut;
  return Object.fromEntries(Object.keys(defaut).map((cle) => [cle, completer(defaut[cle], donnees[cle])]));
}

// Textes à afficher, dans les deux langues. noms : fichiers de content/ sans « .json ».
async function lireContenus(base, noms) {
  const lignes = await base.requete('select nom, donnees from contenus where nom = any($1)', [noms]);
  const enregistres = Object.fromEntries(lignes.map((l) => [l.nom, JSON.parse(l.donnees)]));
  return Object.fromEntries(noms.map((nom) => [nom, completer(chargerContenu(nom), enregistres[nom])]));
}

async function enregistrerContenu(base, nom, donnees) {
  await base.requete(
    `insert into contenus (nom, donnees) values ($1, $2)
     on conflict (nom) do update set donnees = excluded.donnees, modifie_le = now()`,
    [nom, JSON.stringify(donnees)]
  );
}

// Vrai si la valeur contient encore un texte temporaire à remplacer.
function estACompleter(valeur) {
  return typeof valeur === 'string' && valeur.includes(MARQUEUR);
}

// Vrai si la valeur est une information réelle (ni vide, ni temporaire).
function estRempli(valeur) {
  return typeof valeur === 'string' && valeur.trim() !== '' && !estACompleter(valeur);
}

// Interprète une date au format AAAA-MM-JJ. Renvoie null si la date est absente ou invalide.
function lireDate(texte) {
  if (typeof texte !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texte)) return null;
  const date = new Date(`${texte}T12:00:00Z`);
  // « 2026-02-31 » serait décalé au 3 mars par JavaScript : on le refuse.
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== texte ? null : date;
}

// Garde les événements à venir (ou sans date valide), triés du plus proche au plus lointain.
// Les événements passés disparaissent automatiquement du site.
function evenementsAVenir(evenements = [], maintenant = new Date()) {
  const debutDuJour = new Date(maintenant);
  debutDuJour.setUTCHours(0, 0, 0, 0);

  return evenements
    .map((evenement) => ({ ...evenement, dateObjet: lireDate(evenement.date) }))
    .filter((evenement) => !evenement.dateObjet || evenement.dateObjet >= debutDuJour)
    .sort((a, b) => {
      if (a.dateObjet && b.dateObjet) return a.dateObjet - b.dateObjet;
      if (a.dateObjet) return -1;
      if (b.dateObjet) return 1;
      return 0;
    });
}

// Écrit une date dans la langue demandée (le Togo est à l'heure UTC).
function formaterDate(date, langue = 'fr') {
  if (!date) return null;
  const ecrire = (options) => new Intl.DateTimeFormat(REGIONS[langue], { ...options, timeZone: 'UTC' }).format(date);
  return {
    jour: ecrire({ day: 'numeric' }),
    mois: ecrire({ month: 'short' }).replace('.', ''),
    complet: ecrire({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    iso: date.toISOString().slice(0, 10),
  };
}

// Liste tous les champs encore marqués [À COMPLÉTER] dans un objet de contenu.
function champsACompleter(objet, chemin = '') {
  const resultats = [];
  if (estACompleter(objet)) {
    resultats.push({ chemin, valeur: objet });
  } else if (Array.isArray(objet)) {
    objet.forEach((element, index) => resultats.push(...champsACompleter(element, `${chemin}[${index}]`)));
  } else if (objet && typeof objet === 'object') {
    for (const [cle, valeur] of Object.entries(objet)) {
      if (cle.startsWith('_')) continue; // les clés _aide et _statut sont des notes pour l'équipe
      resultats.push(...champsACompleter(valeur, chemin ? `${chemin}.${cle}` : cle));
    }
  }
  return resultats;
}

module.exports = {
  MARQUEUR,
  chargerContenu,
  lireContenus,
  enregistrerContenu,
  estACompleter,
  estRempli,
  lireDate,
  evenementsAVenir,
  formaterDate,
  champsACompleter,
};
