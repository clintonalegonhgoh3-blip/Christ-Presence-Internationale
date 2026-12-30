// Ménage de la base et protection contre les abus.
const crypto = require('crypto');
const config = require('../config');

// Supprime ce qui a expiré. Lancé au démarrage et à l'ouverture de l'espace des responsables.
async function purger(base) {
  await base.requete('delete from sessions where expire_le < now()');
  await base.requete('delete from activations where expire_le < now()');
  await base.requete("delete from tentatives where le < now() - interval '1 day'");
  for (const [table, date] of [['messages', 'recu_le'], ['prieres', 'recu_le'], ['journal', 'le']]) {
    await base.requete(`delete from ${table} where ${date} < now() - make_interval(months => $1::int)`, [config.conservationMois]);
  }
}

// Compte une tentative et répond vrai si la limite est dépassée. Le compteur est en
// base pour rester juste même si l'hébergeur fait tourner plusieurs serveurs.
// La clé est hachée : aucune adresse IP n'est enregistrée en clair.
async function limiteDepassee(base, cle, maximum, minutes = config.fenetreLimiteMinutes) {
  await compter(base, cle);
  return (await total(base, cle, minutes)) > maximum;
}

const empreinteDe = (cle) => crypto.createHash('sha256').update(cle).digest('hex');
const compter = (base, cle) => base.requete('insert into tentatives (cle) values ($1)', [empreinteDe(cle)]);

// Nombre de tentatives déjà comptées, sans en ajouter une.
async function total(base, cle, minutes = config.fenetreLimiteMinutes) {
  const [{ nombre }] = await base.requete(
    'select count(*)::int as nombre from tentatives where cle = $1 and le > now() - make_interval(mins => $2::int)',
    [empreinteDe(cle), minutes]
  );
  return nombre;
}

module.exports = { purger, limiteDepassee, compter, total };
