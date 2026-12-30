# Christ Présence Internationale

Site et application de l'église, en français et en anglais (`/en`), installable sur iPhone et Android depuis le navigateur. Première version prévue le **30 janvier 2027**.

**Ouvert à tous :** Accueil · À propos · Activités · Enseignements · Prière · Dons · Contact · Installer l'application · Mentions légales.
**Avec un compte :** Mon espace (membres) et l'espace des responsables ( prières, messages, membres, événements, prédications, textes du site).

Les informations de l'église sont pour l'instant **inventées** (« Exemple », numéros à zéros). Un bandeau le signale sur tout le site.

---

## 1. Installer le projet (à faire une fois)

1. Installer **Node.js** (version LTS 22 ou plus récente) : <https://nodejs.org>
   Vérifier dans un terminal : `node --version`
      2. Récupérer le projet :
      ```bash
      git clone https://github.com/clintonalegonhgoh3-blip/Christ-Presence-Internationale.git
      cd Christ-Presence-Internationale
      npm install
      ```
3. Lancer le site :
   ```bash
   npm run dev
   ```
   Ouvrir <http://localhost:3000> dans le navigateur. Le serveur redémarre tout seul quand un fichier change.
   Aucune base de données à installer : une base embarquée est créée dans `data/base/`.
4. Créer le premier responsable (site arrêté, avec Ctrl + C) :
   ```bash
   npm run responsable -- "Prénom Nom" adresse@exemple.com
   ```
   Relancer le site, puis ouvrir le lien affiché pour choisir le mot de passe. Les autres responsables se nomment ensuite dans Membres.

## 2. Commandes utiles

| Commande | Ce qu'elle fait |
| --- | --- |
| `npm run dev` | Lance le site en mode développement (redémarrage automatique) |
| `npm start` | Lance le site en mode normal |
| `npm test` | Lance tous les tests automatiques (à faire avant chaque *pull request*) |
| `npm run responsable` | Crée le premier responsable ou répare son accès |
| `npm run contenu` | Liste tous les textes encore marqués `[À COMPLÉTER : …]` |
| `npm run build` | Génère une version statique du site dans `dist/` (aperçu sans serveur : ni comptes, ni envoi de formulaires) |

## 3. Qui travaille où

Chaque membre a « ses » fichiers : cela évite que deux personnes modifient le même fichier en même temps (conflits Git).

| Dossier / fichier | Rôle | Contenu |
| --- | --- | --- |
| `content/*.json` | **Contenu-ALE GONH-GOH** | Tous les textes, horaires, coordonnées, équipe, prédications |
| `views/partials/debut.ejs`, `fin.ejs`, `en-tete-page.ejs` | **Frontend 1-DJONGON** | En-tête, menu, pied de page communs |
| `views/accueil.ejs`, `a-propos.ejs`, `404.ejs` | **Frontend 1-DJONGON** | Pages Accueil, À propos, page introuvable |
| `public/css/base.css`, `mise-en-page.css` | **Frontend 1-DJONGON** | Couleurs, polices, structure générale |
| `public/js/menu.js` | **Frontend 1-DJONGON** | Menu sur téléphone |
| `views/horaires-activites.ejs`, `enseignements.ejs`, `contact.ejs`, `mentions-legales.ejs`, `partials/liste-evenements.ejs` | **Frontend 2-ALOUA** | Pages Horaires, Enseignements, Contact, Mentions légales |
| `public/js/formulaire-contact.js` | **Frontend 2-ALOUA** | Vérification et envoi du formulaire |
| `public/css/composants.css`, `pages.css` | **Frontend 1-DJONGON et 2-ALOUA** | Chacun dans sa partie (indiquée par des titres dans le fichier) |
| `src/`, `shared/` | **Backend-AL PIDIO** | Serveur, routes, base de données, comptes, sécurité |
| `locales/en.json` | **Contenu-ALE GONH-GOH** | Traduction anglaise des phrases fixes |
| `tests/` | **Tests-KOUDADJE** | Tests automatiques et plan de tests manuels |
| `scripts/`, `.github/`, `package.json`, `README.md` | **Chef de projet-ALE GONH-GOH** | Outils, intégration continue, documentation |

## 4. Modifier le contenu

**Le plus simple : l'espace des responsables.** Les responsables modifient en ligne les textes, les coordonnées, les numéros de don, les événements et les prédications, dans les deux langues. Si l'anglais est vide, le français s'affiche.

Les fichiers de `content/` sont la **version de départ** :

- Dès qu'une rubrique est enregistrée dans Textes du site, c'est la version en ligne qui compte : modifier son fichier ne change plus le site.
- Les événements et prédications de `content/` sont copiés une seule fois, à la création de la base.
- Les textes traduits ont la forme `{ "fr": "…", "en": "…" }`. Les clés qui commencent par `_` sont des notes.

Avant l'ouverture au public :

