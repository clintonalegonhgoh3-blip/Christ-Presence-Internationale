# Mise en ligne du site : note pour le chef de projet

De la part du **Backend (AL PIDIO)** · pull request n°6 · décembre 2026

## 1. En bref

- Le backend est **prêt** (pull request n°6, vérifications GitHub réussies). Tout fonctionne en local : pages, formulaire, enregistrement des messages, 100 tests automatiques.
- **Rien n'a encore été déployé sur Vercel.** Je n'ai donc pas pu vérifier ce qui dépend de Vercel lui-même (voir §5).
- Il vous reste environ **30 minutes** : fusionner, créer le projet Vercel, créer un stockage « Blob » privé pour les messages, redéployer, tester.
- Les messages du formulaire **ne sont pas envoyés par courriel** (en attente d'un compte courriel de l'église). Il faudra aller les lire dans Vercel (§4).

## 2. Étapes, dans l'ordre

### A. Relire et fusionner la pull request n°6

- Fichiers d'autres rôles que j'ai dû toucher : `content/activites.json` (nouvelle rubrique `annonces`), `package.json` et `package-lock.json` (un paquet ajouté, Node 20 minimum), `.gitignore`, `.env.example`, `docs/`, et trois nouveaux fichiers dans `tests/`. Aucun test existant n'est modifié.
- Le détail de ce qui change est dans la description de la pull request.

### B. Créer le projet sur Vercel

1. vercel.com › **Add New… › Project** › importer le dépôt GitHub `Christ-Presence-Internationale`, branche `main`.
2. Réglages proposés :
   - **Framework Preset :** Express (ou *Other* s'il n'est pas proposé).
   - **Root Directory :** la racine du dépôt (ne rien changer).
   - **Node.js Version :** 22.x (Settings › General). Minimum 20.
   - **Output Directory :** laisser vide. Ne pas mettre `dist` : cette commande (`npm run build`) fabrique seulement une version de démonstration sans serveur, inutile en ligne. Si Vercel affiche une erreur au sujet d'un dossier de sortie, désactiver la commande de build dans *Build & Development Settings* (case *Override*, champ vide).
3. **Aucune variable d'environnement** n'est à écrire pour que les pages s'affichent.
4. Lancer le déploiement. Les pages marchent déjà, mais le formulaire répondra « La réception des messages n'est pas encore activée » tant que l'étape C n'est pas faite. C'est voulu : aucun message n'est perdu en silence.

### C. Créer le stockage des messages (Vercel Blob, privé)

1. Dans le projet Vercel : onglet **Storage** › **Create** › **Blob**.
2. Choisir l'accès **Private**. **Obligatoire** : les messages contiennent des noms et des courriels, et le site écrit en mode privé (un stockage « Public » ferait échouer l'enregistrement).
3. Relier le stockage au projet, pour **Production et Preview**.
4. Vercel ajoute tout seul la variable `BLOB_READ_WRITE_TOKEN` au projet. **Ne rien écrire à la main.**
5. **Redéployer** (Deployments › les trois points › Redeploy) : une variable ajoutée n'est lue que par les nouveaux déploiements.

### D. Tester le site en ligne

- [ ] Les 6 pages s'affichent, avec les styles (CSS) et le menu qui fonctionne.
- [ ] Une adresse inventée (`/test`) affiche la page « Page introuvable ».
- [ ] Page Contact : envoyer un vrai message de test → la confirmation s'affiche.
- [ ] Vercel › Storage › le Blob › dossier `messages/` : un fichier est apparu. Le supprimer ensuite si c'était un essai.
- [ ] Envoyer 6 messages de suite : le sixième est refusé avec un message clair (5 par visiteur toutes les 15 minutes).
- [ ] Envoyer un formulaire vide ou incomplet : chaque champ affiche son erreur.

## 3. Si quelque chose ne marche pas

