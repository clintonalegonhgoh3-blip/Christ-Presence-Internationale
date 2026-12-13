# Documentation du backend

Responsable : **Backend (AL PIDIO)**. Ce document explique la configuration, les données, le formulaire de contact et ce qu'il reste à faire côté serveur. Le code concerné est dans `src/` et `shared/`.

---

## 1. Lancer le serveur

```bash
npm install
npm run dev        # http://localhost:3000, redémarre tout seul
npm test           # tous les tests (à lancer avant chaque pull request)
```

Pour utiliser des réglages personnalisés : copier `.env.example` en `.env`, puis `node --env-file=.env src/server.js`.

## 2. Configuration et secrets

Toutes les variables sont **facultatives** (le site démarre sans). Elles sont lues dans `src/config.js`.

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `PORT` | `3000` | Port du serveur (en local) |
| `NODE_ENV` | — | `development` ou `production` (active la redirection HTTPS dans la politique de sécurité) |
| `LIMITE_MESSAGES` | `5` | Messages maximum par visiteur toutes les 15 minutes |
| `STOCKAGE_MESSAGES` | automatique | `fichier` ou `blob`. Sans cette variable : `blob` dès que `BLOB_READ_WRITE_TOKEN` existe, `fichier` sinon |
| `BLOB_READ_WRITE_TOKEN` | — | **Secret.** Clé d'accès au stockage Vercel Blob. Ajoutée automatiquement par Vercel quand on relie le stockage au projet |
| `TRUST_PROXY` | `1` sur Vercel, sinon rien | Nombre de proxys devant le serveur (pour lire la vraie adresse IP du visiteur). Ne pas y toucher sur Vercel |
| `MESSAGES_FILE` | `data/messages.json` | Fichier où sont écrits les messages (stockage `fichier` seulement) |
| `CONTENU_DIR` | `content/` | Dossier des textes |
| `SMTP_*`, `COURRIEL_DESTINATAIRE` | — | **Pas encore utilisés** : réservés à la notification par courriel (voir §6) |

Au démarrage, le serveur affiche des **avertissements** dans la console si une variable est invalide ou si un fichier de `content/` ne respecte pas la structure attendue (§4). Le site démarre quand même.

### Protéger les secrets

- Aucun secret n'est écrit dans le code. Le seul secret actuel est `BLOB_READ_WRITE_TOKEN` (accès au stockage des messages) ; le mot de passe SMTP s'y ajoutera avec le compte courriel de l'église.
- **Ordinateur :** les valeurs vont dans `.env`, ignoré par Git (`.gitignore` ignore `.env`, `.env.*`, `.vercel/`, `data/`). Seul `.env.example`, sans aucune vraie valeur, est publié.
- **Site en ligne :** les valeurs vont dans Vercel › *Project* › *Settings* › *Environment Variables*. Cocher *Sensitive* pour tout mot de passe ou clé.
- Ne jamais coller un mot de passe dans une *issue*, une *pull request*, un message ou une capture d'écran. Si un secret part par erreur sur GitHub, le **changer immédiatement** chez le fournisseur (le supprimer de l'historique Git ne suffit pas).
- Les journaux du serveur n'écrivent jamais le contenu d'un message de contact (données personnelles).

## 3. Mise en ligne sur Vercel

> **Pour le chef de projet :** les étapes pas à pas de la mise en ligne, les tests à faire et le dépannage sont dans [`docs/mise-en-ligne.md`](mise-en-ligne.md).

Le serveur (`src/server.js`) exporte l'application Express, ce que Vercel sait exécuter. **Rien n'a encore été déployé ni testé sur Vercel** : les points ci-dessous sont à vérifier au premier déploiement.

### Stockage des messages : Vercel Blob

Sur Vercel, le disque du serveur n'est pas durable : le fichier `data/messages.json` n'y fonctionne pas. Les messages du formulaire sont donc enregistrés dans **Vercel Blob** : un petit fichier JSON par message, dans un stockage **privé** (code : `creerStockageBlob` dans `src/services/messages.js`). Deux messages reçus en même temps ne peuvent pas s'écraser, et le nom du fichier ne contient aucune donnée personnelle (`messages/<date>_<identifiant>.json`).

