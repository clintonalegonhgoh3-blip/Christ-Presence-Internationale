// Événements et prédications (enregistrés en base, modifiables par les responsables).
const { lireDate, evenementsAVenir, formaterDate } = require('./contenu');
const { heureLisible, localiser } = require('../langue');
const { versLigne } = require('../base');

const DESCRIPTIONS = {
  evenements: {
    titre: 'Événements', singulier: 'un événement', ordre: 'date desc, heure_debut desc',
    champs: [
      { nom: 'titre_fr', libelle: 'Titre en français', obligatoire: true, max: 150 },
      { nom: 'titre_en', libelle: 'Titre en anglais', max: 150 },
      { nom: 'date', libelle: 'Date', type: 'date', obligatoire: true },
      { nom: 'heure_debut', libelle: 'Heure de début', type: 'time' },
      { nom: 'heure_fin', libelle: 'Heure de fin', type: 'time' },
      { nom: 'lieu', libelle: 'Lieu', max: 200 },
      { nom: 'description_fr', libelle: 'Description en français', type: 'long', max: 2000 },
      { nom: 'description_en', libelle: 'Description en anglais', type: 'long', max: 2000 },
    ],
  },
  predications: {
    titre: 'Prédications', singulier: 'une prédication', ordre: 'date desc',
    champs: [
      { nom: 'titre_fr', libelle: 'Titre en français', obligatoire: true, max: 150 },
      { nom: 'titre_en', libelle: 'Titre en anglais', max: 150 },
      { nom: 'orateur', libelle: 'Orateur', obligatoire: true, max: 150 },
      { nom: 'date', libelle: 'Date', type: 'date', obligatoire: true },
      { nom: 'passage_fr', libelle: 'Passage biblique en français', max: 150 },
      { nom: 'passage_en', libelle: 'Passage biblique en anglais', max: 150 },
      { nom: 'resume_fr', libelle: 'Résumé en français', type: 'long', max: 2000 },
      { nom: 'resume_en', libelle: 'Résumé en anglais', type: 'long', max: 2000 },
      { nom: 'audio', libelle: 'Lien du fichier audio', type: 'url', aide: 'Adresse complète commençant par https://', max: 500 },
      { nom: 'video', libelle: 'Lien de la vidéo', type: 'url', aide: 'Par exemple une vidéo YouTube.', max: 500 },
    ],
  },
};

const lister = (base, table) => base.requete(`select * from ${table} order by ${DESCRIPTIONS[table].ordre}`);

function valider(table, corps) {
  const valeurs = {};
  const erreurs = {};
  for (const champ of DESCRIPTIONS[table].champs) {
    const valeur = typeof corps[champ.nom] === 'string' ? corps[champ.nom].trim() : '';
    valeurs[champ.nom] = valeur;
    if (!valeur) {
      if (champ.obligatoire) erreurs[champ.nom] = 'Ce champ est obligatoire.';
    } else if (champ.max && valeur.length > champ.max) {
      erreurs[champ.nom] = `${champ.max} caractères au maximum.`;
    } else if (champ.type === 'date' && !lireDate(valeur)) {
      erreurs[champ.nom] = 'Cette date n’existe pas.';
    } else if (champ.type === 'time' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(valeur)) {
      erreurs[champ.nom] = 'Indiquez une heure comme 18:30.';
    } else if (champ.type === 'url' && !/^https:\/\/[^\s]+$/.test(valeur)) {
      erreurs[champ.nom] = 'Le lien doit commencer par https://';
    }
  }
  return { valeurs, erreurs, valide: Object.keys(erreurs).length === 0 };
}

// Regroupe titre_fr et titre_en, puis garde la bonne langue.
function traduireLigne(ligne, langue) {
  const objet = {};
  for (const [cle, valeur] of Object.entries(ligne)) {
    if (cle.endsWith('_fr')) objet[cle.slice(0, -3)] = { fr: valeur, en: ligne[`${cle.slice(0, -3)}_en`] || '' };
    else if (!cle.endsWith('_en')) objet[cle] = valeur;
  }
  return localiser(objet, langue);
}

function presenterEvenements(lignes, langue, maintenant) {
  return evenementsAVenir(lignes, maintenant).map((ligne) => ({
    ...traduireLigne(ligne, langue),
    heure: [ligne.heure_debut, ligne.heure_fin].filter(Boolean).map((h) => heureLisible(h, langue)).join(' – '),
    dateFormatee: formaterDate(ligne.dateObjet, langue),
  }));
}

const presenterPredications = (lignes, langue) => lignes.map((ligne) => traduireLigne(ligne, langue));

module.exports = { DESCRIPTIONS, lister, valider, presenterEvenements, presenterPredications, versLigne };
