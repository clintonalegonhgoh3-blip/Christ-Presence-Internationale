// Crée le premier compte responsable, ou répare l'accès si plus personne ne peut se connecter.
//   npm run responsable -- "Prénom Nom" adresse@exemple.com
// Le script affiche un lien valable 7 jours pour choisir le mot de passe.
// Pour la base en ligne, définir DATABASE_URL et ADRESSE_SITE (https://…) avant de le lancer.
// Sur votre ordinateur, arrêtez d'abord le site : la base locale n'accepte qu'un programme à la fois.
const config = require('../src/config');
const { ouvrirBase } = require('../src/base');
const comptes = require('../src/services/comptes');
const { validerProfil } = require('../src/services/profil');

async function principal() {
  const [nom, courriel] = process.argv.slice(2);
  const { valeurs, erreurs } = validerProfil({ nom, courriel }, { courrielObligatoire: true });
  if (Object.keys(erreurs).length) {
    throw new Error(`${Object.values(erreurs).join(' ')}\nUtilisation : npm run responsable -- "Prénom Nom" adresse@exemple.com`);
  }
  const base = await ouvrirBase(config.urlBase ? { url: config.urlBase } : { dossier: config.dossierBase });
  try {
    const membre = (await comptes.trouverParCourriel(base, valeurs.courriel)) || (await comptes.creerMembre(base, valeurs));
    await base.requete("update membres set role = 'responsable', statut = 'confirme' where id = $1", [membre.id]);
    // Répare aussi l'accès d'un responsable qui a perdu son téléphone et ses codes de secours.
    await comptes.oublierCode(base, membre.id);
    const jeton = await comptes.creerActivation(base, membre.id);
    const site = (process.env.ADRESSE_SITE || `http://localhost:${config.port}`).replace(/\/$/, '');
    console.log(`${membre.nom} est responsable. Lien pour choisir son mot de passe (7 jours, une seule fois) :\n${site}/activer?jeton=${jeton}`);
  } finally {
    await base.fermer();
  }
}

principal().catch((erreur) => {
  console.error(erreur.message);
  process.exit(1);
});
