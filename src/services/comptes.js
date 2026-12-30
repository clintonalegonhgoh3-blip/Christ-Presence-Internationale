// Membres, mots de passe et sessions.
// Responsable : BACKEND.
const crypto = require('crypto');
const { promisify } = require('util');
const { inserer } = require('../base');

const scrypt = promisify(crypto.scrypt);
const REGLAGES_SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const JOURS_SESSION = 30;
const JOURS_ACTIVATION = 7;
const MOT_DE_PASSE_MIN = 10;
const MOT_DE_PASSE_MAX = 200;

const empreinteDe = (jeton) => crypto.createHash('sha256').update(String(jeton)).digest('hex');
const nouveauJeton = () => crypto.randomBytes(32).toString('base64url');
const normaliserCourriel = (texte) => String(texte ?? '').trim().toLowerCase();

async function hacher(motDePasse) {
  const sel = crypto.randomBytes(16);
  const cle = await scrypt(motDePasse, sel, 32, REGLAGES_SCRYPT);
  return `${sel.toString('base64')}:${cle.toString('base64')}`;
}

async function correspond(motDePasse, enregistre) {
  // Sans compte, on fait quand même le calcul : la durée de réponse ne révèle
  // pas si une adresse est inscrite.
  const [sel, cle] = (enregistre || `${'A'.repeat(22)}==:${'A'.repeat(43)}=`).split(':');
  const essai = await scrypt(String(motDePasse ?? '').slice(0, MOT_DE_PASSE_MAX), Buffer.from(sel, 'base64'), 32, REGLAGES_SCRYPT);
  return crypto.timingSafeEqual(essai, Buffer.from(cle, 'base64')) && Boolean(enregistre);
}

function erreurMotDePasse(motDePasse) {
  const longueur = String(motDePasse ?? '').length;
  if (longueur < MOT_DE_PASSE_MIN) return 'Choisissez un mot de passe d’au moins 10 caractères.';
  if (longueur > MOT_DE_PASSE_MAX) return 'Ce mot de passe est trop long.';
  return null;
}

const trouverMembre = async (base, id) => (await base.requete('select * from membres where id = $1', [id]))[0];
const trouverParCourriel = async (base, courriel) =>
  (await base.requete('select * from membres where courriel = $1', [normaliserCourriel(courriel)]))[0];

// Renvoie null si l'adresse est déjà utilisée.
async function creerMembre(base, { nom, courriel, telephone = '', langue = 'fr', role = 'membre', statut = 'a_confirmer', motDePasse }) {
  try {
    return await inserer(base, 'membres', {
      nom, courriel: normaliserCourriel(courriel) || null, telephone, langue, role, statut,
      mot_de_passe: motDePasse ? await hacher(motDePasse) : null,
    });
  } catch (erreur) {
    if (erreur.code === '23505') return null;
    throw erreur;
  }
}

async function verifierConnexion(base, courriel, motDePasse) {
  const membre = await trouverParCourriel(base, courriel);
  return (await correspond(motDePasse, membre && membre.mot_de_passe)) ? membre : null;
}

// Changer le mot de passe déconnecte tous les appareils.
async function changerMotDePasse(base, membreId, motDePasse) {
  const hache = await hacher(motDePasse);
  await base.transaction(async (tx) => {
    await tx.requete('update membres set mot_de_passe = $2 where id = $1', [membreId, hache]);
    await tx.requete('delete from sessions where membre_id = $1', [membreId]);
    await tx.requete('delete from activations where membre_id = $1', [membreId]);
  });
}

async function ouvrirSession(base, membreId) {
  const jeton = nouveauJeton();
  await base.requete(
    'insert into sessions (empreinte, membre_id, expire_le) values ($1, $2, now() + make_interval(days => $3::int))',
    [empreinteDe(jeton), membreId, JOURS_SESSION]
  );
  return jeton;
}

async function membreDeSession(base, jeton) {
  if (!jeton) return null;
  const [membre] = await base.requete(
    'select m.* from sessions s join membres m on m.id = s.membre_id where s.empreinte = $1 and s.expire_le > now()',
    [empreinteDe(jeton)]
  );
  return membre || null;
}

const fermerSession = (base, jeton) => base.requete('delete from sessions where empreinte = $1', [empreinteDe(jeton)]);

// Lien à usage unique pour choisir un mot de passe : première connexion d'une
// personne ajoutée par un responsable, ou mot de passe oublié.
async function creerActivation(base, membreId) {
  const jeton = nouveauJeton();
  await base.transaction(async (tx) => {
    await tx.requete('delete from activations where membre_id = $1', [membreId]);
    await tx.requete(
      'insert into activations (empreinte, membre_id, expire_le) values ($1, $2, now() + make_interval(days => $3::int))',
      [empreinteDe(jeton), membreId, JOURS_ACTIVATION]
    );
  });
  return jeton;
}

async function membreDActivation(base, jeton) {
  const [membre] = await base.requete(
    'select m.* from activations a join membres m on m.id = a.membre_id where a.empreinte = $1 and a.expire_le > now()',
    [empreinteDe(jeton)]
  );
  return membre || null;
}

// Sur un hébergeur sans terminal : le code secret PREMIER_ACCES ouvre /activer?jeton=…
// tant qu'aucun responsable n'a choisi de mot de passe. Ensuite, il ne sert plus à rien.
async function ouvrirPremierAcces(base, code) {
  await base.transaction(async (tx) => {
    await tx.requete('select pg_advisory_xact_lock(7418530)');
    const [actif] = await tx.requete("select 1 from membres where role = 'responsable' and mot_de_passe is not null");
    if (actif) return;
    const [membre] = await tx.requete(
      `insert into membres (nom, courriel, role, statut) values ('Premier responsable', 'responsable@eglise.example', 'responsable', 'confirme')
       on conflict (courriel) do update set role = 'responsable' returning id`
    );
    await tx.requete('delete from activations where membre_id = $1', [membre.id]);
    await tx.requete(
      "insert into activations (empreinte, membre_id, expire_le) values ($1, $2, now() + make_interval(days => $3::int))",
      [empreinteDe(code), membre.id, JOURS_ACTIVATION]
    );
  });
}

// Exécute une action qui retire peut-être un responsable, et l'annule s'il n'en
// resterait aucun capable de se connecter. Renvoie faux si elle a été annulée.
async function enGardantUnResponsable(base, action) {
  const ANNULER = new Error('dernier responsable');
  const compter = async (tx) => (await tx.requete(
    "select count(*)::int as total from membres where role = 'responsable' and mot_de_passe is not null"
  ))[0].total;
  try {
    await base.transaction(async (tx) => {
      // Verrou : deux responsables ne peuvent pas se retirer au même instant.
      await tx.requete('select pg_advisory_xact_lock(7418530)');
      const avant = await compter(tx);
      await action(tx);
      if (avant > 0 && (await compter(tx)) === 0) throw ANNULER;
    });
    return true;
  } catch (erreur) {
    if (erreur === ANNULER) return false;
    throw erreur;
  }
}

const supprimerMembre = (base, id) =>
  enGardantUnResponsable(base, (tx) => tx.requete('delete from membres where id = $1', [id]));

module.exports = {
  JOURS_SESSION, erreurMotDePasse, normaliserCourriel, correspond, trouverMembre, trouverParCourriel, creerMembre,
  verifierConnexion, changerMotDePasse, ouvrirSession, membreDeSession, fermerSession,
  creerActivation, membreDActivation, ouvrirPremierAcces, enGardantUnResponsable, supprimerMembre,
};
