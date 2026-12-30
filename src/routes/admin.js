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
const journal = require('../services/journal');
const { ajouterAcces } = require('./acces');
const { ajouterEspace } = require('./espace');
const { chargerMembre, motDePasseRefuse } = require('./session');

const ADMIN = adresse('admin');

const BOITES = {
  prieres: { singulier: 'Demande de prière', titre: 'Demandes de prière', vide: 'Aucune demande de prière pour le moment.', faire: 'Marquer comme priée', defaire: 'Remettre à prier', fait: 'Priée' },
  messages: { singulier: 'Message', titre: 'Messages', vide: 'Aucun message pour le moment.', faire: 'Marquer comme traité', defaire: 'Remettre à traiter', fait: 'Traité' },
};

// Numéros de don réellement remplis : toute modification demande le mot de passe.
const numerosDe = (donnees) => JSON.stringify((donnees.moyens || []).filter((m) => m.nom || m.numero));

function creerRoutesAdmin(base, { limiteConnexions }) {
  const routeur = express.Router();
  const montrer = (req, res, vue, titre, extra = {}) =>
    afficher(base, req, res, 'admin', `admin/${vue}`, { admin: ADMIN, titrePage: `${titre} · Espace des responsables`, titre, moi: req.membre, fait: req.query.fait, section: '', ...extra });

  const noter = (req, action, options) => journal.noter(base, req.membre, action, options);
  const refuser = (req) => motDePasseRefuse(base, req, limiteConnexions);

  routeur.use(chargerMembre(base, 'responsable'), (req, res, next) => {
    req.langue = 'fr';
    next();
  });
  ajouterAcces(routeur, base, { limiteConnexions });
  // Tout ce qui suit demande un responsable qui a donné son mot de passe et son code.
  routeur.use((req, res, next) => (req.membre ? next() : res.redirect(303, adresse(req.enAttente ? 'admin-code' : 'admin-connexion'))));
  ajouterEspace(routeur, base, { chemin: '/compte', page: 'admin', lien: () => adresse('admin-compte'), limiteConnexions });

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
      res.redirect(303, `${ADMIN}/${boite}`);
    }));
    routeur.post(`/${boite}/:id/supprimer`, asynchrone(async (req, res) => {
      await boites.supprimer(base, boite, req.params.id);
      await noter(req, `${textes.singulier} : suppression`);
      res.redirect(303, `${ADMIN}/${boite}?fait=supprime`);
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
      await noter(req, `${description.titre} : ajout`, { detail: valeurs.titre_fr });
      return res.redirect(303, `${ADMIN}/${table}?fait=enregistre`);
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
      await noter(req, `${description.titre} : modification`, { detail: valeurs.titre_fr });
      return res.redirect(303, `${ADMIN}/${table}?fait=enregistre`);
    }));
    routeur.post(`/${table}/:id/supprimer`, asynchrone(async (req, res) => {
      const [ligne] = await base.requete(`delete from ${table} where id = $1 returning titre_fr`, [req.params.id]);
      if (ligne) await noter(req, `${description.titre} : suppression`, { detail: ligne.titre_fr });
      res.redirect(303, `${ADMIN}/${table}?fait=supprime`);
    }));
  }

  // --- Membres ---
  const fiche = (req, res, statut, { membre, valeurs, erreurs = {}, lien }) =>
    montrer(req, res.status(statut), 'membre', membre ? membre.nom : 'Ajouter un membre',
      { membre, adresseConnexion: `${siteDe(req)}${ADMIN}`, formulaire: { valeurs: valeurs || membre || {}, erreurs }, lienActivation: lien, section: 'membres' });
  const siteDe = (req) => `${config.enProduction ? 'https' : req.protocol}://${req.get('host')}`;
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
    await noter(req, 'Membre ajouté', { cible: membre.id });
    return res.redirect(303, `${ADMIN}/membres/${membre.id}?fait=enregistre`);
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
    // Donner ou retirer l'accès, ou changer l'adresse d'un responsable : mot de passe obligatoire.
    const accesChange = role !== membre.role;
    if (!Object.keys(erreurs).length && (accesChange || (membre.role === 'responsable' && valeurs.courriel !== membre.courriel))) {
      const refus = await refuser(req);
      if (refus) erreurs.mot_de_passe_actuel = refus;
    }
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
    const action = !accesChange ? 'Fiche de membre modifiée' : role === 'responsable' ? 'Accès responsable donné' : 'Accès responsable retiré';
    await noter(req, action, { cible: membre.id });
    return res.redirect(303, `${ADMIN}/membres/${membre.id}?fait=enregistre`);
  }));

  // Le lien n'est montré qu'une fois : le responsable l'envoie lui-même (WhatsApp, SMS…).
  routeur.post('/membres/:id/lien', asynchrone(async (req, res, next) => {
    const membre = await lireMembre(req);
    if (!membre) return next('router');
    if (!membre.courriel) return fiche(req, res, 400, { membre, erreurs: { courriel: 'Ajoutez d’abord une adresse courriel : elle sert à se connecter.' } });
    const refus = await refuser(req);
    if (refus) return fiche(req, res, 400, { membre, erreurs: { lien: refus } });
    const jeton = await comptes.creerActivation(base, membre.id);
    await noter(req, 'Lien de connexion créé', { cible: membre.id });
    return fiche(req, res, 200, { membre, lien: `${siteDe(req)}${adresse('activer', membre.langue)}?jeton=${jeton}` });
  }));

  routeur.post('/membres/:id/code', asynchrone(async (req, res, next) => {
    const membre = await lireMembre(req);
    if (!membre) return next('router');
    const refus = await refuser(req);
    if (refus) return fiche(req, res, 400, { membre, erreurs: { code: refus } });
    await comptes.oublierCode(base, membre.id);
    await noter(req, 'Code à 6 chiffres remis à zéro', { cible: membre.id });
    return res.redirect(303, `${ADMIN}/membres/${membre.id}?fait=enregistre`);
  }));

  routeur.post('/membres/:id/supprimer', asynchrone(async (req, res, next) => {
    const membre = await lireMembre(req);
    if (!membre) return next('router');
    const refus = await refuser(req);
    if (refus) return fiche(req, res, 400, { membre, erreurs: { suppression: refus } });
    if (!(await comptes.supprimerMembre(base, membre.id))) {
      return fiche(req, res, 400, { membre, erreurs: { role: 'Il doit rester au moins un responsable.' } });
    }
    await noter(req, membre.role === 'responsable' ? 'Compte responsable supprimé' : 'Membre supprimé');
    return res.redirect(303, `${ADMIN}/membres?fait=supprime`);
  }));

  // --- Journal ---
  routeur.get('/journal', asynchrone(async (req, res) =>
    montrer(req, res, 'journal', 'Journal des actions', { lignes: await journal.lire(base), maximum: journal.MAXIMUM, section: 'journal' })));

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
    const numerosChanges = nom === 'dons' && numerosDe(donnees) !== numerosDe(actuel);
    if (!Object.keys(erreurs).length && numerosChanges) {
      const refus = await refuser(req);
      if (refus) erreurs.mot_de_passe_actuel = refus;
    }
    if (Object.keys(erreurs).length) {
      // On réaffiche la saisie sans l'ajout ou le retrait demandé : les lignes gardent leur numéro.
      const saisie = editeur.appliquer(actuel, chargerContenu(nom), req.body).donnees;
      return montrerTextes(req, res, 400, nom, saisie, version, erreurs);
    }
    await enregistrerContenu(base, nom, donnees);
    await noter(req, numerosChanges ? 'Numéros de don modifiés' : 'Textes modifiés', { detail: editeur.RUBRIQUES[nom] });
    const ancre = action.includes(':') ? `#${action.split(':')[1].replace(/\.\d+$/, '')}` : '';
    return res.redirect(303, `${ADMIN}/textes/${nom}?fait=enregistre${ancre}`);
  }));

  return routeur;
}

module.exports = { creerRoutesAdmin };
