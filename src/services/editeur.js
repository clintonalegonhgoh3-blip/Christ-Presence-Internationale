// Éditeur des textes du site : transforme un fichier de content/ en formulaire,
// puis applique les réponses. Aucune rubrique n'est écrite en dur : une nouvelle
// clé dans content/ apparaît automatiquement dans l'éditeur.
const crypto = require('crypto');
const { estBilingue } = require('../langue');

const RUBRIQUES = {
  site: "Coordonnées de l'église",
  accueil: 'Accueil',
  'a-propos': 'À propos',
  activites: 'Cultes et groupes',
  enseignements: 'Page Enseignements',
  priere: 'Page Prière',
  dons: 'Page Dons',
  contact: 'Page Contact',
  'mentions-legales': 'Mentions légales',
};

// Listes gérées dans leur propre écran, donc absentes de l'éditeur de textes.
const EXCLUS = { activites: ['evenements'], enseignements: ['predications'] };

const LIBELLES = {
  contenuProvisoire: 'Afficher le bandeau « informations provisoires » sur tout le site',
  nom: 'Nom', nomCourt: 'Nom court', slogan: 'Devise', descriptionCourte: 'Description pour les moteurs de recherche',
  adresse: 'Adresse', rue: 'Rue', codePostal: 'Boîte postale', ville: 'Ville', complement: "Précision pour trouver l'entrée",
  telephone: 'Téléphone', courriel: 'Adresse courriel', carte: 'Carte', urlIntegration: 'Lien de la carte OpenStreetMap',
  lienItineraire: "Lien de l'itinéraire", cultePrincipal: 'Culte principal', jour: 'Jour', heure: 'Heure', reseaux: 'Réseaux sociaux',
  direct: 'Culte en direct', duree: 'Durée en minutes', fuseau: 'Fuseau horaire',
  url: 'Lien', hero: "Haut de la page d'accueil", surtitre: 'Petit titre', titre: 'Titre', texte: 'Texte', verset: 'Verset',
  reference: 'Référence', presentation: 'Présentation', paragraphes: 'Paragraphes', premiereVisite: 'Première visite',
  introduction: 'Introduction', etapes: 'Étapes', appelContact: 'Invitation à écrire', histoire: 'Histoire', vision: 'Vision',
  valeurs: 'Valeurs', liste: 'Liste', description: 'Description', equipe: 'Équipe', membres: "Membres de l'équipe", role: 'Rôle',
  photo: 'Photo (fichier dans public/img)', cultes: 'Cultes', lieu: 'Lieu', groupes: 'Groupes', public: 'Pour qui', frequence: 'Quand',
  messageVide: "Message quand il n'y a aucune prédication", encouragement: "Verset d'encouragement", confidentialite: 'Confidentialité',
  confirmation: 'Message de confirmation', confirmationTitre: 'Titre de la confirmation', moyens: 'Moyens de paiement', numero: 'Numéro',
  titulaire: 'Nom du titulaire', surPlace: 'Don sur place', usage: 'Utilisation des dons', visite: 'Visite', acces: 'Accès',
  formulaire: 'Formulaire', sections: 'Sections',
};

const libelle = (cle) => LIBELLES[cle] || cle;
const LONGUEUR_MAX = 5000;

// Description du formulaire : { type: 'groupe' | 'liste' | 'bilingue' | 'texte' | 'case', chemin, libelle, … }
function decrire(valeur, chemin, titre, exclus = []) {
  if (estBilingue(valeur)) return { type: 'bilingue', chemin, libelle: titre, valeur, long: Math.max(valeur.fr.length, valeur.en.length) > 70 };
  if (typeof valeur === 'boolean') return { type: 'case', chemin, libelle: titre, valeur };
  if (typeof valeur === 'string') return { type: 'texte', chemin, libelle: titre, valeur, long: valeur.length > 90 };
  const joindre = (cle) => (chemin ? `${chemin}.${cle}` : String(cle));
  if (Array.isArray(valeur)) {
    return { type: 'liste', chemin, libelle: titre, elements: valeur.map((v, i) => decrire(v, joindre(i), `${titre} ${i + 1}`)) };
  }
  return {
    type: 'groupe', chemin, libelle: titre, aide: valeur._aide,
    champs: Object.keys(valeur).filter((c) => !c.startsWith('_') && !exclus.includes(c)).map((c) => decrire(valeur[c], joindre(c), libelle(c))),
  };
}

// Copie la structure d'un élément en vidant ses textes.
function vider(valeur) {
  if (typeof valeur === 'string') return '';
  if (typeof valeur === 'boolean') return false;
  if (Array.isArray(valeur)) return valeur.slice(0, 1).map(vider);
  return Object.fromEntries(Object.entries(valeur).filter(([c]) => !c.startsWith('_')).map(([c, v]) => [c, vider(v)]));
}

function erreurLien(cle, valeur) {
  if (!valeur || !['url', 'urlIntegration', 'lienItineraire'].includes(cle)) return null;
  if (cle === 'urlIntegration' && !valeur.startsWith('https://www.openstreetmap.org/')) return 'Le lien de la carte doit commencer par https://www.openstreetmap.org/';
  if (!/^https:\/\/[^\s]+$/.test(valeur)) return 'Le lien doit commencer par https://';
  return null;
}

// Applique le formulaire. On parcourt la structure existante : un champ inventé par
// l'expéditeur est ignoré. L'action « ajouter:chemin » ou « retirer:chemin.2 » modifie une liste.
function appliquer(donnees, modele, corps, action = '') {
  const erreurs = {};
  const [verbe, cible] = String(action).split(':');

  function parcourir(valeur, modeleLocal, chemin, cle) {
    const joindre = (c) => (chemin ? `${chemin}.${c}` : String(c));
    const lire = (nom, avant) => (typeof corps[nom] === 'string' ? corps[nom].replace(/\r\n/g, '\n').trim().slice(0, LONGUEUR_MAX) : avant);
    if (estBilingue(valeur)) return { ...valeur, fr: lire(`${chemin}.fr`, valeur.fr), en: lire(`${chemin}.en`, valeur.en) };
    if (typeof valeur === 'boolean') return `${chemin}.present` in corps ? corps[chemin] === 'oui' : valeur;
    if (typeof valeur === 'string') {
      const nouvelle = lire(chemin, valeur);
      const erreur = erreurLien(cle, nouvelle);
      if (erreur) erreurs[chemin] = erreur;
      return nouvelle;
    }
    if (Array.isArray(valeur)) {
      let liste = valeur.map((v, i) => parcourir(v, (modeleLocal || [])[0], joindre(i), cle));
      if (verbe === 'retirer') liste = liste.filter((_, i) => joindre(i) !== cible);
      const exemple = valeur[0] ?? (modeleLocal || [])[0];
      if (verbe === 'ajouter' && cible === chemin && exemple !== undefined && liste.length < 50) liste.push(vider(exemple));
      return liste;
    }
    return Object.fromEntries(Object.entries(valeur).map(([c, v]) => [c, c.startsWith('_') ? v : parcourir(v, (modeleLocal || {})[c], joindre(c), c)]));
  }

  return { donnees: parcourir(donnees, modele, '', ''), erreurs };
}

// Empreinte d'une version : évite qu'un responsable écrase sans le voir le travail d'un autre.
const versionDe = (donnees) => crypto.createHash('sha256').update(JSON.stringify(donnees)).digest('hex').slice(0, 16);

module.exports = { RUBRIQUES, EXCLUS, decrire, appliquer, versionDe };