| Où | Stockage utilisé | Choisi par |
| --- | --- | --- |
| Votre ordinateur | `data/messages.json` | `BLOB_READ_WRITE_TOKEN` absent |
| Vercel, stockage Blob relié au projet | Vercel Blob | `BLOB_READ_WRITE_TOKEN` présent (Vercel l'ajoute tout seul) |
| Vercel, **sans** stockage Blob | Aucun : le formulaire répond **503** « La réception des messages n'est pas encore activée » | Évite de perdre des messages sans prévenir. Les pages fonctionnent normalement |

**Créer et relier le stockage (à faire une fois, dans Vercel) :**

1. Projet Vercel › onglet **Storage** › **Create** › **Blob**.
2. Choisir l'accès **Private**. Obligatoire : les messages contiennent des données personnelles, et le code écrit en mode privé (un stockage « Public » ferait échouer l'enregistrement).
3. Relier le stockage au projet, pour **Production** et **Preview**. Vercel ajoute alors `BLOB_READ_WRITE_TOKEN` aux variables d'environnement du projet.
4. **Redéployer** le projet (une variable ajoutée n'est prise en compte que par les nouveaux déploiements).
5. Envoyer un message depuis le site, puis vérifier dans Storage › le stockage Blob › dossier `messages/` qu'un fichier est apparu.

**Lire les messages :** pour l'instant, dans le tableau de bord Vercel (Storage › Blob › `messages/`), ou avec `creerStockageBlob().lire()` dans un script. Aucune page d'administration n'existe encore (§6).

**Tester le vrai stockage depuis son ordinateur** (facultatif) : copier la valeur de `BLOB_READ_WRITE_TOKEN` (visible dans les paramètres du projet Vercel, rubrique *Environment Variables*) dans son fichier `.env` local, puis :

```bash
TEST_BLOB_REEL=1 node --env-file=.env node_modules/jest/bin/jest.js tests/stockage-blob.test.js
```

Ce test écrit un message dans un dossier de test du stockage puis le supprime. Ne jamais envoyer `.env` sur GitHub.

Version du SDK : `@vercel/blob` est **fixé à la version 2.4.0** (sans `^`) : les versions 2.5 et suivantes ajoutent des dépendances avec des failles connues (`npm audit`). À rechanger quand elles seront corrigées.

### À vérifier au premier déploiement

1. Les pages s'affichent (le serveur lit `views/`, `content/` et `shared/` pendant son exécution). Si une erreur « fichier introuvable » apparaît, ajouter un fichier `vercel.json` à la racine, avec le chemin exact du point d'entrée que Vercel affiche dans ses journaux de construction :
   ```json
   { "functions": { "src/server.js": { "includeFiles": "{views,content,shared}/**" } } }
   ```
2. Le dossier `public/` (CSS, JavaScript, images) est servi par Vercel lui-même.
3. La limite de messages fonctionne par visiteur (`TRUST_PROXY` vaut 1 automatiquement). Attention : sur Vercel, la mémoire n'est pas partagée entre les instances du serveur ; la limite est donc une protection de base, pas absolue.

## 4. Données du site

Les textes sont dans `content/*.json` (gérés par l'équipe Contenu). Le backend **définit leur structure** dans `src/services/schema-contenu.js` et la vérifie :

- au démarrage du serveur (avertissements) ;
- dans `npm test` (`tests/donnees.test.js`) : une faute de structure fait échouer la pull request.

Règles communes : une valeur peut toujours être `[À COMPLÉTER : …]` ; les clés commençant par `_` sont des notes ; les clés inconnues sont tolérées.

### Coordonnées : `content/site.json`

| Champ | Format |
| --- | --- |
| `nom` | Texte, **obligatoire** |
| `nomCourt`, `slogan`, `descriptionCourte` | Texte |
| `adresse.rue`, `adresse.ville`, `adresse.complement` | Texte |
| `adresse.codePostal` | Lettres, chiffres, espaces ou tirets (2 à 10 caractères) |
| `telephone` | Chiffres, espaces, points, tirets, parenthèses, « + » au début possible |
| `courriel` | Adresse valide (`nom@domaine.fr`) |
| `carte.urlIntegration` | `""` ou adresse d'intégration OpenStreetMap `https://www.openstreetmap.org/export/embed.html?…` (la politique de sécurité bloque toute autre carte) |
| `carte.lienItineraire` | `""` ou adresse `https://…` |
| `cultePrincipal.jour`, `.heure` | Texte (résumé affiché sur l'accueil) |
| `reseaux[]` | `{ "nom": texte, "url": "" ou https://… }` |

### Événements : `content/activites.json` › `evenements[]`

| Champ | Format |
| --- | --- |
| `titre` | Texte, **obligatoire** |
| `date` | `""` (date inconnue) ou `AAAA-MM-JJ`, **date réelle** (`2026-02-31` est refusée) |
| `heure`, `lieu`, `description` | Texte |

Un événement dont la date est passée disparaît automatiquement du site (le jour même, il reste affiché). Les événements sans date restent en fin de liste.

### Annonces : `content/activites.json` › `annonces[]` (nouveau)

| Champ | Format |
| --- | --- |
| `titre` | Texte, **obligatoire** |
| `texte` | Texte |
| `dateDebut` | `""` (visible tout de suite) ou `AAAA-MM-JJ` : premier jour d'affichage |
| `dateFin` | `""` (sans limite) ou `AAAA-MM-JJ` : dernier jour d'affichage, **inclus**. Ne peut pas précéder `dateDebut` |

Une annonce expirée ou pas encore commencée n'est pas affichée. La rubrique `annonces` est facultative. Pour retirer toutes les annonces : `"annonces": []`.

### Ce que les vues reçoivent (`src/rendu.js`, fonction `donneesPage`)

Pour les Frontends : ces variables sont disponibles dans **toutes** les vues EJS.

| Variable | Contenu |
| --- | --- |
| `site` | Coordonnées (`content/site.json`) |
| `contenu` | Contenu propre à la page (`accueil.json`, `contact.json`…) |
| `activites` | Tout `activites.json` (cultes, groupes, événements bruts, annonces brutes) |
| `evenements` | Événements à venir, triés, avec `dateFormatee` (`jour`, `mois`, `complet`, `iso`) |
| `prochainEvenement` | Premier événement avec une date, ou `null` (pour « prochaine activité » sur l'accueil) |
| `annonces` | Annonces en cours, la plus récente d'abord, avec `dateFormatee` (date de début, ou `null`) |

Fonctions utiles : `champ(valeur)` (affiche en échappant le HTML et surligne `[À COMPLÉTER]`), `estRempli(valeur)`, `lien(idPage)`, `lienTelephone(numero)`.

## 5. Formulaire de contact

Deux routes, mêmes règles de validation (`shared/validation-contact.js`, partagé avec le navigateur) :

| Route | Utilisée par | Succès | Erreurs |
| --- | --- | --- | --- |
| `POST /api/contact` (JSON) | `public/js/formulaire-contact.js` | `201 { "ok": true }` | voir ci-dessous |
| `POST /contact` (formulaire classique, sans JavaScript) | Navigateur sans JavaScript | `303` vers `/contact?envoye=1#formulaire` | page `contact` réaffichée avec les erreurs |

Corps attendu : `{ "nom", "email", "message", "site_web" }` (`site_web` est le champ piège, toujours vide pour un humain).

| Code | Signification | Corps JSON |
| --- | --- | --- |
| `201` | Message enregistré (ou champ piège rempli : ignoré sans le dire) | `{ "ok": true }` |
| `400` | Champs invalides, ou JSON illisible | `{ "ok": false, "erreurs": { "nom": "…", "email": "…", "message": "…" } }` ou `{ "ok": false, "erreur": "…" }` |
| `413` | Envoi de plus de 20 ko | `{ "ok": false, "erreur": "…" }` |
| `429` | Trop de messages (5 par 15 minutes et par visiteur) | `{ "ok": false, "erreur": "…" }` |
| `503` | Stockage indisponible : Vercel sans stockage Blob relié (voir §3) | `{ "ok": false, "erreur": "…" }` |
| `500` | Panne du serveur (détail uniquement dans les journaux) | `{ "ok": false, "erreur": "…" }` |

Règles de validation : nom 2 à 100 caractères ; courriel valide de 254 caractères au plus ; message 10 à 3 000 caractères. Seuls des **textes** sont acceptés (un nombre ou une liste envoyé à l'API est traité comme un champ vide).

### Protections en place

- Politique de sécurité du contenu et en-têtes Helmet (`src/app.js`) ; échappement du HTML dans toutes les vues.
- Limite de messages par adresse IP ; les envois **refusés** (formulaire mal rempli) ne comptent pas dans la limite.
- Champ piège contre les robots.
- Nom et courriel refusent les retours à la ligne et caractères de contrôle (empêche l'injection d'en-têtes dans le futur courriel de notification). Le message garde ses retours à la ligne ; les autres caractères de contrôle sont retirés.
- Taille des envois limitée à 20 ko.
- Une erreur du visiteur (JSON illisible, envoi trop gros) répond par un code 4xx, pas par une panne 500. Les journaux n'écrivent jamais le contenu de la requête.
- Écriture du fichier de messages en deux temps (fichier temporaire puis renommage) et file d'attente : pas de fichier tronqué ni de messages qui s'écrasent.

## 6. À faire / limites connues

| Sujet | État |
| --- | --- |
| Stockage des messages | **Fait** (Vercel Blob, §3), mais pas encore testé sur un vrai stockage : créer le stockage Blob privé puis lancer le test facultatif |
| Notification par courriel | **En attente** du compte SMTP de l'église. Le point d'entrée est `src/services/notification.js` (aujourd'hui, écrit seulement dans la console). Prévoir `nodemailer`, variables `SMTP_*` |
| Lecture des messages | Fichier `data/messages.json` (local) ou tableau de bord Vercel › Blob ; le champ `traite` n'est pas encore utilisé. Un espace d'administration est possible plus tard |
| Conservation des messages | À définir avec l'église (RGPD), puis texte à compléter dans `content/contact.json` et purge automatique éventuelle |
| Limite de messages sur Vercel | Mémoire non partagée entre instances : protection de base. Pour une limite stricte, il faudra un stockage partagé |
| Fuseau horaire | Les dates sont affichées en heure de Paris (`src/services/contenu.js`) |
