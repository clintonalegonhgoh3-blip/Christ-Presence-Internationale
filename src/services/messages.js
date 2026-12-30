// Messages du formulaire de contact et demandes de prière.
// Responsable : BACKEND. Les deux boîtes ne sont lisibles que par les responsables.
const { inserer } = require('../base');

const BOITES = { messages: 'messages', prieres: 'prieres' };

function enregistrerMessage(base, { nom, email, message }) {
  return inserer(base, 'messages', { nom, email, message });
}

function enregistrerPriere(base, { nom, contact, sujet }) {
  return inserer(base, 'prieres', { nom, contact, sujet });
}

function lireBoite(base, boite) {
  return base.requete(`select * from ${BOITES[boite]} order by traite, recu_le desc limit 500`);
}

async function marquer(base, boite, id, traite) {
  await base.requete(`update ${BOITES[boite]} set traite = $2 where id = $1`, [id, traite]);
}

async function supprimer(base, boite, id) {
  await base.requete(`delete from ${BOITES[boite]} where id = $1`, [id]);
}

module.exports = { enregistrerMessage, enregistrerPriere, lireBoite, marquer, supprimer };
