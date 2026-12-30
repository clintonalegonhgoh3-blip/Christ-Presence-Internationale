// Espace des responsables : membres, prières, messages, événements, prédications, textes.
// Responsable : BACKEND. Cet espace est en français uniquement.
const express = require('express');
const config = require('../config');
const { adresse } = require('../pages');
const { validerProfil } = require('../services/profil');
const comptes = require('../services/comptes');
const agenda = require('../services/agenda');
const boites = require('../services/messages');
const editeur = require('../services/editeur');
const { chargerContenu, lireContenus, enregistrerContenu } = require('../services/contenu');
const { purger } = require('../services/entretien');
const { inserer } = require('../base');
const { asynchrone, afficher, texteDe, estIdentifiant } = require('./outils');
const { chargerMembre } = require('./session');

const BOITES = {
  prieres: { titre: 'Demandes de prière', vide: 'Aucune demande de prière pour le moment.', faire: 'Marquer comme priée', defaire: 'Remettre à prier', fait: 'Priée' },
  messages: { titre: 'Messages', vide: 'Aucun message pour le moment.', faire: 'Marquer comme traité', defaire: 'Remettre à traiter', fait: 'Traité' },
};

function creerRoutesAdmin(base) {
  const routeur = express.Router();
  const montrer = (req, res, vue, titre, extra = {}) =>
    afficher(base, req, res, 'admin', `admin/${vue}`, { titrePage: `${titre} · Espace des responsables`, titre, moi: req.membre, fait: req.query.fait, section: '', ...extra });

  routeur.use(chargerMembre(base), (req, res, next) => {
    req.langue = 'fr';
    if (!req.membre) return res.redirect(303, adresse('connexion'));
    if (req.membre.role !== 'responsable') {
      return montrer(req, res.status(403), 'refus', 'Accès réservé').catch(next);
    }
    return next();
  });

  // Un identifiant mal écrit donne une page introuvable, pas une erreur de base de données.
  routeur.param('id', (req, res, next, id) => (estIdentifiant(id) ? next() : next('router')));

  routeur.get('/', asynchrone(async (req, res) => {
    await purger(base);
    const [compte] = await base.requete(`select
      (select count(*)::int from prieres where not traite) as prieres,
      (select count(*)::int from messages where not traite) as messages,
      (select count(*)::int from membres where statut = 'a_confirmer') as a_confirmer,
      (select count(*)::int from membres) as membres`);
    return montrer(req, res, 'accueil', 'Tableau de bord', { compte, section: 'accueil' });
  }));

  // --- Prières et messages ---
  for (const [boite, textes] of Object.entries(BOITES)) {
    routeur.get(`/${boite}`, asynchrone(async (req, res) =>
      montrer(req, res, 'boite', textes.titre, { boite, textes, lignes: await boites.lireBoite(base, boite), section: boite })));
    routeur.post(`/${boite}/:id/traite`, asynchrone(async (req, res) => {
      await boites.marquer(base, boite, req.params.id, req.body.traite === 'oui');
      res.redirect(303, `/admin/${boite}`);
    }));
    routeur.post(`/${boite}/:id/supprimer`, asynchrone(async (req, res) => {
      await boites.supprimer(base, boite, req.params.id);
      res.redirect(303, `/admin/${boite}?fait=supprime`);
    }));
  }

  // --- Événements et prédications ---
  for (const [table, description] of Object.entries(agenda.DESCRIPTIONS)) {
    const formulaire = (req, res, statut, { id, valeurs, erreurs = {} }) =>
      montrer(req, res.status(statut), 'fiche', `${id ? 'Modifier' : 'Ajouter'} ${description.singulier}`,
        { table, description, id, formulaire: { valeurs, erreurs }, section: table });

    routeur.get(`/${table}`, asynchrone(async (req, res) =>
      montrer(req, res, 'liste', description.titre, { table, description, lignes: await agenda.lister(base, table), section: table })));
    routeur.get(`/${table}/nouveau`, asynchrone((req, res) => formulaire(req, res, 200, { valeurs: {} })));
    routeur.post(`/${table}/nouveau`, asynchrone(async (req, res) => {
      const { valeurs, erreurs, valide } = agenda.valider(table, req.body);
      if (!valide) return formulaire(req, res, 400, { valeurs, erreurs });
      await inserer(base, table, valeurs);
      return res.redirect(303, `/admin/${table}?fait=enregistre`);
    }));
    routeur.get(`/${table}/:id`, asynchrone(async (req, res, next) => {
      const [valeurs] = await base.requete(`select * from ${table} where id = $1`, [req.params.id]);
      return valeurs ? formulaire(req, res, 200, { id: valeurs.id, valeurs }) : next('router');
    }));
    routeur.post(`/${table}/:id`, asynchrone(async (req, res) => {
      const { valeurs, erreurs, valide } = agenda.valider(table, req.body);
      if (!valide) return formulaire(req, res, 400, { id: req.params.id, valeurs, erreurs });
      const colonnes = Object.keys(valeurs);
      await base.requete(`update ${table} set ${colonnes.map((c, i) => `${c} = $${i + 2}`).join(', ')} where id = $1`,
        [req.params.id, ...Object.values(valeurs)]);
      return res.redirect(303, `/admin/${table}?fait=enregistre`);
    }));
    routeur.post(`/${table}/:id/supprimer`, asynchrone(async (req, res) => {
      await base.requete(`delete from ${table} where id = $1`, [req.params.id]);
      res.redirect(303, `/admin/${table}?fait=supprime`);
    }));
  }

  // --- Membres ---
  const fiche = (req, res, statut, { membre, valeurs, erreurs = {}, lien }) =>
    montrer(req, res.status(statut), 'membre', membre ? membre.nom : 'Ajouter un membre',
      { membre, formulaire: { valeurs: valeurs || membre || {}, erreurs }, lienActivation: lien, section: 'membres' });
  const lireMembre = (req) => comptes.trouverMembre(base, req.params.id);

  routeur.get('/membres', asynchrone(async (req, res) => {
    const recherche = String(req.query.q || '').trim().slice(0, 100);
    const motif = `%${recherche.replace(/[\\%_]/g, '\\$&')}%`;
    const lignes = await base.requete(
      `select * from membres where nom ilike $1 or coalesce(courriel, '') ilike $1 or telephone ilike $1
       order by statut, lower(nom) limit 500`, [motif]);
    return montrer(req, res, 'membres', 'Membres', { lignes, recherche, section: 'membres' });
  }));

  routeur.get('/membres/nouveau', asynchrone((req, res) => fiche(req, res, 200, {})));
  routeur.post('/membres/nouveau', asynchrone(async (req, res) => {
    const { valeurs, erreurs } = validerProfil(req.body);
    if (Object.keys(erreurs).length) return fiche(req, res, 400, { valeurs, erreurs });
    const membre = await comptes.creerMembre(base, { ...valeurs, statut: 'confirme' });
    if (!membre) return fiche(req, res, 409, { valeurs, erreurs: { courriel: 'Un membre utilise déjà cette adresse.' } });
    return res.redirect(303, `/admin/membres/${membre.id}?fait=enregistre`);
  }));

  routeur.get('/membres/:id', asynchrone(async (req, res, next) => {
    const membre = await lireMembre(req);
    return membre ? fiche(req, res, 200, { membre }) : next('router');
  }));

  routeur.post('/membres/:id', asynchrone(async (req, res, next) => {
    const membre = await lireMembre(req);
    if (!membre) return next('router');
    const { valeurs, erreurs } = validerProfil(req.body);
    const role = req.body.role === 'responsable' ? 'responsable' : 'membre';
    const statut = req.body.statut === 'confirme' ? 'confirme' : 'a_confirmer';
    const saisies = { ...valeurs, role, statut };
    // Sans adresse, une personne qui a un mot de passe ne pourrait plus se connecter.
    if (!valeurs.courriel && membre.mot_de_passe) erreurs.courriel = 'Ce membre se connecte avec son adresse : elle ne peut pas être vide.';
    if (Object.keys(erreurs).length) return fiche(req, res, 400, { membre, valeurs: saisies, erreurs });
    try {
      const fait = await comptes.enGardantUnResponsable(base, (tx) => tx.requete(
        'update membres set nom = $2, courriel = $3, telephone = $4, langue = $5, role = $6, statut = $7 where id = $1',
        [membre.id, valeurs.nom, valeurs.courriel || null, valeurs.telephone, valeurs.langue, role, statut]));
      if (!fait) return fiche(req, res, 400, { membre, valeurs: saisies, erreurs: { role: 'Il doit rester au moins un responsable.' } });
    } catch (erreur) {
      if (erreur.code !== '23505') throw erreur;
      return fiche(req, res, 409, { membre, valeurs: saisies, erreurs: { courriel: 'Un membre utilise déjà cette adresse.' } });
    }
    return res.redirect(303, `/admin/membres/${membre.id}?fait=enregistre`);
  }));

  // Le lien n'est montré qu'une fois : le responsable l'envoie lui-même (WhatsApp, SMS…).
  routeur.post('/membres/:id/lien', asynchrone(async (req, res, next) => {
    const membre = await lireMembre(req);
    if (!membre) return next('router');
    if (!membre.courriel) return fiche(req, res, 400, { membre, erreurs: { courriel: 'Ajoutez d’abord une adresse courriel : elle sert à se connecter.' } });
    const jeton = await comptes.creerActivation(base, membre.id);
    return fiche(req, res, 200, { membre, lien: `${config.enProduction ? 'https' : req.protocol}://${req.get('host')}${adresse('activer', membre.langue)}?jeton=${jeton}` });
  }));

  routeur.post('/membres/:id/supprimer', asynchrone(async (req, res, next) => {
    const membre = await lireMembre(req);
    if (!membre) return next('router');
    if (!(await comptes.supprimerMembre(base, membre.id))) {
      return fiche(req, res, 400, { membre, erreurs: { role: 'Il doit rester au moins un responsable.' } });
    }
    return res.redirect(303, '/admin/membres?fait=supprime');
  }));

  // --- Textes du site ---
  const montrerTextes = (req, res, statut, nom, donnees, version, erreurs = {}) =>
    montrer(req, res.status(statut), 'textes', editeur.RUBRIQUES[nom], {
      nom, version, erreurs, aideRubrique: chargerContenu(nom)._aide, section: 'textes',
      formulaireTextes: editeur.decrire(donnees, '', '', editeur.EXCLUS[nom]),
    });

  routeur.get('/textes', asynchrone((req, res) => montrer(req, res, 'rubriques', 'Textes du site', { rubriques: editeur.RUBRIQUES, section: 'textes' })));

  routeur.param('nom', (req, res, next, nom) => (Object.hasOwn(editeur.RUBRIQUES, nom) ? next() : next('router')));

  routeur.get('/textes/:nom', asynchrone(async (req, res) => {
    const { nom } = req.params;
    const donnees = (await lireContenus(base, [nom]))[nom];
    return montrerTextes(req, res, 200, nom, donnees, editeur.versionDe(donnees));
  }));

  routeur.post('/textes/:nom', asynchrone(async (req, res) => {
    const { nom } = req.params;
    const actuel = (await lireContenus(base, [nom]))[nom];
    const version = editeur.versionDe(actuel);
    if (texteDe(req.body, 'version') !== version) {
      return montrerTextes(req, res, 409, nom, actuel, version, {
        general: 'Ces textes ont été modifiés entre-temps, peut-être par un autre responsable. Voici la version actuelle : refaites votre modification.',
      });
    }
    const action = texteDe(req.body, 'action');
    const { donnees, erreurs } = editeur.appliquer(actuel, chargerContenu(nom), req.body, action);
    if (Object.keys(erreurs).length) return montrerTextes(req, res, 400, nom, donnees, version, erreurs);
    await enregistrerContenu(base, nom, donnees);
    const ancre = action.includes(':') ? `#${action.split(':')[1].replace(/\.\d+$/, '')}` : '';
    return res.redirect(303, `/admin/textes/${nom}?fait=enregistre${ancre}`);
  }));

  return routeur;
}

module.exports = { creerRoutesAdmin };