| Symptôme | Cause probable | Solution |
| --- | --- | --- |
| Erreur de construction : aucun point d'entrée trouvé | Vercel ne reconnaît pas `src/server.js` | Créer un fichier `index.js` à la racine contenant `module.exports = require('./src/server');` |
| Pages en erreur 500, journaux : `ENOENT … views` ou `… content` | Vercel n'a pas inclus les dossiers lus à l'exécution | Ajouter `vercel.json` à la racine : `{ "functions": { "src/server.js": { "includeFiles": "{views,content,shared}/**" } } }` (adapter le chemin à l'entrée que Vercel affiche dans les journaux de construction). Un essai local avec l'outil de Vercel indique que ce n'est normalement pas nécessaire |
| Le formulaire répond « pas encore activée » après l'étape C | Le jeton n'est pas visible par ce déploiement | Vérifier que le Blob est relié à l'environnement utilisé (Production ou Preview), puis redéployer |
| Le formulaire répond « n'a pas pu être envoyé » (erreur 500) | Souvent : le Blob a été créé en « Public » | Le recréer en **Private** et le relier au projet. Le détail de l'erreur est dans Vercel › *Logs* (le site ne l'affiche jamais au visiteur) |
| Tous les visiteurs sont bloqués après quelques messages | Mauvaise lecture de l'adresse IP du visiteur | Ne pas définir `TRUST_PROXY` à la main (Vercel est détecté automatiquement) |

## 4. Lire les messages reçus

Aucune page d'administration n'existe (pas demandée). En attendant :

- Vercel › Storage › le Blob › dossier `messages/` : **un fichier JSON par message**, du plus ancien au plus récent (la date est dans le nom du fichier). Le fichier contient nom, courriel, message et date de réception.
- **Prévoir une personne qui consulte régulièrement ce dossier**, puisqu'aucun courriel n'est envoyé pour l'instant.
- Ces messages sont des **données personnelles** : ne les copier ni dans GitHub, ni dans un groupe de discussion public.

## 5. Ce qui n'a pas pu être vérifié avant le déploiement

- Le stockage Blob a été testé avec un faux stockage en mémoire, pas avec un vrai. Un test facultatif existe pour le vrai (voir `docs/backend.md`, partie 3).
- Un essai avec l'outil de suivi de fichiers de Vercel (`@vercel/nft`) montre que les 11 vues, les 7 fichiers `content/` et `shared/` seraient bien inclus dans le déploiement. C'est une simulation, pas un vrai déploiement.
- Le nom de fichier `src/server.js` comme point d'entrée est probablement reconnu par Vercel, sans que ce soit confirmé : voir le tableau §3.
- La limite de 5 messages par visiteur est une protection de base : sur Vercel, la mémoire n'est pas partagée entre les serveurs, un visiteur déterminé peut donc la contourner.

## 6. Secrets

- Seul secret actuel : `BLOB_READ_WRITE_TOKEN`, géré par Vercel. Il n'est écrit dans aucun fichier du dépôt.
- Les futurs secrets (mot de passe du compte courriel) iront dans Vercel › *Settings* › *Environment Variables*, en cochant *Sensitive*. **Jamais dans GitHub, une *issue*, une pull request ou un message.**
- En cas de fuite d'un secret : le régénérer chez le fournisseur tout de suite (supprimer le message ne suffit pas).

## 7. Avant d'ouvrir le site au public (hors backend)

- **Contenu :** 77 éléments sont encore marqués `[À COMPLÉTER]` (voir `npm run contenu`) : adresse, téléphone, courriel, horaires, équipe, prédications, mentions légales.
- **Mentions légales et données personnelles :** durée de conservation des messages et personne qui les lit, à définir avec l'église (texte à compléter dans `content/contact.json`).
- **Carte :** renseigner `carte.urlIntegration` dans `content/site.json` (adresse d'intégration OpenStreetMap uniquement).
- **Polices :** les héberger sur le site au lieu de Google Fonts (README, partie 7).
- **Domaine personnalisé :** Vercel › *Settings* › *Domains*. Le HTTPS est géré par Vercel.
- **Frontend :** la pull request n°5 (bande « Culte en direct ») lit une rubrique `direct` qui n'existe pas encore dans `content/site.json`.

## 8. Prochaine tâche backend, quand l'église aura un compte courriel

Envoyer un courriel à l'église à chaque nouveau message (`src/services/notification.js`, avec `nodemailer`). Il faudra : l'adresse qui reçoit les messages, l'hôte et le port SMTP, l'identifiant et le mot de passe du compte. Temps estimé : une demi-journée, tests compris.

## 9. Commandes utiles

```bash
npm ci               # installer exactement les paquets prévus
npm test             # 100 tests automatiques
npm start            # lancer le site sur http://localhost:3000
npm run contenu      # lister les textes encore à compléter
```

Documentation complète du backend : `docs/backend.md`. Questions : AL PIDIO.
