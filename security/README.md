# Sécurité de la chaîne d'approvisionnement (dépendances npm)

## Le risque visé : le *slopsquatting*

Un assistant de code IA propose parfois un paquet qui **n'existe pas** : le nom est plausible
(`react-sharepoint-utils`, `babel-core-plus`…), mais halluciné. Des attaquants enregistrent ces
noms sur npm avec un script d'installation malveillant : le premier `npm install` copié tel quel
exécute leur code sur le poste du développeur ou dans la CI, avec ses accès SharePoint/GitHub.
Le *typosquatting* (`reactt`, `lodahs`, `babel-core` pour `@babel/core`) relève du même mécanisme.

Le principe retenu : **aucun nom de paquet n'entre dans le projet sans décision humaine**, et
chaque entrée est vérifiée sur le registre avant d'être acceptée.

## Les couches

| Couche | Où | Ce qu'elle bloque |
| --- | --- | --- |
| Liste des paquets approuvés | `security/dependency-policy.json` | Tout paquet déclaré dans un `package.json` (dépendances, overrides, résolutions) qui n'y figure pas, avec indication des noms connus auxquels il ressemble. |
| Hook Claude Code | `.claude/settings.json` → `scripts/security/guard-package-install.js` | Avant exécution, toute commande `npm/yarn/pnpm/bun install|add`, `npx`, `npm exec`, `dlx` visant un paquet non approuvé ou une source hors registre (git, URL, fichier, `user/repo`). `npm ci` / `npm install` sans argument et les binaires déjà installés (`npx playwright`) passent. La liste appliquée est celle du dépôt git où la commande s'exécute (dossier courant, `cd`, `--prefix`) s'il en a une (`security/` ou `.github/security/dependency-policy.json`), sinon celle-ci. |
| Garde-fou des lockfiles | `npm run security:deps` | Entrée de lockfile (transitifs compris) hors `registry.npmjs.org`, sans empreinte sha512, en lien local, ou avec script d'installation non autorisé (`installScriptsAllowed`). |
| Vérification registre | `npm run security:deps:online` | Paquet direct introuvable (nom halluciné), créé depuis moins de `minPackageAgeDays` jours, téléchargé moins de `minWeeklyDownloads` fois par semaine, version verrouillée absente, scripts `preinstall/install/postinstall` non autorisés. Avertit pour une version dépréciée ou un dépôt source absent. |
| CI `security.yml` | GitHub Actions (PR, `main`, chaque lundi) | Les deux vérifications ci-dessus ; `npm ci --ignore-scripts` ; `npm audit signatures` (signatures et provenance du registre) ; `npm audit` bloquant sur le code livré (`--omit=dev`, sévérité haute), rapport non bloquant sur l'outillage. |
| Dependency Review | PR uniquement | Toute dépendance ajoutée ou modifiée par la PR portant une vulnérabilité de sévérité haute ou critique. |
| SAST CodeQL | GitHub Actions, onglet *Security › Code scanning* | Analyse statique JavaScript/TypeScript (requêtes `security-extended` : XSS, injections, prototype pollution, redirections ouvertes…). |
| Dependabot | `.github/dependabot.yml` | Mises à jour hebdomadaires avec délai de 7 jours après publication (`cooldown`), pour ne pas adopter une version compromise le jour de sa sortie. Les versions imposées par SPFx sont exclues. |

## Ajouter une dépendance (procédure)

1. Se demander si elle est nécessaire : une dépendance évitée est un risque évité.
2. Vérifier le nom **sur npmjs.com**, depuis le lien du dépôt officiel du projet (pas depuis une
   suggestion d'IA ni un résultat de recherche).
3. Ajouter le nom et la raison dans `approvedPackages` de `security/dependency-policy.json`.
4. Installer (`npm install <nom>`, version exacte grâce à `.npmrc`), puis lancer
   `npm run security:deps:online` : aucune erreur ne doit rester.
5. Si le paquet exige un script d'installation, l'examiner avant de l'ajouter à
   `installScriptsAllowed`.
6. La PR qui modifie la politique est relue par une personne : c'est cette relecture qui fait foi.

## À activer côté GitHub (hors dépôt)

- *Settings › Code security* : Dependency graph, Dependabot alerts, Dependabot security updates.
- Si le *default setup* de CodeQL est activé, le désactiver : il entre en conflit avec le job
  `codeql` de `security.yml` (configuration avancée).
- Une règle de protection de `main` exigeant les jobs `Garde-fou anti-slopsquatting`,
  `Revue des dépendances ajoutées` et `SAST (CodeQL)` ; éventuellement un `CODEOWNERS` sur
  `security/` pour imposer une relecture de la politique.

## Limites

- La liste des noms populaires utilisée pour détecter les ressemblances est indicative, pas
  exhaustive.
- Dans une session qui travaille sur plusieurs dépôts, le hook applique la liste du dépôt visé : un dépôt qui fournit sa propre liste décide de ce qu'il accepte.
- Le hook ne voit que les commandes passées par l'outil Bash de Claude Code ; un `npm install`
  tapé à la main n'est rattrapé que par la CI (le `package.json` modifié y échoue).
- Les seuils (ancienneté, téléchargements) arrêtent les noms fraîchement enregistrés, pas la
  compromission d'un paquet ancien et populaire : c'est le rôle des signatures, de `npm audit`, de
  Dependency Review et du délai Dependabot.