- [ ] remplacer toutes les informations inventées, y compris les numéros Mixx et Flooz ;
- [ ] compléter et faire relire les mentions légales (statut de l'église, hébergeur) ;
- [ ] décocher le bandeau dans « Coordonnées de l'église » ;
- [ ] remplacer le symbole provisoire par le logo (`public/img/`, puis `node scripts/creer-icones.js`).

Photos de l'équipe : `public/img/equipe/` (demander l'accord écrit de chaque personne).

## 5. Travailler à plusieurs avec Git

1. Toujours partir d'une version à jour : `git checkout main` puis `git pull`.
2. Créer une branche par tâche : `git checkout -b front2/formulaire-compteur`.
3. Faire des *commits* courts, en français : `git commit -m "Contact : ajoute le compteur de caractères"`.
4. Avant d'envoyer : `npm test` doit afficher **tous les tests réussis**.
5. Envoyer la branche (`git push -u origin <nom-de-branche>`) et ouvrir une *pull request* sur GitHub.
6. Le chef de projet relit et fusionne. Personne ne pousse directement sur `main`.

Les tests se lancent aussi automatiquement sur GitHub à chaque *pull request* (`.github/workflows/tests.yml`).

## 6. Comment ça marche

- **Base de données** : PostgreSQL en ligne (`DATABASE_URL`), PostgreSQL embarqué (PGlite) sur un ordinateur et dans les tests. La structure est dans `netlify/database/migrations/` : pour la changer, ajouter un nouveau dossier daté, ne jamais modifier une migration déjà appliquée.
- **Langues** : les phrases fixes sont écrites en français dans le code, `t('Menu')`, et traduites dans `locales/en.json`. Un test échoue si une traduction manque.
- **Comptes** : mots de passe hachés (scrypt), session de 30 jours dans un cookie (responsables : 2 heures sans activité, 24 heures au plus). Mot de passe oublié : le membre reçoit par courriel un lien valable une heure (Brevo, offre gratuite), si `BREVO_CLE`, `COURRIEL_EXPEDITEUR` et `ADRESSE_SITE` sont réglés. Sinon, et pour un responsable, un responsable crée le lien dans Membres et l'envoie lui-même.
- **Espace des responsables** : `/admin` sur un ordinateur. En ligne, son adresse est secrète (variable `ADRESSE_ADMIN`, 12 à 60 lettres minuscules, chiffres ou tirets) et ne doit apparaître ni dans ce dépôt ni dans une *issue*. Les responsables se connectent seulement là : `/connexion` refuse leur compte avec le message habituel, et aucune page du site n'y conduit. Leur cookie n'est envoyé qu'à cette adresse. Chacun la garde en favori ; elle est aussi affichée sur la fiche de chaque responsable dans Membres. Après le mot de passe, il donne un code à 6 chiffres (TOTP, `src/services/code.js`) ou un code de secours. Les actions graves redemandent le mot de passe et toutes les modifications sont notées dans le journal, 12 mois.
- **Responsable bloqué** (téléphone et codes de secours perdus) : un autre responsable remet son code à zéro depuis Membres. S'il est seul, lancer `npm run responsable` avec `DATABASE_URL` : son code et son mot de passe se refont avec le lien affiché.
- **Formulaires** : ils fonctionnent sans JavaScript. Protections : 5 envois par 15 minutes et par visiteur, champ piège anti-robots, refus des envois venant d'un autre site.
- **Dons** : la page affiche les numéros de l'église, aucun paiement ne passe par le site. Un numéro composé de zéros est considéré comme provisoire et n'est jamais affiché.
- **Application** : `public/sw.js` garde les pages publiques déjà vues pour une lecture sans connexion. Les pages liées à un compte ne sont jamais gardées. Après une suppression de fichier dans `public/`, vérifier la liste `DE_BASE`.

## 7. Données personnelles

- Les prières et les messages ne sont lus que par les responsables et sont supprimés au bout de 12 mois (`conservationMois` dans `src/config.js`).
- Un membre peut supprimer son compte lui-même.
- La page Mentions légales cite la loi togolaise n° 2019-014. Elle doit être relue par un responsable, qui vérifiera aussi les formalités éventuelles auprès de l'IPDCP, l'autorité togolaise de protection des données.

## 8. Mise en ligne

L'application a besoin d'un hébergeur Node.js 22 et d'une base PostgreSQL. Variables : voir `.env.example`. En production, le serveur refuse de démarrer sans `ADRESSE_ADMIN` ni `DATABASE_URL`, pour ne jamais perdre de données en silence. Le site doit être servi en HTTPS, sinon la connexion ne fonctionne pas.

**Netlify** (site d'essai) : l'application tourne sur Netlify Server (accès anticipé, `netlify/server/index.mjs`) avec Netlify Database. Netlify applique les migrations avant chaque mise en ligne. Au tout premier démarrage, la variable secrète `PREMIER_ACCES` ouvre `/activer?jeton=<sa valeur>` pour choisir le mot de passe du premier responsable (adresse de connexion `responsable@eglise.example`, à changer ensuite dans Membres, ou avec la variable `PREMIERE_ADRESSE`). Ce lien cesse de fonctionner dès qu'il a servi.
