// Ménage de la base et protection contre les abus.
const crypto = require('crypto');
const config = require('../config');

// Supprime ce qui a expiré. Lancé au démarrage et à l'ouverture de l'espace des responsables.
async function purger(base) {
  await base.requete('delete from sessions where expire_le < now()');
  await base.requete('delete from activations where expire_le < now()');
  await base.requete("delete from tentatives where le < now() - interval '1 day'");
  for (const table of ['messages', 'prieres']) {
    await base.requete(`delete from ${table} where recu_le < now() - make_interval(months => $1::int)`, [config.conservationMois]);
  }
}

// Compte une tentative et répond vrai si la limite est dépassée. Le compteur est en
// base pour rester juste même si l'hébergeur fait tourner plusieurs serveurs.
// La clé est hachée : aucune adresse IP n'est enregistrée en clair.
async function limiteDepassee(base, cle, maximum, minutes = config.fenetreLimiteMinutes) {
  const empreinte = crypto.createHash('sha256').update(cle).digest('hex');
  await base.requete('insert into tentatives (cle) values ($1)', [empreinte]);
  const [{ total }] = await base.requete(
    'select count(*)::int as total from tentatives where cle = $1 and le > now() - make_interval(mins => $2::int)',
    [empreinte, minutes]
  );
  return total > maximum;
}

module.exports = { purger, limiteDepassee };
