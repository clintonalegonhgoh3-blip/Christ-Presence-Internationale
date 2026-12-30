// Membres, mots de passe et sessions.
// Responsable : BACKEND.
const crypto = require('crypto');
const { promisify } = require('util');
const config = require('../config');
const { inserer } = require('../base');
const codes = require('./code');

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

// codeValide : faux tant qu'un responsable n'a pas donné son code à 6 chiffres.
async function ouvrirSession(base, membreId, { codeValide = false } = {}) {
  const jeton = nouveauJeton();
  await base.requete(
    'insert into sessions (empreinte, membre_id, expire_le, code_valide) values ($1, $2, now() + make_interval(days => $3::int), $4)',
    [empreinteDe(jeton), membreId, JOURS_SESSION, codeValide]
  );
  return jeton;
}

async function membreDeSession(base, jeton) {
  if (!jeton) return null;
  // Un responsable a des délais plus courts. Ils dépendent de son rôle actuel : un membre
  // nommé responsable doit donc se reconnecter et installer son code.
  const [membre] = await base.requete(
    `select m.*, s.code_valide, s.code_propose, s.vu_le < now() - interval '1 minute' as a_marquer
     from sessions s join membres m on m.id = s.membre_id
     where s.empreinte = $1 and s.expire_le > now() and (m.role <> 'responsable'
       or (s.code_valide and s.vu_le > now() - make_interval(hours => $2::int) and s.cree_le > now() - make_interval(hours => $3::int))
       or (not s.code_valide and s.cree_le > now() - make_interval(mins => $4::int)))`,
    [empreinteDe(jeton), config.heuresInactivite, config.heuresSession, config.minutesCode]
  );
  if (!membre) return null;
  if (membre.a_marquer) await base.requete('update sessions set vu_le = now() where empreinte = $1', [empreinteDe(jeton)]);
  return membre;
}

// --- Code à 6 chiffres ---
// La clé proposée est liée à la connexion en cours : une autre personne ne peut pas l'avoir vue avant.
async function proposerCle(base, jeton) {
  const [ligne] = await base.requete(
    'update sessions set code_propose = coalesce(code_propose, $2) where empreinte = $1 returning code_propose',
    [empreinteDe(jeton), codes.nouvelleCle()]
  );
  return ligne.code_propose;
}

// Enregistre la clé si le code saisi est juste. Renvoie les codes de secours, ou null.
async function installerCode(base, membre, saisie) {
  const pas = membre.code_propose && codes.verifierCode(membre.code_propose, saisie);
  if (!pas) return null;
  const secours = codes.nouveauxSecours();
  return base.transaction(async (tx) => {
    const [fait] = await tx.requete(
      'update membres set code_secret = $2, code_dernier_pas = $3 where id = $1 and code_secret is null returning id',
      [membre.id, membre.code_propose, pas]
    );
    if (!fait) return null;
    await tx.requete('delete from codes_secours where membre_id = $1', [membre.id]);
    for (const code of secours) {
      await tx.requete('insert into codes_secours (membre_id, empreinte) values ($1, $2)', [membre.id, empreinteDe(codes.nettoyer(code))]);
    }
    return secours;
  });
}

// Renvoie 'code', 'secours' ou null. Un même code n'est jamais accepté deux fois.
async function verifierSecondFacteur(base, membre, saisie) {
  const propre = codes.nettoyer(saisie);
  const pas = codes.verifierCode(membre.code_secret, propre);
  if (pas) {
    const [accepte] = await base.requete(
      'update membres set code_dernier_pas = $2 where id = $1 and code_secret = $3 and code_dernier_pas < $2 returning id',
      [membre.id, pas, membre.code_secret]);
    return accepte ? 'code' : null;
  }
  const [utilise] = await base.requete('delete from codes_secours where membre_id = $1 and empreinte = $2 returning empreinte', [membre.id, empreinteDe(propre)]);
  return utilise ? 'secours' : null;
}

// Téléphone perdu ou changé : la prochaine connexion installera un nouveau code.
async function oublierCode(base, membreId) {
  await base.transaction(async (tx) => {
    await tx.requete('update membres set code_secret = null, code_dernier_pas = 0 where id = $1', [membreId]);
    await tx.requete('delete from codes_secours where membre_id = $1', [membreId]);
    await tx.requete('delete from sessions where membre_id = $1', [membreId]);
  });
}

const fermerSession = (base, jeton) => base.requete('delete from sessions where empreinte = $1', [empreinteDe(jeton)]);

// Lien à usage unique pour choisir un mot de passe : première connexion d'une
// personne ajoutée par un responsable, ou mot de passe oublié.
// minutes : lien court envoyé par courriel ; il laisse vivre un lien donné par un responsable.
async function creerActivation(base, membreId, { minutes } = {}) {
  const jeton = nouveauJeton();
  await base.transaction(async (tx) => {
    if (!minutes) await tx.requete('delete from activations where membre_id = $1', [membreId]);
    await tx.requete(
      'insert into activations (empreinte, membre_id, expire_le) values ($1, $2, now() + make_interval(mins => $3::int))',
      [empreinteDe(jeton), membreId, minutes || JOURS_ACTIVATION * 24 * 60]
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
// « adresse » (PREMIERE_ADRESSE) remplace l'adresse d'exemple, connue de tous car ce code est public.
const ADRESSE_EXEMPLE = 'responsable@eglise.example';

async function ouvrirPremierAcces(base, code, adresse = '') {
  await base.transaction(async (tx) => {
    await tx.requete('select pg_advisory_xact_lock(7418530)');
    if (adresse) {
      await tx.requete(
        `update membres set courriel = $1 where courriel = $2 and role = 'responsable'
         and not exists (select 1 from membres where courriel = $1)`, [normaliserCourriel(adresse), ADRESSE_EXEMPLE]);
    }
    const [actif] = await tx.requete("select 1 from membres where role = 'responsable' and mot_de_passe is not null");
    if (actif) return;
    const [invite] = await tx.requete("select id from membres where role = 'responsable' limit 1");
    const [membre] = invite ? [invite] : await tx.requete(
      `insert into membres (nom, courriel, role, statut) values ('Premier responsable', $1, 'responsable', 'confirme')
       on conflict (courriel) do update set role = 'responsable', mot_de_passe = null returning id`, [ADRESSE_EXEMPLE]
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
  JOURS_SESSION, proposerCle, installerCode, verifierSecondFacteur, oublierCode, erreurMotDePasse, normaliserCourriel, correspond, trouverMembre, trouverParCourriel, creerMembre,
  verifierConnexion, changerMotDePasse, ouvrirSession, membreDeSession, fermerSession,
  creerActivation, membreDActivation, ouvrirPremierAcces, enGardantUnResponsable, supprimerMembre,
};
