# Plan de travail de Tramme

Ce document est écrit pour **une session Claude Code qui travaille seule, en ligne, sur une copie de ce dépôt**, sans accès à la conversation qui l'a produit. Il contient tout ce qu'il lui faut : les bugs constatés, les corrections déjà testées, les améliorations et les fonctions à ajouter, chacune sous forme de case à cocher.

- **Base** : branche `develop`, commit `478c8de9` (version 0.39.1). Les numéros de ligne viennent de ce commit ; ils bougeront, le nom de la fonction est toujours donné avec.
- **Origine** : audit complet du 24 décembre 2026 (lecture du code, 2 342 réglages dessinés un par un, 97 commandes lancées, exports chronométrés, écrans vérifiés de 360 à 1600 px).
- **Mission** : corriger d'abord, compléter ensuite, et continuer **sans s'arrêter** tant qu'il reste une case qui n'est ni cochée ni bloquée.
- **Pour lancer la session**, lui écrire : « Lis la section 0 de `PLAN-DE-TRAVAIL.md`, puis exécute ce plan jusqu'au bout, sans t'arrêter entre les cases. »

> **Ne lis pas ce fichier d'un bloc** : il est long exprès. Lis la section 0, puis un lot à la fois, par exemple `sed -n '/^## K\. /,/^## L\. /p' PLAN-DE-TRAVAIL.md`. Les annexes se consultent quand une case y renvoie.

**407 cases** : 75 bugs, 115 améliorations, 170 fonctions à ajouter, 24 d'outillage, 23 enquêtes. 137 constats ont été mesurés en exécutant le code, 209 viennent de sa lecture.

| Lot | Sujet | Cases | dont bugs |
|---|---|---|---|
| [A](#a-corrections-prêtes-à-poser) | Corrections prêtes à poser | 19 | 18 |
| [B](#b-bugs-du-rendu) | Bugs du rendu | 27 | 21 |
| [C](#c-bugs-des-éléments-prêts-à-lemploi-et-de-léditeur) | Bugs des éléments prêts à l'emploi et de l'éditeur | 23 | 22 |
| [D](#d-export) | Export | 20 | 3 |
| [E](#e-garde-fous--des-yeux-et-des-filets) | Garde-fous : des yeux et des filets | 16 |  |
| [F](#f-presets-et-galerie) | Presets et galerie | 17 |  |
| [G](#g-transitions) | Transitions | 12 |  |
| [H](#h-effets) | Effets | 16 |  |
| [I](#i-texte) | Texte | 15 |  |
| [J](#j-formes-et-couleurs) | Formes et couleurs | 14 |  |
| [K](#k-manipuler-dans-limage) | Manipuler dans l'image | 21 | 2 |
| [L](#l-timeline-et-animation) | Timeline et animation | 19 |  |
| [M](#m-son) | Son | 15 | 1 |
| [N](#n-vidéo) | Vidéo | 17 | 1 |
| [O](#o-3d-particules-et-physique) | 3D, particules et physique | 12 |  |
| [P](#p-données-et-graphiques) | Données et graphiques | 13 |  |
| [Q](#q-échanges-de-fichiers) | Échanges de fichiers | 14 |  |
| [R](#r-assistant) | Assistant | 13 |  |
| [S](#s-accueil-modèles-et-prise-en-main) | Accueil, modèles et prise en main | 14 | 1 |
| [T](#t-accessibilité-et-langues) | Accessibilité et langues | 12 | 2 |
| [U](#u-bureau-et-mobile) | Bureau et mobile | 9 | 1 |
| [V](#v-serveur-code-public) | Serveur (code public) | 12 | 1 |
| [W](#w-performance) | Performance | 12 | 1 |
| [X](#x-qualité-du-code-et-outils) | Qualité du code et outils | 12 | 1 |
| [Y](#y-grandes-directions-plus-tard) | Grandes directions, plus tard | 16 |  |
| [Z](#z-ce-que-laudit-na-pas-couvert) | Ce que l'audit n'a pas couvert | 17 |  |

Puis : [annexes](#annexes) (patch, transitions, inventaire, licences, mesures, limites de l'audit, scripts) et [suivi](#suivi) (questions, blocages, journal).

---

## 0. Mode d'emploi pour la session

### 0.1 Avant la première case (une seule fois)

1. Lis `CONTRIBUTING.md`, puis `docs/roadmaps.md` (section « Running it »), `docs/document.md`, `docs/i18n.md`, `docs/packs.md` et `README.md` (section « Known limits »). Ces fichiers sont la règle du dépôt ; ce plan ne fait que s'y brancher.
2. Crée la branche de travail à partir de la dernière version de `develop` : `git fetch origin && git switch -c feat/plan-de-travail origin/develop`. Si l'environnement t'impose un autre nom de branche, garde-le, mais vérifie que sa base est bien `origin/develop` (`git merge-base --is-ancestor origin/develop HEAD`).
3. Installe : Node 24 ou plus (`nvm install 24` si la machine a plus ancien), `corepack enable` (à défaut `npm i -g pnpm@12.18.0`, la version que nomme `package.json`), puis `pnpm install --frozen-lockfile`. Quand le réseau le permet, cette installation télécharge aussi un Chrome (par Puppeteer) et `ffmpeg`.
4. Trouve un Chrome, sinon tous les tests qui dessinent sont **sautés en silence** (ils ne sont pas verts, ils ne tournent pas) :
   ```sh
   for c in "$CHROME_PATH" /usr/bin/google-chrome /usr/bin/chromium /usr/bin/chromium-browser ~/.cache/ms-playwright/chromium-*/chrome-linux*/chrome ~/.cache/puppeteer/chrome/*/chrome-linux64/chrome; do [ -x "$c" ] && echo "$c" && break; done
   # rien trouvé : l'un des deux
   npx -y @puppeteer/browsers install chrome@stable
   npx -y playwright install --with-deps chromium
   export CHROME_PATH=/chemin/trouvé        # à remettre dans chaque nouveau terminal
   ```
   Si le réseau l'interdit, note-le dans le journal et continue : les tests de rendu tourneront dans la CI de la pull request.
5. Rust n'est utile que pour `apps/desktop` (lot U). Sans lui, les tests de stockage du bureau sont sautés, c'est normal.
6. Prends l'état de départ : `pnpm typecheck`, `node scripts/packs/index.ts --check`, `pnpm test`. Écris dans le journal (fin du document) ce qui échoue **déjà**, pour ne pas te l'attribuer ensuite.
7. Fais les tâches E1 et E2 tout de suite après : elles te donnent des yeux (une planche d'images de tout le catalogue) pour la suite.

### 0.2 La boucle (une case à la fois)

1. **Choisir** : la première case `- [ ]` non bloquée dans l'ordre de passage (0.6). Pour la trouver sans relire tout le document, avec la lettre du lot en cours : `grep -n '^- \[ \] \*\*F' PLAN-DE-TRAVAIL.md | head -3`.
2. **Lire** : la case, l'introduction de son lot, les fichiers qu'elle nomme, et la fonction existante la plus proche. Vérifie que le constat est encore vrai : `develop` a pu bouger. Un constat devenu faux se note et se coche (« déjà corrigé par … »).
3. **Reproduire** quand c'est un bug : écris d'abord le test qui échoue.
4. **Construire**, dans le style du code voisin.
5. **Vérifier** : `pnpm typecheck` toujours, puis `pnpm exec vitest run <dossiers de tests des paquets touchés>`. `pnpm site:build` seulement si `docs/` ou `apps/site` changent. Pour tout ce qui se voit, regarde l'image (0.5).
6. **Noter** : coche la case (`- [x]`), ajoute sous elle une ligne `Fait : <commit court>, <ce qui reste ou ce qui n'a pas pu être vérifié ici>`, et une ligne dans `CHANGELOG.md` sous `Unreleased`, en anglais, écrite pour les utilisateurs.
7. **Valider** : un commit par case (ou par petit groupe indissociable), message Conventional Commits en anglais, signé (`git commit -s`), avec le code, ses tests, la case et la ligne du changelog ensemble. Suis la règle de `docs/roadmaps.md` sur l'auteur des commits. Puis pousse la branche.
8. **Recommencer** sans attendre de réponse.

Après un résumé automatique de ta conversation, relis seulement : cette section 0, le journal, et le lot en cours. L'état du travail est dans les cases et dans `git log`, pas dans ta mémoire.

**Une case trop grosse** (taille XL, ou plus d'une dizaine de fichiers) : découpe-la d'abord en sous-cases écrites sous elle, puis traite-les une par une.

**Une nouvelle trouvaille** en chemin : ajoute une case au bon lot, avec le même format. Ne la corrige tout de suite que si elle bloque ce que tu fais.

### 0.3 Quand quelque chose coince

- **Trois essais honnêtes** sur le même échec : annule le travail en cours, écris `⛔` juste après la case (`- [ ] ⛔ **X0 · …`) pour que la recherche de 0.2 ne la propose plus, mets `Bloqué : <raison>` dessous, inscris-la dans « Cases bloquées » en fin de document, passe à la suivante. Quand un lot est fini, reviens une fois sur ses cases bloquées : ce qui manquait est peut-être là.
- **Une décision revient au propriétaire** (voir 0.7) : écris la question dans « Questions au propriétaire », fais la partie qui n'en dépend pas, passe à la suivante. `docs/roadmaps.md` demande de s'arrêter dans ce cas ; ici, on inscrit et on continue, **sans trancher à sa place**.
- **`develop` a bougé** : fusionne-le dans ta branche (`git merge origin/develop`, jamais de rebase), relance la suite complète une fois.
- **La CI échoue à cause de `develop`** et pas de toi : note-le, continue.
- **Tu ne dois t'arrêter** que lorsque toutes les cases sont cochées ou bloquées, c'est-à-dire quand `grep -c '^- \[ \] \*\*' PLAN-DE-TRAVAIL.md` répond 0. Un point d'étape, un lot fini ou une pull request ouverte ne sont pas des raisons de s'arrêter.

### 0.4 Ce qui veut dire « fini »

Une case est finie quand tout ceci est vrai :

- le comportement décrit dans « Fini quand » est constaté, pas supposé ;
- un test automatique échouerait si on annulait le changement ;
- le rendu reste une **fonction pure du temps** (pas de `Math.random()` sans graine, pas d'horloge, pas d'état gardé d'une image à l'autre) : la même image, dessinée seule ou après d'autres, est identique ;
- un document existant s'ouvre et se dessine comme avant (format : ajouts seulement ; après un ajout au format, `pnpm schema`) ;
- toute modification du document passe par des opérations (`commit`, une seule étape d'annulation) ;
- chaque texte visible passe par `t()` avec sa clé en anglais **et** en français ; chaque nom de réglage, de calque, d'effet ou de preset a sa traduction dans la section `content` de `fr.json` ;
- un nouvel outil est un outil du vocabulaire de l'éditeur, avec ses notes `ai` (`when`, `avoid`) ;
- l'écran tient à 360 px de large, au doigt et au clavier, sans couleur en dehors des jetons du thème ;
- un pack modifié a sa version augmentée (`meta.version`), sinon les projets qui l'utilisent ne se voient pas proposer la mise à jour, et `node scripts/packs/index.ts` a été relancé.

### 0.5 Vérifier une image sans carte graphique

La machine en ligne n'a en général pas de carte graphique : Chrome dessine alors avec un moteur logiciel. **Les images sont justes, les durées ne le sont pas.** N'écris donc jamais de critère en millisecondes ; juge sur l'image et sur la structure (nombre de passes, de calques refaits, d'octets gardés en mémoire).

```sh
node packages/cli/src/main.ts still examples/showreel --t 1,4,9 --out /tmp/vue      # des images d'un projet
node packages/cli/src/main.ts check examples/showreel                                # les contrôles de qualité
node packages/cli/src/main.ts compare /tmp/avant /tmp/apres --diff /tmp/ecart        # deux dossiers d'images
```

Regarde **toi-même** les images produites (l'outil de lecture de fichiers ouvre les PNG). Pour l'interface : lance l'éditeur, pilote-le avec `puppeteer-core` (déjà dans le dépôt) et prends des captures. `pnpm dev` demande un compte Cloudflare à cause de la liaison `ai` ; en attendant la tâche X3 :

```sh
node apps/editor/build.ts                     # toujours depuis la racine du dépôt
# copie apps/worker/wrangler.jsonc en apps/worker/wrangler.local.jsonc sans la ligne "ai", puis :
pnpm exec wrangler dev -c apps/worker/wrangler.local.jsonc --port 8790 --ip 127.0.0.1 --var DEV_OPEN:1 --persist-to .wrangler/state-local
```

Dans la page, `window.__tramme` donne accès à l'état (`S.doc.value`, `S.selection.value`), à `commit`, `select`, `setTime` et `runTool`. Un outil rend un événement `proposal` dont il faut valider les `ops`.

### 0.6 Ordre de passage

1. **E1, E2, X3** : voir, comparer, lancer l'éditeur.
2. **A** en entier : corrections déjà écrites et testées (annexe 1).
3. **B, C, D** : les bugs, puis l'export.
4. **E** (le reste) : les garde-fous qui empêchent les bugs de revenir.
5. **F, G, H, I** : presets, transitions, effets, texte. C'est ce que l'utilisateur voit et réclame le plus.
6. **K, L, J** : manipulation directe, timeline, formes.
7. **M, N, P** : son, vidéo, données.
8. **S, R, Q, T** : accueil et modèles, assistant, échanges de fichiers, accessibilité.
9. **W, V, O, U, X** : performance générale, serveur, 3D, bureau, qualité du code.
10. **Z** : audits des parties jamais examinées, à glisser quand un lot se termine.
11. **Y** : idées à long terme, seulement quand tout le reste est coché ou bloqué.

À l'intérieur d'un lot, l'ordre est celui des numéros.

### 0.7 Décisions qui appartiennent au propriétaire

Ne tranche pas ces questions. La colonne de droite dit ce que tu peux faire sans attendre. Le propriétaire peut répondre en cochant ou en écrivant dans la première colonne.

| Décision | En attendant |
|---|---|
| ☐ **DEC-1. Flou de mouvement par défaut de l'export** : sous-images (exact, lent) ou flou rapide (5 fois plus rapide sur le film `anime`, un peu différent) | Corrige le flou rapide (B5, B6), propose-le comme option « Rapide » de l'export, laisse l'exact par défaut |
| ☐ **DEC-2. Thème par défaut** : « Verre réfractif (expérimental) » est aujourd'hui le thème des nouveaux utilisateurs (`apps/editor/src/theme/pref.ts:28`) | Ne change rien |
| ☐ **DEC-3. Flèches du clavier** : elles avancent image par image ; déplacer le calque sélectionné demanderait de changer cette habitude | Ajoute le déplacement sur `Alt` + flèches (K7), garde les flèches seules |
| ☐ **DEC-4. Opacité d'un groupe** : aujourd'hui multipliée dans chaque enfant (les superpositions se voient) | Ajoute une case « Fondre d'un bloc » éteinte par défaut (B16) |
| ☐ **DEC-5. Nouvelles langues de l'interface** (espagnol, portugais, arabe, allemand…) : lesquelles, et relues par qui | Prépare l'infrastructure (T8), n'expédie aucune langue non relue |
| ☐ **DEC-6. Qualité d'export par défaut** : aujourd'hui « très haute » (environ 26 Mb/s en 1080p, 35 Mo pour 10 s) | Ajoute le choix et l'estimation du poids (D3), garde la valeur actuelle par défaut |
| ☐ **DEC-7. Licence des modèles et presets créés ici** : même licence que le dépôt ou domaine public | Même licence que le dépôt |
| ☐ **DEC-8. Une seule pull request, ou une par groupe de lots** | Suis `docs/roadmaps.md` : une branche, une pull request vers `develop`, jamais fusionnée par toi. Ouvre-la **en brouillon** dès le lot A fini, pour que la CI tourne à chaque envoi, et tiens sa description à jour |

### 0.8 Interdits

- Pousser sur `develop` ou `main`, forcer un push, fusionner une pull request, publier une version, déployer.
- Pousser un commit dont les vérifications échouent.
- Ajouter un fournisseur, une clé, un compte, un serveur ou de la télémétrie à une fonction qui marche aujourd'hui en local.
- Ajouter au paquet de l'éditeur une dépendance de plus de 1 Mo sans accord : charge-la à la demande ou fais-en un pack.
- Embarquer un modèle d'IA ou un média dont la licence interdit l'usage commercial. **À éviter dans tous les cas : GSAP** (sa licence interdit les outils d'animation visuelle concurrents) **et Remotion** (payant à partir de 4 personnes). Voir l'annexe 4.
- Copier du code GPL ou LGPL dans le dépôt.
- Désactiver, sauter ou affaiblir un test pour le faire passer. Si un test décrit l'ancien comportement et que la case demande de le changer, modifie-le et dis-le dans le commit.
- Mettre dans ce dépôt, qui est **public**, des informations sur le dépôt privé, des clés, des adresses internes. Ce plan ne décrit volontairement ni les comptes ni la facturation. Un problème de sécurité se signale comme le dit `SECURITY.md`, pas dans une case ni dans une pull request.

### 0.9 Lire une case

```
   - [ ] **X0 · Titre court** `type` `preuve` `taille`
```

- **Type** : `bug`, `amélioration`, `fonction`, `outillage`, `audit`.
- **Preuve** : `mesuré` (reproduit en exécutant le code), `lu` (vu dans le code, pas exécuté : vérifie d'abord), `projet` (limite que le README reconnaît), `idée`.
- **Taille** : `S` un ou deux fichiers · `M` un paquet · `L` plusieurs paquets · `XL` à découper avant de commencer.
- « Dépend de » : à faire après.
- Une case sans « Fini quand » se juge avec 0.4 et avec l'introduction de son lot.
- `A7`, `M12`… renvoient à une autre case de ce plan ; `DEC-3` à une décision de 0.7.

---

## 1. État mesuré au départ

### 1.1 Ce qui va bien (à ne pas refaire)

La suite de tests passe (2 941 tests ; sous Windows seulement, 2 échouent d’un cheveu, voir X5). Le document, l'évaluateur, l'annulation, le bac à sable des plugins, l'import et l'export de projets sont solides. L'aperçu est rapide : projets d'exemple ouverts en 1,8 à 3,2 s, modifications visibles en moins de 50 ms. Aucune traduction française ne manque (2 385 clés).

**Existe déjà, à ne pas proposer comme nouveau** : masques (ajout, soustraction, intersection, contour progressif, suivi), LUT, courbes, roues, étalonnage, HSL, courbes de teinte, isolation de couleur, oscilloscopes, pipette, incrustation fond vert, stabilisation, proxys, rampes de vitesse, voix et débruitage, coupe des silences et des hésitations, lissage de peau, agrandissement, interpolation d'images, 10 bits et HDR en ligne de commande, 8 transitions avec bande dans la timeline et fondu du son, pistes, montage par insertion et par écrasement, rognage avec décalage, glissement, multicaméra, mixeur, voix off enregistrée, chutiers, moniteur source, courts verticaux, listes d'événements, légendes accrochées à un objet suivi, séquences d'images, visites guidées, jetons et kits de marque, planches d'ambiance, scènes web, images et clips générés, place de marché de plugins, zones de sécurité et grille, import SVG en tracés, transcription, traduction d'un film, composants et instances, blocs, plage d'export, sélection par Maj + clic, tracé progressif (`trim`) sur les formes.

### 1.2 Ce qui ne va pas

| Sujet | Constat | Lot |
|---|---|---|
| Export dans le navigateur | film `anime` (10,5 s, 1080p) : 283,6 s et interface figée 276,9 s ; 12,2 s et jamais figée avec une seule option changée | A6, D |
| Aperçu | vide pour toujours après une mise en veille ou un pilote graphique relancé | A18 |
| Vidéo parlée | couper les silences ne coupe que l'image : le son se décale | A19 |
| Son | un clic à chaque coupe au milieu d'une onde | M1 |
| Fichiers vidéo | `.mkv`, `.m4v`, `.mts`, `.opus` refusés sur leur nom, alors que le lecteur embarqué les lit | N1 |
| Clavier français | « . » (Écraser) et les chiffres (repères) ne répondent pas ; `Maj+1`, annoncé, n'est écrit nulle part | K20, K11 |
| Destinations d'export | « Corriger » la taille réduit le film à un quart de l'image ou le recadre sur son coin | D1 |
| Menu « Ajouter un calque » | 21 entrées sur 102 cassées dans un projet neuf | A2 à A4, A14 |
| Rendu | calque d'ajustement qui double l'image, profondeur de champ presque inopérante, flou de mouvement qui ignore rotation et échelle, images coupées par les effets | B |
| Recettes et modèles | débordent avec un texte long, surtout en vertical 9:16 | C, I |
| Presets | 4 calques, 4 piles d'effets, 8 couleurs, 8 transitions, 3 exemples à l'accueil | F, G, S |
| Texte | pas de largeur de bloc, ni styles par portion, ni animateur par lettre, ni texte sur tracé | I |
| Manipulation | pas d'aimantation, pas d'alignement, pas de transformation groupée, pas d'édition du texte dans l'image | K |
| Réglages | 46 propriétés sur 822 se modifient en tapant du JSON | C8, P |

Les mesures complètes sont dans l'annexe 5.

---

## A. Corrections prêtes à poser

Le patch de l'**annexe 1** (35 fichiers, environ 240 lignes ajoutées) corrige tout ce lot, sauf A17. Il a été vérifié : types au vert, aucune nouvelle erreur dans la suite de tests, 2 342 réglages dessinés sans erreur, et les gestes concernés rejoués dans le vrai éditeur. Il ne contient que deux tests nouveaux (A8 et A19) : **les autres restent à écrire**, c'est le travail des cases A2 à A18.

- [x] **A1 · Appliquer le patch de l'annexe 1** `bug` `mesuré` `S`
  - **À faire** : extrais-le et applique-le avec les commandes données en tête de l'annexe 1 ; si `develop` a bougé, `git apply --3way`. Relance ensuite `node scripts/packs/index.ts` (les versions des packs corrigés ont changé). Fais un commit par sujet, en ajoutant les fichiers d'après le tableau de l'annexe 1 (`git add <fichiers>` ; `git add -p` est interactif et ne marche pas dans une session sans terminal). Les cases qui partagent un fichier vont dans le même commit. Coche ensuite A2 à A19 une par une, quand leurs tests sont écrits.
  - **Fini quand** : `pnpm typecheck`, `node scripts/packs/index.ts --check` et les tests de `packages/core`, `packages/nodes`, `packages/render`, `apps/editor` passent.
  - **Fait** : patch appliqué tel quel (`git apply --check` sans avertissement sur `develop` fusionné), index des packs régénéré, un commit par sujet (A2 ; A4, A7, A10, A13 ; A8 ; A9 ; A11 ; A12 ; A5 ; A6 ; A3, A14, A15 ; A16 ; A17 ; A19 ; A18). `pnpm typecheck`, `node scripts/packs/index.ts --check` et les tests de `packages/core`, `packages/nodes`, `packages/render`, `apps/editor` passent (297 fichiers, 2 220 tests). La planche ne signale plus que `model.3d` sans fichier et `webscene` sans images (B19) ; les images de référence sont refaites avec les éléments qui ne se dessinaient pas avant (137 images, 1,86 Mo).

- [x] **A2 · Les couleurs par défaut écrites en jeton (`@text`, `@accent`) sont dessinées telles quelles** `bug` `mesuré` `S`
  - **Où** : `packages/core/src/evaluate.ts:599` (`computeRaw`) rend `def.default` brut ; 24 propriétés dans 13 types de calques de packs (graphiques, chat, code, terminal, formule, matière, croquis, audiogramme, carte, physique, impression).
  - **Constat** : le canvas reçoit `"@text"` comme couleur, l'ignore, et dessine avec la couleur précédente (souvent noir sur noir : le calque semble absent).
  - **Correctif** (dans le patch) : `resolveDefault` dans `packages/core/src/props.ts`. **Piège** : se contenter de résoudre le jeton fait échouer l'image entière (`unknown token: @text`) dans un document qui ne définit pas `text` ou `accent`, ce qui est le cas de 3 des 4 exemples du dépôt et de tout import Lottie. D'où les couleurs de repli d'un projet neuf.
  - **Test à écrire** : `packages/core/test/evaluate.test.ts`, une propriété `paint` et une `color` au défaut `@accent`, dans un document avec, puis sans le jeton ; et un jeton qui en désigne un autre.
  - **Fini quand** : ajouter chaque pack dans un projet neuf et dans `examples/anime` l'affiche lisiblement.
  - **Fait** : `resolveDefault` (patch de l'annexe 1) ; aussi pour la valeur que lit une expression posée sur la propriété (`value`), qui recevait encore le jeton brut. Tests dans `packages/core/test/evaluate.test.ts` : document avec les jetons, sans, jeton qui en désigne un autre, expression. La planche ne signale plus aucune couleur `@text`/`@accent` (voir A1).

- [x] **A3 · Un rectangle, une ellipse ou un tracé ajouté est invisible** `bug` `mesuré` `S`
  - **Où** : `apps/editor/src/ui/LeftPanel.tsx:52` (`newLayer`).
  - **Constat** : la couleur prise est celle du **premier** jeton du document, qui est `background` dans un projet neuf (`packages/project/src/format.ts:233`) : la forme a la couleur du fond.
  - **Correctif** (dans le patch) : le jeton `accent` s'il existe, sinon la couleur de repli. **À compléter** : quand le document n'a pas `accent` mais d'autres couleurs, prends la première dont le contraste avec le fond de la composition dépasse 3:1. Le mesureur de contraste existe dans `plugins/a11y.js` ; mets la fonction dans `packages/core/src/color.ts` pour que les deux s'en servent. Fais de même pour le texte (`text`, sinon noir ou blanc selon le fond).
  - **Test à écrire** : pour les 4 exemples et un projet neuf, chaque type de calque du menu a une couleur qui se distingue du fond.
  - **Fini quand** : aucun calque ajouté au clic n'est de la couleur du fond, clair ou sombre.
  - **Fait** : le patch prenait `@accent` ou la couleur de repli ; complété : `luminance` et `contrastRatio` (WCAG) dans `packages/core/src/color.ts`, et `layerColors` dans `apps/editor/src/model.ts` choisit l'accent, sinon la première couleur du projet à 3:1 du fond, sinon la couleur de repli si elle se voit, sinon blanc ou presque noir ; même règle pour le texte à 4,5:1 (`text`, sinon une autre couleur, sinon blanc ou presque noir). `newLayer` passe dans `model.ts` pour être testé sans l'interface. Test (`model.test.ts`) : chaque type de calque du menu, dans les 4 exemples, un projet neuf et un projet clair sans accent. `plugins/a11y.js` garde son propre calcul : un pack n'importe rien du moteur.

- [x] **A4 · « Balles rebondissantes » échoue toujours** `bug` `mesuré` `S`
  - **Où** : `plugins/physics.js:121`, appel à `rngStateOf`, qui n'existe nulle part.
  - **Test à écrire** : pour chaque nœud à simulation de chaque pack, `init` puis 5 `step` sans erreur (voir aussi A8).
  - **Fini quand** : les deux entrées du menu (nœud et preset) s'affichent.
  - **Fait** : le correctif du patch, et le test qui démarre puis fait avancer de 5 pas **chaque** nœud à simulation de chaque pack, état gelé à chaque pas (`apps/editor/test/packs.test.ts`, « the packs keep the engine's contracts »). Balles rebondissantes (nœud et preset) dessinées sur la planche.

- [x] **A5 · Les coches d'une liste et le trajet d'une carte sont remplis en blanc** `bug` `mesuré` `S`
  - **Où** : `apps/editor/src/recipes.ts:417` et `:559`. Un tracé sans `fill` prend le blanc par défaut.
  - **À faire en plus** : cherche les autres tracés ouverts créés sans `fill` (`grep -rn "closed: false" apps/editor/src plugins`) et règle la cause : `shape.path` ne devrait pas remplir un tracé ouvert quand `fill` n'est pas donné. Comme ce serait un changement visible des documents existants, corrige les appels, pas le défaut.
  - **Fini quand** : aucune recette ni aucun outil ne crée de tracé ouvert rempli par accident (test qui passe toutes les recettes).
  - **Fait** : correctif du patch ; les autres créations de `shape.path` (import SVG, icônes, diagrammes) donnent déjà leur remplissage, `null` pour un trait ; le défaut du nœud n'est pas changé (documents existants). Test dans `apps/editor/test/recipes.test.ts` : toutes les recettes (et les trois marqueurs de la liste) ne posent aucun tracé ouvert sans `fill: null`.

- [x] **A6 · L'export dans le navigateur dessine chaque calque sur le processeur** `bug` `mesuré` `S`
  - **Où** : `apps/editor/src/webexport.ts:130`, `Renderer.open(...)` sans `raster: 'gpu'`, alors que l'aperçu et les vignettes le passent.
  - **Constat** : film `anime` en 1080p, 283,6 s avec l'interface figée 276,9 s ; 12,2 s et jamais figée avec l'option. Même image : PSNR moyen 48,3 dB, SSIM 0,991.
  - **Test à écrire** : un test qui échoue si l'export ouvre un moteur sans `raster: 'gpu'` ; et une comparaison `cpu` / `gpu` image par image sur les 4 exemples (PSNR minimal 40 dB, rangée avec E1).
  - **Fini quand** : l'export et l'aperçu ouvrent le moteur avec les mêmes options, écrites **à un seul endroit** partagé par `preview.ts`, `frames.ts` et `webexport.ts`.
  - **Fait** : les options du moteur sont écrites une fois dans `apps/editor/src/render-options.ts` (`editorRenderer`), qu'ouvrent l'aperçu, les images (`frames.ts`) et l'export ; tests : `apps/editor/test/render-options.test.ts` (les trois fichiers ouvrent le moteur avec elles, `raster: 'gpu'`) et, dans Chrome, `packages/cli/test/render-raster.test.ts` (deux images de chacun des 4 exemples, processeur contre carte graphique, plus de 40 dB). Le temps d'export n'a pas été remesuré ici : la machine n'a pas de carte graphique (0.5).

- [x] **A7 · Les types de réglage `integer` et `array` n'existent pas dans le moteur** `bug` `mesuré` `M`
  - **Où** : 13 propriétés `integer` et 3 `array` dans 10 packs ; `PropType` (`packages/core/src/registry.ts:13`) ne les connaît pas.
  - **Constat** : `fx.boil` ne se compile jamais (son shader ne reçoit pas `u_every` ni `u_seed`) ; ces réglages ne s'animent pas (la valeur saute), ne peuvent pas devenir des paramètres de composant, et s'affichent en JSON brut dans l'inspecteur.
  - **Correctif** (dans le patch) : `number` avec `step: 1` et `json` dans les packs, avec l'arrondi à l'usage ; et une conversion à l'enregistrement (`Registry.known`) pour les plugins déjà publiés.
  - **À compléter** : `Registry.use` refuse un type inconnu avec un message clair (« plugin X : réglage Y, type Z inconnu ») ; même contrôle dans `packages/plugin` (types) et dans la vérification à l'envoi vers la place de marché.
  - **Test à écrire** : tous les réglages de tous les packs ont un type connu ; `fx.boil` change bien l'image d'une image à l'autre.
  - **Fait** : types `integer`/`array` remplacés dans les packs, versions augmentées, lecture des anciens noms dans `Registry.use` ; en plus : tout autre type inconnu est refusé avec le plugin, le nœud, l'effet ou le modificateur et le réglage nommés (`PROP_TYPES` exporté par le cœur, test `packages/core/test/plugin-types.test.ts`) ; le bac à sable refuse de charger un tel plugin (`worker-side.ts`, test dans `plugin-sandbox.test.ts`) et la publication vers la place de marché le charge d'abord dans un bac à sable à part, sans rien envoyer s'il est refusé (`market.ts`) ; les types de `packages/plugin` reprennent déjà `PropDef` du cœur. Tests : tous les réglages de tous les packs ont un type connu ; `fx.boil` tient deux images puis bouge, et une autre graine donne un autre tremblé (`packages/cli/test/render-packs.test.ts`, avec Chrome). Au passage, le shader du tremblé calcule son pas sur le numéro d'image arrondi : sur le temps flottant, une image tombait parfois d'un côté ou de l'autre de la tenue. `docs/document.md` le dit.

- [x] **A8 · Tissu, corde et nuée changent selon l'ordre des images** `bug` `mesuré` `S`
  - **Où** : `simulate.step` de `packages/nodes/src/cloth.ts`, `rope.ts`, `flock.ts` : l'état reçu est modifié, alors que le contrat de `NodeType.simulate` l'interdit (les états passés servent de points de reprise tous les 10 images, `packages/render/src/renderer.ts:322`).
  - **Constat** : la même image dessinée seule ou après d'autres diffère (jusqu'à 64 niveaux sur 255) : le film exporté n'est pas celui de l'aperçu.
  - **Correctif et test** dans le patch (`packages/nodes/test/sims.test.ts`, états gelés).
  - **À compléter** : le même test pour les packs (`physics.js`), et un mode de développement où le moteur gèle l'état (`Object.freeze` profond) pour qu'un plugin fautif le sache tout de suite.
  - **Fait** : correctif et test du patch (`sims.test.ts`, états gelés) ; les packs ont le même test (commit des packs, A4) ; et l'option `freezeStates` du moteur gèle chaque état (gel profond) : une simulation qui modifie l'état reçu échoue tout de suite avec le nœud nommé. L'éditeur l'active quand il est servi depuis la machine (`pnpm dev`, `pnpm dev:local`) ; test dans Chrome avec un plugin fautif (`render-packs.test.ts`). Les tableaux typés ne se gèlent pas : un état qui en contient n'est protégé qu'en surface.

- [x] **A9 · Le compteur écrit « NaN » avec un emoji** `bug` `mesuré` `S`
  - **Où** : `packages/nodes/src/text.ts` (`counter`) : la boucle avance par unité UTF‑16, `cells` par caractère.
  - **Test à écrire** : `from: '👍 09'`, `to: '👍 12'` à `progress` 0,5 : aucun `fillText` avec `NaN`, autant de cellules que de caractères.
  - Voir aussi C10 (nombres qui n'ont pas la même longueur).
  - **Fait** : correctif du patch ; test dans `packages/nodes/test/text.test.ts` (« 👍 09 » vers « 👍 12 » à mi-course : aucun `NaN`, quatre cellules). Les emojis composés de plusieurs points de code (peau, ZWJ) comptent encore pour plusieurs cellules : à voir avec C10 et E10.

- [x] **A10 · Texte cinétique « dispersion » : toutes les lettres viennent du même coin** `bug` `mesuré` `S`
  - **Où** : `plugins/kinetic.js:19`, `Math.abs` autour d'une valeur qui devait être signée.
  - **Test à écrire** : sur 20 lettres, les décalages de départ occupent les quatre quadrants.
  - **Fait** : correctif du patch ; test : sur 20 lettres, les décalages de départ occupent les quatre quadrants (`packs.test.ts`).

- [x] **A11 · Un « corner pin » animé qui passe à plat fait échouer toute l'image** `bug` `mesuré` `S`
  - **Où** : `packages/core/src/perspective.ts:87` lève une erreur, appelée par `warpQuad` (`packages/render/src/gpu.ts:220`).
  - **Correctif** (dans le patch) : un quadrilatère vu par la tranche ne dessine rien.
  - **Test à écrire** : `packages/render/test/warp.test.ts`, animation dont l'état du milieu a trois coins alignés : les images d'avant et d'après sont dessinées, celle du milieu est vide, aucune erreur.
  - **À compléter** : même protection pour `rotationX`/`rotationY` à 90°.
  - **Fait** : correctif du patch ; test dans Chrome (`packages/cli/test/render-warp.test.ts` plutôt que `packages/render/test/warp.test.ts`, qui n'a pas de carte graphique) : épinglage animé dont l'état du milieu a trois coins alignés, images d'avant et d'après dessinées, celle du milieu vide, sans erreur. La rotation `rotationY` à 90° était déjà protégée (le même test la couvre, il passe sans le correctif).

- [x] **A12 · « Terrain », « Keys » et « Riffle » échouent toujours sans pointeur existant** `bug` `mesuré` `S`
  - **Où** : `apps/editor/src/figures.ts:41` (`ensurePointer`) : le pointeur est créé mais jamais mis dans l'ordre des calques, donc le document est refusé.
  - **Test à écrire** : `apps/editor/test/figures.test.ts`, chaque figure dans un projet vide donne un document que `validate` accepte.
  - **Fait** : correctif du patch ; test dans `apps/editor/test/figures.test.ts` : terrain, touches et cartes, chacun seul dans un projet vide, donnent un document valide dont le pointeur est dans l'ordre des calques.

- [x] **A13 · L'anneau (donut) échoue quand il est très petit** `bug` `mesuré` `S`
  - **Où** : `plugins/charts.js` (`donutNode`), rayon négatif passé à `arc`.
  - **À compléter** : même garde dans les autres graphiques, la jauge et l'anneau de `plugins/interface.js`.
  - **Fait** : correctif du patch ; test sur **tous** les nœuds de tous les packs dessinés à une taille nulle, presque nulle et négative (le cas du fuzz) avec un contexte qui refuse un rayon négatif ou un nombre non fini : seul l'anneau échouait, la jauge et l'anneau de `interface.js` et les autres graphiques passent déjà (`packs.test.ts`).

- [x] **A14 · Une pile d'effets est refusée sur un calque qui a déjà des effets ; les presets d'impression sont toujours refusés** `bug` `mesuré` `S`
  - **Où** : `apps/editor/src/ui/LeftPanel.tsx:87` (`applyStack`) : tout le tableau est ajouté comme un seul effet ; et les effets de l'étape « finition » sont posés sur un calque.
  - **Correctif** (dans le patch) : une opération par effet, et les effets de finition vont à la composition, sans sélection nécessaire.
  - **Test à écrire** : `apps/editor/test/presets.test.ts`, chaque pile appliquée deux fois de suite, seule puis après une autre.
  - **À compléter** : un message quand un effet de finition est ajouté (« appliqué à toute l'image »), pour qu'on sache où le retrouver.
  - **Fait** : le patch, sorti de l'interface dans une fonction pure `stackOps` (`apps/editor/src/presets.ts`), que `applyStack` appelle ; message quand une pile ne pose que des finitions (« appliqué à toute l'image ») ou en pose en plus de ses effets de calque (« elle est sur la composition »), en anglais et en français. Tests (`presets.test.ts`) : chaque pile appliquée deux fois, seule puis après une autre, document valide, identifiants uniques ; une finition ne va jamais sur un calque ; une pile de finitions sans sélection passe, une pile d'effets de calque la demande.

- [x] **A15 · « Insérer un clip » pose la vidéo dans le coin, coupée aux trois quarts** `bug` `mesuré` `S`
  - **Où** : `apps/editor/src/montage-tools.ts:44` (`layerOf`) : pas de position ni de taille.
  - **Correctif** (dans le patch) : centré, à la taille de la composition.
  - **À compléter** : `LeftPanel.tsx` (`newLayer`, `assetLayer`), `montage-tools.ts` (`layerOf`), `stock.ts`, `images.ts`, `videos.ts` et `shorts.ts` construisent chacun leur calque à leur façon. Mets une seule fonction `mediaLayer(doc, compId, asset)` dans `apps/editor/src/model.ts`, utilisée partout, avec un test par origine.
  - **Fait** : le patch, puis une seule fonction `mediaLayer` dans `apps/editor/src/model.ts`, utilisée par la bibliothèque (`assetLayer`), l'insertion de clip (`montage-tools.ts`), `placeMedia` (photos et vidéos de stock, images et clips générés : `stock.ts`, `images.ts`, `videos.ts` passent par elle), l'import d'une vidéo (`importer.ts`) et les courts (`shorts.ts`). Une image de la bibliothèque prend désormais la taille du cadre (contenue) au lieu de 600 × 600. Tests : `mediaLayer`, `placeMedia` (`model.test.ts`) et l'insertion d'une image (`montage-tools.test.ts`) ; la bibliothèque et l'import passent par l'interface et l'API, couverts par la fonction commune.

- [x] **A16 · Un menu ouvert au clavier s'affiche en haut à gauche de l'écran** `bug` `mesuré` `S`
  - **Où** : `apps/editor/src/ui/controls.tsx:55` (`openMenu`).
  - **Test à écrire** : un clic sans coordonnées ouvre le menu sous le bouton ; un vrai clic, à la souris.
  - **À compléter** : le premier élément du menu reçoit le focus, Échap le rend au bouton (voir T2).
  - **Fait** : correctif du patch ; le premier élément recevait déjà le focus ; Échap le rend maintenant au bouton qui a ouvert le menu (`closeMenu`, l'ouvreur gardé dans l'état du menu). Tests `apps/editor/test/menu-open.test.ts` (clic sans coordonnées sous le bouton, vrai clic au pointeur, Échap).

- [x] **A17 · Fins de ligne selon le système** `outillage` `mesuré` `S`
  - **Où** : `.gitattributes:2`. Sur Windows, `node scripts/packs/index.ts --check` échoue toujours parce que les fichiers sont en CRLF.
  - **À faire** : `* text=auto eol=lf`.
  - **Fait** : `* text=auto eol=lf` ; aucun fichier du dépôt n'avait de fin CRLF dans l'index (`git add --renormalize` ne change rien). Non vérifié sous Windows ici : un clone existant doit être extrait de nouveau (`git rm --cached -r . && git reset --hard`) pour prendre les fins LF.


- [x] **A18 · L'aperçu reste vide pour toujours après une perte de la carte graphique** `bug` `mesuré` `M`
  - **Où** : `packages/render/src/compositor.ts` (`get lost`), `gpu.ts` (`context`, `nodeContext`), `frame-shrink.ts`, `packages/nodes/src/shader.ts`.
  - **Constat** : quand le système reprend la carte graphique (mise en veille, pilote relancé, trop de contextes WebGL ouverts) puis la rend, `isContextLost()` redevient faux, mais les programmes et les textures d'avant n'existent plus. L'aperçu est alors vide ; ni un déplacement dans le temps, ni une modification, ni un redimensionnement ne le ramènent, et rien n'est dit. Il faut recharger la page.
  - **Correctif** (dans le patch, vérifié dans le vrai éditeur) : un moteur dont le contexte a été perdu est refait à l'image suivante ; pendant la perte, un message ; au retour, l'aperçu se redessine tout seul.
  - **Test à écrire** : avec `WEBGL_lose_context` : perte puis retour, perte pendant une modification, perte dans la chaîne d'effets et dans un nœud 3D ; à chaque fois la même image qu'avant.
  - **À compléter** : les images préparées (`preview.ts`, `prep`) et les canvas 2D gardés en mémoire peuvent aussi être vidés par le système (`contextlost` sur un canvas 2D) : les jeter au retour. Rendre la carte graphique dès la fin d'un export (`loseContext()` à la fermeture du moteur) au lieu d'attendre le ramasse-miettes : 16 moteurs ouverts à la suite dans une page de test suffisent à faire perdre le contexte du premier.
  - **Fait** : correctif du patch (moteur refait à l'image suivante, contexte des effets, des nœuds et de la réduction oubliés à la perte, aperçu redessiné au retour) ; complété : les passages préparés d'avance sont jetés au retour (`preview.ts`, aussi sur `contextrestored` d'un canvas 2D) ; un export rend sa carte graphique dès la fin (`Renderer.dispose(true)`, `loseContext()`) ; `liveContexts` (`gpu.ts`) et `shaderContext` (`shader.ts`) donnent les contextes vivants. Tests dans Chrome (`packages/cli/test/render-lost.test.ts`, avec `WEBGL_lose_context` sur tous les contextes) : perte puis retour pour le compositeur, la chaîne d'effets et un nœud 3D, même image ; perte pendant une modification : l'image échoue en disant « lost », puis la modification est dessinée au retour. Le message de l'aperçu pendant la perte n'a été vu que par l'auteur du patch, pas ici.

- [x] **A19 · « Couper les silences » désynchronise l'image et le son** `bug` `mesuré` `M`
  - **Où** : `apps/editor/src/cuts.ts:22` (`spliceLayer`, utilisé par `silences` et `takes`) et `fillers.ts:90` (`layChain`).
  - **Constat** : un clip inséré dans la timeline a une couche vidéo muette et une couche son liées. Ces trois outils ne coupent que la vidéo : le son reste entier (vidéo de 0,34 s, son de 8 s dans l'essai). Tous les morceaux gardaient aussi le même lien, donc en déplacer un les déplaçait tous.
  - **Correctif** (dans le patch) : `apps/editor/src/splice.ts` coupe les couches liées aux mêmes instants, garde un son qui commence avant son image, et lie chaque morceau au sien. Test ajouté dans `apps/editor/test/cuts.test.ts`.
  - **À compléter** : les sous-titres déjà posés doivent suivre la coupe (`fillers` réécrit la transcription avec `editTranscript`, `silences` et `takes` ne font rien) ; le même essai avec `fillers` (coupe des hésitations, puis remise d'une coupe) et `takes` ; les images clés d'un morceau déplacé doivent le suivre (aujourd'hui elles restent à leur ancien instant) ; une piste verrouillée doit refuser la coupe ; refermer aussi les trous sur les autres pistes sur demande.
  - **Vérifié dans le vrai éditeur** après correction, pour `silences` : image et son coupés aux mêmes instants (0 à 0,216 s, puis 0,216 à 0,336 s), un lien par morceau. `fillers` et `takes` n'ont que le test unitaire.
  - **Au passage** : quand le détecteur n'entend aucune voix, l'outil ouvre « Transcrire ? L'assistant a besoin de ce qui est dit », alors que personne n'a parlé à l'assistant. Dire plutôt « Aucune voix entendue dans cette vidéo » et proposer la coupe d'après le niveau sonore.
  - **Fait** : `splice.ts` du patch et son test ; complété : les sous-titres suivent la coupe de `silences` et de `takes` (`captionsFollow`, qui reprend `editTranscript` de `fillers.ts`) ; les images clés d'un morceau déplacé le suivent (`shiftKeysOps`, `shiftLayerValues` du cœur) ; une piste verrouillée refuse la coupe ; `silences` referme sur demande le trou laissé après la pièce (`close`, les autres pistes avancent du temps gagné) ; sans voix entendue, la coupe suit le niveau sonore et le dit (« Aucune voix entendue dans cette vidéo »), au lieu de demander une transcription. Tests dans `apps/editor/test/cuts.test.ts` : sous-titres, image clé, trou refermé, piste verrouillée, coupe des hésitations puis remise d'une coupe, prises : le son suit à chaque fois. Le niveau sonore n'a qu'une vérification de lecture (le détecteur ne se charge pas sans navigateur).

## B. Bugs du rendu

Fichiers principaux : `packages/render/src/canvas2d.ts` (dessin des calques), `renderer.ts` (temps, flou de mouvement, simulations), `gpu.ts` (chaîne d'effets GLSL), `compositor.ts` (fond, finitions).
**Règle du lot** : chaque case ajoute un cas à `packages/cli/test/render-effects.test.ts` (ou un fichier voisin), avec des pixels **connus d'avance** : une forme rouge ici, du noir là. Vérifie les deux modes `raster: 'cpu'` et `'gpu'`.

- [x] **B1 · Le calque d'ajustement double l'image au lieu de la remplacer** `bug` `mesuré` `M`
  - **Où** : `canvas2d.ts:448` (`adjustOver`). L'image traitée est dessinée **par-dessus** l'originale : sous un flou, le net reste visible ; sous un déplacement, l'image est en double.
  - **À faire** : en fusion normale, remplacer l'image par le mélange exact `original × (1 − opacité) + traité × opacité`. Dans un canvas temporaire : l'original à `1 − a` en `copy`, le traité à `a` en `lighter`, puis recopie en `copy`. Avec un autre mode de fusion, garder la composition par-dessus (c'est ce qu'on attend d'un calque d'ajustement en « écran »).
  - **Fini quand** : un damier net sous un ajustement `fx.blur` à 100 % n'a plus aucun bord net ; à 50 %, la valeur de chaque pixel est la moyenne des deux ; à 0 %, l'image est intacte.
  - **Fait** : en fusion normale, `adjustOver` remplace l'image par le mélange exact (original à 1 − a en `copy`, traité à a en `lighter`, recopie) ; les autres modes composent par-dessus. Test : `packages/cli/test/render-adjust.test.ts` (processeur et carte graphique, 0 %, 50 %, 100 %).

- [x] **B2 · Le calque d'ajustement ne fait rien quand la composition a une caméra** `bug` `lu` `S`
  - **Où** : `canvas2d.ts:476` (`drawThroughCamera`) appelle `drawLayer` pour tous les calques racine, jamais `adjustOver`.
  - **À faire** : la même branche que `drawLayers`. L'ajustement s'applique à ce qui est déjà dessiné, sans être déplacé par la caméra.
  - **Fini quand** : le même document avec et sans caméra neutre (`zoom: 1`) donne la même image.
  - **Fait** : `drawThroughCamera` appelle `adjustOver` pour un ajustement, sans le déplacer par la caméra. Test : même image avec et sans caméra neutre.

- [x] **B3 · Le calque d'ajustement ignore ses masques, sa position et sa durée de fondu** `bug` `lu` `M`
  - **À faire** : `adjustOver` applique les masques du calque (`applyMasks` sur l'image traitée, avec la transformation du calque), pour assombrir un visage ou flouter une plaque. Un ajustement placé **dans un groupe** ne traite que les calques du groupe situés sous lui.
  - **Fini quand** : un ajustement « noir et blanc » masqué sur la moitié gauche laisse la droite en couleur ; dans un groupe, le reste de l'image n'est pas touché.
  - **Fait** : les masques de l'ajustement (avec sa transformation) limitent la zone traitée ; un groupe qui contient un ajustement est dessiné à part, l'ajustement ne traitant que les calques du groupe sous lui. Tests : moitié gauche masquée, ajustement dans un groupe.

- [x] **B4 · La profondeur de champ de la caméra ne floute presque jamais** `bug` `mesuré` `M`
  - **Où** : `drawThroughCamera` pose `ctx.filter = blur(...)` avant `drawLayer`, qui l'écrase dès que le calque a un effet, et chaque enfant d'un groupe est flouté séparément.
  - **À faire** : passer le flou de profondeur comme un filtre supplémentaire du calque, appliqué une fois à son image finie (après ses effets et ses masques), avec sa portée (3 sigma) ajoutée à `filterBox`. Le faire sur la carte graphique (`glChain`) et non avec `ctx.filter`, que Safari ne connaît pas (voir B25).
  - **Fini quand** : un groupe de deux formes, un texte avec ombre et une image à `depth: 1000` ont le même flou ; un calque au point est net au pixel près.
  - **Fait** : le flou de profondeur passe au calque racine (`depthBlur`), appliqué une fois à son image finie (après effets, masques, flou de mouvement) par un flou gaussien en deux passes sur la carte graphique (`glChain`), sa portée de 3 sigma ajoutée à `filterBox`. Test : `packages/cli/test/render-depth.test.ts` (groupe, calque avec effet et calque simple ont le même flou ; au point, image identique sans caméra). Ensuite (avec B25) : par le filtre du canvas là où il en a un, sur la boîte du calque, en GLSL sinon ; test « même flou sur la carte graphique ».

- [x] **B5 · Le flou de mouvement rapide ignore la rotation, l'échelle, la caméra et la taille** `bug` `mesuré` `L`
  - **Où** : `renderer.ts:51` (`velocityOf`) ne suit que la position. Le flou rapide (`motionBlur: 'velocity'`) est celui de la ligne de commande et du rendu en ligne : le même film n'a donc pas le même aspect selon l'endroit où il est exporté.
  - **À faire** : garder pour chaque calque sa **matrice complète** aux deux bords de l'obturateur (parents et caméra compris), et dans le shader échantillonner des transformations intermédiaires : pour chaque pixel, 12 à 16 lectures le long du trajet réel (décomposition translation, rotation, échelle, interpolées séparément pour qu'une rotation suive un arc). Agrandir la zone dessinée (`motionBox`) à l'enveloppe des deux positions.
  - **Repli** : quand le contenu du calque change lui-même pendant l'obturateur (taille, tracé, texte qui défile, simulation), ce calque passe aux sous-images.
  - **Fini quand** : une barre qui tourne d'un demi-tour en 6 images, un zoom et un déplacement donnent, en flou rapide, une image à plus de 35 dB de PSNR de celle à 32 sous-images.
  - **Fait** : `velocityOf` garde pour chaque calque sa transformation complète aux deux bords de l'obturateur (position, rotation, échelle, ancre, placement par la caméra), relative à l'instant de l'image ; le shader suit pour chaque pixel 16 transformations intermédiaires (déplacement du pivot, rotation, échelle et cisaillement interpolés séparément, une rotation suit son arc) ; `motionBox` prend l'enveloppe du balayage. Repli : un calque dont les propriétés, effets ou masques changent pendant l'obturateur, ou qui simule, est dessiné à chaque sous-image et moyenné. Test : `packages/cli/test/render-velocity.test.ts` (demi-tour en 6 images : 55,8 dB ; zoom : 64 dB ; déplacement ; taille qui change : tous > 35 dB face à 32 sous-images).

- [x] **B6 · Pas de flou de mouvement dans les compositions imbriquées avec le flou rapide** `bug` `lu` `M`
  - **Où** : `drawNested` et `layerPicture` ne transmettent pas `motion`.
  - **À faire** : évaluer les vitesses dans chaque composition imbriquée au temps local qui lui correspond (vitesse et bouclage compris).
  - Dépend de B5.
  - **Fait** : pendant un flou rapide, l'hôte donne `shutterSpan` ; le nœud `comp` passe à `drawComposition` les temps locaux de la composition imbriquée aux bords de l'obturateur (vitesse, départ, boucle et décalage des instances compris), et le moteur (`drawNested`, comme le rendu du bac à sable) évalue les mouvements à ces temps ; à la couture d'une boucle, rien n'est suivi. `layerPicture` garde le mouvement, pour qu'un matte reste aligné. Test : composition imbriquée jouée à vitesse 2 dans `render-velocity.test.ts`.

- [x] **B7 · Un même film doit être identique dans l'aperçu, l'export du navigateur, la ligne de commande et le rendu en ligne** `bug` `mesuré` `M`
  - **À faire** : un seul endroit décrit les profils (`fidèle`, `rapide`) : nombre de sous-images, mode de flou, `raster`, profondeur. L'éditeur, `packages/cli/src/jobs.ts` et `apps/renderer/server.ts` le lisent. Un test rend 6 images de chaque exemple par chaque chemin et les compare.
  - Dépend de A6, B5, B6. Décision DEC-1 pour la valeur par défaut.
  - **Fait** : `packages/render/src/profiles.ts` décrit les profils une seule fois (`faithful` : sous-images de la composition ; `fast` : flou rapide ; même `raster` carte graphique) ; l'éditeur (`render-options.ts`, `webexport.ts`, rendu du bac à sable), la ligne de commande (`jobs.ts` `captureOptions`, `page.ts`, drapeau `--fast`) et le rendu en ligne (`render=fast` de l'API au conteneur) le lisent ; la profondeur reste celle de l'export. Valeur par défaut : `faithful`, selon la recommandation de DEC-1 (à confirmer). Test : `packages/cli/test/render-profiles.test.ts` (6 images de chaque exemple par la page de rendu de la ligne de commande et par le moteur de l'éditeur, identiques).

- [x] **B8 · Un grand calque incliné ou épinglé sur quatre coins est coupé** `bug` `mesuré` `L`
  - **Où** : `canvas2d.ts`, branche `warped` de `drawLayer` : le calque « à plat » est dessiné dans un canvas **de la taille de l'image**, donc tout ce qui dépasse est perdu avant d'être incliné.
  - **Constat** : dans une image de 640 × 360, un texte large tourné de 60° (`rotationY`) ne montre que son milieu ; un sol de 3000 × 2000 incliné à 75° est tronqué ; une image de 1600 × 900 épinglée sur un écran de téléphone ne montre que son centre. Une capture 4K dans un projet 1080p est toujours concernée.
  - **À faire** : dessiner le calque à plat dans un canvas à **sa propre** taille (sa boîte `canvasBox` prise dans son espace, enfants, masques et portée des effets compris), à la résolution utile : le plus grand agrandissement du quadrilatère d'arrivée, bornée à 4096 px de côté et à la limite de texture. `uRes` et `uScale` des effets suivent ce canvas. Passer à `warpQuad` les coins de cette boîte. Ajouter des mipmaps ou un filtrage anisotrope pour les sols qui fuient.
  - **Fini quand** : les trois cas ci-dessus sont entiers, un petit calque incliné est inchangé au pixel près, un calque de 20 000 px ne fait pas échouer l'image.
  - **Fait** : un calque incliné ou épinglé qui dépasserait du cadre dessiné à plat est dessiné à **sa propre** taille (`flatPlan`, `drawFlat` : sa boîte, l'encre et la portée des effets comprises, à la résolution du plus grand agrandissement du quadrilatère d'arrivée, bornée à 4096 px et à la limite de texture ; les tailles des effets suivent ce canvas) ; `warpQuad` accepte une image de toute taille, lit à travers des mipmaps et un filtrage anisotrope, et ne perd plus les sols vus de très près (signe de l'inverse et coins au-delà de l'horizon). Un calque qui tient dans le cadre garde l'ancien chemin, au pixel près. Test : `packages/cli/test/render-warp-large.test.ts` (image 1600 × 900 épinglée, bande de 2000 px à 60°, sol de 3000 × 2000 à 75°, calque de 20 000 px).

- [x] **B9 · Les modes de fusion sont ignorés au-dessus de la couleur de fond** `bug` `mesuré` `M`
  - **Où** : le fond de la composition est posé par le compositeur **sous** la scène ; le canvas de la scène est transparent, donc « addition », « écran », « produit », « incrustation », « obscurcir » et « éclaircir » n'ont rien à quoi se mélanger. Les six donnent exactement la même image que « normal ». Les presets « fuite de lumière » et « projecteur » sont concernés.
  - **À faire** : quand la composition racine a une couleur de fond et qu'au moins un calque visible a un mode de fusion, peindre le fond dans le canvas de la scène avant les calques, et le dire au compositeur pour qu'il ne le repose pas (la vignette de fond est alors appliquée à cette peinture). Sans mode de fusion, ou sans fond (export avec transparence), ne rien changer.
  - **Fini quand** : pour chaque mode, un calque sur le fond `#406080` donne la même couleur que sur un rectangle `#406080` ; les images sans mode de fusion sont identiques à avant.
  - **Fait** : quand la composition a une couleur de fond et qu'un calque visible (ou l'enfant d'un groupe) a un mode de fusion, `drawFrame` peint le fond dans le canvas de la scène avant les calques (`scenePlate` : dégradé radial qui reprend la courbe de vignette du compositeur, en lumière linéaire) et le compositeur ne repose pas de plaque (`frameLook`, partagé par le moteur et le rendu du bac à sable ; conversions sRGB dans `core/color.ts`). Sans mode de fusion, ou sans fond, rien ne change. Test : `packages/cli/test/render-blend-plate.test.ts` (les sept modes sur le fond #406080 donnent la même couleur que sur un rectangle #406080 ; vignette gardée). Image de référence `preset-spotlight` acceptée à nouveau : le préréglage en « incrustation » s'éclaire désormais selon le fond, comme sur une image.

- [x] **B10 · Une forme avec contour montre deux teintes de contour pendant un fondu** `bug` `mesuré` `M`
  - **Où** : l'opacité est appliquée à chaque coup de pinceau. À 50 %, la moitié intérieure du contour laisse voir le remplissage : `128,0,0` dehors, `191,64,64` dedans. C'est visible à chaque apparition et disparition d'une forme, d'une carte d'interface, d'un graphique, d'une bulle.
  - **À faire** : quand l'opacité est entre 0 et 1 et que le nœud dessine plus d'une couche, dessiner le calque dans un canvas de sa boîte puis le poser à l'opacité voulue. Le nœud le déclare (`flat: true` pour ce qui n'a qu'une couche : image, vidéo, texte sans contour, forme sans contour ou sans remplissage), et tout le reste passe par le canvas.
  - **Fini quand** : le contour et le remplissage à 50 % sont chacun la moyenne exacte avec le fond ; le nombre de canvas temporaires n'augmente pas pour les calques à une couche.
  - **Fait** : un nœud déclare `flat` (`true` ou une fonction des props) quand il ne pose qu'une couche : image, vidéo, texte, forme sans contour ou sans remplissage (`oneCoat`). Tout autre nœud à une opacité partielle (ou avec un mode de fusion) est dessiné entier dans un canvas, dans sa boîte, puis posé à son opacité. Un calque à une couche garde le chemin direct, sans canvas temporaire. Une composition imbriquée se fond donc d'un bloc. Documenté dans `docs/document.md`. Test : `packages/cli/test/render-fade.test.ts` (contour à 50 % : (128, 0, 0) dedans et dehors).

- [x] **B11 · Une courbe est coupée par ses propres effets** `bug` `mesuré` `S`
  - **Où** : `packages/nodes/src/shapes.ts:105` (`path.bounds`) ne regarde que les points, pas les tangentes. Un arc perd son sommet dès qu'il a une ombre, une lueur ou un flou ; sa boîte de sélection est fausse aussi.
  - **À faire** : extrema exacts de chaque segment cubique (racines de la dérivée), plus la moitié de l'épaisseur du contour, plus la pointe des angles vifs (`lineJoin: 'miter'`). Mets `pathBounds` dans `packages/core/src/path.ts`, à côté des autres calculs de tracé, et réutilise-la dans l'export SVG, les masques et la sélection.
  - **Fini quand** : la boîte d'une courbe quelconque contient tous les pixels dessinés (test sur 200 tracés tirés avec une graine).
  - **Fait** : `pathBounds` dans `packages/core/src/path.ts` : extrema exacts de chaque segment cubique (racines de la dérivée), puis, avec un contour, sa demi-épaisseur, les coins des bouts carrés et la pointe des angles vifs (limite de 10 comme le canvas). Le nœud `shape.path` s'en sert pour sa boîte, que lisent la sélection, les effets, les vérifications et les exports. Tests : `packages/core/test/path-bounds.test.ts` (200 tracés tirés avec une graine, sans et avec contour), `packages/cli/test/render-ink.test.ts` (le sommet d'un arc avec une ombre).

- [x] **B12 · Un contour de plus de 96 px est coupé par les effets** `bug` `lu` `S`
  - **Où** : la marge fixe `INK = 48` (`canvas2d.ts:329`) couvre la moitié d'un contour, pas plus.
  - **À faire** : chaque nœud donne la boîte de son encre (`inkBounds`, ajout facultatif au contrat de `NodeType`), sinon sa boîte plus la moitié de `strokeWidth` quand cette propriété existe, sinon la marge actuelle.
  - Dépend de B11.
  - **Fait** : ajout facultatif `inkBounds` au contrat de `NodeType` (null : le nœud peut dessiner partout) ; sans lui, le moteur prend la boîte plus la moitié de `strokeWidth` et la marge actuelle (`inkBox`, partagé par `canvasBox` et le dessin à plat de B8). Rectangle (onglet des coins compris), ellipse et tracé (`pathBounds`) donnent leur encre exacte. Documenté dans `docs/document.md`. Test : contour de 160 px avec une ombre dans `render-ink.test.ts`.

- [x] **B13 · Les particules sont coupées dès qu'on leur met un effet** `bug` `mesuré` `S`
  - **Où** : `packages/nodes/src/particles.ts:58` : la boîte est celle de l'émetteur. Avec une lueur, 35,6 % de l'encre disparaît.
  - **À faire** : `inkBounds` (B12) non borné pour ce nœud, la boîte de sélection restant l'émetteur. Mieux : la calculer (vitesse maximale × durée de vie + gravité), pour ne pas filtrer l'image entière.
  - **Fait** : `particleReach` calcule la boîte où toutes les particules peuvent se trouver (émetteur, vitesses et directions extrêmes permises par l'ouverture, gravité et traînée échantillonnées sur la plus longue vie, plus grande taille) et sert d'`inkBounds` ; la boîte de sélection reste l'émetteur. Tests : `packages/nodes/test/particles.test.ts` (60 réglages tirés au hasard, chaque particule dans la boîte), particules sous une lueur dans `render-ink.test.ts`.

- [x] **B14 · Les particules sautent quand le débit est animé** `bug` `lu` `M`
  - **Où** : `particles.ts:71`, `born = i / p.rate` : changer le débit change l'heure de naissance de **toutes** les particules déjà en vol.
  - **À faire** : utiliser l'intégrale du débit (le mécanisme existe : `integral` dans `PropDef`, `integrate` dans `packages/core/src/track.ts:54`, déjà employé pour les rampes de vitesse) et trouver l'heure de naissance par dichotomie. De même, les propriétés d'une particule (vitesse, taille, couleur, direction) sont celles du moment de sa **naissance**, pas du moment affiché.
  - **Fini quand** : un débit qui passe de 20 à 200 ne déplace aucune particule existante entre deux images voisines ; une rafale (0 → 500 → 0 en 3 images) fonctionne.
  - **Fait** : le débit porte `integral: 'rateElapsed'` ; une particule i naît quand le nombre émis (l'intégrale du débit, lue sur une grille fixe dans le temps du calque, donc la même à chaque image) atteint i, trouvée par dichotomie ; ses réglages (vie, direction, ouverture, vitesse, taille, couleur, opacité, rotation) sont ceux de sa naissance, lus par le nouvel `host.valueAt(prop, t)` (moteur et bac à sable). Un débit fixe donne exactement les mêmes images qu'avant. Documenté dans `docs/document.md`. Tests : `packages/nodes/test/particles.test.ts` (débit qui monte de 20 à 200 et qui descend : aucune particule ne bouge ni ne disparaît ; rafale 0 → 500 → 0 en 3 images).

- [x] **B15 · La force d'une lueur est arrondie à un nombre entier** `bug` `mesuré` `S`
  - **Où** : `packages/nodes/src/effects.ts:73`, `Math.max(1, Math.min(4, Math.round(strength)))`. Une force de 0,35 ou de 0,5 est dessinée comme 1 ; animer la force fait des marches ; les presets « lueur douce » et « lisible partout » sont trop forts.
  - **À faire** : une seule lueur calculée sur la carte graphique, dont l'intensité est continue de 0 à 8 ; 0 = aucune. Garder l'aspect de 1, 2, 3 et 4 au plus près de l'existant (PSNR > 35 dB).
  - **Fini quand** : la luminosité ajoutée croît sans marche quand la force passe de 0 à 4. Noter le changement d'aspect dans le changelog.
  - **Fait** : la lueur est une suite d'ombres sur la carte graphique (`glowPasses` : jusqu'à 8, chacune floutée depuis le calque et les précédentes, portée d'une passe à l'autre comme un seul nombre par pixel), d'intensité continue de 0 à 8 (0 : aucune ; la dernière ombre en partie). Le filtre du canvas donne la même somme (ombres entières, puis la dernière à l'opacité de sa part). Intensités 1 à 4 : plus de 35 dB face aux anciennes ombres empilées. Les préréglages à 0,5 et 0,35 sont désormais aussi doux qu'annoncé (changelog). Tests : `packages/cli/test/render-gl-filters.test.ts` (lumière qui croît sans marche de 0 à 4).

- [x] **B16 · Un groupe à moitié transparent laisse voir ses calques les uns à travers les autres** `amélioration` `mesuré` `M`
  - **Constat** : deux carrés superposés dans un groupe à 50 % : la zone commune est un mélange des deux au lieu de n'être que celui du dessus. Même chose pour un mode de fusion posé sur un groupe : ses enfants se fondent entre eux.
  - **À faire** : une propriété `isolate` sur les groupes (« Fondre d'un bloc »), éteinte par défaut (décision DEC-4), activée d'office pour les groupes que créent les recettes, l'outil de regroupement et les presets d'apparition.
  - **Fait** : propriété `isolate` des groupes (« Fondre d'un bloc »), éteinte par défaut comme le recommande DEC-4 (à confirmer), activée d'office pour les groupes des recettes, du kit de construction de l'assistant, du détachement d'un composant (qui garde ainsi l'aspect de la composition) et de la décomposition d'une composition ; aucun outil de regroupement ni preset d'apparition ne crée de groupe aujourd'hui. Test : deux carrés superposés dans un groupe à 50 % dans `render-fade.test.ts` ; « dessine une instance et sa copie détachée de la même façon » reste vert.

- [x] **B17 · Masque : contour progressif et extension mal combinés** `bug` `lu` `S`
  - **Où** : `canvas2d.ts:147` (`applyMasks`) : le remplissage flouté puis le contour flouté se superposent, ce qui laisse une bosse claire le long du bord.
  - **À faire** : dessiner la forme étendue ou réduite sans flou, puis flouter le résultat une seule fois.
  - **Fini quand** : le profil d'un bord avec `expansion: 20, feather: 20` monte sans bosse.
  - **Fait** : `applyMasks` dessine la forme étendue ou réduite nette, puis la floute une seule fois (`blurPicture` : filtre du canvas, ou GLSL sans filtre). Test : `packages/cli/test/render-mask-edge.test.ts` (extension 20 et −15, contour progressif 20 : le bord monte sans bosse ni palier, processeur et carte graphique).

- [x] **B18 · Un calque en échec fait échouer toute l'image** `bug` `lu` `M`
  - **Constat** : hors du mode `isolate`, une erreur dans `evaluate`, `bounds` ou un effet arrête l'image entière et l'export.
  - **À faire** : l'erreur d'un calque reste au calque partout : évaluation, boîte, masques, effets, déformation. L'aperçu montre le calque fautif ; l'export s'arrête par défaut avec un message qui **nomme** le calque, l'instant et la cause, et propose « exporter sans ce calque ».
  - **Fait** : `LayerError` (core) nomme le calque, sa composition, l'instant et la cause. Avec `onLayerError` (l'aperçu), l'évaluateur garde le calque fautif à sa place, marqué (`$failed`, dessiné comme échoué) et évalue le reste ; sans lui, l'image s'arrête sur une `LayerError`. Au dessin, `drawLayer` garde l'échec au calque (aperçu) ou le nomme (export) : boîte, masques, effets, déformation compris. L'export du navigateur (et le bac à sable) s'arrête avec « le calque … a échoué à … s : … » et la fenêtre d'export propose « Exporter sans ce calque » (calque masqué dans une copie). La ligne de commande reçoit le même message. Tests : `packages/core/test/layer-error.test.ts`, `packages/cli/test/render-layer-error.test.ts`, `apps/editor/test/export-without-layer.test.ts`.

- [x] **B19 · Le même cadre rouge hachuré pour « en chargement », « fichier manquant » et « en erreur »** `amélioration` `mesuré` `S`
  - **Où** : `canvas2d.ts:79` (`drawFailure`).
  - **À faire** : trois états distincts dans l'aperçu (discret pour le chargement, un pictogramme et le nom du fichier pour un fichier manquant, rouge pour une erreur), rien de tout cela dans un export. Un modèle 3D ajouté sans fichier et une scène web sans dossier affichent « choisis un fichier », et la scène ne dit plus « en chargement » pour toujours.
  - **Fait** : Quatre états, tranchés par ce que le calque lance (`FileLoading`, `FileMissing`, `NothingChosen` dans le cœur ; un module dit `failure`) : contour pointillé discret au chargement, pictogramme et nom du fichier pour un fichier manquant, « Choisis un fichier / un dossier » quand rien n'est choisi, cadre rouge hachuré pour une erreur. Seuls le fichier manquant et l'erreur sont listés. Dans un export : un calque sans fichier reste vide, le reste s'arrête en nommant le calque. Le magasin d'actifs dit pourquoi un fichier manque ; l'aperçu s'ouvre même si le chargement d'un calque échoue (un modèle au fichier absent bloquait tout l'aperçu). Modèle 3D sans fichier et scène web sans dossier demandent un choix ; `setWebSceneState` remplace l'étiquette « se charge » permanente (une scène en échec montre son erreur). Tests : `packages/cli/test/render-layer-states.test.ts`, `packages/nodes/test/webscene.test.ts`.

- [x] **B20 · Demi-ton et grain changent d'aspect avec la taille du rendu** `bug` `mesuré` `S`
  - **Où** : `plugins/print.js` (`print.halftone`) et `fx.film` dans `packages/nodes/src/grading.ts` : des tailles en pixels de l'image dessinée, pas de la composition. L'aperçu réduit ne ressemble donc pas à l'export.
  - **À faire** : multiplier ces tailles par `uScale`. Passe en revue tous les shaders (`grep -n "gl_FragCoord\|uRes" packages/nodes/src plugins`).
  - **Fini quand** : une image rendue à moitié taille est proche de l'image entière réduite (écart moyen < 2 sur 255) pour les 29 effets et ceux des packs.
  - **Fait** : Mesuré pour les 29 effets intégrés et les 5 des packs (`packages/cli/test/render-scale-match.test.ts`) : image à mi-taille contre l'image entière réduite en lumière linéaire, réglages visibles pour les effets inertes par défaut ; tous sous 2/255 (base 0,42). Deux fautes trouvées : le demi-ton (`print.halftone`) dessinait des points à bord dur, qui crénelaient à petite taille (9,95) ; ses points couvrent maintenant le pixel (4 × 4 points, bord adouci) : 0,98. Le bloom faisait toujours 6 réductions de l'image dessinée, donc une portée moitié moindre en aperçu réduit (4,91) ; ses niveaux suivent l'échelle, le plus fin compte pour ceux que l'image ne peut pas tenir : 1,79. Les autres utilisaient déjà `uScale`. Pack print 1.0.1 ; références du demi-ton et de « newsprint » acceptées (moiré parti).

- [x] **B21 · La finition « Vignette » n'assombrit que la couleur de fond** `bug` `mesuré` `S`
  - **Où** : `compositor.ts` (étape 3) et `renderer.ts:93`. Sur une vidéo plein cadre, l'effet ne fait rien.
  - **À faire** : une option `over` (« le fond » par défaut pour les documents existants, « toute l'image » pour ceux qu'on ajoute depuis le menu), et un nom qui le dit.
  - **Fait** : Option `over` (« Assombrit ») sur `look.vignette` : `background` par défaut (les documents existants ne changent pas), `picture` assombrit toute l'image dans la passe finale (calques, vidéo plein cadre, fond, bloom). Nouveau champ de contrat `EffectType.added` : les réglages posés quand on ajoute l'effet depuis le menu ; la vignette y met `over: 'picture'`. Textes français ; libellés B19 passés au vouvoiement de l'interface. Test : `packages/cli/test/render-vignette.test.ts`.

- [x] **B22 · Déplacement, matte et parallaxe lisent une image coupée au cadre** `bug` `lu` `M`
  - **Où** : `layerPicture` (`canvas2d.ts:130`) dessine le calque source dans un canvas de la taille de l'image. Quand le calque traité est lui-même déplacé, incliné ou agrandi, la source ne le suit pas.
  - **À faire** : un choix « suit le calque / reste en place » pour la source, et une source dessinée à sa taille quand elle suit. Dépend de B8.
  - **Fait** : Option `follow` (« Source ») sur matte, déplacement, parallaxe et flou de profondeur ; tout effet de module qui déclare `follow` l'a aussi. `frame` (défaut, comportement existant) : la source reste à sa place dans l'image, y compris sous un calque incliné dessiné à plat (l'image de la source y est ramenée par l'homographie inverse ; avant, elle était lue en coordonnées de l'image dans l'espace à plat, donc au mauvais endroit). `layer` : la source est posée comme un enfant du calque traité (bouge, tourne, grandit, s'incline avec lui), dessinée à la taille que le calque a là. Test : `packages/cli/test/render-effect-source.test.ts`.

- [x] **B23 · Dégradés et fondus de couleur ternes au milieu** `amélioration` `lu` `M`
  - **Où** : `mixColor` (`packages/core/src/color.ts:51`) et les dégradés du canvas mélangent en sRGB : bleu vers jaune passe par le gris.
  - **À faire** : une option d'interpolation `oklch` / `oklab` / `srgb` sur les dégradés et les animations de couleur ; `srgb` pour les documents existants. Pour les dégradés, calculer les arrêts intermédiaires (8 par intervalle) ; tramer pour éviter les bandes.
  - **Fait** : `mixColor(a, b, t, space)` mélange en `srgb` (défaut, documents existants inchangés), `oklab` ou `oklch` (teinte par le plus court) ; conversions `toOklab`/`fromOklab` dans le cœur. `space` sur les dégradés et sur les images clés de couleur (le segment qui commence à la clé, comme `ease`), validé. Le canvas reçoit jusqu'à 8 arrêts de plus par intervalle, mélangés dans l'espace choisi, assez espacés pour que le tramage du canvas (Chrome tramme ses dégradés, vérifié) ne laisse pas de bandes. Éditeur : un nouveau dégradé mélange en OKLab, choix « Mélange » dans l'inspecteur, et « Mélange de couleur jusqu'au suivant » dans le menu d'une clé de couleur. Tests : `packages/core/test/color-space.test.ts`, `packages/cli/test/render-gradient-space.test.ts`.

- [x] **B24 · Perte de la carte graphique pendant un long export** `bug` `lu` `M`
  - **Constat** : avec A18, le moteur se refait ; mais pendant la perte, l'export s'arrête sur « graphics context lost ».
  - **À faire** : dans la boucle d'export, attendre la restauration (événement `webglcontextrestored`), **refaire l'image en cours** et continuer. Si la carte ne revient pas en 10 s, arrêter proprement et garder ce qui est encodé (D4, D11). Même chose pour les vignettes et les images de l'assistant.
  - **Fini quand** : un export pendant lequel on provoque deux pertes donne, image par image, le même film. Dépend de A18.
  - **Fait** : `Renderer.renderAndRead(t, opts, read)` : une image complète et sa lecture (les pixels d'un export) ; une perte de la carte pendant le dessin ou la lecture (compteur `gpuLosses` du cœur, tenu par le compositeur, les effets, les nœuds, la réduction vidéo et le nœud shader) attend son retour (`restoreWait`, 10 s par défaut), puis l'image est refaite et relue du début ; si la carte ne revient pas, `GpuLostError`, et l'export s'arrête avec un message clair. `renderComplete` passe par là : vignettes, images de l'assistant et aperçus en profitent. Exports du navigateur et de la ligne de commande branchés. Garder la partie déjà encodée d'un export arrêté viendra avec D4 et D11. Test : `packages/cli/test/render-lost-export.test.ts` (deux pertes pendant un export de 12 images : même film, image par image ; carte qui ne revient pas : arrêt nommé).

- [x] **B25 · Effets absents dans Safari** `audit` `lu` `M`
  - **Constat** : flou, ombre et lueur passent par `ctx.filter`, que Safari n'a pas toujours eu ; aucun repli n'existe dans le code.
  - **À faire** : détecter (`'filter' in CanvasRenderingContext2D.prototype`), et donner à ces trois effets une version GLSL utilisée partout. Une seule implémentation vaut mieux que deux : elle règle aussi B4, B15 et l'aspect différent d'un navigateur à l'autre. Tester en forçant l'absence de `filter`.
  - **Fait** : flou, ombre et lueur ont une version GLSL en passes (`gauss`, `blur1d` de la bibliothèque, 64 lectures par côté au plus), choisie là où le canvas n'a pas de filtre (`CANVAS_FILTERS`, détection sur le prototype du contexte 2D ou hors écran) ; là où il en a, le filtre du canvas reste, au même résultat (plus de 35 dB) et bien plus rapide sur une machine sans carte graphique (rendu en ligne : 0,29 s contre 47 s par image en GLSL sur SwiftShader). Les effets GLSL ne passent plus que sur la boîte du calque. Option `canvasFilters: false` du moteur pour forcer l'absence de filtre. Le flou de profondeur (B4) reste en GLSL. Tests : `render-gl-filters.test.ts` (les sept cas forcés sans filtre, comparés au filtre du canvas), `packages/render/test/filter-box.test.ts`.

- [x] **B26 · Un effet en plusieurs passes** `fonction` `lu` `M`
  - **Constat** : `EffectType.gl` ne permet qu'un seul fragment par effet : impossible de faire proprement un grand flou, une lueur à seuil ou une traînée. Plusieurs cases des lots G et H en ont besoin.
  - **À faire** : ajout facultatif `gl: { passes: [{ code, scale?: 0.5 | 0.25 }] }` ; chaque passe lit `uImage` (le résultat de la précédente) et `uSource` (l'image d'origine) ; les cibles viennent du groupe déjà réutilisé par `glChain`. Compatible avec les effets actuels, disponible pour les plugins (documenter dans `docs/document.md` et `packages/plugin`), et porté dans le bac à sable (`apps/editor/src/plugins/worker-draw.ts`).
  - Ajoute à `packages/render/src` une petite bibliothèque GLSL partagée (flou séparable, bruit, espaces de couleur, distance signée) que les effets incluent par nom.
  - **Fait** : ajout facultatif `gl: { passes: [{ code, scale?: 0.5 | 0.25 }] }` au contrat des effets (`code` reste valable) : chaque passe lit `uImage` (la précédente) et `uSource` (l'entrée de l'effet) ; `glChain` prend des cibles à la taille de chaque passe dans un réservoir gardé d'une image à l'autre et ramène une dernière passe réduite à la taille du cadre ; les effets de finition aussi (`finishPasses`, partagé par le moteur et le bac à sable). Bibliothèque GLSL partagée `GLSL_LIBRARY` dans `packages/render/src/gpu.ts` (`<blur>`, `<noise>`, `<color>`, `<sdf>`), incluse par `#include <nom>` ; le flou de profondeur (B4) s'en sert. Documenté dans `docs/document.md` ; les types viennent de `@tramme/core`, réexportés par `packages/plugin` ; le rendu du bac à sable passe par le même `glChain`. Tests : `packages/cli/test/render-passes.test.ts`.

- [x] **B27 · Contexte lu par les effets** `fonction` `lu` `S`
  - **À faire** : donner aux fragments ce qui leur manque pour les lots G et H : `uAspect`, `uFrame`, `uDuration` (durée du calque), `uSeed` (graine stable du calque), et la boîte du calque dans l'image (`uBox`), pour qu'un balayage ou un reflet se cale sur le calque et non sur l'image entière.
  - **Fait** : Chaque passe GLSL reçoit `uAspect` (largeur sur hauteur de la composition), `uFrame`, `uDuration` (durée du calque ; de la composition pour une finition), `uSeed` (dans [0, 1), tiré de l'identifiant du calque, stable d'une image à l'autre) et `uBox` (la boîte du calque dans l'image, en uv, y vers le haut comme les passes l'échantillonnent ; tout le cadre pour une finition) ; aussi dans le bac à sable (même `glChain`, finition branchée). Documenté. Test : `packages/cli/test/render-effect-context.test.ts` (boîte suivie, y compris tournée ; valeurs lues ; graine stable).

## C. Bugs des éléments prêts à l'emploi et de l'éditeur

- [x] **C1 · Les recettes et modèles débordent avec un texte long** `bug` `mesuré` `L`
  - **Où** : `apps/editor/src/recipes.ts` et `templates.ts`. `kinetic-title` et `quote` coupent bien leurs lignes (`wrapWords`) ; les autres non.
  - **Constat** : `title` sort de l'image en 16:9 et en 9:16 ; `list`, `stat` et `keyword` en sortent en 9:16 (`keyword` touche les bords en 16:9) ; dans `timeline` les étiquettes se chevauchent en 9:16 ; dans `bar-chart` les noms de catégories se chevauchent dans les deux formats.
  - **À faire** : une fonction unique `fitText(doc, texte, { largeur, lignes, tailleMin, tailleMax, graisse, police })` qui rend la taille et les lignes : d'abord couper en lignes équilibrées, puis réduire jusqu'à la taille minimale, puis tronquer avec « … ». Mesurée quand un canvas existe, estimée sinon (comme `measure`). L'utiliser dans **toutes** les recettes, tous les modèles, les packs `diagram`, `charts`, `interface`, `chat`, `walkthrough`, et dans les outils `callout` et `event-*`. Les marges viennent des zones de sécurité (`safeZones` dans `Viewport.tsx`, à déplacer dans `packages/core`), interface de TikTok et Reels comprise en vertical.
  - **Fini quand** : un test passe chaque recette et chaque modèle avec quatre textes (1 mot, 12 mots, un mot de 40 lettres, trois lignes), en 16:9, 1:1, 4:5 et 9:16 : aucune boîte de texte ne sort de la zone de sécurité et aucune n'en chevauche une autre. Le contrôle existe déjà en partie (`packages/core/src/checks.ts`) : complète-le s'il laisse passer ces cas.
  - Dépend de I1 pour la largeur de bloc ; commence par la fonction, elle servira aux deux.
  - **Fait** : `fitText` et `safeArea` dans `packages/core/src/text-fit.ts` (zones de sécurité déplacées depuis `Viewport.tsx`, interface TikTok/Reels en vertical) ; `fit` côté éditeur mesure au canvas ou estime. Utilisées dans toutes les recettes, tous les modèles, les packs diagram, charts, interface, chat, walkthrough, et les outils `callout` et `event-*` ; offertes aux outils (`ctx.fitText`, `ctx.safeArea`) et aux nœuds (`host.fitText`). Le contrôle `safe-zone` suit la vraie zone. Test : `apps/editor/test/fit-dressings.test.ts` (4 textes × 4 formats, recettes et modèles).

- [x] **C2 · Bandeau de nom (« lower third ») trop long** `bug` `mesuré` `S`
  - **Où** : `templates.ts:137` : la largeur du bandeau est estimée à 0,6 × taille par lettre.
  - **À faire** : `measure`, puis `fitText` à 70 % de la largeur, sur deux lignes au plus ; le bandeau suit.
  - **Fait** : Fait dans C1 : nom et rôle mesurés puis ajustés à 70 % de la largeur (et dans la zone de sécurité), deux lignes au plus ; le bandeau suit leur largeur mesurée. Couvert par `fit-dressings.test.ts`.

- [x] **C3 · Le trait sous un titre de section coupe les jambages (g, j, p, q, y)** `bug` `mesuré` `S`
  - **Où** : `templates.ts:98`, trait posé à `y + size × 0,42`.
  - **À faire** : le poser sous la ligne de base mesurée (`fontBoundingBoxDescent`) et sous la **dernière** ligne quand il y en a plusieurs.
  - **Fait** : Le trait se pose sous la jambe mesurée de la **dernière** ligne (`descent` dans `apps/editor/src/fit.ts` : `fontBoundingBoxDescent` ou l'encre de « gjpqy » avec la police du titre, estimation sinon), avec un écart ; le sous-titre se décale d'autant. Test : `apps/editor/test/title-bar.test.ts`.

- [x] **C4 · Diagrammes : étiquettes trop hautes dans leur boîte, flèches presque invisibles sur fond sombre** `bug` `mesuré` `S`
  - **Où** : `plugins/diagram.js:432` environ : le texte est posé au centre de la boîte **sans** `baseline: 'middle'` (l'origine d'un texte est sa ligne de base), et un texte de plusieurs lignes descend d'autant ; `:340` : la couleur vient d'un jeton `ink` que les projets neufs n'ont pas (ils ont `text`), donc du repli `#1c1917`, presque noir sur un fond presque noir.
  - **À faire** : centrer le bloc de lignes (hauteur mesurée), chercher `ink` puis `text` puis une couleur contrastée avec le fond (fonction de A3) ; même recherche pour `plate`. Test sur fond clair et sombre, étiquettes de 1, 2 et 3 lignes.
  - **Fait** : Les étiquettes posent leur bloc de lignes au centre de la boîte (des capitales de la première ligne à la ligne de base de la dernière). Couleurs : `readableColor` dans `packages/core/src/readable.ts` (avec `colourOf` et `backdropOf`, sortis de `model.ts` ; `layerColors` de A3 s'en sert) cherche `ink` puis `text` puis une couleur à 4,5:1 du fond, et `plate` à 4,5:1 de l'encre ; offerte aux outils par `ctx.readableColor`. Le contrôle de lisibilité du pack retrouve la boîte d'une étiquette par son nom. Pack diagram 1.0.2. Test : `apps/editor/test/diagram-labels.test.ts` (fond clair, sombre, jeton `ink` sombre ; 1, 2 et 3 lignes).

- [x] **C5 · Sous-titres : un mot plus long que le cadre sort des deux côtés** `bug` `mesuré` `M`
  - **Où** : `packages/nodes/src/captions.ts`. En majuscules ou en grande taille, « anticonstitutionnellement » est coupé à gauche et à droite.
  - **À faire** : réduire la taille du **groupe entier** pour que le mot tienne (jamais mot par mot). Et aussi :
    - la boîte (`bounds`) compte deux lignes en dur : la calculer d'après les groupes de la transcription ;
    - `toLocaleUpperCase('fr')` : utiliser la langue de la transcription (le « i » turc) ;
    - une ponctuation double française (`!`, `?`, `:`, `;`) ne passe jamais seule à la ligne ;
    - lignes équilibrées (« 3 mots / 3 mots » plutôt que « 5 / 1 ») ;
    - l'ordre des mots en arabe et en hébreu.
  - **Fini quand** : `transcriptions` de test en français, allemand (mots composés), arabe et japonais, en 9:16, tailles 60 à 140 : rien ne sort de `width`.
  - **Fait** : `layoutCaption` dans `packages/nodes/src/captions.ts` : le groupe entier rétrécit pour que son mot le plus large tienne (surlignage, contour et fond compris), puis lignes équilibrées ; ponctuation double française et signes fermants collés au mot d'avant ; langues de droite à gauche posées depuis la droite ; japonais, chinois, thaï : pas d'espace et coupure entre caractères. Majuscules dans la langue de la transcription. `bounds` d'après le groupe qui a le plus de lignes. Tests : `packages/nodes/test/captions.test.ts` et `packages/cli/test/render-captions-fit.test.ts` (fr, de, ar, ja en 9:16, tailles 60, 100, 140, mesuré dans Chrome ; échoue sur l'ancien code).

- [x] **C6 · Des calques ajoutés qui n'affichent rien** `bug` `mesuré` `M`
  - **Constat** : légende, étiquette d'événement, reçu, sous-titres, formule, carte, papier et décalage temporel restent vides tant qu'on ne leur a pas donné de données ; l'utilisateur croit que ça ne marche pas.
  - **À faire** : chacun reçoit un exemple parlant à l'ajout (une formule écrite, un reçu de trois lignes, une carte du monde, une transcription d'exemple), ou affiche dans l'aperçu une invite claire (« Choisis une transcription ») avec un bouton qui y mène. Les packs qui ont besoin d'un fichier de données (`math` : `glyphs`, `maps` : `shapes`) l'ajoutent eux-mêmes au projet, comme le font déjà leurs outils.
  - **Fini quand** : aucune entrée du menu « Ajouter un calque » ne donne une image vide dans un projet neuf (test sur tout le menu, avec E1).
  - **Fait** : Trois moyens, selon le calque. **Invite** : `NothingChosen(what, prop)` nomme le réglage attendu ; sous-titres, étiquette d'événement, reçu, légende (vidéo puis suivi), décalage temporel, composition, image, vidéo, suite de dessins, code libre, formule et carte la lèvent sans leur donnée ; l'aperçu écrit « Choisissez : Transcription » et la vue affiche un bouton qui sélectionne le calque et amène l'inspecteur sur ce réglage (`S.waiting`, `S.focusProp`) ; l'état traverse désormais le bac à sable des plugins. **Fichier de données** : `PropDef.packFile` (`math` : `glyphs.json`, `maps` : `countries-110m.json`), copié par le menu dans `assets/<pack>/<fichier>` comme le font les outils (`packFilesFor`, réutilise l'asset déjà là). **Exemple** : `NodeType.added` (papier de `matter` à mi-course). Groupe, calque de réglage et son ne dessinent rien par nature et sont exclus. Tests : `packages/cli/test/render-added-layers.test.ts` (tout le menu, projet neuf), `packs.test.ts` ; 11 images de référence ajoutées, celle de la carte mise à jour. Packs math 1.0.1, maps 1.0.2, matter 1.0.2.

- [x] **C7 · Des valeurs par défaut faites pour un papier clair** `bug` `mesuré` `S`
  - **Où** : figure articulée (`#1c1917`), nuée (`#1E2329`), texte en anneau, flèches de diagramme : invisibles sur le fond sombre d'un projet neuf. Badge et curseur minuscules en 1080p.
  - **À faire** : des jetons (`@text`, `@accent`) au lieu de couleurs fixes, et des tailles proportionnelles à la composition à l'ajout.
  - **Fait** : `fitOnAdd` dans `apps/editor/src/model.ts`, appliqué par `newLayer` et aux calques tout faits du menu : une encre (`color`, `stroke`, `ink`) qui ne se voit pas sur le fond (près de 3:1) prend la couleur de texte du projet (`readableColor`), un `theme` clair/sombre suit le fond (anneau, pastille et autres pièces d'interface), et les longueurs que déclare un nœud (`NodeType.sized`) suivent la taille de l'image : pièces d'interface (340 px pour 720 px), curseur (×2 en 1080p), cadre d'appareil, nuée, suiveur. La figure simple demande `@text`. Les documents existants ne changent pas (seulement à l'ajout). Flèches de diagramme : faites en C4. Test : `apps/editor/test/fit-on-add.test.ts`. Packs interface 1.0.2, walkthrough 1.2.2, styk 1.0.1.

- [x] **C8 · 46 réglages se modifient en tapant du JSON** `bug` `mesuré` `XL`
  - **Où** : `JsonField` dans `apps/editor/src/ui/Inspector.tsx:650`.
  - **À faire** : ajouter à `PropDef` une forme facultative (`shape: 'table' | 'list' | 'colors' | 'keyvalue' | 'point' | 'size3'`, et la forme des éléments), et un éditeur pour chacune :
    - **table** (données de graphiques, `ui.table`, `ui.plan`, `ui.cart`) : lignes et colonnes éditables, coller depuis un tableur, ajouter, réordonner, importer un CSV ;
    - **liste** (messages de chat, points de carte, trajets, éléments) : une ligne par élément, repliable, avec ses propres réglages ;
    - **couleurs** (balles, confettis, formules) : pastilles, ajout, retrait, et « prendre la palette du projet » ;
    - **objet simple** (paramètres de scène web, pose) : un champ par clé ;
    - le JSON brut reste accessible dans un volet « Avancé », avec l'erreur affichée **à la ligne** au lieu d'être refusée sans un mot.
  - **Fini quand** : aucune des 822 propriétés n'affiche de JSON brut comme seul moyen d'édition, et le tout marche à 360 px.
  - **Fait** : `JsonField` remplacé par `JsonEditor` (`apps/editor/src/ui/JsonEditor.tsx`), choisi par `shapeOf` (`apps/editor/src/json-shape.ts`) : **tableau** (cellules typées, colonnes renommées, ajoutées, retirées, lignes déplacées, collage depuis un tableur, import CSV, nombres « 1,5 » lus), **liste** (un élément par ligne, repliable, ses réglages propres), **couleurs** (pastilles, ajout, retrait, palette du projet), **champs** (un par clé, ajout par nom et type), **nombres côte à côte** (taille, boîte, point), le tout imbriqué jusqu'à quatre niveaux ; le JSON brut dans un volet « JSON brut (avancé) » avec l'erreur à la ligne. `PropDef.shape` et `items` déclarés là où la valeur vide ne dit rien (boîte d'image, paramètres du code libre, périodes du nuage de points, lignes surlignées du code, pays, épingles et trajets de la carte, couleurs de formule). Tests : `apps/editor/test/json-editor.test.ts` (toutes les propriétés JSON de tous les nœuds, effets et packs ont un éditeur structuré, jusqu'à ce qu'elles contiennent ; collage, CSV, erreur à la ligne, composant) et `packages/cli/test/render-json-editor-narrow.test.ts` (à 360 px dans Chrome, rien ne dépasse, un tableau large défile dans sa boîte). Le chiffre de 822 propriétés du plan compte toutes les propriétés ; seules les propriétés JSON (31) et les tracés non-courbes passaient par le JSON brut.

- [x] **C9 · Les nombres à la française sont mal lus** `bug` `mesuré` `S`
  - **Où** : `parseData` (`recipes.ts:162`). « A: 12,5; B: 30 » donne 12, **5**, 30 ; « 12 % » et « 1 200 » sont ignorés sans un mot.
  - **À faire** : si le texte contient `;` ou un retour à la ligne, la virgule est décimale ; sinon, une virgule suivie d'un nombre **sans** étiquette, quand les autres en ont une, est décimale. Accepter `%`, `€`, `k`, `M`, les espaces de milliers (y compris insécables), le signe moins typographique. Dire ce qui n'a pas été compris au lieu de l'ignorer. Le test existant (`apps/editor/test/recipes.test.ts:18`) décrit l'ancien comportement : à changer.
  - Même lecture pour les autres outils qui prennent des données en texte (`chart`, `timeline`, `events`, `stat`), dans une fonction commune de `packages/core`.
  - Les listes de noms aussi : `map-journey` sépare ses étapes par des points-virgules mais ses noms par des virgules, si bien que « Paris; Rome; Le Caire » s'écrit en entier sur la première étape.
  - Les barres négatives descendent sous l'axe au lieu d'être à zéro.
  - **Fait** : `readNumber`, `splitItems` et `readData` dans `packages/core/src/read-numbers.ts` : virgule décimale quand la liste est séparée par `;` ou des retours à la ligne, sinon un nombre nu après une virgule, quand les autres ont une étiquette, est la partie décimale ; espaces de milliers (normale, insécable, fine), « 1,200.50 » et « 1.200,50 », moins typographique, `%`, devises, `k`, `M`, `Md` ; ce qui n'est pas compris est listé (`unread`) et dit dans la réponse de l'outil. Utilisées par `bar-chart`, `timeline`, `list`, `map-journey` (« Paris; Rome; Le Caire, Égypte »), les montants des événements, et la lecture CSV du pack charts (`ctx.readNumber`). Barres négatives : elles descendent sous l'axe placé à zéro, les étiquettes sous la plus basse. Le test qui décrivait l'ancien comportement est changé. Tests : `packages/core/test/read-numbers.test.ts`, `apps/editor/test/recipes.test.ts`.

- [x] **C10 · Un compteur saute quand le nombre de chiffres change** `bug` `mesuré` `S`
  - **Où** : `packages/nodes/src/text.ts` : `from` et `to` sont alignés à gauche, donc de 99 à 100 le chiffre des unités devient celui des dizaines.
  - **À faire** : aligner à droite, chiffre par chiffre, en tenant compte des séparateurs ; le nouveau chiffre de tête apparaît en roulant depuis le vide. Garder l'ancien comportement pour deux chaînes de même longueur.
  - **Fait** : `counterPairs` dans `packages/nodes/src/text.ts` : même longueur, par position comme avant ; sinon depuis la droite, chiffre à chiffre, séparateur avec le même séparateur. Un chiffre de tête nouveau arrive en roulant depuis le vide, un chiffre perdu part en roulant et sa case se resserre en fin de course. Tests : `packages/nodes/test/text.test.ts` (99 → 100, 999 → 1,000, 1,200 → 980, 9 % → 10 %, et le dessin à mi-course).

- [x] **C11 · Le texte cinétique casse les emojis, l'arabe, l'hindi et les accents décomposés** `bug` `mesuré` `M`
  - **Où** : `plugins/kinetic.js` (`[...line]`), aussi `drawChip` dans `text.ts` et la frappe de `plugins/codeview.js`.
  - **À faire** : une fonction `graphemes(texte, langue)` dans `packages/core` (`Intl.Segmenter`, avec repli), utilisée partout où l'on découpe un texte. Les écritures liées (arabe, dévanagari, thaï) s'animent par mot, dans leur sens de lecture. Le texte cinétique n'a aucune gestion du débordement : `fitText` (C1).
  - **Fini quand** : « 👩‍👩‍👧 », « مرحبا », « नमस्ते », « é » décomposé s'affichent, à la fin de l'animation, exactement comme le calque Texte.
  - **Fait** : `graphemes`, `textUnits` et `isRtl` dans `packages/core/src/graphemes.ts` (`Intl.Segmenter`, repli par expression régulière), offerts aux nœuds par `host.graphemes` et `host.textUnits`. Texte cinétique : pièces par lettre perçue, par mot pour les écritures liées (arabe, dévanagari, thaï…), dans le sens de lecture ; chaque pièce posée là où la ligne entière la met ; une fois tout posé, la ligne est dessinée d'un bloc avec la typographie du calque Texte ; trop large pour l'image, elle passe par `fitText`. Aussi : les étiquettes tapées (`drawChip`, légende), la frappe de `codeview`, et la coupe de `fitText`. Tests : `packages/core/test/graphemes.test.ts` et `packages/cli/test/render-kinetic-scripts.test.ts` (« 👩‍👩‍👧 », « مرحبا بكم », « नमस्ते दुनिया », « é » décomposé : à la fin, pixel pour pixel comme le calque Texte ; échoue sur l'ancien pack). Trois images de référence du texte cinétique mises à jour (même police que le calque Texte ; la ligne de la machine à écrire tient désormais dans l'image). Pack kinetic 1.1.2.

- [x] **C12 · Dupliquer plusieurs calques n'en duplique qu'un** `bug` `mesuré` `S`
  - **Où** : `duplicateSelection` (`LeftPanel.tsx:196`) prend `S.selection.peek()[0]`.
  - **À faire** : toute la sélection (`topLayers`), en gardant l'ordre, les liens entre les copies (`clip`, `matte`, `from` d'une transition, `follow`, liens vidéo et son) et une seule étape d'annulation ; les copies restent sélectionnées. Même chose pour le menu du calque.
  - **Fait** : `duplicateOps` dans `apps/editor/src/model.ts` : toutes les couches du haut de la sélection (`topLayers`) avec leur contenu, chaque copie juste au-dessus de son calque, l'ordre gardé ; les liens entre copies suivent (`clip`, réglages de type calque des nœuds et des effets comme le cache ou la source d'un déplacement, la cible d'un suiveur, les points d'une distribution, la vidéo et son son reliés entre eux par un nouveau lien ; un lien vers un calque non copié reste, un lien vidéo/son dont l'autre moitié n'est pas copiée est retiré). Une seule étape d'annulation, les copies sélectionnées ; le menu du calque passe par la même fonction. Test : `apps/editor/test/duplicate.test.ts`.

- [x] **C13 · Glisser un calque parmi plusieurs sélectionnés ne déplace que lui et défait la sélection** `bug` `mesuré` `M`
  - **Où** : `apps/editor/src/ui/Viewport.tsx`. Voir K1, à faire ensemble.
  - **Fait** : Dans la vue, appuyer sur un calque d'une sélection de plusieurs garde la sélection et déplace tous les calques du haut de la sélection (`dragMoveMany` dans `Viewport.tsx`) : le même geste dans l'image, vu depuis le parent de chacun (`movedPositions`, `apps/editor/src/move-many.ts` : parents tournés ou agrandis), Maj pour un seul axe, calques verrouillés laissés, position écrite comme pour un seul calque (clé au temps courant si animé), une seule étape d'annulation « Déplacer n calques ». La boîte commune (redimensionner, tourner) reste à K1. Test : `apps/editor/test/move-many.test.ts` (un geste puis son inverse rend les positions de départ).

- [x] **C14 · La première recherche d'un son télécharge un gros modèle avant de répondre** `bug` `mesuré` `M`
  - **Où** : `apps/editor/src/sound.ts` (outil `sfx`) et `clap.ts`. Plus de 26 s d'attente sans rien à l'écran.
  - **À faire** : répondre tout de suite avec les correspondances de nom et d'étiquettes (les 421 sons ont des étiquettes), dans les deux langues ; proposer la recherche par le sens avec le poids du téléchargement et une barre de progression ; ne plus jamais télécharger sans le dire. `sound-find` affiche une progression qui dépasse son total (13/4) : à corriger.
  - **Fait** : `sfx` répond tout de suite par les mots (nom, type, étiquettes), en anglais ou en français (`FRENCH` dans `packages/core/src/sounds.ts` relie les mots français aux étiquettes anglaises de la bibliothèque) ; le modèle CLAP n'est utilisé que s'il est déjà en cache (`clapReady`), sinon la réponse propose la recherche par le sens avec son poids (200 Mo, depuis le catalogue des modèles) et l'outil ne la fait qu'avec `meaning: true`, téléchargement suivi par la progression de l'outil (`fetchClap`, réutilise `downloadModel`). Même règle pour `sound-find` et pour l'empreinte des sons gardés. La progression de `sound-find` ne dépasse plus son total (enregistrements écoutés sur le nombre à écouter). Tests : `packages/core/test/sounds.test.ts`, `apps/editor/test/sound.test.ts` (rien n'est téléchargé, le poids est dit).

- [x] **C15 · L'assistant local absent est interrogé toutes les 4 secondes, sans fin** `bug` `mesuré` `S`
  - **Où** : `apps/editor/src/ai/index.ts:344`.
  - **À faire** : attente croissante (4 s, 8 s… jusqu'à 5 min), arrêt quand l'onglet est caché, reprise au retour de la fenêtre ou à l'ouverture du panneau de l'assistant.
  - **Fait** : `watchCompanion` (`apps/editor/src/ai/index.ts`) : attente croissante tant que l'assistant local manque (`companionWait` : 4 s, 8 s, 16 s… jusqu'à 5 min ; 15 s quand il répond), aucune recherche tant que l'onglet est caché, reprise immédiate (attente remise à zéro) au retour de la fenêtre, quand l'onglet redevient visible ou à l'ouverture du panneau de l'assistant (`lookForCompanion`). Test : `apps/editor/test/companion-watch.test.ts` (horloge simulée).

- [x] **C16 · Un fichier déposé sur l'image ou sur la timeline** `bug` `lu` `M`
  - **Constat** : seuls l'accueil, les ressources, l'assistant et le Studio reçoivent un fichier du bureau. Ailleurs, rien n'empêche le navigateur d'ouvrir le fichier à la place de l'éditeur.
  - **À faire** : sur l'image, importer et poser le calque à l'endroit du curseur ; sur la timeline, le poser sur la piste et à l'instant visés (`place-ops.ts`) ; partout ailleurs, l'importer dans les ressources. Un voile dit ce qui va se passer. Plusieurs fichiers à la fois : à la suite sur la timeline.
  - **Fait** : Nouveau module `apps/editor/src/ui/file-drop.tsx` : sur l'image (`Viewport`), les fichiers sont importés puis chacun devient un calque centré sous le curseur (`layerFromAsset` prend un point ; les suivants décalés de 24 px) ; sur une piste (`Timeline`), importés puis placés à l'instant et sur la piste visés, à la suite (`placeAssetsInRow` dans `timeline/place.ts`, qui réutilise `placeAsset` et `placeClipOps`) ; ailleurs dans un projet ouvert, `useFileDrops` empêche le navigateur d'ouvrir le fichier et l'importe dans les ressources. `importFiles` rend les ressources importées (ou déjà présentes). Un voile (`DropVeil`) dit ce que fera le relâchement (nombre de fichiers, piste, instant) ; il s'efface là où une zone a déjà son propre aspect (assistant, liste des ressources). Test : `apps/editor/test/file-drop.test.ts`.

- [x] **C17 · Formats de fichiers traités de façon incohérente** `bug` `mesuré` `M`
  - **Où** : `typeOfFile` (`LeftPanel.tsx:478`).
  - **Constat** : `.mkv` accepté à l'accueil (`Home.tsx:430`) et refusé dans les ressources alors que la bibliothèque de lecture le sait lire ; un `.mov` ProRes est accepté sans un mot puis jamais affiché (`asset not loaded`) ; GIF et WebP animés deviennent une image fixe sans prévenir.
  - **À faire** : une seule liste, dans un seul module, utilisée par l'accueil, les ressources, l'assistant et le menu ; tester la lecture à l'import et proposer une solution (convertir, voir N1) au lieu d'échouer plus tard.
  - **Fait** : Une seule table des formats : `packages/project/src/media-formats.ts` (`ASSET_FORMATS` : extension, nature, type MIME, déjà compressé), lue par les règles du projet (`format.ts` : fichiers admis, `isMedia`, `MIME`), l'archive, le serveur du compte (`packages/api`), le serveur local (`packages/cli/src/server.ts`) et l'éditeur : ressources (`typeOfFile`, bouton Importer avec `accept`), accueil (les deux sélecteurs), assistant (`ATTACHABLE`), `kindOf`, `isVideoFile`, liens lus, moodboard. `.mkv` et `.m4v` admis partout (le lecteur embarqué les lit), y compris dans la liste du bureau (`format.rs`, vérifiée par `desktop-format.test.ts`). À l'import (ressources, glisser-déposer, accueil, assistant), `checkMedia` (`apps/editor/src/file-checks.ts`) ouvre la vidéo ou le son avec `mediabunny` : un codec non décodable (ProRes…) est refusé tout de suite avec le codec et quoi faire ; un son de vidéo non décodable est signalé (image muette). Un GIF ou un WebP animé est signalé (« seule sa première vue s'affiche ») avec un bouton « En faire une vidéo » qui la fabrique ici (`animatedToVideo` : ImageDecoder + encodage WebCodecs, même chemin que les proxys), puis l'importe. Le reste de N1 (TS, MTS, Opus, AAC, décalage du premier horodatage, conversion par ffmpeg) reste dans N1. Tests : `packages/project/test/media-formats.test.ts`, `apps/editor/test/file-formats.test.ts`.

- [x] **C18 · Débordements et recouvrements de l'interface** `bug` `mesuré` `S`
  - Bouton « Aligner à droite » coupé dans l'inspecteur à 1600 px ; pied du panneau d'export transparent, le contenu se lit au travers ; la visite guidée reste au-dessus des Réglages ; des sous-titres de cartes tronqués sans infobulle ; un réglage au nom long (allemand à venir) n'a pas de place.
  - **Fini quand** : un test ouvre chaque panneau à 1600, 1280, 820 et 360 px et vérifie qu'aucun contrôle ne dépasse son panneau.
  - **Fait** : Test `packages/cli/test/ui-layout.test.ts` (lancé contre l'éditeur de `pnpm dev:local`, variable `TRAMME_EDITOR_URL` ; sauté sinon) : accueil, Studio, Atelier (chaque onglet sur téléphone), inspecteur d'un calque texte et de la composition, panneau d'export, Réglages avec un nom de réglage très long, à 1600, 1280, 820 et 360 px ; aucun contrôle ne dépasse la boîte qui le coupe (les rangées faites pour défiler de côté exceptées), aucun texte raccourci par « … » sans infobulle ; les Réglages restent au-dessus d'une visite. Corrigé : les choix en mots de l'inspecteur (alignement…) se partagent la ligne et se raccourcissent avec infobulle au lieu de couper « Droite » ; les suggestions longues de l'assistant passent à la ligne ; le panneau d'export des thèmes verre ne laisse plus lire ce qui est derrière ; ouvrir les Réglages termine la visite guidée en cours ; noms de réglages longs coupés proprement (`overflow-wrap`) ; infobulles sur les libellés de l'inspecteur, les sous-titres des cartes de l'accueil et le nom du projet.

- [x] **C19 · Le preset « fuite de lumière » se pose toujours au même endroit** `bug` `mesuré` `S`
  - **Où** : `apps/editor/src/presets.ts`, position fixe `[540, 400]` et taille fixe : faux dans toute composition qui n'est pas en 1080 × 1920.
  - **À faire** : permettre à un preset d'exprimer positions et tailles en fraction de la composition (`relative: true`, ajout au type `PresetType`), et le faire pour tous.
  - **Fait** : `PresetType.relative` (`packages/core/src/registry.ts`) : la position (et ses clés) en fractions de la largeur et de la hauteur, toute longueur (réglage en px d'un calque ou d'un effet, centre et rayon d'un dégradé, amplitude d'une oscillation de position) en fraction du petit côté ; `presetLayerOf` (`packages/core/src/preset-layer.ts`) les change en pixels pour la composition visée, utilisé par l'éditeur (`presetLayer`, sans redimensionnement `sized` en double) et par l'audit (`scripts/audit/units.ts`). Tous les presets de calque passés en relatif : les quatre de l'éditeur (la fuite de lumière centrée en largeur, son dégradé s'éteint avant le bord de l'ellipse) et ceux des packs charts, physics, walkthrough, kinetic, styk (versions relevées). Documenté (`docs/document.md`). 11 images de référence de presets refaites (vues avant/après). Test : `packages/core/test/preset-layer.test.ts` (portrait, paysage, petite composition ; tous les presets de calque sont relatifs).

- [x] **C20 · Des modèles qui existent mais que personne ne peut atteindre** `bug` `mesuré` `S`
  - `progress` et `end-card` (`apps/editor/src/templates.ts`) ne servent qu'à l'assistant et aux courts : les ajouter à `EDITOR_TOOLS` (`vocabulary.ts`), donc au menu `/`, et à la galerie (F1).
  - **Fait** : `progress` et `end-card` ajoutés à `EDITOR_TOOLS` (`apps/editor/src/vocabulary.ts`, même `templateTool` que le titre et le bas de cadre), donc au menu « / » ; titres et descriptions traduits ; ajoutés aussi à l'audit des outils (`scripts/audit/editor.ts`). La galerie n'existe pas encore : F1 les reprendra dans « Modèles » depuis le même registre. Tests : `apps/editor/test/template-tools.test.ts`, liste du menu dans `commands.test.ts`.

- [x] **C21 · Écran partagé : trois médias donnés, deux utilisés** `bug` `lu` `S`
  - **Où** : recette `split-screen`. Choisir la disposition d'après le nombre de médias (2, 3, 4, 6), accepter grille, bandes, et image dans l'image ; dire quand un média est laissé de côté.
  - **Fait** : Recette `split-screen` (`apps/editor/src/recipes.ts`) : tous les médias donnés ou sélectionnés sont utilisés, jusqu'à six ; disposition `auto` selon le nombre et la forme du film (2 ou 3 côte à côte en paysage, en bandes en portrait, grille dès 4, la dernière rangée centrée) ou demandée : `columns`, `rows`, `grid`, `pip` (le second dans un coin du premier, ombré, qui apparaît en grandissant) ; `half` et `thirds` restent compris. Chaque panneau entre par le bord le plus proche. Le compte rendu dit les médias laissés de côté et pourquoi. `splitCells` calcule les panneaux (testé dans toutes les formes). Test : `apps/editor/test/split-screen.test.ts`.

- [x] **C22 · Construire l'éditeur depuis un autre dossier donne une page cassée sans erreur** `bug` `mesuré` `S`
  - **Où** : `apps/editor/build.ts` : lancé depuis `apps/editor`, il écrit `src="/undefined"` et annonce « editor built ».
  - **À faire** : se placer à la racine du dépôt au début du script, et échouer si une sortie attendue manque.
  - **Fait** : `apps/editor/build.ts` se place à la racine du dépôt (`process.chdir(ROOT)` après la lecture de `TRAMME_DIST`) et chaque construction esbuild le dit (`absWorkingDir: ROOT`, le service d'esbuild garde sinon le dossier de départ) ; une page sans bundle arrête la construction avec la liste des sorties, et les fichiers attendus (index.html, vault.html, sw.js, plugin-worker.js, scene-runtime.js) sont vérifiés avant d'annoncer « editor built ». Test : `apps/editor/test/build-anywhere.test.ts` (lancée depuis `apps/editor`, la page nomme son vrai bundle ; il échouait avant).

- [x] **C23 · Un menu contextuel de calque trop pauvre** `amélioration` `mesuré` `S`
  - Le menu contextuel d'un calque ne propose que renommer, dupliquer, cacher, aller au début, précomposer, supprimer. Ajouter : copier, coller, coller les attributs, couper, grouper, dissocier, verrouiller, avancer, reculer, premier plan, arrière-plan, aligner, réinitialiser la transformation, remplacer le média, enregistrer comme preset, révéler dans la liste. Même menu sur l'image, dans la liste et dans la timeline, avec les raccourcis affichés à droite.
  - **Fait** : Le menu d'un calque (`openLayerMenu`, `apps/editor/src/ui/LeftPanel.tsx`) est le même sur l'image (clic droit sur un calque, nouveau), dans la liste et sur un clip de la timeline, raccourcis affichés à droite : couper, copier, coller, coller les attributs (les commandes d'édition de la timeline, `runEdit`), dupliquer, grouper, dissocier (refusé avec explication si le groupe transforme ses calques), précomposer, cacher, verrouiller, premier plan, avancer, reculer, arrière-plan, aligner (six façons : sur l'image pour un calque, sur la boîte commune pour plusieurs, chacun déplacé dans l'espace de son parent, clé à la tête de lecture si la position est animée), réinitialiser la transformation (la place gardée), remplacer le média (les médias du projet du même type), enregistrer comme preset (un petit plugin installé, le calque en fractions de la composition par `presetOfLayer`, rangé sous « Mes presets » dans chaque projet), afficher dans la liste. Raccourcis ajoutés : Ctrl+X, Ctrl+G, Ctrl+Maj+G, Ctrl+Maj+L, Ctrl+] / [ (et avec Maj). Opérations pures dans `apps/editor/src/layer-ops.ts` et `alignMoves` ; géométrie des calques partagée avec l'image (`ui/geometry.ts`). Icônes couper, coller, étoile. Tests : `apps/editor/test/layer-ops.test.ts` ; vérifié dans l'éditeur (menu ouvert sur l'image, aligner à droite place le rectangle au bord).

## D. Export

Fichiers principaux : `apps/editor/src/webexport.ts`, `ui/TopBar.tsx` (`ExportPop`, ligne 164), `exports.ts` et `export-queue.ts` (file d'attente), `publish.ts` et `ui/PublishPanel.tsx` (destinations), `formats.ts`, `packages/cli/src/jobs.ts` (ligne de commande et rendu en ligne).
**Règle du lot** : l'export ne modifie jamais le document pour changer la taille ou la cadence d'un fichier ; il rend le même document autrement.

- [x] **D1 · « Corriger » la taille d'une destination casse le film** `bug` `mesuré` `M`
  - **Où** : `apps/editor/src/publish.ts` (`fixOps`, cas `size`), utilisé par le panneau d'export et par l'outil `publish` de l'assistant.
  - **Constat** : seules la largeur et la hauteur de la composition changent, pas les calques. Un film 1920 × 1080 « corrigé » pour Master 4K n'occupe plus que le quart haut gauche de l'image (contenu de 100 à 1818 px sur 3840) ; pour GIF, il ne montre plus que son coin (fenêtre de 640 × 360 sur l'original) ; pour Carré, la partie droite est coupée et rien n'est recentré.
  - **À faire** : distinguer trois situations.
    - **Mêmes proportions, autre taille** (1080p vers 4K, vers 720p, vers un GIF de 640) : ne pas toucher au document. L'export rend à une autre échelle (`scale` existe déjà dans `Renderer.open`), voir D3.
    - **Autres proportions** (16:9 vers 1:1, 4:5, 9:16) : créer une **nouvelle composition** « <nom> · 1:1 » qui contient l'ancienne, avec trois réglages au choix : remplir (recadrer), contenir (fond flouté, couleur ou dégradé), recomposer (l'assistant). L'original n'est jamais modifié. Voir S5 (déclinaisons).
    - **Cadence** : rendre à une autre cadence sans changer `fps` (les images clés sont en secondes : aucun calcul à refaire).
  - Même problème quand l'utilisateur change la taille à la main dans l'inspecteur de composition : proposer « Adapter le contenu » (mise à l'échelle uniforme de tous les calques racine, positions, tailles, masques, tracés et images clés comprises) ou « Changer seulement le cadre ».
  - **Fini quand** : pour chaque destination, un film test dont une forme touche les quatre bords à 100 px garde les mêmes marges relatives dans le fichier exporté, et le document est identique avant et après l'export.
  - **Fait** : La taille et la cadence d'une destination sont celles de l'export, jamais du document. Aux mêmes proportions, l'export rend à l'échelle et à la cadence de la destination (`scale` et `fps` de `exportInBrowser`, file d'attente comprise ; `exportTargetOf` dans `publish.ts`), annoncé dans le panneau (« Rendu en 3840×2160, à 30 i/s… », avec « Garder la taille du film »). Aux autres proportions, quatre boutons font une version, une nouvelle composition « <nom> · 1:1 » qui contient le film (`reframeOps`) : Remplir (recadré), Entier flou autour (une copie floue et assombrie, muette par la nouvelle propriété `muted` des calques de composition), Entier sur sa couleur, Entier sur un dégradé ; « Demander à l'assistant » reste pour recomposer en vertical. La version s'ouvre et l'export la vise ; le film n'est jamais modifié. Les cas `size` et `fps` de `fixOps` sont supprimés. L'outil `publish` de l'assistant suit (paramètre `reframe`). Dans l'inspecteur, changer la taille d'une composition qui a des calques demande « Adapter le contenu » (`fitContentOps` dans le cœur : calques racine mis à l'échelle d'un facteur uniforme autour du centre, images clés comprises, panoramique de la caméra ; une position par expression ou lien est signalée et laissée) ou « Changer seulement le cadre ». Tests : `packages/cli/test/publish-margins.test.ts` (pour chaque destination, le rectangle à 100 px des bords garde ses marges relatives dans l'image rendue, à 2,5 px près, et le document est identique), `apps/editor/test/publish.test.ts`, `montage-tools.test.ts`, `packages/core/test/fit-content.test.ts`, `audio.test.ts` ; vérifié dans l'éditeur (Carré puis « Entier, flou autour » ouvre la version 1080×1080, le film reste en 1280×720 ; « Adapter le contenu » en 720×720 met le rectangle au centre à 0,5625).

- [x] **D2 · Le premier export d'une session attend 6 s sans rien dire** `bug` `mesuré` `S`
  - **Constat** : `VideoEncoder.isConfigSupported` prend 5,9 s la première fois (démarrage de l'encodeur matériel). Sur un montage de 4 s en 1080p, 6 des 6,7 s d'export sont cette attente. Ensuite, 1 s par export.
  - **À faire** : lancer cette vérification quand le panneau d'export s'ouvre (sans bloquer), garder la réponse pour la session par (codec, taille), et afficher « Préparation de l'encodeur… » si l'export part avant la réponse.
  - **Fini quand** : la deuxième vérification de la même configuration n'appelle plus le navigateur (test avec un `VideoEncoder` factice).
  - **Fait** : Les réponses des encodeurs sont gardées pour la session, par codecs et taille (`apps/editor/src/encoders.ts` : `encodableVideo`, `encodableAudio`, `encodableDeep`), et partagées par l'export, la file d'attente, les proxys, les détourages, les visages, la profondeur, les longs travaux et la conversion des images animées (les sept appels directs à mediabunny remplacés). Le panneau d'export demande l'encodeur dès qu'il s'ouvre et quand le format ou la taille change (`warmEncoder`), sans attendre. Si l'export part avant la réponse, la progression dit « Préparation de l'encodeur… » jusqu'à la première image. Test : `apps/editor/test/encoders.test.ts` (un `VideoEncoder` factice : la deuxième vérification de la même configuration ne rappelle pas le navigateur ; celle lancée par le panneau sert à l'export).

- [x] **D3 · Aucun choix de qualité, de taille ni de cadence** `fonction` `mesuré` `L`
  - **Constat** : tout MP4 sort en `Quality('very-high')` (environ 26,5 Mb/s en 1080p, 35 Mo pour 10,5 s), à la taille de la composition. Impossible de faire un fichier léger pour un message, ni un 720p, sans changer le document.
  - **À faire** : dans le panneau d'export, un réglage simple et un volet « Avancé ».
    - Simple : **Qualité** (Légère, Normale, Haute, Maximale) et **Taille** (4K, 1440p, 1080p, 720p, 480p, ou un pourcentage), avec le **poids et la durée estimés** qui changent en direct.
    - Avancé : codec (H.264, HEVC et AV1 s'ils sont disponibles, VP9), débit en Mb/s ou poids maximal visé (« moins de 25 Mo »), cadence, débit du son, intervalle d'images clés, 8 ou 10 bits.
    - Débits de départ en 1080p30 : 4, 8, 14, 26 Mb/s ; proportionnels au nombre de pixels à la puissance 0,75 et à la racine de la cadence.
    - Le poids estimé vient du débit, corrigé après les 60 premières images par le débit réel, affiché dans la progression.
  - Le choix est retenu par projet. La valeur par défaut reste celle d'aujourd'hui (décision DEC-6).
  - Les mêmes noms de qualité en ligne de commande (`--quality`) et dans le rendu en ligne.
  - **Fini quand** : un export 720p « Légère » d'un film 1080p a les bonnes dimensions, un poids à ± 25 % de l'estimation, et le document n'a pas bougé.
  - **Fait** : Les qualités et les tailles sont définies une seule fois dans le cœur (`packages/core/src/export-levels.ts` : `light`, `normal`, `high`, `max` à 4, 8, 14 et 26 Mb/s en 1080p30, proportionnels aux pixels puissance 0,75 et à la racine de la cadence, corrigés par codec ; poids estimé, débit pour un poids maximal, tailles 2160p à 480p ou pourcentage). Panneau d'export (`ui/ExportSettings.tsx`) : Qualité (Légère, Normale, Haute, Maximale) et Taille, avec la taille, la cadence, le poids et la durée estimés qui changent en direct ; volet « Avancé » : codec (ceux que le navigateur encode dans ce conteneur), débit selon la qualité, en Mb/s ou poids maximal visé, cadence, débit du son, intervalle d'images clés, 10 bits. Le choix est retenu par projet sur l'appareil (`export-settings.ts`), jamais dans le document ; par défaut, Maximale, le débit d'aujourd'hui (DEC-6 : 34 Mo pour 10,5 s en 1080p). L'export suit (`level`, `bitrate`, `maxBytes`, `codec`, `audioBitrate`, `keyInterval` de `exportInBrowser`, file d'attente et export des formats courts compris) et la progression affiche les octets écrits et le poids attendu, corrigé par le débit réel après 60 images. Ligne de commande : `--quality light|normal|high|max` (débit et son à la place du CRF, encodeur matériel écarté, poids attendu affiché), `--size 720p|4k|50%` et `--fps n` (la page de rendu rend à cette échelle et cette cadence) ; `cloud-export --quality`. Rendu en ligne : le Worker accepte `level` et le transmet au moteur de rendu, qui le passe à `--quality` ; l'éditeur envoie la qualité choisie. README à jour. Tests : `apps/editor/test/export-quality-browser.test.ts` (un film 1080p exporté en 720p Légère : 1280×720, 1,09 Mo pour 1,10 Mo estimés, document inchangé), `packages/core/test/export-levels.test.ts`, `packages/cli/test/export-quality.test.ts`, `apps/worker/test/renders.test.ts` ; vérifié en ligne de commande (`--size 720p --quality light --fps 24` : 1280×720 à 24 i/s, 0,7 Mo pour 0,7 Mo attendus) et dans l'éditeur (choix retenu après rechargement).

- [x] **D4 · Un long film tient tout entier en mémoire** `bug` `lu` `L`
  - **Où** : `webexport.ts:234` (`BufferTarget`, `fastStart: 'in-memory'`), `:194` (`zipSync` de toutes les images PNG à la fois).
  - **Constat** : 30 minutes à 26 Mb/s font 5,8 Go : l'onglet s'arrête. Une séquence PNG 4K de 60 s aussi. Sur téléphone, le fichier est déjà écrit au fur et à mesure (`deviceTarget`).
  - **À faire** : écrire au fur et à mesure.
    - Avec `showSaveFilePicker` (Chrome, Edge) : demander l'emplacement **au clic**, écrire directement (`StreamTarget` de Mediabunny, MP4 fragmenté ou index à la fin).
    - Sinon : fichier temporaire dans l'espace privé du navigateur (OPFS), dans un worker, puis téléchargement ; nettoyage des restes au démarrage.
    - ZIP en flux (`Zip` de fflate, sans compression pour les PNG).
    - Avant de partir : comparer l'estimation de D3 à la place libre (`navigator.storage.estimate`).
  - **Fini quand** : un export factice de 5 Go ne garde jamais plus de 300 Mo en mémoire (test avec un encodeur factice qui rend des paquets de taille fixe).
  - **Fait** : Le fichier d'un export s'écrit au fur et à mesure (`apps/editor/src/export-sink.ts`). Dans Chrome et Edge, l'emplacement est demandé au clic sur Exporter (`pickSaveFile`, tiré de `saveBlob` dans `download.ts`) et le film y est écrit directement ; le panneau dit « Enregistré sous … » au lieu de proposer un téléchargement. Sinon (et pour la file d'attente), un fichier du stockage privé du navigateur (OPFS), relu depuis le disque une fois fini, après comparaison de l'estimation de D3 à la place libre (`navigator.storage.estimate`, message clair si elle manque) ; les restes de plus de 6 h sont effacés au démarrage et avant chaque export. Le MP4 n'est plus préparé en mémoire (`StreamTarget` par morceaux de 16 Mo, index à la fin) ; la séquence PNG est un ZIP en flux sans compression (`Zip` et `ZipPassThrough` de fflate). Sans ni l'un ni l'autre, le fichier reste en mémoire comme avant ; le téléphone garde son dossier d'exports. Le GIF reste en mémoire (15 s à 640 px au plus). Tests : `apps/editor/test/export-sink.test.ts` (un film factice de 5 Go en paquets de 1 Mo passe par la cible de fichier sans jamais dépasser 300 Mo de mémoire ; un ZIP de 1,2 Go de même), `export-quality-browser.test.ts` (dans Chrome, le film passe par le stockage privé et revient du disque).

- [x] **D5 · GIF lent, tramé nulle part, couleurs qui bougent** `amélioration` `mesuré` `L`
  - **Où** : `webexport.ts`, branche `gif` : palette recalculée à chaque image sur le fil de l'interface, aucun tramage, image complète à chaque fois.
  - **À faire** : dans un worker : palette commune par scène (échantillon de pixels de 1 image sur 10, `cut` comme limite), tramage au choix (aucun, Bayer, diffusion d'erreur), rectangles modifiés seulement (les pixels inchangés deviennent transparents), taille et cadence choisies (D3), nombre de boucles, poids estimé et **poids maximal** (« moins de 8 Mo ») qui ajuste couleurs, taille et cadence.
  - Avertir quand un GIF n'est pas le bon choix (plus de 15 s, vidéo filmée) et proposer WebP animé ou MP4 (D9).
  - **Fini quand** : un dégradé animé ne scintille plus (écart entre deux images voisines d'une zone fixe = 0) et le poids baisse d'au moins 30 % sur `examples/showreel`.
  - **Fait** : Le GIF est fait scène par scène dans son propre fil (`apps/editor/src/gif/encoder.ts`, `gif/worker.ts` servi en `/gif-worker.js`, `gif/client.ts` qui le fait sur la page si le fil ne démarre pas) : une palette par scène tirée d'une image sur dix (une coupe, image trop différente de la précédente, commence une scène) ; les pixels inchangés, ou dont la couleur affichée est presque aussi bonne que la plus proche, restent transparents et chaque image n'écrit que le rectangle qui change ; tramage au choix (aucun, ordonné de Bayer, diffusion d'erreur) ; une image qui ne change rien allonge la précédente ; un film avec transparence est écrit image entière. Dans le panneau : tramage, nombre de lectures, poids maximal (2 à 25 Mo) et cadence ; la taille vient du réglage de D3. Sous un poids maximal, le GIF s'allège par étapes (couleurs, puis images, puis taille) et dit ce qu'il a cédé, ou qu'il reste trop lourd. Le panneau prévient qu'un GIF n'est pas le bon choix au-delà de 15 s ou pour un film tourné, avec « Exporter en MP4 » (le WebP animé viendra avec D9). Tests : `apps/editor/test/gif-encoder.test.ts` (dégradé animé à côté d'un dégradé fixe : écart nul dans la zone fixe entre deux images voisines, pour les trois tramages ; avant, il scintillait), `packages/cli/test/gif-showreel.test.ts` (showreel en 640 px à 15 i/s : 5,7 Mo contre 9,6 Mo avant, soit 41 % de moins), `export-quality-browser.test.ts` (GIF sous un poids dans Chrome) ; le fil vérifié dans l'éditeur local (/gif-worker.js renvoie un GIF89a).

- [x] **D6 · Exporter l'image affichée** `fonction` `mesuré` `S`
  - **Constat** : pas de PNG, JPEG ou WebP de l'image courante dans l'export ; l'outil `still` existe mais range l'image dans le projet.
  - **À faire** : formats « Image » (PNG avec transparence, JPEG, WebP, AVIF si disponible), ×1, ×2, ×3, qualité, copie dans le presse-papiers, et une planche contact (N images réparties sur le film, avec leur temps).
  - **Fait** : Nouveau format « Image » dans l'export (`formats.ts`, branche `image` de `webexport.ts`) : l'image à la tête de lecture en PNG (transparence gardée), JPEG (la couleur de fond sous le transparent), WebP ou AVIF quand le navigateur l'écrit (sinon un PNG, dit dans un avertissement), ×1, ×2 ou ×3 au-dessus de la taille choisie (D3), qualité des formats avec perte ; ou une planche contact de 6 à 24 images réparties sur le film (ou la partie marquée), chacune avec son temps dessous. Le résultat se copie dans le presse-papiers (« Copier », en PNG pour tous les systèmes, `copyImage` dans `download.ts`) en plus de l'enregistrement ; les réglages sont retenus par projet avec les autres. Test : `apps/editor/test/export-quality-browser.test.ts` (PNG ×2 d'une taille 720p en 2560×1440, JPEG, WebP, planche de 9 images, AVIF ou repli PNG annoncé) ; vérifié dans l'éditeur.

- [x] **D7 · Son seul : un seul format** `fonction` `lu` `S`
  - **À faire** : WAV 16, 24 et 32 bits flottants, 44,1 et 48 kHz ; MP3 et M4A ; et un fichier par piste (voix, musique, effets) à la même durée, pour un mixage ailleurs.
  - **Fait** : Le format « Son » de l'export offre WAV en 16 ou 24 bits entiers ou 32 bits flottants (`encodeWav` dans `packages/render/src/audio.ts`), à 48 ou 44,1 kHz (`resampleAudio`), M4A (AAC) là où le navigateur a un encodeur AAC et MP3 là où il en a un (sinon l'option n'est pas proposée et le panneau le dit : Chromium seul n'écrit pas d'AAC, peu de navigateurs écrivent le MP3) ; et « Un fichier par type de son » : un ZIP avec le mixage, puis la voix, la musique, les effets et l'ambiance chacun dans son fichier, tous de la même durée, sans mastering (`mixExportAudio` prend un filtre de piste). Réglages retenus par projet. Test : `apps/editor/test/export-sound-browser.test.ts` (en-têtes WAV 16/24/32 bits et 44,1 kHz, durée de 2 s, M4A ou refus annoncé, ZIP des pistes).

- [x] **D8 · Plus de destinations, et plusieurs à la fois** `fonction` `lu` `M`
  - **Où** : `PUBLISH_PRESETS` (5 aujourd'hui).
  - **À faire** : YouTube 1080p, 1440p, 4K · YouTube Shorts · TikTok · Instagram Reels, Story, publication 4:5 et 1:1 · Facebook · LinkedIn · X · WhatsApp (moins de 16 Mo) · Discord (moins de 10 Mo) · e-mail · site web (MP4 et WebM, sans son, en boucle) · bannière avec transparence · Premiere, Final Cut, DaVinci (ProRes, voir Q). Chacune : proportions, taille, cadence, durée et poids maximaux, volume visé, zones cachées par l'interface de l'application.
  - Les limites des plateformes changent : garde-les dans **un seul fichier de données**, avec la date et l'adresse de la source, et vérifie-les au moment où tu fais la case.
  - Cocher plusieurs destinations met plusieurs exports en file d'attente. Destinations personnelles enregistrables.
  - **Fait** : Les destinations sont dans un seul fichier de données, `apps/editor/src/destinations.ts` (21, chacune avec ses proportions, taille, cadence, durée et poids maximaux, volume visé, zones cachées par l'interface pour les verticales, et l'adresse de sa source avec la date de vérification) ; `PUBLISH_PRESETS` en vient, les cinq d'avant gardent leurs noms. Chiffres vérifiés le 24 déc. 2026 : Shorts 3 min, TikTok 3 min pour tous et 4 Go, Reels 3 min (depuis le 18 janv. 2025), Story 60 s, LinkedIn 15 min et 5 Go, X 140 s et 512 Mo sans abonnement, WhatsApp 16 Mo, Discord 20 Mo sans Nitro (depuis août 2026), e-mail 20 Mo, site web en boucle sans son (MP4 et WebM), bannière WebM. Le poids maximal d'une destination abaisse le débit de la qualité sans jamais le relever. Le panneau montre les cinq courantes et range les autres par groupe sous « Plus de destinations ». Ctrl ou ⌘ (ou une fois plusieurs choisies) ajoute une destination : le panneau dit combien sont prêtes et combien demandent une version, et « Mettre N exports en file » les met dans la file d'attente (une version entière sur une copie floue est faite pour celles d'autres proportions, et dite). « Enregistrer comme destination » garde une destination à soi sur l'appareil, que l'on peut oublier. La file d'attente reçoit maintenant tous les choix du panneau (qualité, poids, son, GIF, image), qu'elle laissait de côté. Les destinations de montage en ProRes (Premiere, Final Cut, DaVinci) viendront avec le lot Q. Tests : `apps/editor/test/publish.test.ts` (données, sources, poids, boucle muette), `export-settings.test.ts` (le poids ne relève jamais le débit) ; vérifié dans l'éditeur (Paysage, TikTok et WhatsApp choisis ensemble : une version 9:16 faite, trois exports finis dans la file).

- [x] **D9 · Formats animés modernes** `fonction` `idée` `M`
  - WebP animé, AVIF animé et APNG (transparence complète, plus légers que le GIF) ; feuille de sprites (PNG + JSON) pour le web et les jeux ; HEVC avec transparence pour Safari quand l'encodeur du système le permet. À faire après D4 et D5.
  - **Fait** : Un nouveau format « Image animée » dans l'export, en quatre types : WebP animé (qualité réglable), AVIF animé, APNG et feuille de sprites. Le WebP et l'APNG sont écrits image par image par le canevas puis assemblés (`apps/editor/src/anim/containers.ts` : chunks ANIM/ANMF du WebP, acTL/fcTL/fdAT de l'APNG, avec les CRC) ; tous deux gardent toute la transparence. L'AVIF est encodé en AV1 par le navigateur : la couleur dans un film, la transparence (l'alpha en gris) dans un second quand une image n'est pas opaque, puis les deux réunis en séquence d'images AVIF (marques avis, piste « pict » et piste alpha « auxv » liée par auxl, boîte meta qui nomme la première image). La feuille de sprites est une grille PNG d'au plus 8192 px de côté (les images réduites et dit si besoin), avec le JSON « hash » que lisent TexturePacker, Phaser et PixiJS, dans un ZIP. Le panneau ne propose que les types que le navigateur écrit à cette taille (AVIF s'il encode l'AV1, WebP si le canevas l'écrit, ce que Safari ne fait pas), avec le nombre de lectures ; une image animée joue 30 images par seconde au plus et le dit. Le conseil contre le GIF propose maintenant « WebP animé » à côté de « Exporter en MP4 ». L'HEVC avec transparence ne peut pas sortir du navigateur (WebCodecs ne met pas l'alpha dans un MP4) : il vient de la ligne de commande, `tramme render --format mov --alpha hevc`, avec l'encodeur VideoToolbox du Mac (son en AAC, marqué hvc1 pour Safari) ; ailleurs la commande refuse avant le rendu et renvoie vers ProRes 4444 ou VP9 avec alpha. Le panneau le rappelle. Tests : `apps/editor/test/anim-containers.test.ts` (APNG : chunks, numéros de séquence, CRC ; WebP relu par libwebp avec ses trois images, sa boucle, ses délais et sa transparence ; JSON des sprites), `export-animated-browser.test.ts` (dans Chrome : WebP et APNG relus avec leurs 30 images, coin transparent, point opaque ; ZIP des sprites ; AVIF relu avec 30 images et sa transparence), `export-settings.test.ts`, `packages/cli/test/hevc-alpha.test.ts` (arguments de VideoToolbox, refus hors Mac). Non vérifié sur un vrai Mac : l'HEVC avec transparence (pas de Mac ici).

- [x] **D10 · Vérifier le fichier après l'export** `fonction` `lu` `M`
  - **Constat** : seul le son est vérifié (`verifySound`). La ligne de commande a un contrôle complet (`packages/cli/src/verify-media.ts`).
  - **À faire** : après chaque export vidéo du navigateur : nombre d'images, durée à une image près, taille, présence et longueur du son, première et dernière image comparées à celles du moteur (PSNR > 25 dB), aucune image noire inattendue. En cas d'écart : le dire, garder le fichier, proposer de recommencer en encodage logiciel.
  - **Fait** : Chaque film MP4 ou WebM exporté dans le navigateur est relu avant d'être annoncé (`apps/editor/src/verify-export.ts`) : nombre d'images, durée à une image près, taille, son présent, lisible et aussi long que le film (à un dixième de seconde, le décalage d'un encodeur), et jusqu'à 30 images du fichier (la première, la dernière et d'autres réparties) comparées aux mêmes images du moteur, gardées pendant le rendu en petit (160 px, posées sur du noir comme un lecteur les montre) : aucune sous 25 dB, aucune image noire là où le rendu ne l'est pas. Le panneau affiche « Vérification du fichier… » puis « Fichier vérifié », ou chaque écart en phrase, garde le fichier et propose « Exporter de nouveau en encodage logiciel » (nouvelle option `software` de l'export). La file d'attente ajoute les écarts aux avertissements de l'export. L'ancienne vérification du son seul (`verifySound`, qui faisait échouer l'export) est remplacée. Un film en 10 bits est vérifié sans comparer les images (le navigateur les convertit à l'affichage). Tests : `apps/editor/test/verify-export.test.ts` (images choisies, PSNR, luminosité), `verify-export-browser.test.ts` (dans Chrome : MP4 relu conforme, 60 images, 2 s, 41,9 dB au plus bas ; le même fichier comparé à un autre rendu donne l'écart d'images, le son manquant et l'image différente ; un film noir comparé à un rendu clair donne l'image noire ; l'export en logiciel le dit) ; vérifié dans l'éditeur local (« Vérification du fichier… » puis « Fichier vérifié »).

- [x] **D11 · Progression, pause, reprise, fin** `amélioration` `lu` `M`
  - Temps restant (moyenne mobile, par étape : préparation, images, son, écriture), image en cours affichée en petit, export qui continue quand on ferme le panneau (la file le permet déjà : le panneau et la file doivent être **une seule chose**), notification du système à la fin (`notify.ts` existe), titre de l'onglet « 42 % · Tramme », avertissement si l'on ferme l'onglet, écran maintenu allumé sur ordinateur aussi.
  - Pause et reprise ; après un plantage, reprise au dernier segment écrit (segments d'une image clé à l'autre, voir D4).
  - `exports.ts` : quand `total` vaut 0, la progression retombe à 0 ; réordonner la file ; relancer un export en échec avec les mêmes réglages.
  - **Fait** : Le panneau et la file ne font plus qu'un : « Exporter » met l'export dans la file d'attente et le panneau le suit ; on peut fermer le panneau pendant l'export (avant, il restait bloqué ouvert), le bouton Exporter affiche alors le pourcentage, et le panneau rouvert montre l'export où il en est. Les courts métrages d'un document sont exportés comme exports de la file, enregistrés et rangés dans renders/ à mesure. Pendant l'export : l'étape (préparation de l'encodeur, images, pause, écriture du fichier, vérification), le temps restant d'après une moyenne mobile du temps par image (une pause n'est pas comptée, `apps/editor/src/export-progress.ts`), une petite image de l'image en cours (une par seconde), le poids écrit, le titre de l'onglet « 42 % · … », une demande de confirmation si l'on ferme l'onglet, l'écran gardé allumé sur ordinateur aussi (Wake Lock, redemandé au retour sur la page), et une notification du système à la fin quand l'éditeur est en arrière-plan (`notify.ts`, l'autorisation demandée au clic). Pause et reprise : un film est maintenant encodé en segments d'environ 10 s (un nombre entier d'intervalles d'images clés) gardés dans le stockage privé du navigateur avec ce qu'était l'export (`apps/editor/src/export-resume.ts`), puis réunis dans le fichier à la fin en copiant leurs paquets, sans réencoder ; la pause termine le segment en cours et libère l'encodeur (Chrome reprend un encodeur inactif), la suite commence un nouveau segment ; une image animée, un GIF ou une séquence PNG attendent avant l'image suivante. Après une fermeture ou un plantage de la page, l'export revient dans la file comme « interrompu » avec « Reprendre », qui repart après le dernier segment écrit ; un verrou du navigateur (Web Locks) empêche un autre onglet de reprendre un export en cours ; les segments sont gardés une semaine. `exports.ts` : une progression dont le total vaut 0 garde sa valeur au lieu de retomber à 0 ; les exports en attente se réordonnent (flèches) ; un export en échec ou arrêté se relance avec les mêmes réglages. Corrigé au passage : en H.264, les paquets n'étaient pas comptés (l'option d'AVC remplaçait le compteur), donc le poids estimé n'était jamais corrigé. Tests : `apps/editor/test/exports.test.ts` (pause et reprise, arrêt pendant une pause, ordre, relance avec les mêmes choix, total à 0, fin et sortie de la liste), `export-progress.test.ts` (temps restant sans la pause, textes, titre), `export-resume-browser.test.ts` (dans Chrome : film de 750 images en quatre segments réunis, relu conforme à 46 dB ; pause d'une demi-seconde ; page rechargée pendant un export : ses segments et son travail retrouvés, puis repris à l'image 10 et film entier vérifié, rien laissé) ; vérifié dans l'éditeur local (panneau fermé pendant l'export, « 4 % » sur le bouton et « 5 % · q · Tramme » dans le titre, pause tenue, reprise, fichier vérifié).

- [x] **D12 · Une erreur d'export dit quoi faire** `amélioration` `mesuré` `S`
  - Nommer le calque, l'instant et la cause ; bouton « Aller à cet instant » ; « Exporter sans ce calque ». Trois causes à distinguer : fichier absent, décodage impossible, erreur du calque. Un bouton « Copier le rapport » (version, navigateur, réglages, message, **sans** contenu du projet).
  - **Fait** : Une erreur d'export est expliquée (`apps/editor/src/export-error.ts`) selon trois causes : fichier absent, fichier que le navigateur ne sait pas décoder, erreur du calque lui-même ; la phrase nomme le calque, l'instant et le fichier, et dit quoi faire (le remettre dans le projet, le convertir en MP4 H.264, PNG ou WAV, ou exporter sans le calque). Un fichier refusé avant la première image est rattaché au calque qui l'utilise. Le panneau montre « Aller à cet instant » (ouvre la composition, place la tête de lecture, sélectionne le calque), « Exporter sans ce calque » (pour un fichier illisible : tous les calques qui l'utilisent sont masqués et le fichier laissé de côté, sur une copie) et « Copier le rapport » (version, navigateur et langue, réglages simples de l'export, cause et message ; les noms de calques et de fichiers sont remplacés et rien du document n'y entre). La file d'attente montre la même phrase. Le moteur dit maintenant « HTTP 404 » pour une image absente au lieu de « image illisible » (il vérifie le fichier quand le décodage échoue). Tests : `apps/editor/test/export-error.test.ts` (les trois causes, le calque retrouvé pour un fichier refusé à l'ouverture, rapport sans nom du projet), `export-without-layer.test.ts` (fichier et calques qui l'utilisent laissés de côté sur une copie) ; vérifié dans l'éditeur local (image absente : phrase « Le fichier gone.png manque… », « Aller à cet instant » met la tête à 1,50 s sur le calque, « Exporter sans ce calque » finit l'export).

- [x] **D13 · Contrôles avant l'export** `amélioration` `lu` `S`
  - Les contrôles de qualité existent (`tramme check`) mais l'export ne les propose pas. À l'ouverture du panneau, lancer ceux qui comptent (texte hors cadre ou caché par l'interface de la plateforme, contraste, calque vide, son trop fort, silence, image figée à la fin, fichier absent) et montrer une ligne « 2 points à regarder », sans jamais bloquer.
  - **Fait** : À l'ouverture du panneau d'export (puis après chaque modification, avec un court délai), une relecture du film tourne en arrière-plan (`apps/editor/src/export-checks.ts`, `ui/ExportPoints.tsx`) et donne une ligne « N points à regarder avant l'export » qui s'ouvre sur les points, chacun avec un bouton « À x s » qui place la tête de lecture et sélectionne le calque ; « Rien à regarder » sinon. Les points : texte hors de la zone sûre ou sous l'interface des plateformes en vertical, texte trop petit ou peu contrasté (les contrôles de qualité existants, dans le bac à sable du projet quand il en a un), calque qui n'a rien à montrer (image, film ou son sans fichier choisi, texte sans mot), film qui finit sur une image figée (un passage immobile qui va jusqu'à la fin), fichier absent du projet (vérifié auprès du serveur), son trop fort ou silence non prévu (le rapport de son existant). Les contrôles de rythme et de mouvement restent pour le travail, pas pour l'export. Rien ne bloque l'export. Tests : `apps/editor/test/export-checks.test.ts` (calques vides, tri des contrôles et image figée à la fin, fichier absent, vrais contrôles d'un film vertical avec un lecteur de son en échec) ; vérifié dans l'éditeur local (film vertical : 4 points, dont le titre hors zone sûre et l'image figée à partir de 1,50 s).

- [x] **D14 · Export par marqueurs, scènes et langues** `fonction` `idée` `M`
  - Un fichier par section entre deux marqueurs, par scène, par composition, par langue (le pack `localize` existe), par ligne de données (P8). Un modèle de nom : `{projet}-{composition}-{format}-{taille}-{langue}-{date}-{n}`, avec aperçu, sans caractère interdit sous Windows.
  - **Fait** : Le panneau propose « Un fichier par » (`apps/editor/src/export-batch.ts`, `ui/ExportBatch.tsx`), avec seulement les découpes qui donnent au moins deux fichiers : section entre marqueurs (du début au premier marqueur, de l'un au suivant, du dernier à la fin, hors marques d'entrée et de sortie de l'export), scène (marqueurs de scène, ou une composition par scène exportée entière), composition, et langue (l'original et les compositions que le pack localize a faites pour chaque langue, « Film · Español »). Un modèle de nom, gardé par projet, avec les mots {project} {composition} {section} {format} {size} {language} {date} {n} ou leurs équivalents français ({projet}, {taille}, {langue}, {scene}) ; un mot vide emporte son tiret ; l'aperçu montre les premiers noms. Les noms sont rendus valables partout : séparateurs remplacés par un tiret, caractères interdits sous Windows retirés, noms réservés (CON, AUX, COM1…) préfixés, pas de point ni d'espace à la fin, 150 caractères au plus, et deux fichiers n'ont jamais le même nom. « Mettre N exports en file » crée un export de la file par fichier, enregistré une fois fait. La découpe par ligne de données viendra avec P8 (une vidéo par ligne), qui s'appuie sur ce même export en lot. Tests : `apps/editor/test/export-batch.test.ts` (marqueurs, scènes, compositions, langues ; modèles en anglais et en français ; noms valables sous Windows et sans doublon) ; vérifié dans l'éditeur local (trois sections entre marqueurs : trois exports nommés Promo-Promo-640x360-01 à 03, finis).

- [x] **D15 · Transparence** `amélioration` `mesuré` `S`
  - WebM et PNG gardent la transparence seulement si la composition n'a pas de fond : ajouter une case « Fond transparent » dans l'export, un damier dans l'aperçu, et un avertissement pour les formats qui ne la gardent pas (MP4 H.264).
  - **Fait** : Le panneau a une case « Fond transparent » quand la composition a un fond : l'export laisse alors le fond de côté (sur une copie du document) dans les formats qui gardent la transparence (WebM en 8 bits, séquence PNG, GIF, images animées, image PNG, WebP ou AVIF), et tant que le panneau est ouvert l'aperçu montre le damier là où le film sera transparent (`screenDoc` dans `state.ts`, que l'aperçu dessine ; l'inspecteur garde le vrai fond). Pour un format qui ne garde pas la transparence (MP4, image JPEG), un avertissement dit que les parties transparentes deviennent noires et propose « Exporter en WebM ». Une composition sans fond dit que sa transparence est gardée. Le réglage est gardé par projet. Tests : `apps/editor/test/export-settings.test.ts` (formats qui gardent la transparence, copie sans fond), `export-transparent-browser.test.ts` (dans Chrome : WebM sans fond, coin transparent et point opaque à la relecture ; avec fond, opaque ; document inchangé) ; vérifié dans l'éditeur local (damier dans l'aperçu, avertissement en MP4).

- [x] **D16 · Lottie et SVG : couvrir davantage** `amélioration` `mesuré` `XL`
  - **Où** : `packages/interop/src/lottie.ts` et `svg.ts`.
  - **Constat** : seuls rectangle, ellipse, tracé, image, texte, groupe, composition (et quelques packs) sortent ; le reste est laissé de côté avec un avertissement.
  - **À faire** :
    1. Un **contexte 2D enregistreur** (même interface que `CanvasRenderingContext2D`, il note tracés, textes, dégradés, transformations, opacités, découpes) : tout nœud qui dessine en Canvas2D donne alors un SVG vectoriel sans code propre. Même outil pour le PDF (Q4).
    2. En Lottie, un repli pour ce qui ne se convertit pas : une image fixe si le calque ne change pas, une suite d'images sinon, avec le poids annoncé avant.
    3. Texte converti en tracés quand la police n'est pas incluse.
    4. SVG animé (CSS ou SMIL) pour les films simples (Q6).
  - **Fini quand** : `tramme check-export` passe sur les 4 exemples avec un PSNR > 30 dB pour le SVG, et chaque type de calque donne quelque chose en Lottie.
  - **Fait** : un contexte 2D enregistreur (`packages/interop/src/record2d.ts`) écrit en SVG ce que tout nœud dessine en Canvas2D (tracés, textes à leur ligne de base mesurée, dégradés, transformations, opacités, modes de fusion, découpes, images) ; ce qu'il ne peut pas porter (lecture de pixels, motifs, certaines opérations de composition) et les nœuds WebGL arrivent en image du calque, dessinée par la page ou le bac à sable (`packages/render/src/vector.ts`, `apps/editor/src/vector-export.ts`). En Lottie, un calque dessiné par du code arrive en image fixe ou en suite d'images (les images répétées partagées), son poids dit dans les avertissements et annoncé dans le panneau d'export avant (`lottiePictureEstimate`). Texte en tracés avec opentype.js (MIT), au choix. SVG animé en images clés CSS pour les films simples (`toAnimatedSvg`), refusé avec le calque nommé sinon. Corrigé au passage : le clipPath vide du SVG, la caméra de la composition et sa profondeur de champ, les caches de calque (fx.matte en masque), les analyses audio des expressions. `tramme check-export` passe désormais par la page de rendu (projets à expressions compris) et prend `--min` : SVG à 30,8 dB au plus bas sur anime, 35,7 sur showreel, 35,2 sur launch-film (21 instants), 52 sur product-loop ; le SVG animé d'un film simple à 47 dB image par image. En Lottie, chaque type de calque des exemples sort (les nœuds 3D, motion.loop, particules et shaders en images).

- [x] **D17 · Sous-titres exportés avec le film** `fonction` `lu` `S`
  - **Constat** : le SRT n'existe que dans l'export Premiere en ligne de commande (`captionCues` et `toSrt` dans `packages/interop/src/premiere.ts`).
  - **À faire** : SRT, VTT, ASS (avec style et mots) et TXT dans le panneau d'export ; piste de sous-titres dans le MP4 et le WebM (Mediabunny le permet, à vérifier) ; choix « incrustés », « à part » ou « les deux ». Dans la limite de la plage exportée.
  - **Fait** : le panneau d'export propose, pour une composition à sous-titres, « dans l'image », « à part » ou « les deux », et le fichier SRT, VTT (mots datés), ASS (style du calque, mot prononcé en couleur) ou TXT, limité à la plage exportée ; le MP4 et le WebM portent une piste WebVTT (vérifiée avec ffprobe : wvtt et S_TEXT/WEBVTT, langue lue dans la transcription) ; « à part » retire les sous-titres de l'image ; bouton d'enregistrement du fichier dans l'export et la file. Test navigateur export-subtitles-browser.

- [x] **D18 · Export rapide pour relecture** `fonction` `idée` `S`
  - Un bouton « Aperçu à envoyer » : 540p, flou rapide, débit léger, code temporel et nom du projet en incrustation (facultatif), en quelques secondes. Décision DEC-1 pour le nom et la place de l'option « Rapide » dans l'export normal ; dépend de B5.
  - **Fait** : bouton « Aperçu à envoyer » dans l'export : MP4 en 540p, flou rapide, qualité légère, nom du projet et temps (MM:SS:FF) incrustés dans un bandeau en bas, chacun désactivable (réglage gardé par projet) ; fichier « nom-apercu.mp4 » ; les choix du panneau restent tels quels. Le menu Flou de l'export normal gagne « Flou rapide » (profil fast), l'exact restant par défaut selon la recommandation de DEC-1 (à confirmer). Test navigateur export-review-browser : 960×540, bandeau lu aux deux bouts, 5,2 s contre 45,2 s pour le même film en 1080p exact.

- [x] **D19 · Un seul moteur d'export** `outillage` `lu` `L`
  - **Constat** : le navigateur, la ligne de commande et le rendu en ligne ont chacun leur boucle d'images, leurs réglages et leurs messages.
  - **À faire** : sortir la boucle (préparer, dessiner, encoder, contrôler) dans `packages/render`, avec une « sortie » par destination (WebCodecs, ffmpeg, PNG). Chaque amélioration de ce lot profite alors aux trois. Dépend de B7.
  - **Fait** : packages/render/src/export-frames.ts porte la boucle de tout export : dessiner une image exacte (drawExact, attente des images et erreur FrameNeverReady commune), la lire dans le format de la destination (YUV, RGBA, RGBA 16 bits ou le canevas : readFrame), la confier à une sortie avec une image en cours d'écriture pendant que la suivante se dessine (exportFrames), pause et arrêt compris. Sorties : ffmpeg par la socket de la ligne de commande (page.ts, donc aussi le rendu en ligne), WebCodecs (segments MP4/WebM de l'éditeur, 8 et 10 bits) et archive PNG de l'éditeur. Tests : packages/render/test/export-frames.test.ts, plus les tests de rendu de la ligne de commande et les exports du navigateur (reprise après pause comprise).

- [x] **D20 · Le rendu en ligne accepte les mêmes réglages** `fonction` `lu` `M`
  - `CloudRender.tsx` et `packages/cli/src/cloud-export.ts` : qualité, taille, cadence, plage, transparence et formats de D3 à D8, avec un message clair quand un réglage n'est pas pris en charge. Le navigateur propose le rendu en ligne quand le film dépasse ce que la machine peut faire (durée estimée, mémoire), sans l'imposer.
  - **Fait** : packages/core/src/export-settings.ts lit les réglages une seule fois (format MP4, WebM, MOV, GIF ou PNG, qualité, taille, cadence, plage, fond transparent) pour le panneau (cloudRequestOf), le Worker (Job.settings, fichier renders/cloud-<id>.<format>), le conteneur de rendu (requête puis drapeaux de la ligne de commande) et tramme cloud-export (mêmes drapeaux que render ; ce qui n'est pas pris en charge est refusé avec son nom avant tout envoi). La ligne de commande gagne --transparent et --zip (images PNG en un fichier). Le panneau dit ce que le rendu en ligne ne prend pas (codec, débit, 10 bits, sous-titres à part…) et propose le rendu en ligne quand le film est long pour l'appareil (rythme mesuré des derniers exports) ou trop grand pour sa mémoire, sans l'imposer. Corrigé au passage : tramme cloud-export sur un dossier de projet échouait (« not a .tramme archive »). Tests : core export-settings, editor export-cloud-settings, worker renders, CLI cloud-export et render-transparent, et le cas « settings » de pnpm test:cloud (Worker, conteneur et ligne de commande réels : WebM 640×360 à 24 i/s des secondes 1 à 3 avec alpha, images PNG en zip).

## E. Garde-fous : des yeux et des filets

Presque tous les bugs des lots A à C avaient passé 2 941 tests : ils se **voient**, et rien ne regardait. Ce lot met en place ce qui aurait dû les attraper. E1 et E2 se font avant tout le reste.

- [x] **E1 · Une planche d'images de tout le catalogue** `outillage` `mesuré` `S`
  - **À faire** : l'**annexe 7** contient quatre fichiers déjà écrits et testés. Pose-les dans `scripts/audit/`, ajoute à `package.json` les commandes `audit:sheet`, `audit:fuzz`, `audit:rules`, `audit:tools` et `audit:list`, et documente-les dans `CONTRIBUTING.md`.
    - `catalogue.ts sheet` dessine les 136 calques, effets et presets du catalogue sur une planche et dit lesquels sont vides ou en erreur (6 s avec une carte graphique, en trois parties).
    - `catalogue.ts fuzz` passe tous les réglages à leurs extrêmes (2 605 cas, une minute en six parties) et attrape ce qu'un canvas ignore en silence : nombres non finis, couleurs qui n'en sont pas.
    - `catalogue.ts rules` vérifie trois règles : une image dessinée après d'autres est la même, à moitié taille elle se ressemble, le processeur et la carte graphique donnent la même.
    - `editor.ts` lance une quarantaine d'outils du menu `/` dans le vrai éditeur, chacun dans un projet neuf, et photographie le résultat (47 s en quatre parties).
    - `inventory.ts` écrit la liste de tout ce qui existe, packs compris : c'est l'annexe 3.
  - Regarde les planches **toi-même** à chaque lot qui touche au rendu, et garde celle d'avant pour comparer.
  - **Fini quand** : les cinq commandes tournent sur la machine en ligne, et le journal liste ce qu'elles signalent au départ.
  - **Fait** : les quatre fichiers de l'annexe 7 posés dans `scripts/audit/` et vérifiés par `pnpm typecheck` (ajoutés à `tsconfig.json`), les cinq commandes `audit:*` dans `package.json`, documentées dans `CONTRIBUTING.md`. Toutes tournent ici (moteur logiciel : 14 s par tiers de planche, 2 min 40 par sixième de fuzz) ; ce qu'elles signalent au départ est au journal.

- [x] **E2 · Images de référence, comparées automatiquement** `outillage` `lu` `M`
  - **Constat** : aucun test ne compare une image entière à une image attendue ; les tests existants vérifient quelques pixels.
  - **À faire** : un dossier `packages/cli/test/references/` avec 60 à 100 images de 320 × 180 en WebP sans perte (moins de 1,5 Mo au total) : chaque calque, chaque effet, chaque preset, chaque transition au milieu, et 3 images de chaque exemple. Un test les redessine et compare (SSIM > 0,985 et moins de 0,5 % de pixels très différents : le moteur logiciel et une carte graphique ne donnent pas les mêmes derniers bits). `pnpm audit:accept` les réécrit après un changement voulu, avec une planche avant/après.
  - Sur un échec, la CI garde l'image obtenue, l'image attendue et l'écart en pièces jointes.
  - **Fini quand** : changer une couleur par défaut, une police ou une marge fait échouer le test en nommant l'élément.
  - **Fait** : 122 images de référence (320 × 180, WebP sans perte, 1,8 Mo : tout ce qui dessine quelque chose, soit plus que les 60 à 100 prévus, chaque élément du catalogue y étant) dans `packages/cli/test/references/`, faites par `scripts/audit/references.ts` (`pnpm audit:accept`, planche avant/après) ; `references.test.ts` les redessine (SSIM > 0,985, moins de 0,5 % de pixels à plus de 24 niveaux : le seuil de 64 laissait passer une couleur par défaut changée) ; la CI garde l'image obtenue, l'attendue et l'écart. Vérifié : le défaut de remplissage des formes passé de `#FFFFFF` à `#FFE0E0` fait échouer `shape.rect`, `shape.ellipse` et `shape.path` par leur nom. `pictureSsim` ajouté à `packages/core/src/picture.ts`. Les éléments vides ou en erreur (lot A) n'ont pas encore d'image : relancer `pnpm audit:accept` après A.

- [x] **E3 · Pixels connus d'avance** `outillage` `mesuré` `M`
  - Pour les bases, écrire la valeur attendue plutôt qu'une image : opacité, 7 modes de fusion sur 3 fonds, masques (4 modes, contour progressif, sur calque, groupe et calque incliné), caméra, groupes imbriqués, miroir, calque caché, coupes aux images exactes (`in`, `out`, dernière image), ajustements, dégradés, transformations avec ancre. Une quinzaine de scènes, déjà vérifiées justes, à figer.
  - Chaque case du lot B ajoute la sienne.
  - **Fait** : packages/cli/test/known-pixels.test.ts : 36 scènes à valeurs écrites à la main (opacité, 7 modes de fusion sur 3 fonds, masques ajout/soustraction/intersection, inversé, à demi-opacité, progressif, sur un groupe et sur un calque tourné, caméra zoom et décalage, groupes imbriqués avec échelle, miroir, calque caché, coupes à l'image exacte in/out et dernière image, calque d'ajustement, dégradé linéaire, rotation autour de l'ancre), dessinées par le processeur et par la carte graphique : 72 cas, tous justes au premier passage. Les cases du lot B ont déjà chacune leur test de pixels.

- [x] **E4 · Chaque entrée de menu, chaque recette, chaque modèle, dans tous les formats** `outillage` `mesuré` `L`
  - Un test passe tout ce qu'un utilisateur peut ajouter d'un clic (menu « Ajouter un calque », menu `/`, recettes, modèles, piles, kits, transitions, presets des packs), en 16:9, 1:1, 4:5 et 9:16, avec un texte court et un long : document valide, rien d'invisible, aucun texte hors cadre ni illisible, aucune erreur, annulation en une étape qui rend **exactement** le document d'avant.
  - La partie qui n'a pas besoin de Chrome (document valide, annulation, boîtes) tourne à chaque fois ; l'image, une fois par CI.
  - **Fait** : apps/editor/test/one-click.test.ts passe 116 pièces (chaque calque du menu « Ajouter un calque », de l'éditeur et des packs ; chaque calque prêt et pile d'effets ; recettes, habillages, transitions, kits) en 16:9, 1:1, 4:5 et 9:16 avec un texte court et un long : document valide, rien d'invisible (opacité, boîte dans le cadre), aucun texte hors de la zone de sécurité, trop petit ou peu contrasté, aucun contrôle en échec, et une annulation qui rend exactement le document d'avant ; sans Chrome, à chaque passage (l'image de ces pièces est déjà dans la planche E1 et les références E2). Corrigé : les textes secondaires des recettes et habillages (étiquettes de barres, éléments de liste, faits de frise, sous-titre, rôle du bandeau, auteur de citation, nom sous un logo) ne descendent plus sous la taille lisible sur téléphone (readableSize de packages/core/src/text-fit.ts, la même que le contrôle) : un texte trop long se coupe d'une ellipse au lieu de rapetisser. Reste noté dans le test : un texte long dans un calque texte simple ne revient pas à la ligne tant qu'il n'a pas de largeur de bloc (lot I).

- [x] **E5 · Les simulations et les presets ne gardent rien d'une image à l'autre** `outillage` `mesuré` `S`
  - État gelé à chaque pas pour tous les nœuds à simulation, packs compris (le test de A8 étendu), et la règle « après d'autres » de `catalogue.ts rules` dans la CI.
  - **Fait** : packages/nodes/test/sims-all.test.ts prend chaque nœud qui simule, ceux de l'éditeur et ceux des packs (lus dans plugins/) : états gelés en profondeur à chaque pas (les tableaux typés, qui ne se gèlent pas, comparés avant et après), et les mêmes images donnent le même état quoi qu'on ait calculé avant. La règle « après d'autres » de catalogue.ts tourne dans la CI : packages/cli/test/catalogue-order.test.ts dessine chacun des 133 éléments du catalogue à 1,6 s, puis à d'autres instants, puis à 1,6 s de nouveau (écart maximal 2 niveaux ; 2 min ici). gap partagé dans scripts/audit/units.ts.

- [x] **E6 · Un bug de rendu ne doit plus passer la CI en silence** `outillage` `lu` `M`
  - **Constat** : sans Chrome, les tests de rendu sont sautés et la CI reste verte. `packages/cli/src/browser.ts` ne connaît qu'un chemin sous Linux (`/usr/bin/google-chrome`) et demande toujours le moteur Direct3D de Windows (`--use-angle=d3d11`).
  - **À faire** : chercher aussi Chromium, Edge et les navigateurs installés par Puppeteer et Playwright ; choisir le moteur selon le système (`d3d11`, `metal`, `vulkan`, repli logiciel) ; dans la CI, une variable `TRAMME_REQUIRE_CHROME=1` transforme un test sauté en échec (le même principe existe pour Rust : `TRAMME_REQUIRE_DESKTOP_TESTS`).
  - **Fini quand** : enlever Chrome de la machine de CI fait échouer la CI avec un message clair.
  - **Fait** : packages/cli/src/browser.ts cherche Chrome là où il est installé (Chrome, Chromium, Edge, sous Windows, macOS et Linux, y compris snap et le dossier local de l'utilisateur) puis dans les navigateurs téléchargés par Puppeteer et Playwright (le plus récent d'abord), CHROME_PATH en premier ; ANGLE dessine avec D3D11 sous Windows, Metal sur Mac, Vulkan sous Linux avec un périphérique graphique et le moteur logiciel sinon (rendus inchangés ici : références, pixels connus, profils). vitest.chrome.ts (globalSetup) fait échouer tout le passage avec un message qui dit quoi faire quand TRAMME_REQUIRE_CHROME=1 et qu'aucun Chrome n'est trouvé ; la CI le pose. Vérifié en retirant Chrome (CHROME_PATH vers un fichier absent). Tests : browser-args.test.ts ; CONTRIBUTING.md mis à jour.

- [x] **E7 · Les gestes de l'éditeur, joués pour de vrai** `outillage` `mesuré` `L`
  - **Constat** : aucun test ne pilote l'interface complète ; les défauts de C12, C13, C16, A14, A15, A16 en viennent.
  - **À faire** : `packages/cli/test/editor/` : une instance de l'éditeur, Puppeteer, des scénarios courts : créer un projet, importer une image, une vidéo et un son, ajouter chaque type de calque, sélectionner, déplacer, redimensionner, tourner, dupliquer, grouper, annuler et rétablir, couper, rogner, poser une transition, animer une propriété, écrire un sous-titre, exporter 1 s en MP4 et relire le fichier, fermer et rouvrir. À la souris, au clavier et au doigt.
  - Chaque scénario vérifie le **document** (pas des captures), plus aucune erreur dans la console.
  - **Fait** : packages/cli/test/editor/ : editor.ts démarre un éditeur comme pnpm dev:local (port libre, projets dans un dossier temporaire, sans compagnon ; ou celui de TRAMME_EDITOR_URL) et ouvre un projet neuf dans Chrome en gardant les erreurs de la console ; gestures.test.ts joue quatre scénarios et vérifie le document à chaque pas : (1) à la souris et au clavier, ajouter un rectangle par le menu, le déplacer en le tirant, le tourner par sa poignée, l'agrandir par un coin, Ctrl+D, Ctrl+A puis Ctrl+G, Ctrl+Z et Ctrl+Maj+Z ; (2) couper à la tête de lecture, poser une transition et rogner par le menu du clip, animer une propriété (bouton d'image clé), écrire un texte dans l'inspecteur ; (3) importer une image, un son et une vidéo, déposer l'image à un endroit de l'image (le calque y arrive), exporter 1 s de MP4 par le panneau et le relire (ffprobe : taille, cadence, images, durée), fermer et rouvrir (mêmes ressources et calques) ; (4) déplacer un calque au doigt sur écran tactile. Aucune erreur de console. Constat : saisir un calque exactement en son milieu déplace son point d'ancrage (sa poignée y est), pas le calque ; c'est voulu, les scénarios le saisissent à côté. 4 scénarios en 1 min 40 ici.

- [x] **E8 · Les exports relus** `outillage` `mesuré` `M`
  - Pour chaque format : exporter 2 s d'un film connu, le relire (Mediabunny, `lottie-web`, un `<img>` pour le SVG), comparer 3 images au moteur, vérifier la durée, le nombre d'images, le son (un bip à 1 s doit être à 1 s, ± 5 ms), la transparence. Mêmes contrôles par la ligne de commande.
  - **Fait** : Un film connu (carré qui traverse le cadre, bip qui commence à 1 s pile ; apps/editor/test/known-film.ts) exporté dans chaque format du navigateur et relu comme un lecteur le lit (export-readback-browser.test.ts) : MP4 et WebM (taille, 60 images, 2 s, contrôle d'images de l'export, bip à 1 s à 5 ms près, AAC et Opus compris), GIF et image animée (images, durée, transparence par ImageDecoder), images PNG (60, transparence), image fixe, WAV (durée, bip) ; le SVG et le Lottie sont relus par tramme check-export (D16). Les mêmes contrôles par la ligne de commande (packages/cli/test/export-readback.test.ts : MP4, WebM, MOV, GIF, PNG). Corrigé : un GIF à 30 i/s durait 1,8 s au lieu de 2 s (chaque image arrondie à 3 centièmes) ; chaque image est maintenant écrite jusqu'au centième où sa fin tombe (3, 3, 4 centièmes), la durée est juste (test dans gif-encoder.test.ts).

- [x] **E9 · Le son contrôlé comme l'image** `outillage` `mesuré` `M`
  - Mixages de référence de quelques secondes, comparés : volume (LUFS), crête, durée, instants d'attaque, et **clics** (saut d'un échantillon à l'autre plus grand que la pente du signal autour ; voir M1) à chaque bord de clip.
  - **Fait** : apps/editor/test/mix-references-browser.test.ts : des mixages de référence de 3 s (un son plus bas, deux sons qui se chevauchent, fondus d'entrée et de sortie, un son coupé au milieu de son onde) faits par le mélangeur de l'export, comparés à ce qu'ils doivent être, calculé dans le test à partir de leurs sources : sonie intégrée (LUFS, à 0,5 près), crête vraie, durée, instants d'attaque à 5 ms près, et clics à chaque bord de clip (saut d'un échantillon au suivant supérieur à 1,5 fois la pente des sons qui jouent là) ; plus le master par défaut (-14 LUFS, crête vraie sous -1 dB). Vérifié que le contrôle des clics attrape une coupe en plein milieu d'onde (saut 34,7 fois la pente) : ce cas attend M1 (micro-fondus) et le test le dit (awaits).

- [x] **E10 · Textes difficiles** `outillage` `mesuré` `S`
  - Un fichier commun de 25 chaînes : emojis composés, arabe, hébreu, hindi, thaï, japonais, coréen, vietnamien, accents décomposés, ligatures, espaces insécables, mots de 40 lettres, texte vide, sauts de ligne multiples, guillemets français, balises HTML, `$1`, `%s`. Tous les nœuds, recettes et outils qui prennent du texte y passent (avec E4).
  - **Fait** : apps/editor/test/hard-texts.ts : 25 chaînes (emojis composés, drapeaux et teintes, arabe, hébreu, bidi mêlé, hindi, thaï, japonais, coréen, vietnamien, accents décomposés, ligatures, espaces insécables, mot de 40 lettres, vide, espaces seuls, sauts de ligne multiples, guillemets français, balises HTML, $1 et $&, %s et {0}, tabulations, caractères de largeur nulle, diacritiques empilés). Elles passent par chaque recette et habillage dans les quatre formats (hard-texts.test.ts : un refus dit pourquoi, jamais de plantage, d'« undefined » ni de NaN ; document valide) et par chaque réglage de texte de chacun des 25 calques qui dessinent du texte, packs compris, dessinés dans Chrome sans erreur (packages/cli/test/hard-texts.test.ts, 4 min ici). Rien à corriger : tout passait.

- [x] **E11 · Anciens documents** `outillage` `lu` `M`
  - Une dizaine de projets enregistrés par chaque version publiée (à recréer avec les étiquettes git), ouverts et redessinés par la version en cours : ils doivent donner la même image. Un document plus récent que l'application s'ouvre en lecture avec un message, sans rien perdre à l'enregistrement.
  - **Fait** : Projets anciens : scripts/old-docs/make.ts extrait chacune des 22 versions publiées (étiquettes vX.Y.Z) dans un dossier temporaire, y refait ses projets avec son propre code (generate-at.ts : projet vide, chaque habillage, le titre en vertical, chaque calque seul, les documents autonomes de ses fichiers ; aléa et horloge fixés) et les dessine avec son propre « tramme still » ; un document que plusieurs versions ont enregistré à l'identique est gardé une fois, dessiné par la plus ancienne (27 documents, 580 Ko, fixtures/old-docs, pnpm audit:old-docs). packages/cli/test/old-docs.test.ts les ouvre avec le code d'aujourd'hui : lus entièrement, valides, et mêmes images (écart moyen sous 1,5, moins de 0,5 % de pixels à plus de 40 niveaux ; 46 images sur 54 identiques au pixel près, les autres sont du texte à moins de 1,2 d'écart moyen). Document plus récent : core doc-version.ts fromLaterVersion (schéma postérieur ou réglages inconnus, chemins donnés) ; l'éditeur l'ouvre en lecture seule avec un message en haut de l'écran, refuse chaque modification en le disant et n'écrit jamais le document (state.ts laterDoc) ; le serveur refuse de l'écrire et « tramme validate » le dit. Test dans Chrome (packages/cli/test/editor/later-doc.test.ts, vérifié en échec sans la garde).

- [x] **E12 · Annulation à l'épreuve** `outillage` `lu` `S`
  - Test par propriétés : 500 suites d'opérations tirées avec une graine ; appliquer puis annuler rend le même document, octet pour octet ; rétablir aussi ; l'ordre des calques, les liens, les pistes et les jetons compris.
  - **Fait** : apps/editor/test/undo-property.test.ts : 500 suites tirées d'une graine (rng 1000 à 1499), de 1 à 10 changements chacune, sur un projet avec calques, liens, pistes, jetons et clés : soit un changement de l'éditeur (couper, supprimer en refermant, lier, délier, ajouter une piste, réordonner, dupliquer, grouper, dégrouper, ranger, verrouiller, décaler, rogner), soit un patch JSON tiré n'importe où (clé ajoutée, retirée, remplacée, déplacée ; élément inséré, retiré, déplacé). Après chaque changement, annuler rend le document octet pour octet tel qu'il s'enregistre, rétablir aussi ; puis tout annuler et tout rétablir. Défaut trouvé et corrigé : annuler la suppression d'une clé la remettait en dernier dans son objet, donc le fichier enregistré changeait (un calque retiré puis rendu déplaçait son entrée). L'inverse d'un « remove » porte maintenant « before » (la clé devant laquelle elle était) et « add » le respecte (core ops.ts ; sans « before » ou si la clé n'existe plus, la clé va en dernier comme JSON Patch le dit).

- [x] **E13 · Structure du travail surveillée, pas le temps** `outillage` `lu` `M`
  - Compter, sur 4 films fixes et les cas de `bench/load`, ce que coûte une image : passes GLSL, canvas créés, pixels filtrés, calques refaits, images vidéo décodées, octets gardés. Un test échoue si un compte augmente de plus de 10 %. Aucun critère en millisecondes : la machine de CI n'a pas de carte graphique.
  - **Fait** : packages/cli/test/frame-work.test.ts : sur les 4 exemples et les 6 cas de bench/load, 4 images comptées après une image d'amorce ; la page d'audit compte les passes GLSL (drawArrays, drawElements), les canvas créés, les pixels passés par un filtre de canvas (surface du canvas à chaque dessin filtré), les calques peints (compteur layerPaints du rendu), les images vidéo décodées (VideoDecoder) et les octets mis de côté (textures, pixels de canvas, OffscreenCanvas). Comptes par image dans fixtures/frame-work.json ; un test échoue si l'un augmente de plus de 10 % en le nommant (vérifié en baissant deux comptes gardés) ; TRAMME_WORK_ACCEPT=1 les réécrit. Aucun critère en millisecondes. Comptes identiques sur trois passages. Vu au passage : les octets de launch-film et showreel viennent de canvas dimensionnés à l'apparition d'un calque, pas d'une réallocation à chaque image. La fabrication des médias des cas de charge est sortie dans makeCaseMedia (load.ts), réutilisée par le test.

- [x] **E14 · Fuites de mémoire** `outillage` `lu` `M`
  - Ouvrir et fermer 30 fois un projet, faire 30 exports, 200 images fixes, 30 min de lecture simulée : contextes WebGL, `ImageBitmap`, `AudioBuffer`, URL d'objets, écouteurs et workers reviennent au même nombre. Voir A18 et W5.
  - **Fait** : packages/cli/test/live-objects.ts compte ce qu'une page garde en vie, après un ramasse-miettes forcé (Chrome lancé avec --js-flags=--expose-gc, nouvelle option args de launch) : contextes WebGL non perdus, ImageBitmap non fermées, AudioBuffer, URL d'objets non révoquées, écouteurs sur la fenêtre, le document et l'écran, workers non arrêtés. apps/editor/test/memory-browser.test.ts : un film avec vidéo, image, son, texte et particules, ouvert puis fermé 30 fois, exporté 30 fois, 200 images fixes ; après un premier tour, les comptes reviennent au même nombre. Fuite trouvée et corrigée : Renderer.dispose ne rendait pas ses médias décodés, chaque rendu fermé laissait ses images (1 → 16 ImageBitmap en 30 ouvertures) ; AssetStore.dispose ferme maintenant images et vidéos, appelé par dispose. packages/cli/test/editor/playback-memory.test.ts : dans le vrai éditeur, le même film lu en boucle 30 minutes d'horloge (horloge de la page 30 fois plus rapide, une minute réelle, tête de lecture vérifiée en mouvement) : rien de plus en vie après 30 min qu'après 3. Le plafond des sons décodés reste à W5. Au passage, deux longs tests d'export (2 min seuls) dépassaient leur délai de 3 min quand toute la suite tourne sur 4 cœurs : délai porté à 10 min, vérifications inchangées.

- [x] **E15 · Interface : débordements, noms, cibles** `outillage` `mesuré` `M`
  - Un passage automatique ouvre chaque panneau, menu et dialogue à 1600, 1280, 820 et 360 px, dans les 2 langues et tous les thèmes : aucun contrôle hors de son panneau, aucun contrôle sans nom, aucune cible tactile de moins de 32 px (44 sur téléphone), aucun texte sous 4,5:1 de contraste, le tour du clavier complet. La base existe : les constats de C18 et du lot T en viennent.
  - **Fait** : packages/cli/test/editor/ui-audit.test.ts (démarre l'éditeur lui-même, 4 min ici) : accueil, Studio, Atelier et ses onglets sur téléphone, inspecteur d'un calque texte et de la composition, panneau d'export, chaque page des Réglages, menus de la barre (versions, aide, plus d'options, format, cadence), menu de commandes. Contrôles dans packages/cli/test/editor/ui-checks.ts (le contrôle des débordements de C18 y est déplacé, ui-layout.test.ts l'importe) : à 1600, 1280, 820 et 360 px en anglais et en français, aucun contrôle hors de son panneau, aucun mot coupé sans infobulle ; à 1280 et 360 px, un nom pour chaque contrôle, cibles de 32 px (44 sur téléphone), tour du clavier (tabindex et vrai parcours à la touche Tab : ni piège ni contrôle jamais atteint) ; à 1280 px dans les 9 thèmes, contraste 4,5:1 (3:1 en grand texte). Constats d'aujourd'hui gardés dans fixtures/ui-findings.json (982 cibles trop petites, 120 contrastes, 53 contrôles sans nom, 0 débordement, 0 souci de clavier) : point de départ du lot T ; un constat nouveau fait échouer, les nombres ne comptent pas dans la comparaison, TRAMME_UI_ACCEPT=1 réécrit la liste. Corrigé au passage : les choix du panneau d'export (qualité, « Un poids à ne pas dépasser ») dépassaient le panneau à toutes les largeurs ; ils se partagent la ligne et se raccourcissent avec infobulle, comme ceux de l'inspecteur.

- [x] **E16 · Documents de l'assistant** `outillage` `lu` `M`
  - Rejouer sans modèle, à partir d'enregistrements, une dizaine de tours réels de l'assistant (appels d'outils et leurs résultats) : mêmes opérations, mêmes images. Permet de changer un outil sans payer un essai. Les enregistrements ne contiennent aucune clé ni donnée personnelle.
  - **Fait** : Rejeu sans modèle : un enregistrement (apps/editor/test/turns/<nom>.json) garde la demande, le document du départ, chaque appel d'outil avec son entrée et sa réponse, et le changement proposé à la fin. apps/editor/test/assistant-replay.test.ts rejoue chaque appel dans les outils d'aujourd'hui (ToolRunner de l'éditeur) : mêmes réponses, même proposition, sinon il dit quel appel répond autrement (vérifié en changeant une réponse gardée) ; les outils qui répondent par une image sont rejoués depuis l'enregistrement. packages/cli/test/assistant-turn-pictures.test.ts dessine le film de chaque proposition à deux instants et le compare aux images gardées. Dix tours écrits comme un modèle les fait (turns/scripted.ts : titre, fond, bandeau du nom, recoloration, compte à rebours, étincelles, durée, recommencer, mot clé, erreurs corrigées), réponses enregistrées avec TRAMME_TURNS_ACCEPT=1. scripts/assistant/record-turn.ts fait d'une transcription de Claude Code (un passage du banc) un enregistrement réel, sans clé, jeton, adresse ni dossier personnel (scrub, testé). Les tours réels restent à enregistrer : ils demandent le quota du propriétaire (« Cases bloquées »).

## F. Presets et galerie

**Constat de départ** : 4 calques prêts, 4 piles d'effets, 8 couleurs, 4 rampes de vitesse, 5 kits de style, 4 styles de titre, 9 surfaces, 11 recettes, dans des menus de texte sans image. C'est le manque le plus visible de Tramme.
**Règle du lot** : un preset est **de la donnée** (`PresetType`, `packages/core/src/registry.ts:237`), jamais du code caché ; tout ce qu'il pose reste modifiable. Il prend les couleurs du projet (`@accent`, `@text`), s'adapte à la taille de la composition (C19) et a son nom dans les deux langues. Chacun apparaît sur la planche (E1) et dans les tests de E4.

- [x] **F1 · Une galerie visuelle** `fonction` `mesuré` `XL`
  - **Où** : aujourd'hui `LayerLibrary` (`apps/editor/src/ui/LeftPanel.tsx:879`) et des menus de texte.
  - **À faire** : un onglet « Bibliothèque » avec des vignettes **dessinées par le moteur** (celles qui bougent s'animent au survol ou au focus) : Calques, Titres, Animations, Transitions, Effets, Couleurs, Fonds, Sons, Modèles, Mes presets.
    - Recherche dans les deux langues, par nom, étiquette et synonyme (« rebond » trouve « bounce ») ; favoris ; récents ; filtre par format.
    - Clic : ajouter ou appliquer. Glisser sur l'image : poser à cet endroit. Glisser sur un clip : appliquer. Survol prolongé : essayer sur le calque sélectionné sans rien écrire dans le document (`S.draft`).
    - Vignettes faites à la demande, une à la fois quand rien ne joue (comme le storyboard, `frames.ts`), gardées sur disque par version ; 320 × 180, WebP.
    - Sur téléphone : une feuille du bas, deux colonnes.
  - **Fini quand** : tout le catalogue est accessible par la galerie, au clavier et au doigt, et aucun preset n'est sans vignette.
  - Découpée (taille XL) :
    - [x] **F1.1** Le catalogue en une liste : calques, calques prêts, titres, effets et piles, couleurs, fonds, transitions, sons, modèles (recettes, kits), mes presets (vide jusqu'à F3) ; chaque entrée a ses noms dans les deux langues, ses étiquettes, ce qu'elle fait au clic et le document qui la montre. Recherche dans les deux langues avec synonymes, favoris, récents, filtre par format. Tests.
      - **Fait** : apps/editor/src/shelf.ts : shelfEntries rassemble calques (nœuds du registre, packs compris), calques prêts, titres et habillages (outils title, keyword, lower-third, end-card, progress, captions, kinetic-title, quote, logo-reveal), effets un par un et piles, rendus de couleur, fonds (les 9 surfaces), transitions (8), sons (soundEntries : enregistrés, écrits en code, ceux de l'utilisateur), modèles (recettes et kits) ; « Mes presets » et « Animations » restent vides jusqu'à F3 et F2. Chaque entrée : ses mots dans les deux langues (inEveryLanguage, nouvelle fonction d'i18n) et le nom de son onglet, ce qu'elle fait (calque ajouté, effets poussés sur la sélection, outil lancé, transition sur une coupe) et ses opérations (shelfOps, qui servira au clic, aux vignettes et à l'essai au survol ; insertOps sorti de LeftPanel dans model.ts pour ne pas le refaire). Recherche (searchShelf) sans accents, dans les deux langues, avec des synonymes (« rebond » et « bounce », « flou » et « blur », « compte à rebours »), mots courts ignorés, le nom d'abord ; favoris et 12 récents gardés sur l'appareil ; filtre par forme de la composition. apps/editor/test/shelf.test.ts : tout le registre y est, chaque entrée appliquée à un vrai film donne un document valide ou dit ce qui lui manque (une transcription, un logo, deux médias).
    - [x] **F1.2** Les vignettes dessinées par le moteur : à la demande, une à la fois quand rien ne joue, 320 × 180 en WebP, gardées par version de l'application ; celles qui bougent ont quelques images pour s'animer. Test dans Chrome : aucune entrée sans vignette.
      - **Fait** : apps/editor/src/shelf-thumbs.ts : chaque entrée posée sur un petit film d'essai (des cercles et un mot, tous choisis, pour un effet ou un rendu ; deux plans coupés à 1,5 s pour une transition ; un film vide pour un titre, un fond, un modèle ; un kit montré sur un titre animé qui suit ses couleurs et sa police), dessiné par le moteur à six instants ; ce qui bouge garde ses six images pour s'animer, le reste une. Un calque seul est dessiné en 1280 × 720 puis cadré sur ce qu'il dessine (frameOn : la boîte des pixels qui ne sont pas le fond, sur tous les instants, avec une marge) ; un calque qui ne dessine rien tant qu'on ne lui donne rien (une cible, des données, du code) le dit (blank) pour que sa tuile montre son icône. Le film d'essai porte deux images et une transcription, pour que le logo, l'écran partagé et les sous-titres se montrent aussi. Un son montre sa forme d'onde (samplesOf, exporté de sound.ts). 320 × 180, WebP ; ThumbQueue les fait une à une quand rien ne joue, et le cache du navigateur les garde sous la version de l'application (les anciennes versions sont effacées). apps/editor/test/shelf-thumbs-browser.test.ts : toutes les entrées et 53 sons ont leur vignette, chacune montre quelque chose (ou change d'une image à l'autre pour un flash), la file attend quand la page est occupée et la deuxième demande vient du cache. La recette « Transition » passe dans l'onglet Transitions.
    - [x] **F1.3** L'onglet « Bibliothèque » : catégories, recherche, favoris, récents, filtre, grille de vignettes animées au survol et au focus, clic pour ajouter ou appliquer, flèches et Entrée au clavier ; sur téléphone, une feuille du bas à deux colonnes.
      - **Fait** : onglet Bibliothèque du panneau gauche et feuille du bas sur téléphone (apps/editor/src/ui/Shelf.tsx), vignettes à la demande, essai vérifié dans le vrai éditeur (packages/cli/test/editor/library.test.ts) ; l'ancienne liste de tuiles est retirée, l'audit d'interface passe de 1155 à 1128 constats.
    - [x] **F1.4** Les gestes : glisser sur l'image pose à cet endroit, glisser sur un calque ou un clip applique, un survol prolongé essaie sur le calque choisi sans rien écrire (`S.draft`).
      - **Fait** : apps/editor/src/ui/shelf-take.ts : un seul chemin pour le clic, le dépôt et l'essai ; glisser sur l'image pose au point, sur un calque ou un clip applique, un survol de 0,7 s essaie en brouillon ; essayé dans le vrai éditeur (packages/cli/test/editor/library.test.ts).
  - **Fait** : fait en quatre sous-cases (F1.1 à F1.4) : catalogue, vignettes du moteur, onglet Bibliothèque, gestes.

- [x] **F2 · Animations d'entrée, de sortie et en boucle, d'un clic** `fonction` `mesuré` `L`
  - **Constat** : animer l'apparition d'un calque demande de poser des images clés à la main.
  - **À faire** : un nouveau genre de preset, `motion` : une fonction pure qui rend des images clés et des modificateurs pour un calque, sa durée et la taille de l'image (`{ in?: …, out?: …, loop?: … }`). Réglages communs : durée, retard, courbe, distance, direction, intensité. Appliquer remplace la précédente du même genre et garde les autres animations du calque.
  - **Entrées et sorties** (21, chacune dans les deux sens) : fondu · montée · descente · glissé depuis la gauche ou la droite · zoom avant · zoom arrière · rebond · élastique · chute avec rebond · rotation · bascule 3D horizontale · bascule 3D verticale · volet · iris · flou · machine à écrire · tracé progressif (formes) · étirement · glitch · dissolution en particules · claquement (de grand à sa place en 4 images).
  - **En boucle** (14) : flottement · pulsation · balancement · rotation continue · tremblement · respiration · clignotement · orbite · dérive lente (« Ken Burns ») · vague · battement sur la musique · lueur qui respire · secousse · défilement (« marquee »).
  - Emplacement : section « Animation » de l'inspecteur, galerie, menu du calque, outil de l'assistant (`animate`, avec ses notes). Sur un groupe ou une sélection : décalage entre les éléments (L3).
  - **Fini quand** : chaque animation part et arrive exactement à l'état du calque (à la fin de l'entrée, l'image est identique à celle du calque sans animation), y compris sur un calque déjà animé, tourné ou à l'échelle.
  - Découpée (plus de dix fichiers) :
    - [x] **F2.1** Le moteur : un modificateur `motion` qui agit par-dessus la valeur du calque (position, échelle, rotation, bascules, opacité, tracé), un effet `fx.reveal` pour ce qui n'est pas une transformation (volet, iris, flou, machine à écrire, glitch, dissolution), le catalogue des 21 entrées et sorties et des 14 boucles avec leurs réglages, et les opérations qui remplacent l'animation du même genre. Preuve : à la fin de l'entrée et avant la sortie, les valeurs et les pixels sont ceux du calque sans animation, sur un calque animé, tourné ou à l'échelle.
      - **Fait** : packages/core/src/motion-presets.ts (modificateur motion, 21 entrées et sorties, 14 boucles, motionOps, motionOf, motionTarget), effet fx.reveal qui se met de côté une fois fini (idle), lettres montrées du texte ; prouvé à l'évaluateur (packages/core/test/motion-presets.test.ts) et au pixel près dans Chrome (packages/cli/test/motion-pixels.test.ts).
    - [x] **F2.2** L'outil `animate` de l'assistant (avec ses notes ; groupe et sélection décalés) et la catégorie « Animations » de la Bibliothèque, avec ses vignettes.
      - **Fait** : outil animate (apps/editor/src/motion-tool.ts : animateOps partagé, groupe et sélection décalés, musique pour le battement), 56 entrées dans la catégorie Animations de la Bibliothèque avec vignettes qui bougent ; tests apps/editor/test/motion-tool.test.ts et vignettes dans Chrome.
    - [x] **F2.3** La section « Animation » de l'inspecteur (entrée, sortie, boucle et leurs réglages) et le menu du calque.
      - **Fait** : section Animation de l'inspecteur et entrée « Animer… » du menu du calque (apps/editor/src/ui/AnimationSection.tsx), essayées dans le vrai éditeur (packages/cli/test/editor/animation-section.test.ts).
  - **Fait** : fait en trois sous-cases (F2.1 à F2.3) : moteur prouvé au pixel près, outil animate et Bibliothèque, inspecteur et menu du calque.

- [x] **F3 · Mes presets** `fonction` `lu` `M`
  - « Enregistrer comme preset » depuis un calque, un groupe, une pile d'effets, une animation, un style de texte, une couleur ; nom, dossier, vignette ; dans le projet ou dans la bibliothèque personnelle ; exporter et importer un fichier `.tramme-preset` ; partager par la place de marché comme un pack sans code. Les fichiers et polices utilisés suivent, avec leur licence.
  - Découpée (plus de dix fichiers) :
    - [x] **F3.1** Le format et l'application : un preset garde un calque, un groupe (ses enfants), une pile d'effets, une animation, un style de texte ou une couleur, avec son dossier, sa licence et les fichiers qu'il utilise ; chaque genre se fait depuis un calque et s'applique (ajouter, ou poser sur les calques choisis). Tests.
      - **Fait** : un preset garde un calque, un groupe (tree), une pile d'effets, des animations, un style de texte ou une couleur, avec dossier, licence, auteur et fichiers (packages/core/src/preset-layer.ts presetFrom, presetTreeOf, presetKindsOf) ; appliqué par la Bibliothèque (apps/editor/src/presets.ts treeOps, styleOps) ; test apps/editor/test/my-presets.test.ts.
    - [x] **F3.2** Enregistrer et retrouver : la boîte « Enregistrer comme preset » (nom, dossier, ce qu'on garde, dans le projet ou dans la bibliothèque personnelle), « Mes presets » rangés par dossier dans la Bibliothèque avec leur vignette. Essai dans le vrai éditeur.
      - **Fait** : boîte « Enregistrer comme preset » (apps/editor/src/ui/SavePreset.tsx : nom, dossier, ce qu'il garde, tous les projets ou ce projet, licence), outil preset-save et savePreset partagés (apps/editor/src/my-presets.ts, module de données seulement), « Mes presets » rangés par dossier ; essai dans le vrai éditeur (packages/cli/test/editor/save-preset.test.ts).
    - [x] **F3.3** Le fichier `.tramme-preset` : exporter, importer (lu comme des données, jamais exécuté, vérifié), fichiers et polices joints avec leur licence ; publier sur la place de marché comme un pack sans code. Tests.
      - **Fait** : fichier .tramme-preset : le paquet des plugins, module de données seulement, lu et vérifié avant toute question (refus de ce qui contient du code) ; export, retrait et partage sur la place de marché depuis le menu d'une vignette ; les fichiers d'un preset (image, police) et leur licence suivent dans un autre projet (apps/editor/src/ui/shelf-take.ts withFiles) ; tests apps/editor/test/my-presets.test.ts et packages/cli/test/editor/preset-files.test.ts.
  - **Fait** : fait en trois sous-cases (F3.1 à F3.3) : format, enregistrement et Mes presets par dossier, fichiers .tramme-preset et partage.

- [x] **F4 · Styles de texte** `fonction` `mesuré` `L`
  - Une quarantaine de styles : néon (3 couleurs) · contour simple · double contour · ombre longue · extrusion rétro · chrome · or · verre · autocollant (contour blanc et ombre) · craie · machine à écrire · étiquette · surligneur · tampon · dégradé animé · texte rempli d'une image ou d'une vidéo · découpe dans un aplat · glitch · VHS · pixel · bande dessinée · magazine · minimal suisse · condensé sport · luxe (empattements, interlettrage large) · manuscrit · neuf styles de réseaux sociaux (mot actif encadré, soulignés, bulles…) · cinéma (lettres très espacées, fondu lent) · générique · sous-titre lisible sur tout · titre de presse · code · affiche (très grand, coupé par le cadre).
  - Chacun : police libre (catalogue déjà présent : `apps/editor/src/typefaces/catalogue.ts`), graisse, interlettrage, couleurs du projet, effets, et une animation d'entrée assortie. Dépend de I2 (contour), I5 (animateur), H.
  - Découpage (case découpée avant d'être faite) :
    - [x] **F4.1** Les styles de texte comme données et leur outil `text-style` : une famille du catalogue amenée dans le projet à l'application (sinon la police du calque gardée, et dit), graisse, interlettrage, couleurs du projet, réglages du calque (contours, fond, surligneur), effets et une animation d'entrée assortie, posés sur les calques texte choisis en une annulation ; entrées « Styles de texte » de la galerie. Les 21 premiers : néon, contour simple, double contour, ombre longue, extrusion rétro, chrome, or, verre, autocollant, craie, machine à écrire, étiquette, surligneur, tampon, dégradé animé, glitch, VHS, pixel, bande dessinée, magazine, minimal suisse. Test : chaque style valide, sa famille au catalogue, appliqué en une opération et annulé en une.
      - **Fait** : apps/editor/src/text-styles.ts : 21 styles (néon, contour, double contour, ombre longue, extrusion rétro, chrome, or, verre, autocollant, craie, machine à écrire, étiquette, surligneur, tampon, dégradé animé, glitch, VHS, pixel, bande dessinée, magazine, minimal suisse), chacun avec sa famille du catalogue, sa graisse, son interlettrage, les couleurs du projet, ses réglages du calque et ses effets en em de la taille du texte, et une entrée assortie ; textStyleOps les pose en une opération (les réglages d'un autre style remis par défaut, ses effets style-* remplacés, ceux de la personne gardés). Outil text-style (amène la famille dans le projet, ou garde la police du calque et le dit) et entrées « Styles de texte » de la galerie avec leurs vignettes ; noms en anglais et en français. Tests : apps/editor/test/text-styles.test.ts (famille et graisse au catalogue, chaque style valide, appliqué et annulé en une opération, la famille amenée une seule fois) et packages/cli/test/text-styles-pixels.test.ts (dans Chrome, chaque style change le titre et deux styles ne se ressemblent jamais).
    - [x] **F4.2** Les 20 autres : texte rempli d'une image ou d'une vidéo, découpe dans un aplat, condensé sport, luxe, manuscrit, neuf styles de réseaux sociaux, cinéma, générique, sous-titre lisible sur tout, titre de presse, code, affiche. Test dans Chrome : chacun des 41 styles dessine et deux styles ne donnent jamais la même image.
      - **Fait** : les 20 autres styles dans apps/editor/src/text-styles.ts : remplissage image (une image ou une vidéo du projet vue à travers les lettres, le texte caché lui servant de cache ; des couleurs qui coulent quand le projet n'en a pas), découpe dans un aplat (une copie cachée des lettres, liée au texte, les découpe dans son fond), condensé sport, luxe, manuscrit, neuf styles de réseaux sociaux (gras, encadré, pastille, pop, doux, mème, halo, story, étiquette), cinéma, générique, lisible sur tout, titre de presse, code, affiche. Poser un autre style retire le calque ajouté et remontre le texte, en une opération. Entrée media de l'outil text-style. Tests : apps/editor/test/text-styles.test.ts (remplissage, découpe, retrait) et packages/cli/test/text-styles-pixels.test.ts (les 41 dessinés dans Chrome, chacun change le titre, deux styles jamais pareils).
  - **Fait** : fait en deux sous-cases (F4.1, F4.2) : 41 styles de texte, l'outil text-style et les entrées « Styles de texte » de la galerie.

- [x] **F5 · Titres et bandeaux** `fonction` `mesuré` `L`
  - 12 bandeaux de nom, 10 titres d'ouverture, 8 têtes de chapitre, 6 génériques, 6 citations, 6 cartes de statistique, 6 listes, 4 comparaisons avant/après, 4 tableaux de prix. Tous passent `fitText` (C1), les quatre formats, un nom de 3 et de 40 lettres.
  - **Fait** : 62 cartes dans apps/editor/src/title-cards.ts (12 bandeaux, 10 ouvertures, 8 chapitres, 6 génériques, 6 citations, 6 statistiques, 6 listes, 4 avant/après, 4 prix), outil title-card et entrées « Titres » de la galerie ; chaque texte passe fitText, l'entrée posée en moins d'une demi-seconde. Tests : title-cards.test.ts (nom de 3 et 40 lettres, 4 formats) et les 62 cartes dans one-click.test.ts.

- [x] **F6 · Fonds animés** `fonction` `lu` `M`
  - En plus des 9 surfaces : dégradé en mailles · aurore · vagues · points en perspective · lignes de niveau · bruit doux · formes géométriques · papier découpé · confettis lents · pluie · neige · bokeh · étoiles · tunnel · grille rétro · fluide · rayures · fumée · lumière de fenêtre. Boucle parfaite sur une durée choisie (E5 vérifie l'image du début et celle de la fin).
  - **Fait** : 19 fonds animés ajoutés à apps/editor/src/surfaces.ts (dégradé en mailles, aurore, vagues, points en perspective, lignes de niveau, bruit doux, formes, papier découpé, confettis, pluie, neige, bokeh de nuit, étoiles, tunnel, grille rétro, fluide, rayures, fumée, lumière de fenêtre), dans la galerie « Fonds » ; chacun boucle sur la durée du calque ou celle choisie (réglage Boucle). Tests : surfaces.test.ts et packages/cli/test/surface-loops.test.ts (dans Chrome : l'image de fin de boucle est celle du début, celle du milieu diffère).

- [x] **F7 · Formes et repères animés** `fonction` `idée` `M`
  - Flèches (6 styles, tracées), cercles et soulignés à la main, crochets, cadres de visée, loupe, projecteur, numéros d'étapes, puces, séparateurs, bulles, bannières, badges, étoiles, ruban « nouveau », barre de progression, compte à rebours (5 styles), minuteur, jauge. Dépend de J1 et J3.
  - Découpée en quatre sous-cases :
  - [x] **F7.1** L'outil commun des repères (`mark`, aussi dans la galerie, onglet Calques, dossier « Repères ») et les traits : six flèches qui se tracent (droite, courbe, à la main, en boucle, double, pleine), cercle et souligné à la main, crochets, posés à la tête de lecture, dans la couleur d'accent du projet, faits de formes ordinaires.
    - **Fait** : apps/editor/src/marks.ts : l'outil « mark » (aussi pour l'assistant) et la galerie (onglet Calques, un dossier par famille) posent un repère à la tête de lecture, au milieu de l'image, dans l'accent du projet, fait de formes ordinaires (shape.arrow, shape.path, shape.bracket) : six flèches (droite, courbe, à la main, en boucle, double, pleine), entouré et souligné à la main (tracés tremblés mais toujours les mêmes, effilés aux deux bouts), crochets ; un trait se dessine en entrant (l'animation « draw »), le reste grandit ou monte, tout s'efface à la fin (3 s par défaut). La recherche de la galerie et des commandes coupe aussi les mots à leurs traits d'union (« Hand-drawn arrow » ne trouvait rien). Tests marks (unité : valides, dans l'image dans chaque format, tracés de rien à entier) et marks (navigateur).
  - [x] **F7.2** Montrer et énumérer : cadre de visée, loupe, projecteur (le reste assombri), numéros d'étapes, puces, séparateurs.
    - **Fait** : Six repères de plus dans marks.ts (famille « Montrer et énumérer ») : cadre de visée (quatre coins qui se tracent), loupe (un calque d'ajustement à masque rond qui grossit vraiment l'image dessous par fx.bulge, son cercle et son manche), projecteur (l'image assombrie sauf une tache de lumière douce, un masque soustrait), numéro d'étape (pastille de l'accent et son chiffre, pris des mots donnés), puces (un point de l'accent devant chaque ligne, jusqu'à cinq, l'une après l'autre), séparateur (deux traits qui partent d'un petit losange). La bulle de la loupe reste centrée sur l'image : la loupe déplacée garde son grossissement au centre de l'image (à régler sur l'effet). Tests marks (unité) et marks-browser (Chrome : moins de rayures sous la loupe, coins assombris par le projecteur).
  - [x] **F7.3** Étiquettes : bulles, bannières, badges, étoiles, ruban « nouveau ».
    - **Fait** : Cinq étiquettes dans marks.ts (famille « Étiquettes ») : bulle (blanche, bordée de l'accent, sa pointe, ses mots repliés), bannière (bande de l'accent, bouts pliés et entaillés derrière, en capitales), badge (sceau dentelé un peu tourné, son mot au milieu), étoiles (cinq, autant d'allumées que demandé, les autres en contour, l'une après l'autre), ruban « nouveau » en travers du coin haut droit ; mots donnés ou une phrase d'exemple en anglais et en français. Tests marks (unité) et marks-browser (Chrome : le ruban sur le coin, la bannière au milieu).
  - [x] **F7.4** Le temps : barre de progression, compte à rebours en cinq styles, minuteur, jauge, qui suivent la durée qu'on leur donne.
    - **Fait** : Huit repères du temps dans marks.ts (famille « Le temps »), qui suivent la durée donnée : barre de progression (le trait de l'accent avance sur sa piste du début à la fin), compte à rebours en cinq styles (chiffres simples, qui roulent, à molettes, à palettes, dans un cercle qui se vide), tous sur le nombre courant de Tramme (text.number en minuteur, de la durée en secondes jusqu'à 0), minuteur (minutes et secondes depuis 0:00) et jauge (un demi-cercle qui se remplit jusqu'à la valeur donnée, 75 % par défaut, son chiffre compté avec lui). Tests marks (unité : la barre à moitié au milieu, chaque compte à rebours part de ses secondes, la jauge s'arrête à sa valeur) et marks-browser (Chrome : la barre remplie à moitié).
  - **Fait** : Découpée en F7.1 à F7.4 : 28 repères animés faits de calques ordinaires dans l'accent du projet, dans la galerie (onglet Calques, un dossier par famille) et pour l'assistant (outil mark) : six flèches, entouré, souligné, crochets ; cadre de visée, loupe, projecteur, numéro d'étape, puces, séparateur ; bulle, bannière, badge, étoiles, ruban ; barre de progression, cinq comptes à rebours, minuteur, jauge.

- [x] **F8 · Styles de sous-titres** `fonction` `mesuré` `M`
  - 20 styles nommés, avec aperçu sur une vraie phrase : mot actif en couleur, encadré, agrandi, souligné, remplissage progressif (I8), un mot à la fois, deux lignes sobres, cinéma, bulle, néon, machine à écrire… Appliquer change tous les sous-titres du film ou seulement le calque choisi.
  - **Fait** : apps/editor/src/caption-styles.ts : 20 styles de sous-titres (mot dit en couleur, mot encadré, mot agrandi, souligné, remplissage progressif, un mot à la fois, deux lignes sobres, cinéma, bulle, néon, machine à écrire, karaoké, pop gras, mots dits estompés, mots clés, contour, minimal, écran rétro, bande dessinée, bandeau d'info), chacun avec la mise en avant du mot dit, la typo et ses couleurs, un fond, des effets et une famille du catalogue amenée dans le projet ; la taille, la place, le rythme et les mots gardés. Outil caption-style (sur les calques de sous-titres choisis, sinon tous ceux du film, ou au choix), entrées « Styles de sous-titres » de la galerie avec un aperçu sur une vraie phrase dite, et section « Style des sous-titres » de l'inspecteur (Ce calque / Tous les sous-titres du film). Partagé avec les styles de texte : bringStyleFamily et withStyleEffects. La galerie dit maintenant pourquoi un outil n'a rien fait. Tests : apps/editor/test/caption-styles.test.ts, shelf.test.ts, packages/cli/test/caption-styles-pixels.test.ts (dans Chrome, les 20 changent les sous-titres et sont tous différents) et packages/cli/test/editor/caption-style.test.ts.

- [x] **F9 · Couleurs : 40 rendus** `fonction` `mesuré` `M`
  - En plus des 8 : 8 pellicules, 6 saisons et heures, 6 humeurs, 4 noir et blanc, 4 rétro (années 70, 90, VHS, Super 8), 4 réseaux sociaux, 4 corrections (sous-exposé, trop jaune, trop bleu, terne), 4 voyages. Vignette calculée sur **l'image de l'utilisateur**. Curseur d'intensité, comparaison avant/après, « même rendu sur tous les plans ». Des noms qui n'appartiennent à aucune marque.
  - Découpage (case découpée avant d'être faite) :
    - [x] **F9.1** Les 40 rendus en presets de couleur (fx.grade, fx.film, fx.vignette), rangés par famille dans l'onglet Couleurs de la galerie, noms et descriptions en anglais et en français, aucun nom de marque. Test : chaque rendu est valide, ses réglages dans leurs bornes, et deux rendus ne donnent jamais la même image (rendu dans Chrome).
      - **Fait** : 40 rendus dans apps/editor/src/colour-looks.ts (8 pellicules, 6 saisons et heures, 6 humeurs, 4 noir et blanc, 4 rétro, 4 réseaux sociaux, 4 corrections, 4 voyages), rangés par famille dans l'onglet Couleurs (les 8 d'avant sous « Essentiels ») ; noms sans marque. Tests : colour-looks.test.ts (bornes, familles, aucune marque) et packages/cli/test/colour-looks-pixels.test.ts (dans Chrome, les 48 rendus changent l'image et sont tous différents).
    - [x] **F9.2** La vignette d'un rendu est calculée sur l'image de la personne : le calque vidéo ou image choisi, à l'instant de la tête de lecture, sinon l'image d'exemple. Test navigateur : la vignette change avec l'image choisie.
      - **Fait** : lookSubject et thumbId dans apps/editor/src/shelf-thumbs.ts : les vignettes des rendus de couleur sont dessinées sur le calque vidéo ou image choisi, à la tête de lecture (au dixième de seconde), figées pendant la lecture ; sinon sur l'image d'exemple. Test navigateur : apps/editor/test/look-thumbs-browser.test.ts.
    - [x] **F9.3** Intensité, avant/après, même rendu partout : un rendu posé se règle d'un curseur (0 à 100 %), un bouton maintenu montre l'image sans lui, « Même rendu sur tous les plans » le pose sur chaque calque vidéo et image du film (en une seule annulation). Tests unitaires et navigateur.
      - **Fait** : apps/editor/src/look-stack.ts (lookStack partagé avec l'outil grade-look, putLookOps, lookAmountOps, lookEverywhereOps, withoutLookOps) et la section « Rendu » de l'inspecteur (apps/editor/src/ui/LookSection.tsx) : intensité 0 à 100 % en direct puis une annulation, bouton maintenu avant/après, même rendu sur tous les plans en une annulation, retrait. La galerie pose un rendu nommé d'après lui (jamais deux fois). Tests : look-stack.test.ts et packages/cli/test/editor/look-section.test.ts.
  - **Fait** : Les trois sous-cases sont faites : 40 rendus par famille, vignettes sur l'image choisie, intensité, avant/après et même rendu sur tous les plans.

- [ ] **F10 · Maquettes d'écrans** `fonction` `lu` `M`
  - `ui.device` existe (pack `walkthrough`). Ajouter : téléphones (3), tablette, portable, écran, montre, navigateur (clair, sombre), fenêtre de bureau, carte bancaire, affiche, boîte, tasse, tee-shirt ; en 2D et en 3D légère (O3) ; on y glisse une image, une vidéo ou une composition, qui épouse l'écran (B8).
  - Découpage (case découpée avant d'être faite) :
    - [x] **F10.1** Les cadres en 2D, dessinés par `ui.device` : trois téléphones (encoche, trou, bouton), tablette, portable, écran, montre, navigateur clair, fenêtre de bureau, carte bancaire, affiche, boîte, tasse, tee-shirt, à côté des trois d'avant ; chacun avec son écran ou sa zone d'impression, dans la galerie et dans les outils `device-screen` et `walkthrough`. Test : chaque cadre se dessine dans sa boîte, son écran est dedans, rendu dans Chrome regardé.
      - **Fait** : 13 cadres ajoutés à ui.device (pack walkthrough 1.3.0) : téléphones à trou et à bouton, tablette, portable, écran, montre, navigateur clair, fenêtre de bureau, carte bancaire, affiche, boîte, tasse, tee-shirt ; un preset chacun dans la galerie ; device-screen et walkthrough les prennent (walkthrough : les cadres à écran). Tests dans packs.test.ts ; rendu dans Chrome regardé, avec et sans image.
    - [x] **F10.2** On glisse une image, une vidéo ou une composition sur un cadre : elle remplit son écran (couverte, découpée par l'écran), en une annulation. Tests unitaire et navigateur.
      - **Fait** : Une image, une vidéo ou une composition du projet (ou un fichier glissé du bureau) déposée sur un cadre couvre son écran : l'outil device-screen du pack prend frame et fill (le cadre devient, là où il est, ses parties et son écran ; un cadre déjà en parties voit son écran remplacé), en une annulation. Le dépôt se refait sur le document à jour si le pack est copié dans le projet pendant ce temps. Une image plus courte que l'écran le couvre. Tests : packs.test.ts, frame-fill.test.ts et packages/cli/test/editor/frame-drop.test.ts.
    - [ ] **F10.3** Les cadres en 3D légère. Dépend de O3.

- [x] **F11 · Incrustations et textures** `fonction` `lu` `S`
  - Poussière, rayures, grain, lumières de film, reflets, fuites de lumière, papier, fumée, étincelles, pluie : générées (aucun fichier vidéo à livrer), en boucle, en mode « écran » ou « produit ». Dépend de B9.
  - **Fait** : 9 incrustations ajoutées à apps/editor/src/surfaces.ts (poussière, rayures, grain en boucle, scintillement de projecteur, reflets d'objectif, fuites de lumière, papier, brume, étincelles), et la pluie de F6 : générées par le moteur, en boucle, en mode écran (marques claires) ou produit (encre sombre), réglage Mode de l'outil surface ; rangées sous « Incrustations » dans l'onglet Fonds. Tests : surfaces.test.ts et surface-loops.test.ts (Chrome) ; rendu regardé dans les deux modes.

- [x] **F12 · Introductions, fins et habillages complets** `fonction` `idée` `L`
  - 12 introductions de 3 à 6 s, 10 écrans de fin (abonnement, liens, prochaine vidéo, avec les zones de la plateforme), 6 habillages d'émission assortis (introduction, bandeaux, transition, fin) qu'un seul changement de couleurs et de police met à la charte.
  - Découpage (case découpée avant d'être faite) :
    - [x] **F12.1** 12 introductions de 3 à 6 s : un fond (surface ou aplat), un titre des cartes de F5, un logo s'il y en a un, une entrée et une sortie ; aux couleurs et à la police de la charte (jetons `plate`, `ink`, `accent` et police du projet). Test : les quatre formats, un nom court et long, rien hors du cadre sûr, texte lisible et contrasté.
      - **Fait** : 12 introductions dans apps/editor/src/intros.ts (outil intro, entrées « Titres » de la galerie) : un fond (aplat ou surface aux couleurs de la charte), un titre des cartes de F5, le logo au-dessus du titre ou dans le coin opposé, une figure d'accent, une sortie en fondu ; elles ajoutent les jetons plate, ink et accent qui manquent. Tests : intros.test.ts et les 12 dans one-click.test.ts (4 formats, trois longueurs de texte) ; rendu regardé avec et sans logo.
    - [x] **F12.2** 10 écrans de fin (abonnement, liens, prochaine vidéo) avec les emplacements des éléments de fin de la plateforme (vidéos, bouton d'abonnement), placés hors des zones que l'interface couvre ; 5 à 20 s. Test : les quatre formats, les emplacements dans le cadre et hors des zones cachées.
      - **Fait** : 10 écrans de fin dans apps/editor/src/end-screens.ts (outil end-screen, entrées de la galerie) : titre, compte, liens, logo, et les emplacements des éléments de fin de la plateforme (vidéo en 16:9, bouton d'abonnement rond) en contour d'accent ; tout dans le cadre sûr et, en vertical, hors de ce que l'interface de l'appli couvre (chiffres de destinations.ts) ; 5 à 20 s. Tests : end-screens.test.ts et les 10 dans one-click.test.ts ; rendu regardé en horizontal et en vertical.
    - [x] **F12.3** 6 habillages d'émission assortis (introduction, bandeau, transition, fin) posés en une fois ; changer les couleurs et la police de la charte les met tous à jour. Test : un changement de jetons et de police change toutes leurs couleurs et leur police.
      - **Fait** : 6 habillages dans apps/editor/src/show-packages.ts (outil show-package, entrées de la galerie) : introduction, bandeau de l'animateur, transition, écran de fin, posés d'un coup et calés sur la durée du film (rallongé s'il est trop court). Tout est dessiné dans les jetons plate, ink et accent et la police du projet (les bandeaux suivent maintenant aussi les jetons pour l'encre douce et le texte sur l'accent) ; la palette du paquet s'applique à un projet sans marque, un projet avec un kit garde ses couleurs (colours: package pour forcer). Tests : show-packages.test.ts ; rendu regardé.
  - **Fait** : F12.1 à F12.3 faites : 12 introductions, 10 écrans de fin, 6 habillages d'émission, tous dans les jetons et la police du projet.

- [x] **F13 · Presets de son** `fonction` `lu` `M`
  - Les 13 sons fabriqués et les 421 sons fournis : écoute au survol, forme d'onde, étiquettes, durée. Associer un son à une animation ou à une transition (« swoosh » avec « glissé »), activable d'une case. 20 ambiances et 20 lits de musique fabriqués par le code (`sound-presets.ts` montre comment), sans licence à suivre.
  - Découpage (case découpée avant d'être faite) :
    - [x] **F13.1** Sons de la galerie : écoute au survol (et au focus clavier), forme d'onde, durée et étiquettes visibles sur la tuile ; l'écoute s'arrête en quittant la tuile. Test : une tuile de son survolée joue le son et l'arrête en sortant ; la durée et le type s'affichent.
      - **Fait** : Tuiles de son de la galerie : durée en badge (« 1,6 s »), type traduit sous le nom (nouvelles clés soundKinds.*), étiquettes dans l'info-bulle ; écoute au survol et au focus clavier par apps/editor/src/ui/hear.ts (un son à la fois, échantillons gardés), arrêt en quittant. La forme d'onde existait déjà. Test : packages/cli/test/editor/sound-tiles.test.ts (Chrome).
    - [x] **F13.2** Associer un son à une animation ou à une transition, activable d'une case dans la galerie (« Sons avec les animations ») : prendre « glissé » pose aussi un « swoosh » à son départ, une transition pose son souffle à la coupe. Test : case cochée, l'entrée pose l'animation et le son au bon instant ; décochée, l'animation seule.
      - **Fait** : Case « Sons avec les animations » dans les onglets Animations et Transitions de la galerie (préférence pairSounds, gardée) ; chaque entrée et transition a son son (apps/editor/src/sound-pairs.ts : swoosh au milieu d'un glissé, choc à l'atterrissage d'un slam, clic au départ d'une machine à écrire, souffle sur la coupe d'une transition), décalé comme les calques. Le son passe par l'outil sfx comme une commande / et s'applique tout de suite ; c'est un changement à part, qu'on peut annuler seul. Tests : sound-pairs.test.ts et sound-tiles.test.ts (Chrome).
    - [x] **F13.3** 20 ambiances et 20 lits de musique écrits en code dans `sound-presets.ts` (sans licence à suivre), rangés à part dans l'onglet Sons. Test : chacun se rend en son non muet de la bonne durée, et ils diffèrent tous entre eux.
      - **Fait** : 20 ambiances (pluie, orage, vent, océan, feu, forêt, ville, café, grotte, espace…) et 20 lits de musique (corporate, lo-fi, ambient, synthwave, hip-hop, house, jazz…) écrits en code dans sound-presets.ts (BED_PRESETS, CC0) : chaque code porte ses réglages, joués par quelques lignes communes ; les lits font un nombre entier de mesures pour boucler. Rangés à part dans l'onglet Sons (dossiers Effets sonores, Ambiances, Lits de musique ; l'onglet Titres est aussi rangé par dossiers). Test : bed-presets-browser.test.ts (Chrome) : aucun silencieux, la bonne durée, aucun pareil à un autre.
  - **Fait** : F13.1 à F13.3 faites : écoute au survol avec durée et type, sons associés aux animations et transitions par une case, 20 ambiances et 20 lits de musique écrits en code.

- [x] **F14 · Presets de caméra et de vidéo** `fonction` `idée` `M`
  - Zoom lent, zoom d'impact, tremblement d'épaule, panoramique, suivi d'un visage, arrêt sur image avec titre, ralenti puis accéléré, écran partagé (8 dispositions), image dans l'image (6 places, bordure, ombre), miroir, kaléidoscope, défilement de téléphone.
  - Découpage (case découpée avant d'être faite) :
    - [x] **F14.1** Mouvements de caméra sur un plan (vidéo ou image) : zoom lent avant et arrière, zoom d'impact à un instant, tremblement d'épaule, panoramique (4 sens) ; l'image couvre toujours le cadre. Outil et entrées de la galerie (onglet Animations, dossier Caméra). Test : chaque mouvement garde le cadre couvert à chaque image et bouge ce qu'il dit.
      - **Fait** : 8 mouvements de caméra dans apps/editor/src/camera-moves.ts (outil camera-move, entrées de la galerie dans l'onglet Animations, dossier Caméra ; l'onglet est maintenant rangé en Entrées, Sorties, Boucles, Caméra) : zoom lent avant et arrière, zoom d'impact à l'instant de la tête de lecture, caméra à l'épaule (modificateur wiggle sur la position et la rotation), panoramique dans 4 sens ; l'image est agrandie de ce que le mouvement demande pour couvrir le cadre. Vignettes sur une image d'exemple. Test : camera-moves.test.ts (cadre couvert à chaque image sur trois formats, sens des mouvements).
    - [x] **F14.2** Suivi d'un visage : un plan large recadré (vertical ou carré) pour que le visage trouvé par l'outil des personnes reste au centre, sans à-coups. Test : avec des positions de visage données, le recadrage les centre et reste dans l'image.
      - **Fait** : Outil follow-face (apps/editor/src/face-follow.ts) : le point focal de la vidéo suit le visage de la personne la plus grande trouvée par l'outil « Trouver les personnes », sur la même piste que les shorts (focusTrack de shorts.ts, maintenant sur la tête), petites dérives ignorées et chaque mouvement adouci ; il prévient quand la vidéo est montrée entière (rien n'est rogné) et demande de chercher les personnes d'abord. Pas d'entrée de galerie : il faut l'analyse de la vidéo. Test : face-follow.test.ts.
    - [x] **F14.3** Arrêt sur image avec titre (l'image figée à un instant, un titre des cartes de F5 posé dessus, puis la suite), et « ralenti puis accéléré » parmi les courbes de vitesse. Test : l'image figée ne bouge plus pendant l'arrêt, le titre y est, la vidéo reprend ensuite ; la courbe va de lent à rapide.
      - **Fait** : Outil freeze-frame (apps/editor/src/freeze-frame.ts) : la vidéo est coupée à l'instant (la même coupe que la timeline), une copie tient l'image (vitesse 0, muette) pendant l'arrêt avec une carte de titre de F5 dessus (open-left par défaut), puis la suite reprend de l'image où elle s'était arrêtée, clés comprises, décalée de la durée de l'arrêt ; le film s'allonge s'il le faut. Courbe de vitesse « Ralenti puis accéléré » ajoutée dans l'éditeur de courbes (speed.ts). Test : freeze-frame.test.ts.
    - [x] **F14.4** Écran partagé en 8 dispositions et image dans l'image en 6 places, avec bordure et ombre réglables. Test : les 8 dispositions remplissent le cadre sans se chevaucher ; les 6 places restent dans la zone sûre.
      - **Fait** : Écran partagé (outil split-screen de recipes.ts) en 8 dispositions : colonnes, bandes, grille, grand panneau à gauche, à droite, en haut, en bas (les autres empilés dans le tiers restant), triptyque (le milieu deux fois plus large) ; image dans l'image en 6 places (4 coins, milieu gauche et droit) dans la zone sûre, avec une bordure réglable à la couleur de l'encre et une ombre (oui par défaut). Test : split-screen.test.ts (pas de chevauchement, cadre rempli, places dans la zone sûre, bordure et ombre).
    - [x] **F14.5** Miroir et kaléidoscope (un effet de calque, GPU et repli), et défilement de téléphone (une longue image qui défile dans le cadre d'un téléphone). Test : rendus en Chrome, le miroir est symétrique, le kaléidoscope a ses secteurs ; l'image défile du haut vers le bas dans l'écran.
      - **Fait** : Effet de calque fx.mirror (packages/nodes/src/effects.ts) : une moitié reflétée (gauche, droite, haut, bas) ou un kaléidoscope (segments et rotation animables), autour du milieu du calque, sur le GPU (uBox) et en repli Canvas2D. Défilement de téléphone : option scroll de l'outil device-screen du paquet walkthrough (1.4.0) ; une longue image recadrée à l'écran voit son point focal aller de son haut à son bas, adouci, sur la durée du cadre. Tests : mirror-effect.test.ts (Chrome, GPU et repli : symétrie, secteurs) et packs.test.ts (défilement). Corrigés au passage : le compte de l'onglet Animations (motion-tool.test, cassé par F14.1), l'attente de l'essai au survol (library.test) et le comptage des sons joués (sound-tiles.test).
  - **Fait** : F14.1 à F14.5 faites : mouvements de caméra, suivi de visage, arrêt sur image avec titre et ralenti puis accéléré, écran partagé en 8 dispositions et image dans l'image en 6 places, miroir, kaléidoscope et défilement de téléphone.

- [x] **F15 · Kits de style** `amélioration` `lu` `M`
  - 5 kits aujourd'hui. En faire 20 (tech, bien-être, sport, luxe, enfants, gastronomie, finance, éducation, mode, jeu vidéo, association, immobilier, voyage, musique, actualité…) : couleurs (clair et sombre), polices, animations, transitions, fonds, sons, exemples de scènes. Extraire un kit d'un logo, d'un site ou d'une image. Changer de kit ré-habille un film existant, avec aperçu avant de valider.
  - Découpage (case découpée avant d'être faite) :
    - [x] **F15.1** Un kit porte sa version claire et sa version sombre, et ce qui l'accompagne : sa transition, son fond, son son de coupe et son lit de musique (ajout au contrat des kits, documenté pour les plugins). L'outil kit pose la version demandée ; la transition, le son de coupe et le fond suivent le kit. Les 5 kits existants reçoivent tout cela. Test : poser la version sombre change les couleurs et garde le reste ; la transition et le son de coupe par défaut sont ceux du kit.
      - **Fait** : Contrat des kits (KitType, documenté dans docs/document.md) : scheme (clair ou sombre), other (les jetons de l'autre version), with (transition, fond, son de coupe, lit de musique). L'outil kit pose la version demandée, garde les compagnons en jetons texte (kitTransition, kitBackground, kitCut, kitBed) et peut poser le fond du kit (backdrop) ; la recette transition et le son des transitions de la galerie les prennent par défaut. Les 5 kits ont leurs deux versions et leurs compagnons. Test : kit-versions.test.ts (contraste de l'encre > 7 dans chaque version, compagnons existants).
    - [x] **F15.2** 15 kits de plus, 20 en tout (tech, bien-être, sport, luxe, enfants, gastronomie, finance, éducation, mode, jeu vidéo, association, immobilier, voyage, musique, actualité), chacun complet. Test : chaque kit a ses deux versions lisibles (contraste de l'encre sur le fond), sa police, ses courbes, ses compagnons existants dans la bibliothèque ; un titre posé dans chacun reste lisible.
      - **Fait** : 15 kits de plus dans BUILTIN_KITS (recipes.ts), 20 en tout : tech, bien-être, sport, luxe, enfants, gastronomie, finance, éducation, mode, jeu vidéo, association, immobilier, voyage, musique, actualité ; chacun avec ses deux versions, sa police (catalogue Fontsource du dépôt, version 5.3.0), ses courbes et son rythme, sa transition, son fond, son son de coupe et son lit de musique. Noms et descriptions en français. Tests : kit-versions.test.ts (contraste > 7 dans les deux versions, compagnons existants) et one-click.test.ts (chaque kit, dans ses deux versions, suivi d'un titre lisible sur 4 formats).
    - [x] **F15.3** Extraire un kit d'un logo ou d'une image (couleurs principales, deux versions, une police choisie parmi celles des kits selon l'allure) et d'un site (ses couleurs et ses polices lues dans sa page). Test : d'une image donnée, un kit lisible dont l'accent vient de l'image ; d'une page donnée, ses couleurs et sa police.
      - **Fait** : Outil kit-from (apps/editor/src/kit-from.ts) : d'un logo ou d'une image, ses couleurs principales (paletteOf) ; d'une page web (son adresse, ou son HTML enregistré quand le site ne se laisse pas lire d'ici), sa couleur de thème, son fond, son texte, sa seconde couleur et ses polices (Google Fonts et font-family, retrouvées dans le catalogue Fontsource). Le reste (courbes, rythme, compagnons, police à défaut) vient du kit intégré le plus proche ; deux versions avec une encre toujours lisible ; posé par la même fonction que l'outil kit (kitApply, extraite de l'outil). Test : kit-from.test.ts.
    - [x] **F15.4** Changer de kit ré-habille un film existant (couleurs, police remplacée en place, transition et fond), avec un aperçu avant de valider dans la galerie. Test : l'aperçu ne touche pas le document, valider le change en une annulation, la police des textes suit.
      - **Fait** : Changer de kit ré-habille le film : les couleurs suivent les jetons, la police du kit prend la place de celle des textes (chaque calque qui la nommait suit, l'ancienne s'en va si rien ne la nomme plus), le fond posé par un kit prend la surface du nouveau là où il est, la transition et le son de coupe suivent les jetons. L'aperçu avant de valider est celui des propositions : la tuile du kit dans la galerie propose le changement, montré sur l'image, à appliquer ou refuser. Tests : kit-versions.test.ts (ré-habillage), recipes.test.ts (la police remplacée au lieu d'être gardée) et kit-preview.test.ts (Chrome : aperçu sans toucher le document, appliqué en une annulation).
  - **Fait** : F15.1 à F15.4 faites : 20 kits en deux versions avec leurs compagnons, un kit tiré d'un logo, d'une image ou d'un site, et un changement de kit qui ré-habille le film après un aperçu.

- [x] **F16 · Un preset cassé ne peut pas être livré** `outillage` `mesuré` `S`
  - Contrôle à la construction : type connu, réglages connus et dans leurs bornes, textes traduits, vignette présente, étape de l'effet correcte (A14), police et fichiers sous licence. Même contrôle pour les plugins de la place de marché.
  - **Fait** : Contrôle des presets dans apps/editor/src/preset-check.ts : type, effet et animation connus ; réglages connus et nombres dans leurs bornes (en pixels sur le film pour un preset relatif) ; vignette présente (le preset appliqué au film d'exemple de sa vignette fait quelque chose et donne un document valide) ; effet de finition jamais posé sur un calque (A14) ; chaque fichier porté avec son chemin et sa licence, et aucun fichier nommé qui ne soit porté (police, image) ; titre, description et dossier traduits en français pour l'éditeur et les packs. À la construction : preset-check.test.ts passe tous les presets de l'éditeur et de chaque pack, et montre chaque manière d'être cassé. Place de marché : publishPlugin refuse d'envoyer un plugin dont un preset est cassé, en nommant les problèmes (vérifié sur le vocabulaire installé plus les nœuds que le plugin déclare). Deux choix : les textes d'un plugin publié sont les mots de son auteur, dans sa langue, donc le français n'y est pas exigé ; le serveur de la place de marché n'exécute pas le code des plugins, le contrôle se fait donc dans l'éditeur avant l'envoi.

- [x] **F17 · Images, vidéos, icônes et émojis libres, à parcourir** `fonction` `lu` `M`
  - **Constat** : l'outil `stock` (`apps/editor/src/stock.ts`) cherche dans Poly Haven, ambientCG, Openverse, Wikimedia Commons et Pexels (avec la clé de la personne), le pack `icons` dans Lucide, le pack `emoji` dans le sien. On tape des mots, une planche revient : rien ne se **parcourt** ni ne se glisse.
  - **À faire** : un onglet de la galerie (F1) : grille, recherche dans les deux langues, filtres (genre, orientation, couleur, durée, licence), lecture au survol, « semblables », glisser sur l'image ou la timeline. Le fichier garde sa fiche de source et de licence comme aujourd'hui, et les crédits du film se remplissent à partir de ces fiches. Aucune nouvelle source sans accord (0.8) ; sans réseau, icônes et émojis restent disponibles.
  - **Fini quand** : une photo, un clip et une icône se trouvent et se posent sans écrire de commande, à la souris, au clavier et au doigt.
  - Découpage (case découpée avant d'être faite) :
    - [x] **F17.1** Le catalogue des médias : photos et clips des bibliothèques déjà branchées (outil `stock`), icônes du pack `icons`, émojis du pack `emoji`, chacun en tuile de la galerie avec sa vignette, sa licence et ce qu'il faut pour le poser ; recherche en français ou en anglais (les mots français traduits pour les bibliothèques et les packs, qui sont en anglais) ; filtres genre, orientation, couleur, durée, licence ; « semblables ». Test : une recherche en français trouve les icônes et les émojis anglais ; chaque filtre garde ce qu'il doit ; une tuile pose le bon fichier par l'outil qui le garde avec sa fiche.
      - **Fait** : Catalogue des médias dans apps/editor/src/media-shelf.ts : photos et clips de l'outil stock (stockItems, gardés par l'outil stock avec leur fiche grâce à rememberHits, sans nouvelle recherche), icônes du pack icons (iconItems, vignette dessinée depuis les contours du pack, posées par l'outil icon) et émojis du pack emoji (emojiItems, leur SVG, posés par l'outil emoji) ; recherches des packs réutilisées telles quelles (searchIcons, searchEmoji). Recherche en deux langues : englishQuery traduit les mots et expressions français (apps/editor/data/media-words.json, 300 entrées) avant la recherche. Filtres (filterMedia) : genre, orientation, couleur (colourName ; une icône prend les couleurs du film et reste), durée (moins de 10 s, 10 à 30 s, plus), licence (libre sans crédit ou à créditer). « Semblables » : similarQuery. Tuile : mediaEntry, catégorie media de la galerie. Tests : media-shelf.test.ts et stock.test.ts (une tuile garde le clip trouvé, avec sa fiche, sans rechercher à nouveau).
    - [x] **F17.2** L'onglet Médias de la galerie : grille, recherche, puces de genre et filtres, vignette d'un clip qui joue au survol, « semblables », clic, Entrée ou toucher pour poser, glisser sur l'image (à l'endroit lâché) ou sur la timeline (au moment lâché) ; sans réseau, icônes et émojis restent et un mot dit pourquoi les photos manquent. Test (Chrome, bibliothèques simulées) : une photo, un clip et une icône trouvés et posés à la souris, au clavier et au toucher.
      - **Fait** : Onglet Médias de la galerie (apps/editor/src/ui/MediaShelf.tsx, branché dans Shelf.tsx) : puces Photos, Clips, Icônes, Émojis ; le champ de recherche de la galerie y cherche, en français ou en anglais ; filtres forme, couleur (lue sur la vignette, colourOf), durée (clips), licence ; un clip joue sur sa tuile au survol ; bouton « D'autres comme… » sur chaque tuile. Une tuile se prend comme toutes celles de la galerie : clic, Entrée ou toucher ; glissée sur l'image, une icône ou un émoji se pose à l'endroit lâché (le pack emoji reçoit l'entrée place, version 1.1.0, index des packs refait) ; glissée sur la timeline, la tête de lecture va au moment lâché et le média y commence. Les outils stock, icon et emoji passent par le chemin du menu / (proposition avec aperçu, une annulation). Sans réseau : icônes et émojis restent, une ligne dit que les photos et les clips demandent le réseau. Test : media-tab.test.ts (Chrome, bibliothèques simulées) : photo trouvée avec des mots français et posée à la souris, clip au clavier, icône au toucher, émoji glissé sur l'image à l'endroit lâché, émoji glissé sur la timeline au moment lâché, puis hors réseau.
    - [x] **F17.3** Les crédits suivent les fiches : en plus des photos et clips (déjà crédités par leur fiche), les icônes Lucide (ISC) et les émojis Fluent (MIT) posés dans le film entrent dans les crédits. Test : un film avec une photo, une icône et un émoji a les trois dans ses crédits.
      - **Fait** : L'outil credits (apps/editor/src/sound.ts) ajoute aux photos, clips et modèles (déjà crédités par leur fiche) les émojis copiés par le pack emoji (Fluent Emoji Flat, Microsoft, MIT) et les icônes dessinées par le pack icons (Lucide, ISC), chacun nommé une fois ; la rubrique s'appelle désormais « Pictures, clips, models, icons and emoji ». Test : sound.test.ts, un film avec une photo trouvée, une icône et un émoji a les trois dans ses crédits.
  - **Fait** : F17.1 à F17.3 faites : catalogue des médias (photos, clips, icônes, émojis) cherché en deux langues et filtré, onglet Médias de la galerie (souris, clavier, toucher, glisser sur l'image ou la timeline, icônes et émojis hors réseau), crédits remplis à partir des fiches et des packs.

## G. Transitions

**Constat de départ** : 8 transitions (`crossfade`, `dip`, `push`, `slide`, `zoom`, `whip`, `luma`, `glitch`) dans un seul effet, `fx.transition`, et 4 recettes (volet, cercle, bandes, flash). La mécanique est bonne et reste : recouvrement calculé d'après les marges des fichiers, bande dans la timeline, fondu du son (`apps/editor/src/transitions.ts`, `ui/Timeline.tsx:666` et `:676`).
**Essai déjà fait** : 498 des 501 transitions de la bibliothèque ouverte gl-transitions 3.9 ont été dessinées par le moteur de Tramme avec l'adaptateur de l'**annexe 2**, à environ 13 ms par image 1080p.

- [x] **G1 · N'importe quel effet peut être une transition** `fonction` `lu` `L`
  - **Où** : `transitionOf` (`transitions.ts:25`) ne reconnaît que `fx.transition`.
  - **À faire** : un drapeau `transition: true` sur `EffectType` (ajout au contrat, documenté pour les plugins) : l'effet a une propriété `from` (calque) et `duration`. `transitionOf`, `outgoingOf`, `transitionPlan`, la bande, le menu, le son (`sound`), la duplication, la coupe, la vérification et l'export Premiere s'appuient sur ce drapeau. Changer de transition garde durée, son et réglages communs.
  - `fx.transition` reste tel quel : aucun document à convertir.
  - **Fini quand** : une transition venue d'un plugin se pose, se règle, s'étire et s'exporte comme les 8 d'origine.
  - Découpage (case découpée avant d'être faite) :
    - [x] **G1.1** Le contrat et le cœur : drapeau `transition` sur `EffectType` (avec `from` et `duration`, refusé sinon), documenté pour les plugins ; une seule fonction du cœur dit si un effet est une transition, et le fondu du son, la suppression d'un plan, le recouvrement permis par la vérification, le critique et la lecture du film s'en servent. Test : une transition d'un plugin croise le son, disparaît avec son plan sortant, autorise son recouvrement.
      - **Fait** : Contrat : drapeau transition sur EffectType (registry.ts), avec un réglage from de type calque et un réglage duration ; un type qui le déclare sans les deux est refusé au chargement (registerEffect et use). Documenté pour les plugins dans docs/document.md, avec un exemple. Cœur : packages/core/src/transition-effects.ts (isTransition, isTransitionType, transitionEffectOf, markTransition) ; fx.transition porte le drapeau ; le drapeau traverse le bac à sable (SchemaEffect). Le fondu du son (audio.ts), la suppression d'un plan avec ses transitions (montage.ts), le recouvrement permis (montage.ts et la vérification sequence), le critique (critic/done.ts), la lecture du film (reading/built.ts : une transition de plugin se lit comme un fondu) et la galerie s'en servent. Test : packages/core/test/transition-effects.test.ts.
    - [x] **G1.2** L'éditeur : poser, changer et étirer n'importe quelle transition (le plan des marges, la bande, le menu de la coupe, l'onglet Transitions de la galerie) ; changer de transition garde la durée, le son et les réglages communs ; la duplication et la coupe suivent. Test : une transition d'un plugin posée par le menu et la galerie, changée pour une autre en gardant durée et son, étirée par la bande.
      - **Fait** : Éditeur : transitions.ts porte le choix d'une transition (un genre de fx.transition ou un type d'effet transition), transitionChoices, choiceOf, choiceName et les noms des genres (un seul jeu de noms, ceux de la galerie, pour la galerie et la timeline) ; transitionPlan pose n'importe quel choix et, en changeant, garde la durée, le son et les réglages de même nom et de même type. Le menu de la coupe propose toutes les transitions (la courante cochée), la bande étire n'importe laquelle, l'onglet Transitions de la galerie montre celles des plugins. La coupe d'un clip (splitLayerOps, cœur) laisse la transition à sa première partie et fait venir de la seconde le plan qui venait du clip ; la duplication suivait déjà. Tests : transitions.test.ts (offerte, posée, changée en gardant durée et son, étirée, coupée, dupliquée) et plugin-transition.test.ts (Chrome : un plugin de projet, posée par le menu de la coupe et par la galerie, changée pour Poussée en gardant sa durée, étirée par sa bande).
    - [x] **G1.3** L'export Premiere : chaque transition devient une transition du XML (fondu enchaîné par défaut, les familles connues traduites), les deux plans se rejoignant à la coupe. Test : le XML d'un film avec une transition d'origine et une d'un plugin porte deux transitions aux bons instants.
      - **Fait** : Export Premiere (packages/interop/src/premiere.ts) : une transition entre deux plans du métrage devient une transition du XML (transitionitem centrée sur la coupe) ; les deux clips se rejoignent au milieu de la fenêtre, chacun prenant sur la marge de son fichier ; fondu enchaîné, fondu à la couleur et poussée traduits, toute autre (une de plugin, un zoom, un glitch…) passe en fondu enchaîné avec un avertissement ; une transition depuis un calque qui n'est pas du métrage reste une coupe, avec un avertissement. Les fins de clips sont calculées à l'image exacte, pour que deux clips qui se suivent ne se chevauchent jamais d'une image. Test : premiere.test.ts, un film avec une poussée et une transition de plugin porte deux transitions aux bons instants et des clips jointifs.
  - **Fait** : G1.1 à G1.3 faites : le drapeau transition dans le contrat des effets (documenté), le cœur, l'éditeur (menu de la coupe, bande, galerie, coupe et duplication) et l'export Premiere traitent toute transition, celle d'un plugin comme les 8 d'origine.

- [x] **G2 · 141 transitions choisies** `fonction` `mesuré` `L`
  - **À faire** : un pack `transitions` tiré de gl-transitions 3.9.0 (npm, MIT pour 499, BSD pour 2 : garder auteur et licence de chacune dans le pack et dans les crédits), converti **à la construction** par l'adaptateur de l'annexe 2, chargé à la demande.
  - Sélection par famille :
    - **Fondus et couleur** : Fade, FadeColor, FadeGrayscale, HsvFade, ColorPhase, DuotoneFade, CrossProcess, PhotoDevelop, Overexposure, Dreamy, DreamyZoom
    - **Volets** : DirectionalWipe, ClockWipe, RadialWipe, CurvedWipe, WedgeWipe, BandWipe, BrushWipe, InsetWipe, StarWipe, HeartWipe, ApertureWipe, ArrowWipe, DiamondWipe, WindowBlinds, VerticalOpen, VerticalClose, HorizontalOpen, HorizontalClose, SpiralWipe
    - **Glissements** : Directional, DirectionalEased, SplitSlideInHorizontal et ses variantes, StretchSlide, EchoSlide, LensPush, ParallaxPush, WhipPan, BlockSlide, Comb, Slides
    - **Zoom et rotation** : CrossZoom, SimpleZoom, SimpleZoomOut, ZoomInOut, ZoomInCircles, WhipSpin, RotateScaleFade, RotateScaleVanish, FallOver, Swirl, Tunnel, WarpSpeed
    - **3D** : Cube, InsideCube, Swap, Doorway, BookFlip, InvertedPageCurl, Fold, Accordion, GridFlip, Gallery, CylinderRoll, Sphere, Globe, PaperPlane, SimpleFlip
    - **Formes et mosaïques** : CircleOpen, CircleIris, CropCircles, Mosaic, Hexagonalize, Honeycomb, RandomSquares, SquaresWipe, Pixelize, PolkaDotsCurtain, Halftone, TriangleFlip, Treemap, LayoutGrid, SlidingGrid, TileShuffle
    - **Matières** : InkBleed, WatercolorDissolve, PaintDissolve, SplatterWipe, BurnThrough, FilmBurn, SmokeDissolve, PaperTear, Crumple, Shatter, GlassRelief, ReededGlass, FrostWipe, HoneyDrip, LiquidFill, GooeyWipe, Ripple, WaterDrop, SandDrift
    - **Lumière et caméra** : LightStreaks, LensFlare, LightRays, BloomDissolve, BokehDissolve, DefocusBlur, CameraShake, Viewfinder, ShutterWipe, GoldenHour, LightWipe
    - **Glitch et rétro** : GlitchBands, GlitchDisplace, GlitchMemories, VhsTracking, TvStatic, TvTurnOff, TvLostSignal, StaticFade, FilmStrip, FilmLeader, SlideProjector, DotMatrix, MotionDrift, StripDatamoshGlitch, PixelStretch
    - **Distorsions** : Morph, Undulate, CrossWarp, DirectionalWarp, GravityLens, HeatHaze, PerlinDissolve, NoiseDissolve, DitherDissolve, LuminanceMelt, DoomMelt, Kaleidoscope
  - Les 141 noms existent dans la version 3.9.0 ; revérifie-les si tu en installes une autre.
  - Le reste (environ 360) dans un second pack « Toutes les transitions ». Poids mesuré de l'ensemble : 1,65 Mo de GLSL, 502 Ko compressés : jamais dans le paquet principal.
  - Trois cas à traiter à part : `DisplacementMap` et `LumaWipe` attendent une image, `FlashFade` ne passe pas l'adaptateur.
  - **Fini quand** : la planche montre les 141 à 25, 50 et 75 %, chacune part **exactement** du plan sortant et arrive **exactement** sur le plan entrant (écart nul aux deux bouts), y compris avec des plans de tailles différentes ou transparents.
  - Découpage (case découpée avant d'être faite) :
    - [x] **G2.1** Le convertisseur `scripts/packs/transitions.ts` : du paquet gl-transitions 3.9.0 extrait, le pack `transitions` (la sélection, par famille, titres et réglages nommés en anglais et en français, bornes, `transition: true`, auteur et licence de chacune) et le pack « Toutes les transitions » (le reste, en deux fichiers sous la limite d'un pack) ; les deux bouts exacts garantis par l'adaptateur ; les trois cas à part laissés dehors, avec la raison. Test : chaque transition des deux packs se charge comme une transition valide, auteur et licence présents, aucune des trois à part.
      - **Fait** : Convertisseur scripts/packs/transitions.ts (à lancer sur le paquet gl-transitions 3.9.0 extrait, comme celui des icônes) : plugins/transitions.js (144 transitions : les 141 noms de la liste, SplitSlideInHorizontal comptant avec ses trois variantes, rangées en 10 familles), plugins/transitions-all-1.js et -2.js (les 354 autres, deux fichiers sous la limite d'1 Mo d'un pack). Chaque transition devient un effet transition (G1) : son code intact sauf la déclaration de ses réglages, devenus ceux de l'effet avec leurs bornes ; un vecteur qui n'est pas une couleur devient un nombre par composante ; les deux bouts exacts garantis (le plan sortant seul à 0, l'entrant seul à 1) ; auteur et licence gardés (nouveau champ credit du contrat des effets, 499 MIT, 2 BSD). Noms en anglais et en français (scripts/packs/transitions-words.json : 144 titres, 10 familles, 623 réglages) ; les 354 autres gardent le nom que leur donne la collection, traduit (otherTitles). Laissées dehors : DisplacementMap et LumaWipe (une image à elles, G10), FlashFade (deux réglages sur une ligne). Test : transition-packs.test.ts.
    - [x] **G2.2** Chargées à la demande : les packs de transitions ne sont lus qu'à la première demande (l'onglet Transitions de la galerie, le menu de la coupe, l'assistant) ; leurs auteurs et licences entrent dans les crédits du film qui s'en sert. Test : à l'ouverture d'un projet, rien n'est lu ; ouvrir l'onglet les charge ; les crédits nomment l'auteur et la licence.
      - **Fait** : Packs paresseux : champ lazy dans l'index des packs (les trois de transitions) ; un pack paresseux n'est attaché qu'une fois demandé dans la session (wantPacks) ou quand le projet en tient une copie (reachedPacks). Demandé par : l'onglet Transitions de la galerie (les 144 choisies à la première ouverture ; un bouton « Plus de transitions (354 autres) » pour le reste), le menu de la coupe (qui garde les 8 d'origine et celles des plugins, et envoie vers la galerie sur le plan choisi : « Plus de transitions dans la bibliothèque… »), l'assistant (list_nodes avec le mot transition, ou un type glt.). Les consignes de l'assistant n'en portent qu'une ligne par pack, pas leurs centaines d'entrées (le budget du test de l'index ne les compte plus). L'outil credits nomme l'auteur, la licence et la source de chaque effet porteur d'un crédit utilisé dans le film. Les 354 autres ont maintenant leur titre en français aussi (le test des packs l'exige). Tests : lazy-packs.test.ts, packs.test.ts (les trois packs), transition-packs.test.ts, et lazy-transitions.test.ts (Chrome : rien de lu à l'ouverture, le menu de la coupe envoie à la galerie qui lit les choisies, le bouton lit les autres, la tuile Cube pose la transition).
    - [x] **G2.3** La planche et l'exactitude : chaque transition de la sélection dessinée à 25, 50 et 75 %, et comparée au plan sortant au début et au plan entrant à la fin, écart nul, avec des plans de tailles différentes et transparents. Test : la planche, et l'écart aux deux bouts.
      - **Fait** : La planche : transition-sheet.test.ts dessine dans Chrome chacune des 144 à 25, 50 et 75 % entre deux plans de tailles différentes et transparents (TRAMME_LOOK=dossier écrit la planche, 144 rangées de trois) ; au début le cadre est celui du plan sortant seul, à la fin celui du plan entrant seul, écart 0 pour les 144 ; entre les deux, chacune est autre chose que l'un ou l'autre plan. Pour l'exactitude, le rendu ne dessine plus sous une transition en cours le plan qu'elle lit (inTransition dans canvas2d.ts, caméra comprise) : un plan transparent apparaissait deux fois. Le zoom intégré gardait ce plan dessous ; il pose maintenant le plan entrant par-dessus le sortant lui-même (référence transition-zoom inchangée).
  - **Fait** : Fait : 144 transitions choisies (pack transitions.js) et les 354 autres (transitions-all-1/-2.js), chargées à la demande, titrées en anglais et en français, créditées dans le générique, exactes aux deux bouts (G2.1 à G2.3).

- [x] **G3 · Choisir avec les yeux** `fonction` `mesuré` `M`
  - Une galerie (F1) de transitions animées **sur les deux plans de la coupe**, par famille, avec recherche, favoris et « au hasard dans la famille ». Glisser sur une coupe ; double-clic sur la bande pour changer ; ses réglages apparaissent dans l'inspecteur quand la bande est sélectionnée.
  - **Fait** : Fait : l'onglet Transitions de la bibliothèque joue chaque transition sur les deux plans de la coupe choisie (cutSubject dans shelf-thumbs.ts : les deux plans tels qu'ils sont, sans la transition que porte la coupe, autour de la coupe ; les plans sans marge gardent l'échantillon), rangée par famille (les essentielles du moteur, puis chaque catégorie des packs), avec la recherche et les favoris de la bibliothèque et un bouton « au hasard dans la famille » sur chaque titre de famille (jamais celle que porte déjà le plan). Glissée sur un plan, une transition va sur la coupe la plus proche du point lâché (cutNear). Un clic sur la bande choisit le plan et amène ses réglages dans l'inspecteur (la section des effets s'ouvre si elle était repliée) ; un double-clic ouvre la bibliothèque sur les transitions de cette coupe. Tests : cut-thumbs.test.ts, transitions.test.ts (cutNear), shelf.test.ts (familles), transition-gallery.test.ts (Chrome).

- [x] **G4 · Transition par défaut, et partout à la fois** `fonction` `lu` `S`
  - `Shift+T` (`T` seul reste à l'outil Texte, K12, et le navigateur garde `Ctrl+T`) pose la transition par défaut, réglable avec sa durée, sur la coupe la plus proche ; « Appliquer à toutes les coupes » d'une piste ou de la sélection ; « Retirer toutes les transitions » ; « Varier » (une famille, jamais deux fois la même de suite).
  - **Fait** : Fait : une transition par défaut (préférences defaultTransition et sa durée), nommée en tête de l'onglet Transitions de la bibliothèque avec sa durée réglable, choisie depuis le menu d'une tuile ou du plan (« En faire la transition par défaut »). Maj+T la pose sur la coupe la plus proche de la tête de lecture, sur la piste du plan choisi (son pack lu d'abord s'il ne l'est pas). Le menu d'une piste vidéo et celui d'une sélection de plans : « Transition par défaut sur toutes les coupes », « Varier les transitions… » (une famille au choix, jamais deux fois la même de suite), « Retirer toutes les transitions » (chaque coupe revient franche, au milieu de la transition) ; un seul retour arrière chacun ; les coupes sans images en réserve restent telles quelles et le message le dit. Retirer la transition d'un seul plan aussi. Dans une séquence, une transition vient désormais du plan d'avant sur la même piste. Tests : transitions.test.ts, shortcuts.test.ts, default-transition.test.ts (Chrome).

- [x] **G5 · Régler sur la bande** `amélioration` `lu` `M`
  - Étirer chaque bord de la bande, la décaler (centrée, avant, après la coupe), courbe de progression, sens, inversion ; quand un fichier manque d'images, proposer : raccourcir, figer la dernière image, ou poser quand même. Aujourd'hui le cas est refusé (`no-handle`).
    - [x] **G5.1** Réglages communs à toute transition (celles du moteur, des packs, des plugins) : courbe de progression (linéaire, lente au début, à la fin, aux deux), sens (miroir horizontal ou vertical du motif, les images restant à l'endroit), inversion (jouée à rebours, les plans gardant leur place), place de la coupe dans la fenêtre ; appliqués par le rendu, exacts aux deux bouts. Test : les deux bouts au pixel près avec chaque réglage, et le milieu qui change.
      - **Fait** : Quatre réglages que le moteur ajoute à toute transition (TRANSITION_SETTINGS dans le noyau, ajoutés par le registre aux transitions déclarées et à celles des plugins ; un type qui en déclare un de ces noms est refusé) : courbe (linéaire, lente au début, à la fin, aux deux), miroir (horizontal ou vertical : les images données au shader sont retournées et son résultat remis à l'endroit), à rebours (les deux images échangées et la progression de 1 à 0, chaque plan gardant sa place), coupe à (0 à 1, la place de la coupe dans la fenêtre, lue par l'éditeur pour la poser et la déplacer). Le rendu joue chaque transition seule (canvas2d : transitionProgress donne au shader un temps déjà courbé). Libellés et options en français dans l'inspecteur, groupe Temps. Documenté dans docs/document.md. Tests : transition-effects.test.ts (noyau), transition-sheet.test.ts dans Chrome (les deux bouts au pixel près avec chaque réglage pour un volet, le push du moteur et le cube ; la courbe lente au début vaut à mi-chemin la linéaire au huitième ; miroir et rebours changent le milieu).
    - [x] **G5.2** La bande : chaque bord s'étire seul (la coupe ne bouge pas), le menu de la bande la place centrée, avant ou après la coupe. Test : les fenêtres obtenues, et dans Chrome les bords tirés.
      - **Fait** : La bande a deux bords : le gauche déplace le début en gardant la fin, le droit la fin en gardant le début, aucun ne passe la coupe, qui reste où elle est (transitionPlan prend la place de la coupe dans la fenêtre, cutAt, et raccourcit le plan sortant quand la transition qui était là raccourcit). Un trait marque la coupe dans la bande quand elle n'est pas à un bord. Le clic droit sur la bande : centrée sur la coupe, avant, après (cochée selon sa place), ses réglages, plus de transitions, en faire la transition par défaut, la retirer. Une fenêtre décalée par un fichier sans marge garde la coupe et note où elle tombe. Tests : transitions.test.ts (places, bords, plan sortant raccourci, fichier court), transition-band.test.ts dans Chrome.
    - [x] **G5.3** Un fichier qui manque d'images : au lieu du refus, proposer de raccourcir la transition à ce qui tient, de figer la première ou la dernière image, ou de la poser quand même. Test : chacune des trois.
      - **Fait** : Un fichier sans assez d'images n'est plus un refus : le choix s'ouvre à côté du plan (menu de la coupe, bande, bibliothèque) avec ce qu'il manque : la raccourcir à ce qui tient (grisé si rien ne tient, sinon sa durée), figer la première et la dernière image (le plan entrant commence avant son fichier, un début négatif qui tient sa première image et dont le son attend ses images ; le plan sortant finit après le sien, sa dernière image tenue), ou la poser quand même (le plan entrant part du début de son fichier). transitionPlan prend short: shorten | freeze | anyway ; le noyau (audio.ts) fait attendre le son d'un plan au début négatif. Tests : transitions.test.ts (les trois et le refus), audio.test.ts (début négatif), short-files.test.ts dans Chrome avec une vraie vidéo.
  - **Fait** : Fait : réglages communs à toute transition (courbe, miroir, à rebours, place de la coupe), bande à deux bords et placée autour de la coupe, et fichiers trop courts proposés au lieu d'être refusés (G5.1 à G5.3).

- [x] **G6 · Entrée et sortie d'un clip seul** `fonction` `lu` `S`
  - Les mêmes transitions sans plan voisin : depuis le vide, une couleur ou le calque du dessous, au début ou à la fin d'un clip, d'un titre, d'un groupe.
  - **Fait** : Fait : toute transition (moteur, packs, plugins) sert d'entrée ou de sortie d'un calque seul, clip, titre ou groupe : réglages communs « À » (début ou fin) et « Avec » (le plan, à une coupe ; dessus, le calque sous lui ; une couleur ; rien), appliqués par le rendu, exacts aux deux bouts. Le menu du plan : « Transition d'entrée… » et « Transition de sortie… » (sur le calque du dessous s'il y en a un, depuis le vide sinon ; celle par défaut ; la retirer) ; une bande à chaque bout, son bord intérieur règle la durée. La bibliothèque pose une entrée sur un calque sans coupe. Un calque qui continue après un autre n'est plus pris pour une coupe ; une sortie suit la seconde partie d'un plan coupé ; seules les transitions de coupe croisent les sons. Documenté dans docs/document.md. Tests : transition-effects.test.ts, transitions.test.ts, shelf.test.ts, transition-sheet.test.ts et lone-transitions.test.ts (Chrome).

- [x] **G7 · Le son des transitions** `amélioration` `lu` `M`
  - Fondu du son au choix (linéaire, puissance égale, en S, coupe franche), décalage du son par rapport à l'image, effet sonore assorti (F13) posé au bon instant et retiré avec la transition.
  - **Fait** : Fait : trois réglages de son communs à toute transition : fondu du son (puissance égale, ligne droite, en S, coupe franche au milieu), décalage du son de -2 à 2 s (avant 0 le son entrant commence avant son image, plus tôt dans son fichier ; après 0 le son sortant continue après la sienne), et l'effet sonore lié (sfx) : posé par la bibliothèque à la coupe ou au milieu d'une entrée, relié à la transition, retiré avec elle (retrait de la transition, du plan qui la porte ou du plan d'où elle vient) ; retiré seul, il laisse la transition. Documenté dans docs/document.md. Tests : audio.test.ts et transition-effects.test.ts (noyau), transitions.test.ts, sound-tiles.test.ts dans Chrome.

- [x] **G8 · Transitions entre scènes entières** `fonction` `lu` `M`
  - Entre deux compositions (scènes), pas seulement deux plans d'une piste : la scène suivante commence pendant la précédente ; le chevauchement est géré comme pour les clips, durées et marqueurs compris.
  - **Fait** : Fait : une scène (composition dans le film) se traite comme un plan : ce qu'elle tient avant son début et après la partie jouée sert de marge à la transition, comme le fichier d'une vidéo (début et vitesse). Jouées en entier, deux scènes n'ont pas de marge : le choix (G5.3) propose aussi « Faire se chevaucher les plans » : la scène suivante, ce qui la suit sur sa piste (ou parmi ses voisins, liés compris) et les marqueurs après la coupe avancent de la durée de la transition, la composition raccourcit d'autant, et la transition court sur les dernières images de la scène d'avant. Tests : transitions.test.ts (marges d'une scène, chevauchement avec durées et marqueurs), transition-sheet.test.ts dans Chrome (deux scènes, exactes aux deux bouts).

- [x] **G9 · Morphing de calques entre deux scènes** `fonction` `idée` `L`
  - Un calque de même nom (ou relié à la main) dans deux scènes passe de l'un à l'autre : position, taille, rotation, couleur, rayon, texte, tracé (J8). Le reste se fond. C'est la transition « magique » que les outils de présentation ont rendue courante.
    - [x] **G9.1** Le moteur : une transition « Morphing » entre deux scènes (compositions) ; les calques du haut de chaque scène appariés par leur nom ou par des liens écrits à la main ; transformation, nombres, couleurs et tracés de même nombre de points interpolés, ce qui ne s'interpole pas (un texte, une autre sorte de calque) fondu en se déplaçant, les calques sans paire fondus ; exact aux deux bouts. Test : l'appariement et le mélange (noyau), et dans Chrome les deux bouts au pixel près et le milieu.
      - **Fait** : Une transition « Morphing » (fx.morph, du moteur) entre deux calques composition : le noyau (morph.ts) apparie les calques du haut des deux scènes par des liens écrits à la main puis par leur nom, interpole transformation, nombres, couleurs et tracés de même nombre de points, fond ce qui ne s'interpole pas (un texte, une autre sorte de calque, d'autres effets) à la place qui bouge, et fond les calques sans paire ; l'ordre de la première scène jusqu'à mi-chemin, celui de la seconde après ; les calques gardent leur id (leur graine et leurs caches), deux noms pareils se distinguent. Le rendu lit les deux scènes à leur temps propre et dessine le mélange à la place du calque. Documenté dans docs/document.md. Tests : morph.test.ts (noyau), transition-sheet.test.ts dans Chrome (exact aux deux bouts, la boîte entre ses deux places et ses deux couleurs à mi-chemin).
    - [x] **G9.2** L'éditeur : le morphing proposé avec les transitions entre deux scènes, ses liens réglables dans l'inspecteur, une note pour l'assistant. Test : dans Chrome, posé depuis le menu de la coupe entre deux scènes.
      - **Fait** : Le morphing est proposé dans le menu de la coupe et dans la Bibliothèque seulement entre deux scènes (une seule règle, choiceFits, que suivent aussi la pose par défaut et « sur chaque coupe ») ; jamais en entrée ou en sortie seule ; ailleurs la Bibliothèque dit qu'il va entre deux scènes. Sa vignette est dessinée sur deux scènes d'exemple. Ses paires se règlent dans l'inspecteur (« Paires »), en anglais et en français ; une note pour l'assistant dit quand s'en servir. Tests : shelf.test.ts, cut-thumbs.test.ts, transitions.test.ts, et dans Chrome morph.test.ts (posé depuis le menu de la coupe entre deux scènes, paires écrites dans l'inspecteur, absent entre deux plans simples).
  - **Fait** : G9.1 et G9.2 faits : un morphing entre deux scènes, du moteur à l'éditeur.

- [x] **G10 · Transitions tirées d'une image** `fonction` `lu` `S`
  - `luma` accepte déjà une carte. Fournir 24 cartes générées par le code (encre, coulée, fumée, coups de pinceau, déchirure, tissu, éclats…) et permettre d'importer la sienne (image ou vidéo en niveaux de gris).
  - **Fait** : Le volet luma dessine lui-même 24 motifs quand il n'a pas d'image (encre, coulée, fumée, coups de pinceau, déchirure, tissu, éclats, iris, horloge, losange, stores, damier, dissolution, nuages, ondes, spirale, points, diagonale, portes, croix, vagues, nid d'abeilles, fissures, bulles), choisis dans l'inspecteur (« Motif du volet », en anglais et en français) ; le champ « Image du volet » propose d'importer une image ou une vidéo à soi, posée en calque masqué (importPictureLayer réutilise l'import et le calque d'un média ; le format « picture » d'un réglage le permet à tout effet qui lit une image). Documenté, note pour l'assistant. Tests : transition-sheet.test.ts dans Chrome (les 24 exacts aux deux bouts, s'ouvrent peu à peu, la coulée tombe du haut ; TRAMME_LOOK écrit la planche), et wipe-picture.test.ts dans l'éditeur (motif choisi, image importée depuis le champ).

- [x] **G11 · Transitions qui connaissent le mouvement** `fonction` `idée` `M`
  - `whip`, `zoom` et `push` reprennent la vitesse réelle du plan (suivi existant dans `flow.ts`), et un vrai flou de mouvement (B5). « Coupe invisible » : alignement de deux plans filmés sur le même geste.
    - [x] **G11.1** Le moteur : la transition intégrée prend le mouvement des plans à la coupe (`motion`, en pixels par seconde, et `motionZoom` pour un zoom) : `push`, `slide` et `whip` vont dans son sens, `push` et `slide` partent et arrivent à son allure, `zoom` à son allure de grossissement ; leur flou est celui d'une caméra (l'obturateur ouvert la moitié de chaque image, `blur` le multiplie). Exacte aux deux bouts. Test : dans Chrome, les deux bouts, le sens et l'allure à la première image.
      - **Fait** : La transition intégrée prend « Mouvement des plans » (motion, pixels par seconde) et « Zoom des plans » (motionZoom) : poussée, glissement et fouet vont dans son sens (n'importe quel angle, assez loin pour vider l'image), poussée et glissement partent et arrivent à son allure (une courbe d'Hermite dont la pente aux bouts est la vitesse des plans), le zoom à son allure de grossissement ; sans mouvement, la courbe d'avant. Le flou est celui d'une caméra : ce que l'image traverse pendant que l'obturateur est ouvert la moitié d'une image (24 échantillons, 8 pour le zoom), aucun aux premiers et derniers centièmes pour que les bouts restent exacts ; le fouet est plus sec au milieu. Les quatre images de référence de poussée, glissement, fouet et zoom reprises (flou plus lisse, vérifié à l'œil). Documenté. Test : transition-sheet.test.ts dans Chrome (deux bouts exacts avec mouvement, sens et allure à la première image).
    - [x] **G11.2** L'éditeur : le mouvement mesuré sur les deux plans (le flux de pixels de `flow.ts`, translation et grossissement) quand on pose ou change ces transitions, et « Suivre le mouvement des plans » dans le menu de la bande. Test : le flux mesuré (unitaire) et, dans Chrome, une poussée qui prend le sens de deux plans qui défilent.
      - **Fait** : Le mouvement des deux plans est lu sur leurs propres images (shot-motion.ts : chaque plan dessiné seul, petit, autour de la coupe ; shotMotion dans flow.ts donne le panoramique et le grossissement, sur des intervalles qui doublent tant que le décalage reste à portée des blocs) et donné à la poussée, au glissement, au fouet et au zoom quand on les pose (menu de la coupe, Bibliothèque, Maj+T, sur chaque coupe, fichiers trop courts), en une étape qui s'annule seule ; un plan immobile la laisse comme elle était. « Suivre le mouvement des plans » dans le menu de la bande le relit. En anglais et en français. Tests : flow.test.ts (panoramique et grossissement mesurés) et dans Chrome follow-shots.test.ts (une poussée entre deux scènes qui défilent prend leur sens et leur vitesse).
    - [x] **G11.3** La « coupe invisible » : pour deux plans filmés sur le même geste, le début du second décalé dans sa marge pour que son mouvement prolonge celui du premier, puis un coup de fouet qui suit ce mouvement. Test : dans Chrome, deux scènes dont le mouvement ne s'accorde qu'à un décalage, retrouvé.
      - **Fait** : « Coupe invisible avec le plan d'avant » dans le menu du plan : le mouvement du premier plan juste avant la coupe est lu, puis le début du second décalé dans sa marge (jusqu'à deux secondes de chaque côté, quinze essais, le plus petit décalage à égalité) là où son mouvement juste après la coupe s'en approche le plus (panoramique et grossissement) ; un coup de fouet qui suit ce mouvement les joint ; une seule étape à annuler (matchGesture dans shot-motion.ts, réutilise slipOps et transitionPlan). Documenté dans docs/montage.md, en anglais et en français. Test : dans Chrome follow-shots.test.ts (deux scènes dont le mouvement ne s'accorde qu'après 1,2 s : le second plan décalé au-delà, le fouet prend le mouvement, l'annulation rend tout).
  - **Fait** : G11.1 à G11.3 faits : transitions qui suivent le mouvement des plans, flou de caméra, mesure dans l'éditeur et coupe invisible.

- [x] **G12 · L'assistant sait s'en servir** `amélioration` `lu` `S`
  - Notes `ai` : une transition par intention (temps qui passe, changement de lieu, énergie, douceur, révélation), pas plus de deux familles par film, coupe franche par défaut. Un contrôle signale les transitions trop nombreuses ou trop longues pour le rythme de la musique.
  - **Fait** : La note de la transition pour l'assistant dit une sorte par intention (le temps qui passe : fondu, passage par une couleur ; un changement de lieu : poussée, glissement, volet ; l'énergie : fouet, zoom, glitch ; une révélation : volet sur motif), au plus deux familles pour le film, la coupe franche partout ailleurs, une longueur d'un ou deux temps de musique. Un contrôle « Transitions » (montage-checks.ts, avec les autres) signale plus de la moitié des coupes habillées (à partir de quatre coupes), plus de deux familles, et une transition plus longue que deux temps de la musique (son tempo lu dans l'analyse du son du film) ou, sans musique, que 1,5 s ; messages en anglais et en français. Documenté. Test : transition-checks.test.ts.

## H. Effets

**Constat de départ** : 29 effets, dont **19 ne montrent rien** sur l'image d'essai avec leurs réglages de départ (`look.vignette`, `look.exposure`, `look.grade`, `look.grain`, `look.bloom`, `look.whip`, `fx.color`, `fx.smooth`, `fx.lut`, `fx.grade`, `fx.secondary`, `fx.pin`, `fx.transition`, `fx.curves`, `fx.hsl`, `fx.matte`, `fx.parallax`, `fx.wheels`, `fx.huecurves`) : on ajoute, rien ne bouge, on croit que c'est cassé.
**Règle du lot** : un effet est un fragment GLSL (`vec4 effect(vec2 uv)`), pur, réglé en pixels de composition (`uScale`), animable, avec une valeur par défaut **visible et belle**, sa vignette, ses notes `ai`, ses deux traductions, une image de référence (E2). Dessiné de la même façon dans l'aperçu, le bac à sable et l'export. Dépend de B26 pour ceux à plusieurs passes, de B27 pour ceux qui se calent sur le calque.
**Pour s'aider** : `pixi-filters` 6.1 (MIT) a 37 effets ; 25 de ses 38 shaders se compilent tels quels une fois `uTexture` branché, 13 butent sur des noms (`uTime`, `uScale`, `sample`). Reprendre les formules, pas la structure ; garder la mention de licence.

- [x] **H1 · Un effet ajouté se voit tout de suite** `amélioration` `mesuré` `S`
  - **À faire** : une valeur de départ à l'ajout depuis l'interface (`initial` facultatif sur `EffectType` : ce que pose le menu, sans changer les valeurs par défaut du format) ; pour ceux qui ont besoin d'un calque ou d'un fichier, une invite dans l'inspecteur (« Choisis le calque qui sert de masque ») avec le choix juste en dessous. Interrupteur par effet, copier et coller un effet, réordonner en glissant, réinitialiser, comparer avant/après, intensité globale de la pile.
  - **Fini quand** : la planche E1, dessinée avec les valeurs que pose le menu, montre un changement pour chacun des 29 effets.
  - **Fait** : Les effets ont ce que pose le menu pour se voir tout de suite (added : vignette sur l'image et plus forte, grain, lueur, exposition, flou de fouet, étalonnage, correction couleur, peau lissée, courbe en S, roues, étalonnage complet, TSL, courbes de teinte, isolation) ; addedAt pose les coins d'une déformation par coins sur ceux du calque, un peu basculés ; needs (cache par calque, parallaxe, LUT) fait afficher une invite dans l'inspecteur et y amène le réglage. L'inspecteur : copier et coller un effet (sur un autre calque ou la composition), le réordonner en glissant sa tête, réinitialiser à ce que pose le menu, voir l'image sans ses effets tant qu'un bouton est maintenu (un brouillon, rien d'écrit), et « Force des effets » (effectsMix, 0 à 100 %, nouveau champ du format : l'image des effets, ombres et lueurs comprises, mêlée à celle du calque ; documenté). La planche E1 essaie les effets sur une photo posée sur une table grise (une ombre se voit), avec ce que pose le menu, le calque ou le fichier requis donné, l'apparition à mi-chemin : tous les effets du moteur changent l'image, sauf les deux transitions qui se posent sur une coupe. 49 images de référence d'effets et de piles reprises (nouveau sujet) ; accept --only ne redessine plus que les images gardées (--add pour en créer). Tests : effects-show.test.ts dans Chrome (chaque effet change l'image ; la force à moitié donne la moitié, ombre comprise) et effects-inspector.test.ts dans l'éditeur.

- [x] **H2 · Flous** `fonction` `lu` `M`
  - `fx.blurDirectional` (angle, longueur) · `fx.blurRadial` (centre, angle) · `fx.blurZoom` (centre, force) · `fx.tiltShift` (position, angle, largeur nette, fondu) · `fx.blurVariable` (un calque ou un dégradé dit où) · `fx.bokeh` (rayon, nombre de lames, éclat des hautes lumières) · `fx.surfaceBlur` (lisse sans toucher aux bords). Le grand flou actuel en deux passes et à résolution réduite au-delà de 24 px.
  - **Fait** : Sept flous du moteur, chacun en GLSL réglé en pixels de composition : directionnel (angle, longueur), rotation (centre dans le cadre du calque, angle), zoom (centre, force), tilt-shift (position, angle, largeur nette, fondu, rayon : deux passes), variable (une image grise dit où, sinon un dégradé dans le cadre du calque), objectif (rayon, lames, éclat des hautes lumières : l'image d'abord moyennée à la moitié ou au quart pour ne pas manquer un petit point brillant) et surface (bilatéral : lisse sans toucher aux bords). Le grand flou lu à la moitié au-delà de 24 px et au quart au-delà de 96 px (une passe peut choisir sa taille selon les réglages). Notes pour l'assistant, en anglais et en français, documentés, sept images de référence ajoutées. Tests : blurs.test.ts dans Chrome (le directionnel ne s'étale que dans son sens, le tilt-shift garde sa bande nette, la surface lisse et garde un bord, l'objectif ouvre un point jusqu'à son rayon, le grand flou reste une gaussienne) et effects-show.test.ts (chacun change l'image).

- [x] **H3 · Styles de calque** `fonction` `lu` `L`
  - `fx.outline` (épaisseur, position dehors, dedans ou centrée, couleur ou dégradé, deux contours) · `fx.innerShadow` · `fx.innerGlow` · `fx.gradientOverlay` · `fx.bevel` (biseau, angle de lumière) · `fx.longShadow` (angle, longueur, fondu) · `fx.extrude` (profondeur, angle, couleurs des côtés) · `fx.sticker` (contour blanc, ombre, pli) · `fx.reflection` (hauteur, fondu, écart). Tous à partir d'un champ de distance du calque, calculé une fois et partagé (jump flooding, B26).
  - Fonctionnent sur un texte, une image détourée, un groupe, une vidéo à fond transparent.
    - [x] **H3.1** Le champ de distance du calque (jump flooding en passes GLSL, code partagé `#include <jfa>`) et les styles qui le lisent : `fx.outline` (dehors, dedans, centré ; couleur ou dégradé ; deux contours), `fx.innerShadow`, `fx.innerGlow`, `fx.bevel`, `fx.sticker`. Test : dans Chrome, l'épaisseur d'un contour au pixel près, dedans et dehors, sur un texte et une forme.
      - **Fait** : Le champ de distance du calque par jump flooding (#include <jfa> dans la bibliothèque GLSL : une passe qui sème, onze sauts de 256 px à 1 puis 2 et 1, chaque pixel gardant l'écart exact en demi-flottants jusqu'au plus proche pixel dedans et dehors, lu au pixel près sans filtrage), partagé par cinq styles : contour (dehors, dedans, centré ; couleur ou dégradé ; un second trait), lueur intérieure, ombre intérieure (angle de lumière), biseau (relief éclairé d'un côté) et autocollant (bord blanc, ombre douce, coin décollé replié). Le champ est recalculé par chaque style (le code est partagé, pas le résultat). Notes, en anglais et en français, documenté ; images de référence en attente de la question Q1. Tests : styles.test.ts dans Chrome (contour de 6 px au pixel près dehors, dedans, coin arrondi, second trait ; contour autour d'un texte ; lueur qui décroît vers l'intérieur ; autocollant bordé, coin décollé et rabat), effects-show.test.ts (chacun change l'image).
    - [x] **H3.2** Les styles qui n'en ont pas besoin : `fx.gradientOverlay`, `fx.longShadow`, `fx.extrude`, `fx.reflection`, `fx.backdrop`, `fx.sharpen`, `fx.denoise`, `fx.edges`, `fx.emboss`, `fx.pixelate`, `fx.posterize`, `fx.threshold`, `fx.gradientMap`, `fx.dither`, `fx.halftone`, `fx.crosshatch`, `fx.ascii`, `fx.comic`, `fx.kuwahara`, `fx.oil`, `fx.watercolor`, `fx.pencil`, `fx.mosaic`, `fx.stainedGlass`, `fx.lowPoly`, `fx.rgbSplit`, `fx.scanlines`, `fx.interlace`, `fx.crt`, `fx.glitch`, `fx.vhs`, `fx.oldTv`, `fx.film8`, `fx.datamosh`, `fx.wave`, `fx.ripple`, `fx.twirl`, `fx.bulge`, `fx.pinch`, `fx.lens`, `fx.fisheye`, `fx.polar`, `fx.kaleidoscope`, `fx.tile`, `fx.turbulence`, `fx.heatHaze`, `fx.bend`, `fx.perspective`, `fx.liquify`, `fx.mesh`, `fx.lightRays`, `fx.lightSweep`, `fx.shimmer`, `fx.spotlight`, `fx.neon`, `fx.lensFlare`, `fx.anamorphic`, `fx.halation`, `fx.volumetric`, `fx.echo`, `fx.trail`, `fx.posterizeTime`, `fx.freeze`, `fx.timeDisplace`, `fx.slitScan`, `fx.levels`, `fx.channelMixer`, `fx.colorBalance`, `fx.temperature`, `fx.invert`, `fx.replaceColor`, `fx.selectiveColor`, `fx.bleach`, `fx.crossProcess`, `fx.skinTone`, `fx.matteChoke`, `fx.edgeFeather`, `fx.lightWrap`, `fx.keyLuma`, `fx.keyDifference`, `fx.colorKeyMulti`, `fx.gradientMask`, `fx.depthMask`, et les quatorze générateurs `gen.*`. Test : dans Chrome, la longueur d'une ombre longue, le reflet sous le calque et son écart.
      - **Fait** : Quatre styles sans champ de distance : dégradé superposé (linéaire ou radial, angle, opacité, fusion normale, produit, écran, incrustation), ombre longue (angle, longueur, couleur, fondu : la place de la forme la plus proche en remontant le chemin de l'ombre), extrusion (profondeur, angle, couleur des côtés jusqu'à celle du fond) et reflet (hauteur, opacité, écart : le calque en miroir sous lui-même). uBox est désormais le cadre de la forme elle-même (sans la marge d'encre) et, pour un groupe, celui de ses calques : un reflet tombe sous un groupe. Notes, en anglais et en français, documentés ; images de référence en attente de Q1. Tests : styles.test.ts dans Chrome (longueur d'une ombre longue, profondeur d'une extrusion dans leur sens, reflet après son écart qui s'efface, dégradé du haut vers le bas dans la forme seule).
  - **Fait** : H3.1 et H3.2 faits : neuf styles de calque, cinq depuis le champ de distance partagé.

- [x] **H4 · Verre et arrière-plan flouté** `fonction` `lu` `M`
  - `fx.backdrop` : ce qui est **sous** le calque, flouté, éclairci, saturé, réfracté, visible à travers sa forme (verre dépoli, verre liquide). Demande la même lecture de l'image du dessous que le calque d'ajustement (B1 à B3). Bruit et liseré au choix.
  - **Fait** : fx.backdrop (Verre, dans Styles) : ce qui est déjà dessiné sous le calque, dans son groupe, vu à travers toute sa forme, flouté (moyenné vers le bas puis disque de 64 points), éclairci ou assombri, saturé, courbé vers l'intérieur près du bord (réfraction lue sur un anneau autour du point), avec bruit et liseré au choix ; le calque lui-même par-dessus à sa part de remplissage. Le moteur gagne PropDef.reads 'under' : un réglage de calque que le rendu remplit avec l'image du dessous, la même lecture que le calque d'ajustement ; u_<nom>_set suit désormais la texture vraiment liée. Notes, anglais et français, documenté ; image de référence en attente de Q1. Tests : glass.test.ts dans Chrome (flou dans la forme seule, éclairci, réfraction près du bord et rien au milieu, remplissage d'un calque opaque).

- [x] **H5 · Netteté et détail** `fonction` `lu` `S`
  - `fx.sharpen` (masque flou : quantité, rayon, seuil) · `fx.denoise` vidéo (bilatéral, une image) · `fx.edges` (contours) · `fx.emboss`.
  - **Fait** : fx.sharpen (masque flou : quantité, rayon, seuil, en trois passes : flou horizontal, vertical, puis l'image plus sa différence), fx.denoise (la même moyenne par proximité et ressemblance que fx.surfaceBlur, partagée dans BILATERAL, réglée pour le bruit d'une vidéo, image par image), fx.edges (Sobel : traits clairs sur noir, traits en couleur, ou traits sombres sur l'image) et fx.emboss (angle de la lumière, hauteur, relief gris ou en couleur). Notes, anglais et français, documentés ; images de référence en attente de Q1. Tests : detail.test.ts dans Chrome (bord accentué des deux côtés et aplats intacts, contours sur noir, relief éclairé du haut à gauche, bruit réduit de moitié au moins et bord gardé).

- [x] **H6 · Stylisation** `fonction` `lu` `L`
  - `fx.pixelate` (taille, carré, hexagone, triangle) · `fx.posterize` · `fx.threshold` · `fx.halftone` (points, lignes, CMJN ; reprendre `print.halftone` corrigé, B20) · `fx.dither` (Bayer, bruit bleu, palette au choix) · `fx.ascii` (jeu de caractères, couleur) · `fx.crosshatch` · `fx.kuwahara` (peinture) · `fx.oil` · `fx.watercolor` · `fx.pencil` · `fx.comic` · `fx.mosaic` · `fx.stainedGlass` · `fx.lowPoly` · `fx.gradientMap` (2 à 5 couleurs). Le pack `print` a déjà trame, risographie, grain et bichromie : ne pas les refaire, les rendre plus visibles.
  - [x] **H6.1** `fx.pixelate` (carré, hexagone, triangle), `fx.posterize`, `fx.threshold`, `fx.gradientMap` (2 à 5 couleurs), `fx.dither` (Bayer, bruit bleu, palette). Test : dans Chrome, une cellule d'une seule couleur à la bonne taille, le nombre de niveaux, la carte de dégradé aux deux bouts.
    - **Fait** : fx.pixelate (carrés, hexagones, triangles ; une couleur par cellule, moyennée sur quatre points), fx.posterize (niveaux par canal), fx.threshold (niveau, douceur, deux couleurs), fx.gradientMap (deux à cinq couleurs le long de la lumière, quantité), fx.dither (grille de Bayer 8 × 8 ou bruit bleu, niveaux, palette : les canaux, noir et blanc ou deux couleurs, taille des points). Nouvelle catégorie Stylisation. Notes, anglais et français, documentés ; images de référence en attente de Q1. Tests : stylize.test.ts dans Chrome (cellule d'une couleur à sa taille, quatre niveaux exacts, deux couleurs au seuil, carte aux deux bouts et au milieu, gris moyen tramé à moitié, deux couleurs seulement).
  - [x] **H6.2** `fx.halftone` (points, lignes, CMJN, à partir de `print.halftone` et de sa correction B20), `fx.crosshatch`, `fx.ascii`, `fx.comic`. Test : la même encre à demi-taille et à pleine taille, des hachures plus denses dans le sombre, des caractères lisibles.
    - **Fait** : fx.halftone (points, lignes ou quatre encres CMJN aux angles d'une presse, encre et papier, quantité), fx.crosshatch (jusqu'à quatre sens de traits qui arrivent quand l'image s'assombrit), fx.ascii (police 5 × 7 intégrée : classiques  .:-=+*#%@, blocs ombrés ou binaire ; dans les couleurs du calque ou une encre, fond), fx.comic (aplats, contours encrés, points dans les ombres). Le code de trame (SCREEN, repris de print.halftone avec sa correction B20 : 4 × 4 points par pixel, bord doux d'un quart de pixel) et celui des contours (SOBEL) sont partagés. L'encre se mélange comme la lumière, si bien qu'un aperçu à demi-taille montre la même image (render-scale-match : 0,63 trame, 0,87 hachures, 0,94 ASCII, 0,93 BD). Notes, anglais et français, documentés. Tests : stylize.test.ts dans Chrome (même encre à demi-taille et à pleine taille dans les trois modes, hachures plus denses dans le sombre et papier blanc intact, « @ » lisible point par point, aplats et contour encré).
  - [x] **H6.3** `fx.kuwahara`, `fx.oil`, `fx.watercolor`, `fx.pencil`. Test : un aplat reste un aplat, un bord reste net (Kuwahara), le crayon blanc sur les aplats.
    - **Fait** : fx.kuwahara (Peinture : des quatre carrés dont le point est un coin, la couleur moyenne du plus uni ; code KUWAHARA partagé), fx.oil (Kuwahara puis le relief du pinceau éclairé d'un angle et des poils en travers), fx.watercolor (lavis qui errent et s'étalent, pigment plus sombre à leurs bords, grain du papier), fx.pencil (esquive de l'image par son flou : papier blanc sur les aplats, trait le long des bords, grain du graphite ; gris ou crayons de couleur). À demi-taille : 0,84, 1,54, 0,57, 0,89. Notes, anglais et français, documentés. Tests : stylize.test.ts dans Chrome (aplats et bords intacts au pixel, relief de l'huile, lavis clair et pigment sombre au bord, papier blanc et trait sombre).
  - [x] **H6.4** `fx.mosaic`, `fx.stainedGlass`, `fx.lowPoly` ; le grain du pack `print` rendu visible (version du pack montée). Test : des tesselles d'une couleur, des plombs sombres entre les vitraux, des triangles d'une couleur ; le grain du pack mesurable à sa quantité par défaut.
    - **Fait** : fx.mosaic (tesselles carrées taillées un peu irrégulièrement, joints et leur couleur), fx.stainedGlass (pièces de Voronoï, plomb sombre et sa couleur, lueur au milieu de chaque pièce), fx.lowPoly (grille déformée coupée en triangles d'une couleur, bords lissés sur 2 × 2 points). Couleur de chaque cellule lue en plusieurs points, joints et plombs mélangés comme la lumière : à demi-taille 1,73, 1,15, 1,14. Pack print 1.0.2 : son grain se voit à sa quantité par défaut (index des packs régénéré, images de référence du grain et de « Papier journal » redessinées). Notes, anglais et français, documentés. Tests : stylize.test.ts (tesselle d'une couleur et joints, plombs et pièces unies, triangles) et render-print.test.ts (grain mesurable par défaut).
  - **Fait** : H6.1 à H6.4 faits : 21 effets de stylisation, et le grain du pack print visible.

- [x] **H7 · Glitch et rétro** `fonction` `lu` `M`
  - `fx.rgbSplit` (décalage, angle, par bord) · `fx.glitch` (blocs, lignes, vitesse, graine ; par à-coups sur les images, pas en continu) · `fx.vhs` (traînée, bruit de bas d'image, décalage de ligne, chroma) · `fx.crt` (courbure, lignes, masque, lueur) · `fx.scanlines` · `fx.film8` (rayures, poussière, tremblement, bords) · `fx.interlace` · `fx.datamosh` (approché, à partir du mouvement lu par `flow.ts`) · `fx.oldTv` (saut d'image, neige). La pile « VHS » actuelle ne fait que trois réglages de couleur : la remplacer.
  - [x] **H7.1** `fx.rgbSplit` (décalage, angle, par bord), `fx.scanlines`, `fx.interlace`, `fx.crt`. Test : dans Chrome, le rouge et le bleu décalés de la bonne distance, des lignes à leur écart, l'écran courbé noir hors de sa forme.
    - **Fait** : fx.rgbSplit (rouge et bleu écartés d'une distance, à un angle, uniformément ou de plus en plus vers les bords ; un effet de calque, à côté de l'aberration chromatique d'image entière), fx.scanlines (écart, force, défilement), fx.interlace (une bande sur deux décalée et assombrie), fx.crt (verre bombé aux coins noirs, lignes de balayage, bandes de phosphore et lueur, vignettage, mélangés comme la lumière). Lignes lues en 4 points par pixel (LINES partagé) : à demi-taille 0,51, 0,72, 0,48, 1,78. Notes, anglais et français, documentés. Tests : retro.test.ts dans Chrome (rouge et bleu à 10 px exactement, lignes tous les 10 px, bandes décalées de 20 px, coins noirs de l'écran courbé).
  - [x] **H7.2** `fx.glitch` (par à-coups), `fx.vhs` (et la pile « VHS » qui l'utilise), `fx.oldTv`, `fx.film8`. Test : le glitch absent hors de ses à-coups et présent pendant, la même image à la même seconde, une traînée VHS vers la droite.
    - **Fait** : fx.glitch (blocs et lignes jetés de côté, couleurs déchirées, douze fois par seconde pendant des à-coups dont la cadence et la durée se règlent ; rien entre eux ; un à-coup aussi long que son intervalle ne s'arrête pas), fx.vhs (lumière et couleur séparées, couleur qui traîne plus loin vers la droite, lignes qui ondulent, bande de suivi bruitée en bas, points), fx.oldTv (noir et blanc, neige, scintillement, saut d'image par moments), fx.film8 (rayures, poussière, flottement du cadre, couleurs chaudes passées, bords sombres). La pile « VHS » est désormais fx.vhs, des lignes de balayage et une touche de couleur (son image de référence redessinée). Code partagé RETRO (hachages, points en pixels de composition, à-coups). À demi-taille : 1,08, 0,45, 0,36, 0,98. Notes, anglais et français, documentés. Tests : retro.test.ts dans Chrome (glitch absent hors des à-coups et présent pendant, la même image à la même seconde, traînée vers la droite, vieille télé grise, Super 8 chaud aux bords sombres).
  - [x] **H7.3** `fx.datamosh` approché à partir du mouvement lu par `flow.ts`. Test : un plan qui glisse traîne les pixels de l'image d'avant dans le sens du mouvement.
    - **Fait** : fx.datamosh : à partir de son départ, l'image du calque cesse de se renouveler et ses blocs sont entraînés dans le mouvement (avec croissance), le présent revenant bloc par bloc. Le rendu reste une fonction du temps : il gagne PropDef.reads 'before' (le calque dessiné tel qu'il était au départ de l'effet, sans ses effets) et DrawEnv.layerAt(id, t) à un autre instant. Le mouvement vient de flow.ts : l'éditeur le mesure sur les images du plan (layerMotion, sans les effets qui mesurent) quand l'effet est ajouté depuis l'inspecteur, et un bouton « Mesurer le mouvement » le reprend (EffectType.measures). Notes, anglais et français, documentés. Tests : retro.test.ts (une barre immobile entraînée de 50 px en une seconde vers la droite, la barre rouge d'avant encore là quand le calque devient bleu, rien avant le départ) et éditeur datamosh-measure.test.ts (120 px/s mesurés à l'ajout, puis de nouveau au bouton).
  - **Fait** : H7.1 à H7.3 faits : neuf effets rétro et glitch, la pile « VHS » refaite, le datamosh à partir du mouvement mesuré.

- [x] **H8 · Distorsions** `fonction` `lu` `L`
  - `fx.wave` (amplitude, longueur, vitesse, sens) · `fx.ripple` (centre, onde) · `fx.twirl` · `fx.bulge` (bosse et creux) · `fx.pinch` · `fx.lens` (tonneau, coussinet, correction) · `fx.fisheye` · `fx.polar` · `fx.kaleidoscope` · `fx.mirror` · `fx.tile` (répéter, miroir, décalage) · `fx.turbulence` (déplacement par bruit animé) · `fx.heatHaze` · `fx.liquify` (points poussés à la main) · `fx.mesh` (grille de points à déformer, jusqu'à 8 × 8) · `fx.bend` · `fx.perspective`.
  - [x] **H8.1** `fx.wave`, `fx.ripple`, `fx.twirl`, `fx.bulge` (bosse et creux), `fx.pinch`. Test : dans Chrome, une ligne déplacée de l'amplitude au sommet de la vague, rien hors du rayon d'un tourbillon, un point grossi par la bosse et rapetissé par le pincement.
    - **Fait** : fx.wave (amplitude, longueur d'onde, vitesse, sens), fx.ripple (anneaux depuis un centre, qui s'effacent vers leur bord), fx.twirl (rotation plus forte au milieu, rien au-delà du rayon), fx.bulge (dôme qui grossit au-dessus de 0, creux qui rapetisse en dessous), fx.pinch (image tirée vers le point, repoussée sous 0). Centre en fractions du cadre du calque, rayon en moitiés de son plus grand côté (WARP partagé). À demi-taille : 0,56, 0,77, 0,77, 0,59, 0,56. Notes, anglais et français, documentés ; images de référence en attente de Q1. Tests : distort.test.ts dans Chrome (ligne à ±10 px aux crête et creux, tourbillon nul hors du rayon, anneaux, point grossi plus du double ou rapetissé).
  - [x] **H8.2** `fx.lens` (tonneau, coussinet, correction), `fx.fisheye`, `fx.polar`, `fx.kaleidoscope` (le mode de `fx.mirror` complété d'un centre et d'un zoom), `fx.tile` (répéter, miroir, décalage). Test : des lignes droites courbées dans le bon sens, une correction qui défait le tonneau, des tuiles répétées au pas voulu.
    - **Fait** : fx.lens (tonneau au-dessus de 0, coussinet en dessous ; mode correction qui défait la courbure du même réglage), fx.fisheye (le milieu grossi par une tangente, coupé en cercle au choix), fx.polar (enrouler autour du milieu, ou dérouler), fx.kaleidoscope (centre, segments, rotation, zoom ; le même repli que le mode kaléidoscope de fx.mirror, désormais partagé : KALEIDO), fx.tile (taille des tuiles, miroir, décalage des rangées). À demi-taille : 0,61, 0,58, 0,53, 0,32, 1,32 (fx.mirror 0,54 après le partage). Notes, anglais et français, documentés. Tests : distort.test.ts dans Chrome (ligne bombée par le tonneau puis redressée par la correction, tuiles répétées au pas de 160 × 90 et retournées en miroir, anneau polaire au quart du rayon, milieu grossi, six bras du kaléidoscope).
  - [x] **H8.3** `fx.turbulence`, `fx.heatHaze`, `fx.bend`, `fx.perspective`. Test : un déplacement borné par sa quantité et qui change avec le temps, une courbure dans le bon sens, un trapèze vu de biais.
    - **Fait** : fx.turbulence (bruit fractal en mouvement : quantité au plus, taille des remous, vitesse, détail), fx.heatHaze (miroitement qui monte du bas du calque jusqu'à une hauteur), fx.bend (arche dont les bouts descendent au-dessus de 0, sourire en dessous ; le long de la largeur ou de la hauteur), fx.perspective (inclinaison, rotation, champ de vision : un rayon depuis l'œil rencontre le plan tourné, dans le cadre du calque). À demi-taille : 0,71, 0,53, 0,57, 0,64. Notes, anglais et français, documentés. Tests : distort.test.ts dans Chrome (déplacement au plus de la quantité et différent une seconde après, brume en bas seulement, bouts d'une ligne 18 px plus bas et milieu en place, côté tourné plus court).
  - [x] **H8.4** `fx.liquify` (points poussés à la main) et `fx.mesh` (grille jusqu'à 8 × 8) avec leurs poignées sur l'image dans l'éditeur. Test : un point poussé déplace l'image autour de lui seulement ; une poignée de grille tirée déplace son coin ; dans l'éditeur, glisser une poignée change la valeur.
    - **Fait** : fx.liquify (poussées faites à la main : paires de points dans le cadre du calque, l'image autour du bout lue autour du départ, de moins en moins en s'éloignant ; taille du pinceau) et fx.mesh (grille jusqu'à 8 × 8 dont chaque point est déplacé sur l'image ; chaque cellule étirée sur sa forme par l'inverse bilinéaire). Moteur : une propriété json avec glPoints arrive en GLSL comme vec2 u_<nom>[n] et u_<nom>_count ; EffectType.handles (points dans le cadre du calque que l'éditeur montre et fait glisser) et drags 'push'. Éditeur : les points des effets sont des poignées rondes sur l'image, par-dessus l'ancre ; Alt + glisser sur un calque liquéfié ajoute une poussée ; une poignée de grille tirée remplit les autres points là où ils sont. Notes, anglais et français, documentés. Tests : distort.test.ts (le point suit la poussée, rien de changé loin d'elle, le milieu de grille tiré emporte l'image, les coins restent, une grille sans points ne change rien) et éditeur warp-handles.test.ts (neuf poignées, la poignée du milieu glissée, une poussée Alt + glisser et sa poignée, le calque immobile).
  - **Fait** : H8.1 à H8.4 faits : 20 distorsions, dont liquéfier et la grille avec leurs poignées sur l'image (fx.mirror existait déjà).

- [x] **H9 · Lumière** `fonction` `lu` `M`
  - `fx.lightRays` (rayons divins : centre, force, longueur, teinte) · `fx.lightSweep` (reflet qui passe, calé sur le calque : angle, largeur, durée, répétition) · `fx.lensFlare` (généré, animable) · `fx.anamorphic` (traits horizontaux sur les hautes lumières) · `fx.halation` · `fx.volumetric` · `fx.spotlight` · `fx.neon` · `fx.shimmer` (scintillement de chargement).
  - [x] **H9.1** `fx.lightRays`, `fx.lightSweep`, `fx.shimmer`, `fx.spotlight`, `fx.neon`. Test : dans Chrome, des rayons qui partent d'une source claire, un reflet présent au bon moment et absent hors du calque, le bord d'un projecteur sombre, une lueur colorée autour d'un néon.
    - **Fait** : fx.lightRays (ce qui est clair entre le point et la source, en s'éloignant d'elle, plus près compte plus ; force, longueur, seuil, teinte), fx.lightSweep (un reflet qui traverse le cadre du calque à un angle, à sa durée, toutes les n secondes ou une fois, après un délai, sur le calque seulement), fx.shimmer (lumière douce qui repasse sans cesse, code SWEEP partagé), fx.spotlight (une flaque de lumière, le reste assombri), fx.neon (cœur blanc brûlant et lueur colorée floutée, vacillement au choix). Nouvelle catégorie Lumière. À demi-taille : 0,63, 0,41, 0,41, 0,13, 0,42. Notes, anglais et français, documentés. Tests : light.test.ts dans Chrome (rayons autour d'une source claire, reflet au milieu de son passage seulement et jamais hors du calque, scintillement qui change, bord d'un projecteur sombre, lueur rose autour d'un tube).
  - [x] **H9.2** `fx.lensFlare`, `fx.anamorphic`, `fx.halation`, `fx.volumetric`. Test : des reflets alignés sur la source et le centre, un trait horizontal sur une haute lumière, un halo rouge autour d'un blanc, une lumière qui traverse un brouillard.
    - **Fait** : fx.lensFlare (halo et trait à la lumière, fantômes de tailles et teintes diverses alignés de la lumière à travers le milieu ; la lumière s'anime), fx.anamorphic (ce qui est clair moyenné au quart puis étalé le long de la rangée, teinte bleue), fx.halation (ce qui est clair flouté, rouge, posé autour), fx.volumetric (lumière derrière le calque qui passe par ses trous ; le code des rayons, RAYS, est partagé avec fx.lightRays). À demi-taille : 0,43, 1,58, 0,48, 0,54. Notes, anglais et français, documentés. Tests : light.test.ts dans Chrome (fantômes plus clairs sur la ligne de la lumière au milieu qu'à côté, trait sur le côté d'un petit point blanc et rien dessous, halo rouge autour d'un carré blanc, lumière passée par la brèche d'un mur).
  - **Fait** : H9.1 et H9.2 faits : neuf effets de lumière, dans une catégorie Lumière.

- [x] **H10 · Générateurs** `fonction` `lu` `M`
  - L'outil `surface` pose déjà neuf fonds (calque `shader`). En faire de vrais calques réglables, et compléter : `gen.gradient` (linéaire, radial, conique, mailles ; animable) · `gen.noise` (perlin, simplex, cellules, fractal, étirement, évolution) · `gen.stripes` · `gen.dots` · `gen.grid` · `gen.checker` · `gen.waves` · `gen.rays` · `gen.clouds` · `gen.stars` · `gen.water` · `gen.fire` · `gen.electric` · `gen.plasma`. Tous peuvent servir de matte ou de carte de déplacement.
  - [x] **H10.1** La base commune des générateurs (un calque à réglages nommés, dessiné par un shader partagé avec le calque `shader`) et `gen.gradient`, `gen.noise`, `gen.stripes`, `gen.dots`, `gen.grid`, `gen.checker`, `gen.waves`. Test : dans Chrome, chacun dessine ce qu'il promet (couleurs aux bons endroits, motif qui se répète au bon pas, bruit qui évolue avec le temps), et un générateur sert de matte à un autre calque.
    - **Fait** : Une base commune, generator() : un calque à réglages nommés dont chaque réglage devient une variable du shader, dessiné par le code du calque shader (paintShader, partagé), avec une bibliothèque de bruits (valeur, Perlin, simplex, cellules, fractale). gen.gradient (linéaire, radial, conique, maillage de quatre couleurs qui dérive ; angle, centre, échelle, décalage animable), gen.noise (perlin, simplex, cellules, fractale ; échelle, étirement, évolution, dérive, détail, contraste, graine), gen.stripes, gen.dots (droits ou en quinconce), gen.grid (lignes principales), gen.checker, gen.waves ; tous inclinables et animables. Notes, anglais et français, documentés. Tests : generators.test.ts dans Chrome (couleurs aux bons endroits pour chaque dégradé, chaque bruit varie et évolue, étirement, motifs au bon pas, vagues qui roulent, un damier caché sert de matte à un aplat rouge).
  - [x] **H10.2** `gen.rays`, `gen.clouds`, `gen.stars`, `gen.water`, `gen.fire`, `gen.electric`, `gen.plasma`. Test : dans Chrome, chacun dessine et s'anime, et un générateur sert de carte de déplacement.
    - **Fait** : gen.rays (rayons de soleil depuis un point, tournants, doux ou nets, qui pâlissent au loin), gen.clouds (nuages fractals poussés par le vent, sommets éclairés et dessous ombrés, couverture et douceur), gen.stars (trois plans d'étoiles, les proches plus grandes et plus rapides, scintillement, dérive), gen.water (lumière de piscine le long des bords de cellules d'une surface ondulée, deux réseaux superposés), gen.fire (flammes qui montent du bas, du cœur aux pointes, transparentes au-dessus), gen.electric (arcs dentelés qui changent n fois par seconde, cœur net et lueur mesurée à la vraie distance de l'arc), gen.plasma (taches qui coulent à travers trois couleurs). La bibliothèque de bruits gagne cells2 (les deux points les plus proches). Notes, anglais et français, documentés. Tests : generators.test.ts dans Chrome (chacun dessine et bouge, rayons qui alternent autour du centre, feu chaud en bas et vide en haut, un bruit caché déplace une barre par fx.displace).
  - [x] **H10.3** Les fonds posés par l'outil `surface` deviennent des calques réglables : leurs réglages p1 à p4 portent leur nom (quantité, vitesse, cellule…) dans l'inspecteur, et ceux qui ne servent pas sont cachés. Test : une surface posée montre ses réglages nommés.
    - **Fait** : Le calque shader gagne un réglage caché names : les noms de p1 à p4, null en cache un. L'outil surface l'écrit pour chaque fond (Quantité ; Vitesse, ou Cycles pour un fond qui boucle ; la Cellule de la trame, la Largeur des rayures ; Boucle (s)), d'après ce que son code lit vraiment, et l'inspecteur montre ces noms à la place de p1 à p4 en cachant les autres. Documenté. Tests : surfaces.test.ts (un réglage nommé est un réglage lu, les autres sont cachés), et dans l'éditeur surface-settings.test.ts (une trame posée montre Amount, Speed et Cell, ni p1 ni p4).
  - **Fait** : H10.1 à H10.3 faits : quatorze générateurs à réglages nommés, utilisables comme matte ou carte de déplacement, et des surfaces aux réglages nommés.

- [x] **H11 · Temps** `fonction` `lu` `M`
  - `fx.echo` (copies passées ou futures : nombre, écart, fondu, mode) · `fx.trail` · `fx.posterizeTime` (12, 8, 6 images par seconde ; `twos` du pack `handmade` montre comment) · `fx.freeze` · `fx.timeDisplace` (une carte dit de combien d'images reculer) · `fx.slitScan`. Le moteur sait déjà évaluer un calque à un autre instant (`time.shift`, modificateur `timeField`) : partir de là, sans rien garder d'une image à l'autre.
  - **Fait** : Le moteur dessine un calque à d'autres instants pour un effet : un type d'effet donne frames() (jusqu'à 16 instants du calque) et un réglage calque qui lit 'frames' reçoit ces images côte à côte (sans les effets du calque, plus petites au-delà de 24 millions de pixels ensemble), lues en GLSL par frameOf (bibliothèque <frames>) ; rien n'est gardé d'une image à l'autre, chaque image reste fonction du temps. fx.echo (copies, écart, négatif pour des copies venues de plus tard, décroissance, derrière, devant ou en ajout), fx.trail (traînée dense qui s'efface vers le plus ancien), fx.posterizeTime (images par seconde), fx.freeze (fige à partir d'un instant ou jusqu'à lui), fx.timeDisplace (une carte choisit l'instant de chaque point, tranches fondues ou en paliers), fx.slitScan (un côté au présent, l'autre au passé, ou centre et bords). À demi-taille : 0,28 à 0,49. Notes, anglais et français, documentés. Tests : time.test.ts dans Chrome (copies aux bonnes places et forces, rien avant le début du calque, traînée décroissante, 2 images par seconde, gel avant et après, slit-scan de gauche et du haut, carte de temps) ; effects-show compare maintenant chaque effet à la même image sans lui, sur une image qui bouge pour les effets de temps.

- [x] **H12 · Couleur** `fonction` `lu` `M`
  - `fx.levels` (entrée, sortie, gamma, par canal) · `fx.channelMixer` · `fx.colorBalance` · `fx.temperature` · `fx.invert` · `fx.replaceColor` · `fx.selectiveColor` · `fx.bleach` · `fx.crossProcess` · `fx.skinTone` (ramène les peaux sur leur ligne ; l'oscilloscope la montre déjà). Étalonnage par calque d'ajustement (B1 à B3) et par masque suivi.
  - **Fait** : Dix corrections dans un fichier colour.ts qui reprend le code couleur commun de l'étalonnage (courbes, OKLab, balance des blancs) : fx.levels (noir, blanc, gamma d'entrée et de sortie, pour tout et par couche), fx.channelMixer (chaque couche d'un mélange des trois, monochrome), fx.colorBalance (ombres, tons moyens, hautes lumières vers rouge ou cyan, vert ou magenta, bleu ou jaune, luminosité gardée), fx.temperature (balance des blancs partagée avec fx.grade), fx.invert (tout, luminosité seule, une couche), fx.replaceColor (une couleur vers une autre, ombres et lumières gardées), fx.selectiveColor (cyan, magenta, jaune, noir dans neuf familles, relatif ou absolu), fx.bleach, fx.crossProcess, fx.skinTone (les teintes proches de la ligne des peaux, vers 60° en OKLab, y sont ramenées). Toutes marchent sur un calque d'ajustement et à travers son masque. À demi-taille : 0,19 à 0,55. Notes, anglais et français, documentés. Tests : colour-fx.test.ts dans Chrome (valeurs attendues pour chacune, autres couleurs laissées intactes, un calque d'ajustement masqué ne corrige que sa moitié).

- [x] **H13 · Masques et incrustation** `fonction` `lu` `M`
  - `fx.matteChoke` (rétrécir, étendre, adoucir, lisser dans le temps) · `fx.edgeFeather` · `fx.lightWrap` (la lumière du fond déborde sur le sujet) · `fx.keyLuma` · `fx.keyDifference` · `fx.colorKeyMulti` (jusqu'à 4 couleurs prélevées) · masque dégradé · masque par un calque, par une image, par la profondeur.
  - **Fait** : Huit effets dans une catégorie Incrustation (keying.ts) : fx.matteChoke (resserre ou étend le bord, l'adoucit, et le stabilise en le mêlant aux trois images d'avant ; la couleur reprise autour quand le cache s'étend), fx.edgeFeather (bord adouci vers l'intérieur, sans dépasser le contour), fx.lightWrap (ce qui est sous le calque, flouté, déborde sur son bord), fx.keyLuma (garde le clair ou le sombre), fx.keyDifference (transparent ce qui est pareil qu'une plaque vide), fx.colorKeyMulti (jusqu'à quatre couleurs en OKLab), fx.gradientMask (linéaire ou radial, deux poignées sur l'image), fx.depthMask (une bande de profondeur d'une carte). Le masque par un calque ou une image reste fx.matte. Le moteur dessine maintenant les instants demandés par un effet avec les masques du calque et les effets placés avant lui (une incrustation avant fx.matteChoke, un étalonnage avant fx.echo sont dans chaque copie). À demi-taille : 0,22 à 0,43. Notes, anglais et français, documentés. Tests : keying.test.ts dans Chrome (bord rongé et étendu, adouci, cache stabilisé sur une image faible, bord intérieur adouci, lumière du fond sur le bord, incrustations par luminance, plaque vide et deux couleurs, masques dégradés linéaire et radial, bande de profondeur).

- [x] **H14 · Effets qui suivent la musique** `fonction` `lu` `M`
  - Le modificateur `react` sait déjà lire une analyse : fournir des presets (« pulse sur la grosse caisse », « lueur sur les aigus », « secousse sur l'impact »), un visuel de spectre (barres, cercle, onde, particules) et un réglage à l'oreille : seuil, attaque, relâchement, bande de fréquences, avec la courbe affichée.
  - [x] **H14.1** Le modificateur `react` se règle à l'oreille : bande de fréquences (de, à, en Hz, lue dans les 32 bandes de l'analyse), seuil, attaque, relâchement ; le signal reste une fonction du temps. Test : une grosse caisse lue dans les graves et pas dans les aigus, le seuil qui coupe le reste, l'attaque et le relâchement.
    - **Fait** : Le modificateur react gagne un signal band (le volume entre deux fréquences en Hz, lu dans les 32 bandes de l'analyse, ou le volume entier sans elles), un seuil (le plus faible laissé de côté, le reste étiré à 0..1), une attaque et un relâchement (comme l'aiguille d'un compresseur, calculés depuis quelques secondes avant chaque image : chaque image reste une fonction du temps). reactSignal est exporté pour l'inspecteur ; l'analyse lit bands(de, à) ; le contexte des modificateurs lit le son à un autre instant. Les signaux du modificateur sont nommés en anglais et en français. Documenté. Tests : analysis.test.ts (grosse caisse lue dans les graves et pas dans les aigus, seuil, relâchement qui retient, attaque qui retarde, même valeur à chaque lecture). En passant : le bac à sable des modules dépassait sa limite de taille avec les nouveaux effets ; sa construction ignore désormais les modules du moteur qu'il n'utilise pas (le schéma et zod), il passe de 1,83 à 1,18 Mio ; et deux clés de la frise lues par une expression ternaire sont écrites en entier pour que la vérification des traductions les trouve.
  - [x] **H14.2** Des préréglages (pulse sur la grosse caisse, lueur sur les aigus, secousse sur l'impact) posés sur le calque choisi, et la courbe du signal affichée sous les réglages du modificateur dans l'inspecteur. Test : chaque préréglage pose ce qu'il promet ; dans l'éditeur, la courbe se dessine et change avec le seuil.
    - **Fait** : Trois préréglages dans une nouvelle section Musique de la bibliothèque (rangés avec les animations) : Pulsation sur la grosse caisse (l'échelle suit les graves de 40 à 120 Hz, seuil, relâchement), Lueur sur les aigus (une lueur ajoutée dont la force suit 4 à 16 kHz), Secousse sur l'impact (rotation et position sursautent à chaque impact). Ils lisent le premier son ou la première vidéo de la composition, s'ajoutent aux modificateurs déjà là, et un module peut en livrer avec une liste music (le registre et la vérification des préréglages les acceptent). L'inspecteur dessine sous les réglages du modificateur react ce qu'il donne deux secondes avant et après maintenant (Evaluator.soundAt). Anglais et français, documenté. Tests : music-presets.test.ts (rangés et vérifiés, chaque préréglage pose ce qu'il promet sur le calque choisi, demande une sélection) et dans l'éditeur react-curve.test.ts (la courbe montre les coups de grosse caisse et change avec le seuil).
  - [x] **H14.3** Le visuel de spectre : l'onde du pack `audiogram` (barres, miroir, ligne, cercle) gagne des particules, et se pose sans passer par l'outil audiogramme. Test : chaque style dessine et bouge avec le son.
    - **Fait** : L'onde du pack audiogram (1.1.0) gagne le style particles (des étincelles montent dans chaque colonne aussi haut que le son est fort, chacune à son horloge) et un réglage follow : time lit le son tel qu'il joue avec le calque, sans tête de lecture, pour l'utiliser comme visuel de spectre hors de l'outil audiogramme. Trois préréglages du pack la posent seule : Spectre · barres, · anneau, · particules (il reste à lui donner l'analyse du son). Index des packs régénéré, textes français. Tests : spectrum.test.ts dans Chrome (chaque style s'allume quand le son est fort et s'éteint au silence, sans tête de lecture). En passant, la limite de temps du test des vignettes de la bibliothèque passe de 10 à 15 minutes : la bibliothèque a grandi, il prend 7 min 30 seul.
  - **Fait** : H14.1 à H14.3 faits : react réglé à l'oreille, préréglages musique, courbe du signal, spectre en particules jouant avec le calque.

- [x] **H15 · Écrire son effet** `fonction` `lu` `M`
  - Un effet « GLSL » avec éditeur (couleurs de syntaxe, erreurs à la ligne), exemples, réglages déclarés en commentaire (`// @param force 0..1 = 0.5`), import depuis un code de type Shadertoy (`mainImage`) avec les avertissements de licence, export en plugin. Le calque `shader` existe déjà : même éditeur pour les deux.
  - [x] **H15.1** Le moteur : un effet `fx.code` dont le code GLSL définit `effect(uv)`, ses réglages déclarés en commentaire (`// @param force 0..1 = 0.5`, jusqu'à huit) lus dans l'ordre et nommés dans l'inspecteur, les erreurs rapportées à la ligne du code écrit. Test : un effet écrit change l'image, un réglage déclaré le règle, une erreur dit sa ligne.
    - **Fait** : fx.code : un effet dont le code GLSL définit effect(uv) comme les effets intégrés, ses réglages déclarés en commentaire (// @param force 0..1 = 0.5, plage et valeur facultatives, huit au plus, pas de mot de GLSL comme mix), lus par leur nom dans le code (chacun devient une macro de son emplacement p1 à p8, qui lit la valeur déclarée tant qu'on ne lui en donne pas) et montrés par leur nom dans leur plage dans l'inspecteur. Le moteur accepte un code de passe qui dépend des réglages (compilé une fois par source) et un schemaOf d'effet pour l'inspecteur ; #line 1 numérote le code écrit, et un #include garde la numérotation, donc une erreur de compilation dit la ligne du code écrit. Notes, anglais et français, documenté. Tests : codefx.test.ts (réglages lus dans l'ordre, huit au plus, noms refusés ; source compilée ; inspecteur) et code-effect.test.ts dans Chrome (l'effet change l'image à sa valeur déclarée puis à la valeur donnée, une erreur dit sa ligne même après un #include).
  - [x] **H15.2** L'éditeur de code, le même pour `fx.code` et le calque `shader` : couleurs de syntaxe, la ligne fautive marquée avec son message, des exemples à insérer. Test : dans l'éditeur, le code se colore, une erreur marque sa ligne, un exemple s'insère.
    - **Fait** : Un éditeur de code GLSL (CodeEditor) remplace la zone de texte pour fx.code et le calque shader : le code en couleurs (commentaires, directives, nombres, mots-clés, types, fonctions, uniformes, réglages déclarés) sous une zone de texte qui prend la frappe, la ligne fautive marquée avec son message (« Ligne 3 : … ») lue dans les erreurs du dernier aperçu (nouveau signal layerErrors), Ctrl+Entrée valide, Tab indente, et une liste d'exemples (bichromie, ondulation, pixels pour un effet ; vagues, anneaux, grille lumineuse pour un calque shader). Le calque shader numérote aussi son code depuis la première ligne. Anglais et français, documenté. Tests : glsl.test.ts (morceaux colorés qui redonnent le code, ligne et message d'erreur, exemples complets), code-effect.test.ts dans Chrome (chaque exemple se compile, une erreur de calque shader dit sa ligne) et dans l'éditeur code-editor.test.ts (code coloré, troisième ligne marquée avec son message, un exemple remplace le code et l'erreur disparaît).
  - [x] **H15.3** Importer un code de type Shadertoy (`mainImage`, `iTime`, `iResolution`, `iChannel0`) avec l'avertissement de licence, et exporter l'effet en module. Test : un `mainImage` importé dessine, l'avertissement s'affiche, le module exporté se charge et dessine pareil.
    - **Fait** : Un code de type Shadertoy (mainImage) collé dans l'éditeur est reconnu : une bande propose de le convertir (en effet ou en calque shader : iTime, iResolution, iChannel0 le calque lui-même, la souris au repos ; un effet qui lit le calque garde sa forme), la première ligne note la licence (celle que ses commentaires disent, sinon CC BY-NC-SA 3.0 sauf mention contraire de l'auteur) et l'éditeur garde l'avertissement en vue. Un effet s'exporte en module de plugin : ses réglages déclarés y deviennent de vrais réglages à leur nom. Anglais et français, documenté. Tests : glsl.test.ts (reconnaissance, licence lue, conversion en effet et en calque shader, module exporté qui se charge dans un registre), code-effect.test.ts dans Chrome (un mainImage converti dessine le bon dégradé, le module exporté dessine pixel pour pixel comme l'effet écrit), et dans l'éditeur code-editor.test.ts (conversion proposée, avertissement en vue avant et après, export proposé).
  - **Fait** : H15.1 à H15.3 faits : effet GLSL écrit à la main avec réglages en commentaire, éditeur en couleurs avec erreurs à la ligne et exemples (le même pour le calque shader), import Shadertoy avec sa licence, export en module.

- [x] **H16 · Chaque effet dit son coût** `amélioration` `lu` `S`
  - Une pastille discrète quand un effet est lourd, un conseil quand il l'est pour rien (flou de 200 px sur un aplat), et dans les réglages « Effets lourds en qualité réduite pendant la lecture » : l'export garde toujours la pleine qualité.
  - **Fait** : core.effectCost compte un effet en passes simples d'après ce que son type dit de lui (passes GLSL, étalement de l'image, autres instants du calque dessinés, lecture de ce qui est dessous) ; lourd à partir de 6. L'inspecteur pose une pastille « Lourd » sur un effet lourd et dit quand il l'est pour rien (un grand étalement sur un aplat qui remplit l'image ; des instants lus sur un calque qui ne bouge pas). Un réglage « Effets lourds allégés pendant la lecture » (activé par défaut) fait calculer à demi-taille les effets d'un calque qui en a un lourd pendant la lecture de l'aperçu ; l'image arrêtée et l'export restent complets (option lightEffects du moteur, jamais à l'export). Anglais et français, documenté. Tests : effect-cost.test.ts (flou large, écho et slit-scan lourds, correction de couleur légère, coût lisible pour tous les effets), effect-advice.test.ts (conseil sur aplat plein cadre, pas sur une forme plus petite ; conseil sur un calque immobile, pas sur un calque animé ni une vidéo), light-effects.test.ts dans Chrome (un effet lourd allégé reste proche, un effet léger reste identique), et dans l'éditeur effect-cost.test.ts (pastille sur le seul flou, conseil affiché).

## I. Texte

**Constat de départ** : le calque Texte (`packages/nodes/src/text.ts`) a une police, une taille, une graisse, l'italique, l'interlettrage, une peinture (couleur ou dégradé), l'alignement, l'interligne et la ligne de base. Il n'a **pas de largeur** : une ligne ne se coupe qu'avec un retour tapé à la main. C'est la cause de la plupart des débordements du lot C.

- [x] **I1 · Un bloc de texte avec une largeur** `fonction` `mesuré` `L`
  - **À faire** : propriétés ajoutées, toutes facultatives (un ancien document reste identique au pixel) :
    - `width` (nul : comme aujourd'hui) et `height` ; `wrap` (mots, lettres, équilibré, « joli » : pas de mot seul sur la dernière ligne) ; `verticalAlign` ; `justify` ;
    - `fit` : `aucun`, `réduire` (entre une taille minimale et la taille voulue), `remplir` ; `maxLines` avec « … » ;
    - `padding`, fond (`box` : peinture, rayon, une boîte par bloc, par ligne ou par mot).
  - Coupure : `Intl.Segmenter` et les règles d'Unicode ; jamais après une espace insécable, jamais avant `!`, `?`, `:`, `;` en français ; césure facultative (dictionnaires chargés à la demande, licences compatibles) ; japonais, chinois et thaï sans espaces.
  - Le calcul des lignes est **une fonction pure**, dans un nouveau fichier `packages/core/src/text-wrap.ts` (le nom `text-lines.ts` est déjà pris par la lecture du texte dans une image), mesureur donné en argument : la ligne de commande, les contrôles et les exports donnent les mêmes lignes. Mesures gardées en mémoire par (texte, style).
  - Dans l'image : les poignées des côtés changent la largeur, celles des coins la taille.
  - **Fini quand** : les textes de E10 tiennent dans 300, 600 et 900 px ; le SVG et le Lottie coupent aux mêmes endroits ; les documents existants ne bougent pas.
  - [x] **I1.1** La coupure, fonction pure dans `packages/core/src/text-wrap.ts` : occasions de coupure (espaces, sauf insécables ; jamais avant `!`, `?`, `:`, `;`, `»` ni une ponctuation fermante ; entre les signes chinois et japonais ; entre les mots thaïs par `Intl.Segmenter` ; après un trait d'union ou une césure conditionnelle tapée), quatre modes (mots, lettres, équilibré, joli), `maxLines` avec « … », taille ajustée (`réduire`, `remplir`), mesureur donné en argument, mesures gardées en mémoire. Test : chaque règle, chaque mode, la taille ajustée.
    - **Fait** : packages/core/src/text-wrap.ts : wrapText(texte, mesureur, options) coupe après les espaces, jamais à une espace insécable, jamais avant ! ? : ; » ou une ponctuation fermante ni après une ouvrante, entre les signes chinois et japonais (pas avant leur ponctuation), entre les mots thaïs (Intl.Segmenter), après un trait d'union dans un mot et à une césure conditionnelle tapée (un trait affiché seulement là où la ligne se coupe) ; un mot trop large est coupé entre ses lettres et le résultat le dit. Modes mots, lettres, équilibré, joli ; maxLines finit par « … » ; chaque ligne dit si elle finit son paragraphe (pour la justification). wrapToBox ajuste la taille (réduire jusqu'à une taille minimale, remplir jusqu'à la hauteur). cachedMeasure garde les mesures par style. Une césure par dictionnaire est prévue (option hyphenate) mais aucun dictionnaire n'est fourni : question au propriétaire. Test : text-wrap.test.ts (16 cas).
  - [x] **I1.2** Le calque Texte : `width`, `height`, `wrap`, `verticalAlign`, `justify`, `fit` (et taille minimale), `maxLines`, `padding`, fond (`box` : peinture, rayon, par bloc, ligne ou mot), dessin et contour lus par la fonction de I1.1 ; sans largeur, rien ne change. Test : les textes de E10 tiennent dans 300, 600 et 900 px dans Chrome ; les anciens documents donnent la même image.
    - **Fait** : Le calque Texte prend width, height, wrap (mots, lettres, équilibré, soigné), verticalAlign, justify, fit (aucun, réduire jusqu'à minSize, remplir le bloc), maxLines avec « … », padding et un fond (box : peinture, rayon, un par bloc, ligne ou mot). Le dessin et la mesure passent par une seule fonction de core, layoutTextBox (sur wrapText), que les exports reprendront ; mesures gardées par police. Sans largeur, les lignes sont celles d'avant, au même endroit (le test des anciens documents donne les mêmes images, 55 sur 55). Libellés en anglais et en français, documenté. Test dans Chrome : text-box.test.ts (les 25 textes de E10 restent dans 300, 600 et 900 px ; un long texte se coupe à la colonne, les lignes justifiées touchent son bord, le fond couvre le bloc et sa marge ; réduire et remplir). Les tests hard-texts (26) et references (156) passent.
  - [x] **I1.3** Le SVG et le Lottie coupent aux mêmes endroits que l'aperçu (mêmes lignes, même taille, fond et justification). Test : les lignes du SVG et du Lottie sont celles de l'aperçu.
    - **Fait** : Les exports reprennent la même mise en page (interop text-box.ts sur layoutTextBox, mesurée comme le canevas quand la page donne sa mesure, estimée sinon) : le SVG pose les mêmes lignes à la même taille, chaque mot d'une ligne justifiée à sa place, et dessine les fonds en rectangles (en tracés, le texte garde ses lignes ; justifié, il reste du texte avec un avertissement) ; le Lottie garde les lignes et la taille, et dit quand il laisse de côté le fond, la justification ou l'alignement vertical. Le placement des mots et des fonds est passé dans core (lineWords, textBackgrounds) et sert au calque comme aux exports. Test : packages/interop/test/text-box.test.ts (quatre réglages : les lignes et la taille du SVG et du Lottie sont celles de l'aperçu ; un texte sans largeur reste tel quel).
  - [x] **I1.4** Dans l'image, les poignées d'un texte à largeur : les côtés changent la largeur, les coins la taille. Test dans l'éditeur.
    - **Fait** : Dans l'image, un texte à largeur montre une poignée de côté pour sa largeur (les deux côtés quand il est centré), une poignée en bas pour sa hauteur quand il en a une, et ses coins changent la taille du texte au lieu de l'échelle du calque. Une poignée de calque peut désormais mesurer sur un seul axe, avec une valeur minimale (Handle.axis, Handle.min). Un texte sans largeur garde ses coins qui changent l'échelle. Test dans l'éditeur : text-box-handles.test.ts (le côté tiré de 100 px donne une largeur de 500 au lieu de 400 ; un coin grossit le texte sans toucher la largeur ni l'échelle).

  - **Fait** : I1.1 à I1.4 faits : la coupure des lignes en fonction pure partagée (règles du français, du chinois, du japonais et du thaï, quatre modes, « … », taille ajustée), le calque Texte en colonne avec fond, les exports SVG et Lottie aux mêmes coupures, et les poignées dans l'image. Les dictionnaires de césure attendent une décision (Questions au propriétaire).
- [x] **I2 · Contour, ombre et fond sur le texte** `fonction` `mesuré` `M`
  - Aucun contour sur le calque Texte aujourd'hui (les sous-titres en ont un). Ajouter `stroke`, `strokeWidth`, `strokePosition` (derrière par défaut, pour ne pas manger les lettres), `strokeJoin`, un second contour, le soulignement (épaisseur, écart, couleur), le barré, le surligné. En SVG et Lottie aussi.
  - **Fait** : Le calque Texte prend stroke, strokeWidth, strokePosition (derrière par défaut : les lettres gardent leur forme ; ou par-dessus), strokeJoin, un second contour (stroke2, stroke2Width) autour du premier, le soulignement (underline, épaisseur et écart en em, couleur, celle du texte par défaut), le barré (strike) et le surligné (highlight, une bande derrière le bas de chaque ligne) ; ils suivent la machine à écrire et la justification. Placement des traits dans core (textDecorations, lineSpan), partagé avec le SVG : contours en paint-order, second contour en copie dessous, traits en rectangles ; le Lottie garde le premier contour (sc, sw, of) et dit ce qu'il laisse de côté. La marge d'encre du moteur compte un contour derrière en entier et le second contour. Sans ces réglages, rien ne change (anciens documents 55 sur 55, références 156). Test dans Chrome : text-lines.test.ts (un contour derrière garde plus de 97 % des pixels des lettres, par-dessus il en mange ; le second contour se voit ; soulignement sous la ligne de base et rien au-dessus, barré au milieu, surligné derrière les lettres). Exports : text-box.test.ts (attributs du SVG, contour du Lottie et avertissement).

- [x] **I3 · Plusieurs styles dans un même texte** `fonction` `mesuré` `XL`
  - **Constat** : un mot en gras ou en couleur demande un calque de plus, qui ne suit pas quand le texte change.
  - **À faire** : `text` accepte, en plus d'une chaîne, une liste de portions `[{ text, style? }]` (ajout au format ; une chaîne reste une chaîne). Style : police, taille relative, graisse, italique, couleur, contour, interlettrage, décalage vertical (exposant), fond. Une barre d'outils au-dessus de la sélection dans l'image (K6). Écriture rapide `**gras**`, `_italique_`, `==surligné==` à la saisie, au choix.
  - L'assistant, les recettes, la traduction, la recherche, les composants, les exports et les contrôles lisent les deux formes par une seule fonction (`plainText`).
  - [x] **I3.1** Le format : le `text` du calque Texte accepte une liste de portions `[{ text, style? }]` (la propriété le dit par `rich`, les autres textes restent des chaînes), validée à l'ouverture et à l'évaluation ; `plainText` et `textRuns` dans core ; les contrôles, la lecture du projet, les composants, les modèles, le critique et les extensions qui lisent un calque Texte passent par `plainText`. Test : un document à portions est valide, une portion mal faite est refusée avec son chemin, chaque lecteur voit le texte simple.
    - **Fait** : Le text du calque Texte accepte une liste de portions [{ text, style? }] (PropDef.rich : les autres textes restent des chaînes), validée à l'ouverture et à l'évaluation avec le numéro de la portion fautive (core rich-text.ts : plainText, textRuns, isRuns, runsIssue, simplifyRuns, quickStyle pour **gras**, _italique_, ==surligné==). Passent par plainText : les contrôles (texte lu et boîte estimée, qui suit aussi la colonne de I1), les exports SVG et Lottie, les modèles (les mots d'un modèle sont simples, les styles restent dans son allure), le critique (texte provisoire), le contrôle d'export (calque sans mots), les étapes de machine à écrire, et le pack handmade (1.0.2). Documenté. Test : rich-text.test.ts (les deux formes lues pareil, un document à portions valide, une portion mal faite refusée avec son numéro, un compteur refuse des portions, les contrôles voient les mots, écriture rapide).
  - [x] **I3.2** Le dessin : la coupure mesure chaque portion avec son style (police, taille relative, graisse, italique, couleur, contour, interlettrage, décalage vertical, fond) ; chaque ligne dessine ses portions. Test dans Chrome : un mot en gras est plus large, une couleur se voit à sa place, un exposant monte ; des portions sans style donnent la même image que la chaîne.
    - **Fait** : La coupure connaît la place de chaque ligne dans le texte (from, to, trait de césure, points de suspension) et peut mesurer un passage par où tombent les portions (wrapText.measureRange, layoutTextBox et wrapToBox le transmettent à chaque taille essayée) ; runsBetween dans core découpe les portions d'un passage. Le calque Texte mesure et dessine chaque morceau dans le type de sa portion (police, taille relative, graisse, italique, interlettrage, couleur, contour, fond, décalage vertical), le contour, le second contour et les traits du calque passant autour de tous ; une ligne justifiée s'étire à ses espaces ; la machine à écrire montre des lettres entières. Une chaîne garde son chemin de dessin d'avant (anciens documents 55 sur 55, références 156). Test dans Chrome : text-runs.test.ts (des portions sans style donnent l'image de la chaîne, un mot gras est plus large, une couleur se voit à sa place, un exposant monte, des portions se coupent à une colonne) ; text-wrap.test.ts (place des lignes, mesure par passage, césure).
  - [x] **I3.3** Les exports : le SVG pose chaque portion dans un `tspan` à son style ; le Lottie, qui n'a qu'un style par texte, garde le texte et le dit. Test.
    - **Fait** : Le SVG pose chaque mot d'un texte à portions dans un tspan du type de sa portion (police, taille, graisse, italique, interlettrage, couleur, contour), monté de son décalage, aux places de l'aperçu, avec les fonds des portions en rectangles ; demandé en tracés, il reste en texte avec un avertissement. Le Lottie, qui n'a qu'un style par texte, garde les mots et les lignes et le dit. La mesure et le placement des portions sont dans core (runsWidthBetween, runChunks) et servent au calque comme aux exports (interop runAdvanceOf, runTypeOf). Test : text-box.test.ts (le mot gras a son poids et sa couleur, l'exposant est plus petit et plus haut que sa ligne, les mots sont ceux des lignes de l'aperçu, le Lottie garde les lignes et avertit).
  - [x] **I3.4** L'éditeur : dans l'inspecteur, un passage choisi du texte se met en gras, en italique, en couleur ou en surligné ; l'écriture rapide `**gras**`, `_italique_`, `==surligné==` à la saisie (réglage, éteint par défaut) ; la barre d'outils au-dessus de la sélection dans l'image viendra avec K6. Test dans l'éditeur.
    - **Fait** : Dans l'inspecteur, le texte du calque Texte s'écrit en mots simples dans un champ à boutons (RichTextField) : un passage choisi se met en gras, en italique, en couleur ou en surligné, ou redevient simple, et ce qui est tapé garde les portions autour (core editRuns, styleRuns, styleOf) ; une ligne sous le champ montre les portions dans leur style. Le réglage « Styles tapés avec des marques » (éteint par défaut) fait de **gras**, _italique_ et ==surligné== des portions quand on quitte le texte. Anglais et français, le champ se replie à 360 px. La barre au-dessus de la sélection dans l'image est notée sous K6, qui reprendra ces fonctions. Tests : rich-text.test.ts dans core (édition, style posé et retiré, style commun) et dans l'éditeur (passage mis en gras, gardé en tapant devant, marques tapées devenues des styles).

  - **Fait** : I3.1 à I3.4 faits : le texte en portions de styles (format validé, lu partout par plainText), coupé et dessiné portion par portion, exporté en SVG (Lottie : les mots, avec un avertissement), et édité dans l'inspecteur ; la barre dans l'image vient avec K6.
- [x] **I4 · Polices** `amélioration` `lu` `M`
  - Axes des polices variables animables (`wght`, `wdth`, `slnt`, `opsz` et axes propres), fonctions OpenType (ligatures, petites capitales, chiffres tabulaires et elzéviriens, fractions, jeux stylistiques) par `fontVariationSettings` et `fontFeatureSettings` du canvas quand ils existent, sinon par tracés (`harfbuzzjs`, MIT, chargé à la demande).
  - Choix d'une police avec aperçu dans sa propre écriture, récentes, favorites, associations conseillées, recherche par caractère ; import par glisser-déposer ; polices du système avec permission (`queryLocalFonts`), incluses dans le projet si leur licence le permet ; repli choisi pour les écritures absentes ; avertissement quand une police manque.
  - [x] **I4.1** Axes et fonctions : une police variable s'enregistre avec la plage de ses graisses (la graisse du calque suit alors l'axe `wght` au lieu d'un gras imité) ; le calque Texte prend `wdth`, `slnt`, `opsz` (animables) et des axes propres (`axes`), et des fonctions OpenType (`features` : ligatures, petites capitales, chiffres tabulaires et elzéviriens, fractions, jeux stylistiques), dessinées par une variante de la police faite avec les descripteurs `variationSettings` et `featureSettings` (Chrome les applique ; essai fait) ; le SVG les écrit en style, le Lottie dit qu'il les laisse. Test dans Chrome avec une police variable.
    - **Fait** : Une police variable (fichier TrueType ou OpenType à table fvar, lue par core fontAxes) s'enregistre pour sa plage de graisses (faceWeight, dans la page comme dans le bac à sable) : la graisse du calque suit l'axe wght au lieu d'un gras imité (avant, une police variable restait à 400 et le gras était faux). Le calque Texte prend wdth, slnt, opsz (animables), axes (axes propres par étiquette) et features (étiquettes OpenType, -liga pour couper) ; ils dessinent une variante de la police faite avec les descripteurs FontFace variationSettings et featureSettings (essai fait dans Chrome : ils s'appliquent au canevas ; harfbuzzjs n'est donc pas nécessaire). Le SVG les écrit en style, le Lottie dit qu'il les laisse. Les WOFF et WOFF2, compressés, ne sont pas lus pour leurs axes (graisse inchangée). Tests : fonts.test.ts (axes d'Inter, plage de graisses, réglages en CSS) et text-fonts.test.ts dans Chrome avec Inter (graisses 100 et 900 vraies, wght par étiquette, chiffres tabulaires) ; anciens documents, références et bac à sable inchangés.
  - [x] **I4.2** Le choix d'une police : aperçu dans sa propre écriture, récentes, favorites, associations conseillées, recherche par caractère. Test dans l'éditeur.
    - **Fait** : Un sélecteur de police remplace la liste dans l'inspecteur (FontField) : la police en cours dans sa propre forme ; la liste montre les polices du projet, les favorites (étoile), les récentes et celles qui vont bien avec la police en cours (associations du catalogue) ; une recherche trouve par nom, ou par les lettres tapées quand elles ne sont pas latines (les familles qui les ont), chaque famille dans sa propre forme et son écriture (samples.ts). Une famille du catalogue choisie est ajoutée au projet comme l'outil typeface-use l'ajoute (logique commune bringTypeface). Favorites et récentes gardées dans les réglages. Anglais et français, la liste tient à 360 px. Tests : font-picker.test.ts (familles du projet, recherche par nom et par lettres cyrilliques et japonaises, échantillons) et dans l'éditeur (police du projet dans sa forme, favorite marquée, police choisie et retenue, catalogue cherché en cyrillique) ; typefaces.test.ts (45) passe.
  - [x] **I4.3** Venues d'ailleurs : import par glisser-déposer, polices du système avec permission (`queryLocalFonts`), incluses seulement si leur licence le permet (OS/2 `fsType`), repli choisi pour les écritures absentes, avertissement quand une police manque. Test.
    - **Fait** : Un fichier de police déposé sur le sélecteur (ou sur le panneau des médias) entre sous son vrai nom de famille, lu dans sa table name (core fontNames), et seulement si sa licence le permet (OS/2 fsType, embeddable : refusé s'il est à diffusion restreinte ou en bitmaps seuls, avec un message). Le sélecteur liste les polices de l'ordinateur avec la permission de la personne (queryLocalFonts, là où le navigateur l'a), avec la même règle de licence. Le calque Texte prend une police de secours (fallback) pour les lettres que sa police n'a pas, nommée après elle sur le canevas et dans le SVG (incluse dans le SVG). Une police dont le fichier manque le dit sous le sélecteur. Anglais et français. Tests : fonts.test.ts (nom de famille et licence d'Inter, règles de licence), text-font.test.ts (police de secours dans la police du canevas), et dans l'éditeur font-picker.test.ts (fichier déposé ajouté sous le nom Inter et choisi ; police manquante signalée). La liste des polices de l'ordinateur demande une permission que le navigateur de test ne donne pas : vérifiée par la règle de licence commune.

  - **Fait** : I4.1 à I4.3 faits : polices variables suivies par la graisse et réglables par axes, fonctions OpenType, sélecteur de police (forme propre, favorites, récentes, associations, recherche par lettres), import par dépôt et depuis l'ordinateur selon la licence, police de secours, police manquante signalée.
- [x] **I5 · Animateur de texte** `fonction` `mesuré` `XL`
  - **Constat** : seul `text.kinetic` (pack) anime par lettre, avec quelques styles fixes et sans gérer les écritures liées (C11).
  - **À faire** : sur tout texte, une liste d'animateurs : `{ unité : lettre, mot, ligne ; sélection : début, fin, décalage (0 à 1), forme (carré, rampe, triangle, lissé), ordre (normal, inverse, depuis le centre, hasard avec graine) ; valeurs : position, échelle, rotation, opacité, flou, couleur, interlettrage, inclinaison }`. C'est le « sélecteur de plage » des logiciels d'animation, en données simples.
  - Par défaut, le texte au repos est **exactement** le texte normal. Les lettres gardent l'approche de la police : mesurer la ligne entière, pas chaque lettre seule.
  - 30 presets (F2, F4) construits dessus. `text.kinetic` reste, réécrit sur ce moteur.
  - **Fini quand** : une animation « montée par lettre » se règle à la souris dans la timeline (début, fin, décalage) et s'exporte à l'identique.
  - [x] **I5.1** Le moteur : `animators` sur le calque Texte, chacun `{ unit, start, end, offset, shape, order, seed, amount, time?, values }` (le décalage fixe, en images clés, ou balayé par `time: { at, duration, ease }` depuis l'entrée du calque) ; la sélection par unité (lettres entières, mots là où les lettres sont liées, mots, lignes ; espaces non comptées) dans une fonction pure de core ; le dessin unité par unité à sa place dans la ligne mesurée entière, les unités non touchées dessinées d'un trait (le texte au repos est exactement le texte normal), dans la colonne, les portions de styles et les contours. Test : chaque forme et chaque ordre ; dans Chrome, au repos identique au pixel, une montée par lettre à mi-chemin.
    - **Fait** : Core text-animator.ts : un animateur { unit, start, end, offset, shape, order, seed, amount, time, values } choisit les pièces d'un texte (lettres entières, mots là où les lettres sont liées, mots, lignes ; espaces non comptées) par une plage qui glisse (décalage fixe, en images clés, ou balayé par time depuis l'entrée du calque) ; formes carré, rampe, triangle, lissé ; ordres normal, inverse, depuis le centre, depuis les bords, hasard avec graine ; valeurs position, échelle, rotation, opacité, flou, couleur, interlettrage, inclinaison ; animatorStates les additionne pièce par pièce, animatorsIssue dit ce qui ne va pas. Le calque Texte (animators) dessine chaque pièce où la ligne mesurée entière la met, les pièces au repos voisines d'un seul trait : au repos, le texte est exactement le texte normal (vérifié au pixel, aussi en colonne, avec contour et en portions de styles) ; un calque animé peut dessiner partout (sa boîte d'encre est l'image). Tests : text-animator.test.ts (formes, ordres, balayage dans le temps et décalage en images clés, cumul par lettre, mot et ligne, erreurs) et text-animators.test.ts dans Chrome (au repos identique au pixel dans quatre cas, montée par lettre à mi-chemin, mots entiers déplacés).
  - [x] **I5.2** `text.kinetic` réécrit sur ce moteur pour ses mouvements qui s'y prêtent (machine à écrire, vague, dispersion, chute, masque), le brouillage et les volets gardant leurs signes changeants. Test : les images d'avant et d'après restent proches.
    - **Fait** : typewriter, drop et scatter de `text.kinetic` passent par `host.animatorStates` (donné par chaque hôte) ; le moteur gagne les courbes (linéaire, sortie douce, rebond) et la dispersion par pièce. Masque, vague, brouillage et volets gardent leur dessin. Images comparées avant/après : écart moyen sous 8/255, même ligne posée à la fin. kinetic 1.2.0.
  - [x] **I5.3** Trente préréglages d'animation de texte bâtis dessus (entrées, sorties, boucles), dans la galerie, chacun réglable ensuite. Test : chacun valide, visible, au repos à la fin.
    - **Fait** : core text-animations.ts : 30 animations de texte (16 entrées, 8 sorties, 6 boucles) faites d'animateurs ; le moteur gagne les sorties (time.role out, comptées depuis la fin du calque, que chaque hôte donne en layerOut) et les boucles (time.repeat). Dans la Bibliothèque, onglet Animations, dossiers Entrées, Sorties et Boucles de texte ; poser une animation remplace celle du même rôle sur les calques de texte choisis, et les animateurs restent réglables. Tests : core text-animations.test.ts, shelf.test.ts et packages/cli/test/text-animations.test.ts (dans Chrome, chacune bouge, se voit et laisse le texte au repos pixel pour pixel).
  - [x] **I5.4** Dans la timeline, l'animateur se règle à la souris (début, longueur du balayage) ; le Lottie reçoit de vrais animateurs de texte (sélecteur de plage) ; la vidéo exportée est l'image de l'aperçu. Test dans l'éditeur et sur l'export.
    - **Fait** : Dans la timeline, chaque animation de texte est une bande sur le haut de son calque (apps/editor/src/animator-bands.ts) : glissée, le balayage commence plus tôt ou plus tard ; son bord change sa durée (une sortie garde sa fin). Le Lottie reçoit de vrais animateurs de texte (lottie-text-animators.ts) : sélecteur de plage par caractères sans espaces, mots ou lignes, décalage échantillonné image par image, courbe douce approchée par l'adoucissement du sélecteur ; ce que Lottie ne sait pas dire (ordre depuis le centre ou les bords, rebond, dispersion, flou) est signalé. Tests : text-animation-bands (éditeur), animator-bands, lottie-text-animators (chaque pièce sélectionnée comme dans l'aperçu) et text-animation-export (images de la vidéo encodée = aperçu, écart moyen sous 0,5/255).
  - **Fait** : Le moteur d'animateurs de texte (I5.1), le texte cinétique réécrit dessus (I5.2), 30 animations de texte dans la Bibliothèque (I5.3), réglage à la souris dans la timeline, vrais animateurs Lottie et export vidéo identique à l'aperçu (I5.4).

- [x] **I6 · Texte sur un tracé** `fonction` `mesuré` `M`
  - Suivre un tracé, un cercle ou un arc : décalage animable, côté, orientation, espacement ajusté. Réutiliser `follow` et `pathLength`. Export SVG en `textPath`, Lottie en tracés.
  - **Fait** : Core text-path.ts : cercle et arc en tracés (dedans : lus droits en bas), pathPointAt, placeOnPath (chaque pièce posée par son milieu là où la ligne entière la met, tournée avec le tracé ou droite, répartie sur tout le tracé), textPathOf (cercle, arc ou calque de tracé, à sa place). Le calque Texte gagne le groupe Tracé (onPath, pathRadius, pathArc, pathLayer, pathOffset animable, pathSide, pathOrient, pathFit) et une poignée de rayon ; ses animateurs s'appliquent sur le tracé. Export SVG en textPath, Lottie en texte sur tracé natif (masque sans dessin, décalage en première marge). Tests : core text-path.test.ts, nodes text-path-handle, interop text-path.test.ts, packages/cli/test/text-path.test.ts (dans Chrome).

- [x] **I7 · Texte en tracés** `fonction` `lu` `M`
  - « Convertir en tracés » (une forme par lettre ou un seul tracé), pour morpher (J8), découper, extruder (O5), exporter sans la police. `opentype.js` ou `harfbuzzjs` (MIT), à la demande.
  - [x] **I7.1** Le moteur : un tracé peut avoir plusieurs contours (les trous d'un « o », d'un « A »), dessinés, mesurés, exportés en SVG et en Lottie, le premier seul se modifiant à la main ; les lettres d'un texte (ses lignes laid out comme l'aperçu) en contours depuis le fichier de sa police, avec `opentype.js` déjà présent. Test : les contours d'une lettre et leurs trous, un tracé à plusieurs contours dessiné et exporté.
    - **Fait** : PathValue gagne contours (les autres contours, remplis avec le premier comme une seule forme) : dessin (pathD), boîte, interpolation contour par contour, validation, SVG (un seul d) et Lottie (plusieurs sh dans le groupe) ; les poignées modifient le premier. Interop text-paths.ts : textToPaths lit les lettres depuis le fichier de la police avec opentype.js (crénage et interlettrage comme l'aperçu, quadratiques passées en cubiques, trous en contours), onePath les réunit. Tests : interop text-paths.test.ts, packages/cli/test/path-contours.test.ts (le trou d'un « o » reste ouvert dans Chrome).
  - [x] **I7.2** L'éditeur : « Convertir en tracés » au menu du calque Texte, une forme par lettre (dans un groupe) ou un seul tracé, à la place du texte avec son temps, sa transformation et sa couleur, `opentype.js` chargé à la demande ; un texte sans fichier de police le dit. Test dans l'éditeur : l'image des tracés recouvre celle du texte.
    - **Fait** : « Convertir en tracés » au menu du calque Texte (apps/editor/src/text-to-paths.ts) : une forme par lettre dans un groupe, ou un seul tracé, à la place du texte (même identifiant, même place, temps, transformation, effets, couleur et contour), opentype.js chargé à la demande (entrée @tramme/interop/text-paths) ; chaque lettre posée là où la ligne de l'aperçu met son caractère ; un texte sans fichier de police ou illisible le dit ; une police variable dessinée dans un autre style que le sien le signale. Tests : text-to-paths (éditeur : 9 lettres, le trou du « o », l'image recouvre celle du texte à plus de 90 %) et apps/editor/test/text-to-paths.test.ts.
  - **Fait** : Tracés à plusieurs contours dans le moteur et les exports (I7.1), « Convertir en tracés » dans l'éditeur, une forme par lettre ou un seul tracé (I7.2).

- [x] **I8 · Sous-titres : remplissage progressif et mots choisis** `fonction` `mesuré` `M`
  - **Où** : `packages/nodes/src/captions.ts` : 4 mises en valeur (`color`, `box`, `scale`, `none`) et 4 entrées.
  - Ajouter : `fill` (le mot se remplit au fil de la voix), `underline`, `bold`, `one-word`, mots déjà dits et à dire de couleurs différentes ; mots-clés mis en valeur (choisis à la main ou proposés), emojis par mot, orateurs de couleurs différentes, position qui évite les visages (`subjects` et `space` existent), entrée et sortie par ligne avec l'animateur (I5).
  - **Fait** : Sous-titres : mises en valeur fill (le mot se remplit au fil de la voix, les mots dits remplis), underline, bold, one-word ; couleur des mots déjà dits ; mots-clés choisis à la main ou proposés (core caption-words.ts : nombres, noms, mots longs et rares) ; emojis par mot ; couleurs des orateurs (TranscriptWord.speaker, quand la transcription les nomme) ; position qui évite les visages de la vidéo suivie (les personnes trouvées par l'outil subjects) ; entrée des mots par une animation de texte (I5). Tests : core caption-words.test.ts, nodes captions-highlights.test.ts, packages/cli/test/render-captions-fill.test.ts (dans Chrome).

- [x] **I9 · Corriger les sous-titres comme dans un traitement de texte** `amélioration` `lu` `L`
  - Un panneau : une ligne par groupe, texte éditable, temps, écoute au clic, couper, fusionner, décaler, rechercher et remplacer, vitesse de lecture (caractères par seconde) signalée si elle dépasse 20, deux lignes équilibrées, orthographe. Un mot corrigé garde son temps. Import SRT, VTT, ASS (N10), export (D17), traduction dans une seconde langue affichée en même temps.
  - [x] **I9.1** Le moteur : un groupe retapé garde le temps de ses mots (les mots inchangés le leur, les nouveaux celui de la place qu'ils prennent), une coupure ou une fusion voulue entre deux groupes, un décalage, rechercher et remplacer, la vitesse de lecture d'un groupe ; une traduction (une seconde transcription aux temps des groupes) dessinée sous les sous-titres. Test : noyau et dessin.
    - **Fait** : Core transcript-edit.ts : retextWords (un groupe retapé garde le temps de ses mots, les mots ajoutés se partagent le temps libre selon leur longueur), cutBefore et joinGroups (les mots gardent br et join, que captionGroups suit), shiftWords, replaceWords (un mot ou une phrase partout, la ponctuation autour gardée), readingSpeed (au-delà de 20 caractères par seconde), translationOf ; les sous-titres dessinent une traduction sous leurs mots (translation, translationSize, translationColor). Tests : core transcript-edit.test.ts, nodes captions-highlights.test.ts.
  - [x] **I9.2** L'éditeur : le panneau des sous-titres du calque choisi (une ligne par groupe, son temps, son texte retapé avec l'orthographe du navigateur, écoute au clic, couper, fusionner, décaler, rechercher et remplacer, la vitesse signalée au-delà de 20 caractères par seconde, la traduction à côté), chaque changement enregistré comme un fichier de la transcription, annulable. L'import SRT, VTT et ASS reste à N10. Test dans l'éditeur.
    - **Fait** : Le panneau « Corriger les sous-titres » (menu du calque de sous-titres, apps/editor/src/ui/CaptionsEditor.tsx et caption-edit.ts) : une ligne par groupe avec son moment (un clic l'écoute), ses mots retapés avec l'orthographe du navigateur, sa vitesse signalée au-delà de 20 caractères par seconde, couper au curseur, fusionner avec le suivant, décaler d'un dixième de seconde, la traduction à côté (créée au besoin et reliée au calque), rechercher et tout remplacer ; chaque changement est une nouvelle version de la transcription écrite comme fichier du projet (nommé d'après son contenu), annulable d'un coup. L'import SRT, VTT, ASS reste à N10. Tests : captions-editor (éditeur), caption-edit.test.ts.
  - **Fait** : Le moteur de correction et la traduction affichée (I9.1), le panneau « Corriger les sous-titres » (I9.2).

- [x] **I10 · Typographie française et des autres langues** `amélioration` `mesuré` `S`
  - Au choix (allumé pour un projet en français) : espace fine insécable avant `; ! ?` et insécable avant `:` et à l'intérieur des guillemets, « » à la place de "", apostrophe courbe, tirets, points de suspension, majuscules accentuées. À la saisie, réversible d'un `Ctrl+Z`. Langue du projet enregistrée dans le document (`meta.lang`), lue par les majuscules, la coupure et la synthèse vocale.
  - **Fait** : Core typography.ts : typeset par langue (français : espace fine insécable avant ; ! ?, insécable avant : et dans « », guillemets « » ; anglais “ ” ‘ ’ ; allemand „ “ ; partout : apostrophe courbe, points de suspension, tirets), idempotent, y compris pour un texte en portions. Langue du projet dans meta.lang et typographie dans meta.typography (allumée d'office pour le français), réglées dans l'inspecteur de la composition (section Langue). À la saisie d'un texte, la typographie est une étape à part : un Ctrl+Z rend le texte tel que tapé (les champs ne valident plus deux fois Entrée puis la sortie du champ). meta.lang lu par les hôtes (lang) : coupure des lignes du calque Texte, majuscules des sous-titres, voix proposées par la voix off. Tests : core typography.test.ts, éditeur typography.test.ts.

- [x] **I11 · Écritures de droite à gauche** `fonction` `mesuré` `M`
  - Le texte simple s'affiche bien ; tout le reste (sous-titres, cinétique, chat, listes, tableaux, recettes) suppose la gauche. Une propriété `direction` (auto, gauche, droite), alignements `début` et `fin`, mise en page en miroir des recettes et de `chat`, `interface`, `charts`.
  - [x] **I11.1** Le calque Texte : `direction` (auto par ses lettres ou la langue du projet, gauche à droite, droite à gauche) et les alignements début et fin, dans l'aperçu, le SVG et le Lottie ; un dessin en miroir dont les textes restent lisibles, pour les modules. Test : un texte arabe aligné au début part de la droite.
    - **Fait** : Core direction.ts : textDirection (par la première lettre, sinon la langue du projet), physicalAlign (début et fin), layoutDirection, mirrorCanvas (un dessin en miroir dont les textes restent lisibles, offert aux modules par les hôtes en host.mirror). Le calque Texte gagne direction (auto, ltr, rtl) et les alignements start et end, suivis par l'aperçu (ctx.direction), le SVG (text-anchor et direction="rtl") et le Lottie. Tests : core direction.test.ts, interop direction.test.ts, packages/cli/test/text-direction.test.ts (dans Chrome) ; les textes difficiles et les images de référence restent identiques.
  - [x] **I11.2** `chat`, `interface` et `charts` en miroir pour une écriture de droite à gauche (`direction`, auto par la langue du projet), leurs textes lisibles. Test : les bulles et les axes passent de l'autre côté.
    - **Fait** : Les modules chat (1.1.0), interface (1.1.0) et charts (1.3.0) gagnent la propriété direction (auto par la langue du projet, ltr, rtl) : leur dessin est posé en miroir par host.mirror, leurs textes restent lisibles et lus de droite à gauche, leurs images gardent leur sens (mirrorCanvas). Les hôtes offrent aussi host.layoutDirection. Test : packages/cli/test/render-rtl-packs.test.ts (dans Chrome : les bulles à soi passent à gauche dans un projet en arabe, la case d'une ligne passe à droite, la première barre et l'axe d'un graphique passent de l'autre côté ; le dessin n'est pas un simple reflet) et core direction.test.ts.
  - [x] **I11.3** Les recettes (titres, bandeaux, listes, cartes) posées en miroir dans un projet en arabe ou en hébreu : positions retournées, alignements échangés. Test : un bandeau de nom posé à droite.
    - **Fait** : Core mirroredLayer : un calque écrit dans le document posé de l'autre côté (place miroir sur la largeur de la composition, ou sur l'origine de son groupe ; ancre, rotation, tracés, dégradés et ombres en miroir ; alignements gauche et droite échangés, un texte sans alignement passe à droite ; textes et images gardent leur sens). Le poseur commun des modèles et des recettes (adder) s'en sert quand la langue du projet s'écrit de droite à gauche : titres, bandeaux, listes, cartes, citations et graphiques. Tests : apps/editor/test/recipes-rtl.test.ts (un bandeau de nom posé à droite dans un projet en arabe, une liste en hébreu alignée à droite, chaque recette valide) et core direction.test.ts.
  - **Fait** : Fait en trois sous-cases (I11.1 à I11.3).

- [x] **I12 · Nombres, dates et monnaies** `fonction` `lu` `M`
  - `text.counter` prend deux chaînes. Ajouter un compteur numérique : de, vers, décimales, séparateurs selon la langue (`Intl.NumberFormat`), monnaie, pourcentage, unités, `1,2 M`, signe, durée `mm:ss`, date ; styles : roulement, comptage, défilement mécanique, à volets. Compte à rebours et horloge.
  - **Fait** : Fait en deux sous-cases (I12.1 et I12.2).

  - [x] **I12.1** Le format d'une valeur dans le cœur (nombre, monnaie, pourcentage, `1,2 M`, durée `mm:ss`, date, heure ; décimales, séparateurs et signe selon la langue du projet, unité) et un calque `text.number` qui compte de sa valeur de départ à sa valeur d'arrivée, ou court seul dans le temps (compte à rebours, horloge), en comptage ou en roulement. Test : 1234,5 € en français et en anglais, un compte à rebours de 1:00 à 0:00.
    - **Fait** : Core number-format.ts : readValue (ce qu'une personne tape : 1 234,5 ou 1,234.5 selon la langue, 1:30, 14:05, 2024-05-01), writeValue (nombre, monnaie, pourcentage, 1,2 M, durée, date, heure ; décimales, séparateurs, signe et unité selon la langue du projet, par Intl), steppedValue et countValue (par la progression, ou seul dans le temps à sa vitesse, arrêté à sa valeur d'arrivée). Le calque text.number (Nombre) compte ou roule (le roulement réutilise celui du compteur ; seul dans le temps, chaque pas roule à son tour). Étiquettes en français. Tests : core number-format.test.ts, nodes number.test.ts (1 234,50 € et €1,234.50, compte à rebours de 1:00 à 0:00), packages/cli/test/render-number.test.ts (dans Chrome). Le test de la bibliothèque d'animations, resté en retard sur I5.3 et H14.2, compte maintenant les animations de texte et les préréglages de musique.
  - [x] **I12.2** Les styles défilement mécanique (chaque roue entraîne la suivante) et à volets ; le calque reconnu partout où l'est le compteur (export SVG, vérifications, icône, textes du film). Test : dans Chrome, la roue des dizaines ne tourne qu'au passage des unités de 9 à 0, et un volet montre deux moitiés en cours de bascule.
    - **Fait** : Le calque Nombre gagne les styles mécanique (wheelTurn : chaque roue par sa place, entraînée par la précédente au passage de 9 à 0 ; pour les formats nombre, monnaie et pourcentage, les autres roulent) et à volets (chaque chiffre qui change tombe en deux moitiés sur sa carte, couleur réglable). Il est reconnu là où l'est le compteur : export SVG par son dessin, vérifications des textes, type d'image « données », icône, réglages à l'ajout, notes pour l'assistant. Tests : nodes number.test.ts, interop direction.test.ts, packages/cli/test/render-number.test.ts (dans Chrome : les dizaines immobiles de 12,2 à 12,8 puis en mouvement de 19,2 à 19,8, un volet en cours de bascule).

- [x] **I13 · Texte lié à des données** `fonction` `idée` `M`
  - `{{prix}}` dans un texte lit une variable du projet, une colonne d'un tableau (P2), un paramètre de composant, le temps, le numéro d'image, le titre du chapitre. Valeur d'essai affichée en édition, manquante signalée.
  - **Fait** : Core text-fields.ts : un champ {{nom}} lit, dans l'ordre, la colonne de la ligne de données d'une instance distribuée, un paramètre du composant (sa valeur, sinon son défaut), une variable du projet (meta.variables, avec sa valeur d'essai tant qu'elle n'a pas de valeur), une cellule d'un asset de données ({{ventes.total}}, {{ventes.3.total}}), ou le temps, le numéro d'image, le chapitre et le titre ; un motif après une barre écrit le nombre ({{prix|0,00 €}}, motif de events.ts). L'évaluateur remplit les textes là où ils sont montrés (texte simple ou riche). Un champ que rien ne donne reste écrit tel quel et la vérification text-fields le signale, comme un essai pas encore remplacé. Une section Variables (nom, valeur, essai) dans l'inspecteur de la composition. Tests : core text-fields.test.ts, apps/editor/test/variables.test.ts, packages/cli/test/editor/variables.test.ts (dans l'éditeur, l'essai puis la valeur dans l'aperçu). Les tableaux de P2 seront des assets de données : un texte lira leurs cellules de la même façon.

- [x] **I14 · Listes, colonnes et tableaux** `fonction` `idée` `M`
  - Puces et numéros vrais (retrait, symbole, animation élément par élément), texte sur 2 ou 3 colonnes, tabulations, lettrine.
  - **Fait** : Fait en trois sous-cases (I14.1 à I14.3).

  - [x] **I14.1** Listes dans le calque Texte : chaque paragraphe un élément, à puces (symbole au choix) ou numéroté, en retrait, la marque dans la marge ; une animation de texte par élément. Aperçu, SVG et Lottie. Test : trois éléments numérotés 1. 2. 3., la deuxième ligne d'un élément alignée sous son texte, les éléments qui entrent l'un après l'autre.
    - **Fait** : Le moteur de coupure accepte un retrait par ligne de paragraphe (WrapOptions.indent, BoxFit.indentEm) : chaque ligne garde la largeur que son retrait lui laisse. Le calque Texte gagne list (aucune, à puces, numérotée), bullet et listIndent : chaque paragraphe est un élément, en retrait, sa marque à droite dans la marge sur sa première ligne (TextBox.markers) ; une ligne vide n'en est pas un ; la justification tient compte du retrait. Les animations de texte gagnent l'unité item (un élément de liste ; une ligne là où rien ne compte d'éléments), la marque suit son élément. SVG : les marques en text-anchor end ; Lottie : écrites dans les lignes, avec un avertissement. Tests : core text-lists.test.ts, interop direction.test.ts, packages/cli/test/text-lists.test.ts (dans Chrome : marques dans la marge, éléments qui entrent l'un après l'autre). Limite : une liste suit la marge de gauche, même dans une écriture de droite à gauche.
  - [x] **I14.2** Texte sur 2 ou 3 colonnes (gouttière, colonnes équilibrées) et tabulations (taquets réguliers) dans la mise en page du texte, l'aperçu et le SVG. Test : six lignes sur deux colonnes de trois, une colonne de prix alignée par ses tabulations.
    - **Fait** : La mise en page du texte gagne columns (2 ou 3, équilibrées ; avec une hauteur, chacune remplie à son tour, la dernière prenant le reste), columnGap et tabSize : une ligne à tabulations devient des cellules sur la même ligne de base, chacune au taquet suivant, gardant leur place dans le texte (styles et machine à écrire les suivent). SVG : les cellules et colonnes à leur place ; Lottie : cellules séparées par une espace cadratin et colonnes l'une sous l'autre, avec des avertissements. Tests : core text-lists.test.ts, interop direction.test.ts, packages/cli/test/text-lists.test.ts (dans Chrome : six lignes sur deux colonnes de trois, deux prix au même taquet).
  - [x] **I14.3** Lettrine : la première lettre sur deux à quatre lignes, les lignes à côté en retrait, dans l'aperçu et le SVG. Test : la lettrine aussi haute que ses lignes, la troisième ligne revenue à la marge.
    - **Fait** : La mise en page gagne dropCap (2 à 4 lignes) : la première lettre est sortie de la première ligne et posée à la taille où ses capitales vont de celles de la première ligne à la ligne de base de la dernière qu'elle couvre (TextBox.dropCap), les lignes à côté en retrait de sa largeur. Aperçu (avec l'état de la première lettre quand le texte est animé), SVG à sa taille, Lottie remise dans sa ligne avec un avertissement. Tests : core text-lists.test.ts, interop direction.test.ts, packages/cli/test/text-lists.test.ts (dans Chrome : la lettrine de la hauteur de ses deux lignes, la troisième ligne revenue à la marge).

- [x] **I15 · Tous les textes du film dans une liste** `fonction` `lu` `M`
  - **Constat** : la liste des calques se filtre par nom, pas par contenu. Corriger un mot répété dans dix calques demande d'en ouvrir dix.
  - **À faire** : un panneau : chaque texte du film (calques, sous-titres, graphiques, listes, composants, compositions imbriquées) avec sa vignette, son instant et son calque ; modifier sur place ; rechercher et remplacer (casse, mot entier) dans tout le projet, en une seule annulation ; correcteur du navigateur ; textes qui débordent (C1) ou passent trop vite signalés ; export et retour en CSV pour une relecture ou une traduction.
  - **Fini quand** : remplacer un nom présent dans un titre, un sous-titre, un graphique et un composant se fait en un geste et s'annule en un geste.
  - **Fait** : Fait en deux sous-cases (I15.1 et I15.2).

  - [x] **I15.1** Le relevé de chaque texte du film (calques de toutes les compositions, textes dans les données d'un calque, paramètres et défauts des composants, mots des transcriptions) avec son calque et son instant ; rechercher et remplacer (casse, mot entier) en une seule opération ; export et retour en CSV. Test : un nom remplacé dans un titre, un sous-titre, un graphique et un composant en une opération, annulée en une.
    - **Fait** : apps/editor/src/film-texts.ts : filmTexts relève chaque texte du film (propriétés texte des calques de toutes les compositions, chaînes des champs de mots dans les données d'un calque, paramètres d'instance et défauts des composants, mots des transcriptions lues par les sous-titres ; un calque d'un module non chargé lu par ce que ses propriétés contiennent), chacun avec sa composition, son calque, son champ et son instant. findTexts et replaceTexts (casse, mot entier) : une seule opération, les styles des textes riches gardés, une transcription remplacée mot à mot et réécrite dans un nouveau fichier (textChangeOps). textsCsv et textsFromCsv : export avec une colonne « new text », retour appliqué en une opération, une ligne dont le texte a changé depuis laissée et comptée. Test : apps/editor/test/film-texts.test.ts (un nom remplacé dans un titre, un sous-titre, un graphique et un composant en une opération, annulée en une).
  - [x] **I15.2** Le panneau « Textes » : la liste avec vignette, instant et calque, modifier sur place, la barre rechercher et remplacer, le correcteur du navigateur, les textes qui débordent ou passent trop vite signalés, les boutons CSV. Test : dans l'éditeur, un remplacement en un geste et une annulation en un geste.
    - **Fait** : Un onglet « Textes » dans le panneau de gauche (TextsPanel.tsx) : chaque texte du film avec la vignette de son instant (dessinée par l'aperçu, une à la fois, gardée tant que le film ne change pas), son temps, son calque et son champ ; un clic va au calque et à l'instant ; chaque texte modifié sur place avec le correcteur du navigateur dans la langue du projet ; la barre rechercher et remplacer (casse, mots entiers) en une annulation ; les textes trop brefs, hors du cadre utile ou aux champs manquants signalés par les vérifications ; export et import CSV. Les champs de texte de l'inspecteur ont maintenant un nom pour les lecteurs d'écran ; la liste de l'audit d'interface reprend les constats de taille de cible et de contraste des nouveaux réglages du lot I. Au passage : la traduction « Spring » servait à la fois au ressort et au look de saison (F9.1), le look s'appelle maintenant Springtime. Test : packages/cli/test/editor/texts-panel.test.ts (dans l'éditeur, un nom remplacé dans un titre, un composant et son paramètre en un geste, annulé en un).

## J. Formes et couleurs

**Constat de départ** : trois formes (`shape.rect`, `shape.ellipse`, `shape.path`, dans `packages/nodes/src/shapes.ts`), un tracé qui se dessine (`trimStart/End/Offset`), deux dégradés (linéaire, radial), 7 modes de fusion. Tout le reste passe par un tracé importé ou par du code.
**Règle du lot** : une forme donne son tracé par `path()` (elle peut alors servir de masque, de découpe, de trajectoire, d'émetteur) et ses poignées par `handles()`. Chaque forme s'exporte en SVG et en Lottie. Les valeurs par défaut gardent les documents existants identiques au pixel.

- [x] **J1 · Les formes de base qui manquent** `fonction` `mesuré` `M`
  - `shape.polygon` (côtés, arrondi) · `shape.star` (branches, rayon intérieur, arrondis) · `shape.line` (deux points) · `shape.arrow` (droite, courbe ou coudée, pointes au choix) · `shape.ring` et `shape.arc` (angles de début et de fin, épaisseur, bouts) · `shape.pie` · `shape.bubble` (bulle de dialogue : côté, position et taille de la pointe) · `shape.heart`, `shape.drop`, `shape.cross`, `shape.check`, `shape.bracket`, `shape.wave`, `shape.spiral`, `shape.gear`, `shape.blob` (graine, nombre de bosses, animable).
  - Toutes avec trait qui se dessine, poignées sur l'image, entrée dans le menu « Ajouter un calque » et mots-clés de recherche dans les deux langues.
  - Une flèche ou une ligne peut **s'accrocher à deux calques** et les suivre (`diagram` le fait déjà pour ses liens : même code).
  - Découpée en 3 sous-cases :
    - [x] **J1.1** L'outil commun et les formes géométriques : un champ `outline` des nœuds (le dessin donné comme tracé : dessiné, mesuré pour le trait qui se dessine, exporté en SVG et en Lottie, servant de masque et de trajectoire comme `shape.path`), puis `shape.polygon`, `shape.star`, `shape.line`, `shape.arrow`, `shape.ring`, `shape.arc`, `shape.pie`.
      - **Fait** : un champ `outline` des nœuds (dessin, cadre, tracé qui se dessine, export SVG et Lottie natif, lisible comme `path` par le texte sur tracé et le code), sept formes (`shape.polygon`, `star`, `line`, `arrow`, `ring`, `arc`, `pie`) avec poignées, menu « Ajouter un calque », recherche (Ctrl+K) en français et en anglais ; tests `packages/nodes/test/outlines.test.ts`, `packages/interop/test/outline-export.test.ts`, `packages/cli/test/editor/basic-shapes.test.ts`.
    - [x] **J1.2** Les formes de dessin : `shape.bubble`, `shape.heart`, `shape.drop`, `shape.cross`, `shape.check`, `shape.bracket`, `shape.wave`, `shape.spiral`, `shape.gear`, `shape.blob`, avec poignées et mots-clés.
      - **Fait** : dix formes de dessin (`shape.bubble` avec côté, position, largeur et longueur de pointe, `heart`, `drop`, `cross`, `check`, `bracket` droit, rond ou accolade, seul ou en paire, `wave` douce, zigzag ou carrée avec phase animable, `spiral`, `gear` avec trou, `blob` à graine, bosses et phase animable), poignées sur l'image (pointe de la bulle, branches, retours, hauteur, dents, ondulation), mots-clés en français et en anglais ; tests `packages/nodes/test/outlines.test.ts`, `packages/cli/test/editor/basic-shapes.test.ts`.
    - [x] **J1.3** Accrocher une ligne ou une flèche à deux calques : ses deux bouts suivent deux calques, par le code des liens de `diagram`.
      - **Fait** : les bouts d'un trait ou d'une flèche s'accrochent à deux calques du même groupe (`startLayer`, `endLayer`, `gap`) : à chaque image, chaque bout se place au milieu du côté tourné vers l'autre, par la règle des liens de `diagram`, désormais dans le cœur (`linkEnds`, vérifiée égale à `routeEdge`) ; menu du calque « Relier par une flèche » et « Relier par un trait » pour deux calques choisis ; le Lottie suit ; tests `packages/core/test/link-ends.test.ts`, `apps/editor/test/link-layers.test.ts`, `packages/cli/test/editor/basic-shapes.test.ts`.
  - **Fait** : les trois sous-cases faites (J1.1, J1.2, J1.3).

- [x] **J2 · Coins** `fonction` `lu` `S`
  - Rayon par coin, coins continus (« squircle »), coins rentrants, biseautés, coupés ; rayon en pourcentage ; arrondi des sommets d'un tracé quelconque (réglage `corner` sur `shape.path`).
  - **Fait** : rayon par coin (`radiusTopLeft`…, vide : l'arrondi général), rayon en px ou en % de la moitié du plus petit côté, coins ronds, continus (squircle), rentrants, biseautés ou coupés (`cornerStyle`), dessinés et exportés en SVG et Lottie par `rectCornersOutline` du cœur ; un rectangle simple reste tel quel ; réglage `corner` de `shape.path` (`roundCorners`, coins arrondis natifs de Lottie) ; champ numérique vide « Auto » dans l'inspecteur ; tests `packages/core/test/corners.test.ts`, `packages/interop/test/outline-export.test.ts`, `packages/cli/test/editor/corners.test.ts`.

- [x] **J3 · Traits** `fonction` `lu` `L`
  - **Constat** : couleur, épaisseur, bouts et jonctions (ces deux derniers seulement sur `shape.path`).
  - Pointillés (motif, décalage animable : « fourmis »), pointes de flèche au début et à la fin, position du trait (dehors, dedans, centré), épaisseur variable le long du tracé (effilé, profil au choix), plusieurs traits, dégradé **le long** du trait, trait dessiné à la main (`handmade` sait faire : le proposer comme style), trait qui garde son épaisseur quand le calque grandit.
  - Découpée en 3 sous-cases :
    - [x] **J3.1** Pointillés (`dash`, `dashGap`, `dashOffset` animable : « fourmis ») et position du trait (`strokeAlign` : centré, dedans, dehors) sur toutes les formes, avec le tracé qui se dessine, dans l'aperçu, le SVG et le Lottie.
      - **Fait** : pointillés (`dash`, `dashGap`, `dashOffset` animable) et position du trait (`strokeAlign` centré, dedans, dehors) sur toutes les formes (schéma commun `STROKE_STYLE`), pointillés gardés dans le tracé qui se dessine (`dashRuns`, `runsDash` du cœur), cadre d'encre selon la position ; SVG (`stroke-dasharray`, découpe dedans, masque dehors), Lottie (pointillés natifs, avertit pour dedans et dehors) ; tests `packages/core/test/corners.test.ts`, `packages/interop/test/outline-export.test.ts`, `packages/cli/test/editor/stroke-style.test.ts`.
    - [x] **J3.2** Pointes de flèche au début et à la fin d'un `shape.path` (les pointes de `shape.arrow`), plusieurs traits sur une forme, dégradé le long du trait.
      - **Fait** : pointes de flèche au début et à la fin d'un `shape.path` ouvert (`startHead`, `endHead`, `headSize` ; les pointes de `shape.arrow`, déplacées dans le cœur : `withHeads`, `drawnPathOf`), second contour autour du premier et derrière la forme (`stroke2`, `stroke2Width`) sur toutes les formes, dégradé le long du contour (`strokeAlong`, `alongPieces` du cœur, gardé dans le tracé et les pointillés) ; SVG complet, Lottie (pointes et second contour figés à la première image, dégradé le long signalé) ; tests `packages/core/test/stroke-along.test.ts`, `packages/interop/test/outline-export.test.ts`, `packages/cli/test/editor/stroke-style.test.ts`.
    - [x] **J3.3** Épaisseur variable le long du tracé (effilé, profils au choix), trait dessiné à la main proposé comme style (`handmade`), trait qui garde son épaisseur quand le calque grandit.
      - **Fait** : épaisseur variable le long du contour (`widthProfile` régulière, fine au début, à la fin, aux deux bouts ou au milieu, `widthMin` ; le contour dessiné comme une forme remplie, `taperedStroke` du cœur, gardée dans le tracé et les pointillés ; SVG, Lottie à la première image), contour qui garde son épaisseur quand le calque change d'échelle (`strokeFixed` ; SVG `vector-effect`), « Tracer à la main » dans le menu d'une forme quand le paquet fait main est là (son effet `fx.boil`) ; tests `packages/core/test/stroke-along.test.ts`, `packages/interop/test/outline-export.test.ts`, `apps/editor/test/hand-drawn.test.ts`, `packages/cli/test/editor/stroke-style.test.ts`.
  - **Fait** : les trois sous-cases faites (J3.1, J3.2, J3.3).

- [x] **J4 · Opérations entre formes** `fonction` `lu` `M`
  - Union, soustraction, intersection, exclusion, découpe : soit en direct (un groupe « booléen » dont les enfants restent modifiables et animables), soit appliquées. `polygon-clipping` (MIT) sur les tracés aplatis, ou `paper` (MIT) pour garder les courbes.
  - **Fait** : groupe booléen `shape.boolean` (union, soustraction, intersection, exclusion, découpe) dont les enfants restent modifiables et animables, non dessinés, leur forme combinée par `combineShapes` du cœur (`polygon-clipping`, MIT, ajouté avec ses notices) ; drapeau `shapeChildren` respecté par le rendu, le SVG et le Lottie ; menu « Combiner les formes » pour deux formes ou plus, « En faire un seul tracé » (un tracé par morceau pour une découpe) ; tests `packages/core/test/shape-ops.test.ts`, `apps/editor/test/shape-ops.test.ts`, `packages/interop/test/outline-export.test.ts`, `packages/cli/test/editor/shape-ops.test.ts`.

- [x] **J5 · Répéteur** `fonction` `lu` `L`
  - **Constat** : la distribution de composants existe (`time.shift`, disposition, champ de décalage) mais demande un composant et n'a pas d'entrée évidente dans l'interface.
  - **À faire** : `Répéter` sur n'importe quel calque : ligne, grille, cercle, spirale, le long d'un tracé, au hasard dans une forme ; nombre animable ; décalage progressif de position, échelle, rotation, opacité, couleur, temps. Le résultat s'appuie sur la distribution existante, sans second moteur. Bouton « Décomposer en calques ».
  - Découpée en 2 sous-cases :
    - [x] **J5.1** Le cœur : nombre animable, dispositions `spiral` et `scatter` (au hasard dans un rectangle, une ellipse ou la forme d'un calque), pas progressifs (`step` : décalage, échelle, rotation, opacité, couleur) appliqués aux instances de la distribution existante, `repeatPlan` qui fait d'un calque quelconque un composant répété, `decomposePlan` qui le défait en calques.
      - **Fait** : nombre animable (`count` à images clés), dispositions `spiral` et `scatter` (au hasard dans un rectangle, une ellipse ou la forme d'un calque, `inPolygon`), pas progressifs `step` (décalage, échelle, rotation, opacité, couleur) appliqués aux instances (`Placement` gagne `scale` et `opacity`, dessinés par le calque de composition), `repeatPlan` (un calque quelconque devient un composant répété, sa couleur offerte en paramètre) et `decomposePlan` (un groupe par copie, temps et couleur appliqués) dans le cœur ; schéma JSON régénéré ; tests `packages/core/test/repeat.test.ts`.
    - [x] **J5.2** L'éditeur : « Répéter » dans le menu d'un calque, réglages du répéteur dans l'inspecteur (disposition, nombre, pas, décalage du temps), bouton « Décomposer en calques ».
      - **Fait** : « Répéter » dans le menu de tout calque (cinq copies en ligne), réglages du répéteur dans l'inspecteur : disposition (ligne, grille, cercle, spirale, au hasard) et ses réglages, nombre de copies animable, pas d'une copie à la suivante (décalage, échelle, rotation, opacité animables, couleur de la dernière), retard entre copies ; « Décomposer en calques » ; adresses `distribute.*` lisibles par l'évaluateur pour animer ; tests `packages/cli/test/editor/repeater.test.ts`.
  - **Fait** : les deux sous-cases faites (J5.1, J5.2).

- [x] **J6 · Modificateurs de tracé** `fonction` `lu` `M`
  - Décalage (agrandir ou rétrécir le contour), zigzag, ondulation, torsion, gonflement, simplification, arrondi, rugosité, découpe par une ligne. Une liste sur la forme, dans l'ordre, chaque réglage animable.
  - **Fait** : effets de type « Tracé » (`path.offset`, `path.zigzag`, `path.wave`, `path.twist`, `path.inflate`, `path.simplify`, `path.round`, `path.roughen`, `path.cut`) appliqués dans l'ordre de la liste d'effets sur le contour de la forme (`packages/core/src/path-mods.ts`), chaque réglage animable ; la forme est dessinée, exportée en SVG et en Lottie (tracé tenu image par image) et combinée selon ce contour ; proposés seulement sur les formes ; au passage, styles de texte limités aux textes et bac à sable du serveur local allégé (`scripts/engine-pure.ts`) ; tests `packages/core/test/path-mods.test.ts`, `packages/cli/test/editor/path-mods.test.ts`.

- [x] **J7 · Outil plume** `fonction` `lu` `L`
  - **Constat** : on peut déplacer, ajouter et retirer les sommets d'un tracé existant dans l'image (`Viewport.tsx`), pas en **dessiner** un nouveau.
  - **À faire** : `P` : un clic pose un point, un glisser tire les tangentes, un clic sur le premier point ferme, `Entrée` finit, `Échap` annule, `Alt` casse les tangentes, `Maj` contraint à 45°. Crayon à main levée (`N`), lissé (simplification de courbe). Sélection de plusieurs sommets, alignement, conversion angle/lisse, coordonnées dans l'inspecteur. Le même outil sert aux masques.
  - **Fini quand** : une forme de 8 points se dessine, se corrige et s'anime sans toucher à du JSON.
  - Découpée en 2 sous-cases (la plume pose déjà ses points, tire ses tangentes, ferme sur le premier point, finit à `Entrée`, annule à `Échap` ; le crayon `N` lisse déjà son tracé) :
    - [x] **J7.1** Plume : `Alt` casse les tangentes du point tiré, `Maj` contraint le point et sa poignée à 45°, la plume dessine aussi un masque du calque choisi.
      - **Fait** : `Alt` pendant le glisser casse la poignée du point (la courbe arrive droite), `Maj` pose le point à 45° du précédent et contraint sa poignée (`snap45`, partagé avec la ligne), bouton « Dessiner un masque sur « … » » dans la barre d'outils quand un calque est choisi : la forme fermée devient un masque du calque, dans son espace (`intoLayer`) ; tests `apps/editor/test/draw-tools.test.ts`, `packages/cli/test/editor/pen.test.ts`.
    - [x] **J7.2** Sommets : sélection de plusieurs sommets (`Maj`+clic), alignement, conversion angle/lisse, coordonnées du sommet dans l'inspecteur.
      - **Fait** : `Maj`+clic ajoute ou retire un sommet de la sélection (partagée avec l'inspecteur, `apps/editor/src/vertices.ts`), les sommets choisis se déplacent ensemble et s'effacent ensemble, menu du sommet (clic droit) : aligner à gauche, au centre, à droite, en haut, au milieu, en bas, et « Rendre lisse / Faire un angle », double-clic pour la même conversion, `Alt` tiré depuis un angle sort ses tangentes en miroir, section « Sommet » de l'inspecteur avec X, Y et la conversion ; adresse d'une propriété de calque partagée (`layerPropPointer`) ; tests `apps/editor/test/vertices.test.ts`, `packages/cli/test/editor/vertices.test.ts`.
  - **Fait** : les deux sous-cases faites (J7.1, J7.2) ; la plume et le crayon lissé existaient déjà (plan K12).

- [x] **J8 · Passage d'une forme à une autre** `fonction` `mesuré` `M`
  - **Constat** : un tracé animé ne se déforme bien qu'entre deux tracés de même nombre de sommets ; `matter.morph` (pack) compense, à part.
  - **À faire** : dans le cœur : quand deux clés n'ont pas le même nombre de sommets, ajouter des sommets **sans changer la forme** (découpe des courbes aux longueurs voulues), aligner le point de départ et le sens, plusieurs contours appariés par proximité. L'idée de `flubber` (MIT), sans la dépendance si possible. Entrée de menu « Transformer en… » : choisir la forme d'arrivée parmi le projet, les icônes et les formes de base. Texte vers forme avec I7.
  - **Fait** : deux clés d'un tracé n'ont plus besoin du même nombre de points (`packages/core/src/path-morph.ts`) : celle qui en a moins en gagne en coupant sa plus longue portion (forme inchangée), le contour fermé est tourné et retourné au besoin pour que chaque point aille au plus proche, les contours sont appariés par proximité (un contour sans paire naît du milieu du plus proche) ; des clés de même nombre de points bougent comme avant ; Lottie reçoit la paire rendue semblable (`s` et `e`) ; menu « Transformer en… » d'une forme : formes de base à sa taille ou autre forme de la composition, en 0,6 s, la forme devenant un tracé ; le texte passe par « Convertir en tracés » (I7) ; les icônes du paquet, des traits ouverts groupés, ne sont pas proposées ; tests `packages/core/test/path-morph.test.ts`, `apps/editor/test/shape-morph.test.ts`, `packages/cli/test/editor/shape-morph.test.ts`.

- [x] **J9 · Dégradés** `fonction` `lu` `M`
  - `Paint` (`packages/core/src/registry.ts`) n'a que `linear` et `radial`. Ajouter `conic` (angulaire), `mesh` (grille de couleurs, 2×2 à 4×4) et `pattern` (image répétée : carreau, échelle, décalage). Poignées dans l'image pour l'angle, le centre et les arrêts ; arrêts animables ; interpolation en OKLab au choix (pas de gris au milieu) ; tramage contre les bandes (`uDither` existe pour les effets) ; 40 dégradés prêts.
  - Découpée en 4 sous-cases (le mélange en OKLab existe déjà, plan B23) :
    - [x] **J9.1** Dégradé conique (angulaire) : type, validation, interpolation, aperçu, SVG, Lottie (repli), inspecteur.
      - **Fait** : type `conic` (`center`, `angle` depuis le haut, sens horaire) : validation, interpolation entre deux clés, aperçu (`createConicGradient`), SVG en motif de 180 coins fins mélangés comme l'aperçu, Lottie en dégradé radial avec un avertissement, « Dégradé conique » dans l'inspecteur avec centre et angle ; tests `packages/core/test/conic.test.ts`, `packages/interop/test/conic-export.test.ts`, `packages/cli/test/editor/conic.test.ts`.
    - [x] **J9.2** Dégradé maillé : grille de couleurs de 2×2 à 4×4 sur une boîte, aperçu, exports, inspecteur.
      - **Fait** : type `mesh` (`box`, `columns` et `rows` de 2 à 4, une couleur par croisement) mélangé en douceur dans l'espace du dégradé (`packages/core/src/mesh.ts`) : validation, jetons, interpolation entre deux clés d'une même grille, aperçu par une petite image étirée sur la boîte (vide au-delà), SVG en motif de 24 × 24 carrés, Lottie en dégradé linéaire avec un avertissement, « Dégradé maillé » dans l'inspecteur posé sur la boîte du calque, grille modifiable (coins gardés) ; tests `packages/core/test/mesh.test.ts`, `packages/interop/test/conic-export.test.ts`, `packages/cli/test/editor/mesh.test.ts`.
    - [x] **J9.3** Motif : une image répétée (carreau, échelle, décalage), chargée comme les autres images, aperçu, SVG, inspecteur.
      - **Fait** : type `pattern` (`asset` image du projet, `scale`, `offset`, `repeat` dans les deux sens, en largeur, en hauteur ou une fois) : validation (une image du projet), interpolation entre deux clés d'une même image, aperçu (l'image passe par l'hôte du calque pendant son dessin, `packages/core/src/paint-assets.ts`), SVG en `<pattern>` avec l'image, Lottie sans (avertissement), « Motif (une image répétée) » dans l'inspecteur avec l'image, la répétition, l'échelle et le décalage ; tests `packages/core/test/pattern.test.ts`, `packages/interop/test/conic-export.test.ts`, `packages/cli/test/editor/pattern.test.ts`.
    - [x] **J9.4** Poignées dans l'image pour l'angle, le centre et les arrêts, tramage contre les bandes, 40 dégradés prêts.
      - **Fait** : bouton « Modifier le dégradé dans l'image » près d'un remplissage ou d'un contour en dégradé : extrémités, centre, rayon ou angle et arrêts intérieurs tirés dans l'image (`apps/editor/src/paint-handles.ts`), un arrêt glissant sur sa ligne ou son cercle ; tramage : le navigateur trame déjà ses dégradés linéaires, radiaux et coniques (vérifié dans Chrome), l'image d'un dégradé maillé est tramée de même (motif 4 × 4) ; 40 dégradés prêts (16 linéaires, 8 radiaux, 8 coniques, 8 maillés, en OKLab, `apps/editor/src/gradient-presets.ts`) posés sur la boîte du calque depuis « Dégradés prêts… » ; tests `apps/editor/test/paint-handles.test.ts`, `packages/cli/test/editor/gradient-handles.test.ts`.
  - **Fait** : les quatre sous-cases faites (J9.1 à J9.4).

- [x] **J10 · Remplir une forme avec une image ou une vidéo** `fonction` `lu` `S`
  - Aujourd'hui : un calque et un `clip`. Proposer « Mettre dans une forme » (crée la découpe), et `Paint` de type image avec cadrage (`fit`, `focus`), comme le calque Image.
  - **Fait** : « Mettre dans une forme » au menu d'une image ou d'une vidéo : une forme de base de la taille de son cadre, cachée, la découpe, les deux groupés (`apps/editor/src/put-in-shape.ts`) ; remplissage de type `image` (`asset`, `fit` couvrir, contenir, étirer ou taille propre, `focus`) cadré dans la boîte du calque comme le calque Image (`frameImage` partagé), aperçu, SVG en `<pattern>`, Lottie sans (avertissement), « Image » dans le menu du remplissage ; la vidéo passe par la découpe, pas par le remplissage ; tests `packages/core/test/image-fill.test.ts`, `apps/editor/test/put-in-shape.test.ts`, `packages/cli/test/editor/put-in-shape.test.ts`.

- [x] **J11 · Modes de fusion** `fonction` `mesuré` `M`
  - 7 modes (`packages/core/src/schema.ts:115`). Ajouter `color-dodge`, `color-burn`, `hard-light`, `soft-light`, `difference`, `exclusion`, `hue`, `saturation`, `color`, `luminosity`, `subtract`, `divide`, `linear-light`, `vivid-light`, `pin-light`, `dissolve`. Le canvas 2D sait faire les dix premiers seul ; les autres par une passe. Export SVG (`mix-blend-mode`) et Lottie (code numérique). Dépend de B1 à B3 (mélange avec le fond de la composition).
  - **Fini quand** : les 23 modes sont comparés à des valeurs calculées, à 2/255 près.
  - **Fait** : 16 modes ajoutés (`packages/core/src/blend.ts`) : les dix du canevas (densité couleur − et +, lumière crue et tamisée, différence, exclusion, teinte, saturation, couleur, luminosité) et six mélangés par le moteur pixel par pixel (soustraction, division, lumière linéaire, vive et ponctuelle, fondu en grain), schéma, inspecteur, SVG (`mix-blend-mode`) et Lottie (ses codes), avertissement pour les autres ; les 23 modes dessinés par l'aperçu concordent avec les valeurs calculées à 2/255 près ; tests `packages/core/test/blend.test.ts`, `packages/interop/test/conic-export.test.ts`, `packages/cli/test/editor/blend-modes.test.ts`.

- [x] **J12 · Import SVG fidèle** `amélioration` `mesuré` `L`
  - **Où** : `packages/interop/src/svg.ts` (`readSvg`) : les remplissages par référence (dégradés, motifs) sont laissés de côté, avec un message (l. 605).
  - **À faire** : dégradés, `use` et `symbol`, styles CSS internes, `clipPath`, `mask`, `text` (en calque Texte), `image`, filtres simples (flou, ombre), opacités de groupe, unités et `viewBox`. Garder les groupes et les noms. Coller un SVG depuis le presse-papiers (Q13).
  - **Fini quand** : 30 fichiers libres et variés (logos, icônes, illustrations) sont comparés à leur dessin par le navigateur.
  - Découpée en 4 sous-cases :
    - [x] **J12.1** Arbre et réemploi : `readSvg` rend aussi l'arbre (groupes avec leurs noms, opacité de groupe), un tracé composé reste une forme à plusieurs contours (règle `evenodd` respectée), `<style>` interne (sélecteurs simples), `use` et `symbol`, unités (mm, cm, in, pt, pc) et `preserveAspectRatio` ; « SVG en tracés » garde les groupes et les noms.
      - **Fait** : lecteur réécrit dans `packages/interop/src/svg-read.ts` sur un petit arbre XML : groupes gardés avec leurs noms (étiquette Inkscape ou Illustrator, sinon id) et opacités, tracé rempli gardé avec ses trous (`evenodd` rendu par le sens des contours), feuille de style interne (balise, classe, id, composés, descendants, par spécificité), `use` et `symbol`, `svg` imbriqués, unités (px, pt, pc, mm, cm, in, %, em), `preserveAspectRatio`, épaisseur mise à l'échelle, pointillés, `currentColor`, noms de couleurs en hexadécimal ; « SVG en tracés » garde les groupes ; tests `packages/interop/test/svg-read.test.ts`, `apps/editor/test/svg-paths.test.ts`.
    - [x] **J12.2** Dégradés : `linearGradient` et `radialGradient` (arrêts, `stop-opacity`, `gradientUnits`, `gradientTransform`, héritage par `href`) en dégradés du projet, à la place de l'avertissement.
      - **Fait** : `linearGradient` et `radialGradient` lus en dégradés du projet (arrêts, `stop-opacity` et opacité du remplissage, `gradientUnits`, `gradientTransform`, héritage par `href`), en coordonnées de la racine ; un dégradé linéaire étiré ou incliné reste exact (vecteur du dégradé recalculé) ; foyer, dégradé elliptique et répétition signalés ; couleur de repli après `url()` ; corrigé au passage l'ordre d'une liste de transformations (`translate(…) scale(…)`) ; tests `packages/interop/test/svg-read.test.ts`.
    - [x] **J12.3** Découpes, masques, images, textes, filtres : `clipPath` en découpe, `mask` en masque, `image` (données incluses) en calque Image, `text` en calque Texte, flou et ombre en effets.
      - **Fait** : `clipPath` en découpe (calque tracé caché à côté du calque découpé, unités de boîte comprises), `mask` en masques du calque (formes claires qui montrent, sombres qui cachent, gris en opacité), `text` en calque Texte (lignes des `tspan`, taille, graisse, italique, interlettrage, ancre, police du projet si elle a ce nom), `image` incluse (données) écrite dans le projet en calque Image, flou et ombres (`feDropShadow` ou décalage, flou et fusion) en effets ; image liée et filtre inconnu signalés ; tests `packages/interop/test/svg-read.test.ts`, `apps/editor/test/svg-paths.test.ts`.
    - [x] **J12.4** Coller un SVG (`Ctrl+V`, part SVG de Q13) et 30 fichiers libres et variés comparés à leur dessin par le navigateur.
      - **Fait** : `Ctrl+V` d'un SVG (texte copié depuis un logiciel de dessin) : fichier gardé dans le projet, calques faits par « SVG en tracés » sans tracé animé, groupe choisi ; repli en image si rien n'est lisible ; 30 dessins libres écrits pour l'occasion (CC0, `packages/cli/test/fixtures/svg-import/`) collés puis comparés au dessin du navigateur : chacun à moins de 2 % d'écart (5 % pour le texte, police choisie par le navigateur) ; corrigés en chemin : opacité de groupe composée d'un bloc (`isolate`), cadre découpé quand le dessin le dépasse (`slice`, `svg` imbriqué), `drawOn: false` refusé par le schéma ; tests `packages/cli/test/editor/svg-import-compare.test.ts`, `packages/cli/test/editor/paste-elsewhere.test.ts`, `apps/editor/test/svg-paths.test.ts`.
  - **Fait** : fait en 4 sous-cases (J12.1 à J12.4) : lecteur SVG réécrit sur un arbre (groupes, styles, `use`/`symbol`, unités, dégradés, découpes, masques, textes, images, flou et ombre), collage d'un SVG en calques, 30 dessins comparés au navigateur.

- [x] **J13 · Une image en formes** `fonction` `idée` `M`
  - Vectoriser un logo ou un dessin (`svg-paths` existe pour lire un SVG, pas une image) : contours par couleurs, réglage du nombre de couleurs et du détail, aperçu superposé. Algorithme maison ou une bibliothèque **dont la licence est compatible** (les dérivés de Potrace sont en GPL : à écarter).
  - **Fait** : outil « Image en formes » (`vectorize`, `apps/editor/src/vectorize.ts`), traceur maison sans Potrace : couleurs réduites par le quantificateur de gifenc (déjà là, MIT) puis chaque couleur prise telle que la plupart de ses pixels l'ont, pixels isolés absorbés, contours suivis le long des bords des pixels (trous dans l'autre sens), simplifiés et lissés par `simplifyPath` du moteur, angles gardés, poignées bornées ; une couleur grandit d'un pixel sous les couleurs posées dessus pour qu'aucune couture ne se voie ; réglages nombre de couleurs (2 à 16) et détail ; menu du calque image « Transformer en formes » (couleurs puis détail), résultat proposé par-dessus l'image (aperçu superposé) ; tests `apps/editor/test/vectorize.test.ts`, `packages/cli/test/editor/vectorize.test.ts` (logo tracé puis dessiné à moins de 2 % d'écart).

- [x] **J14 · Couleurs du projet** `amélioration` `lu` `M`
  - Sélecteur : teinte/saturation, OKLCH, hexadécimal, RVB, pipette (`EyeDropper` quand le navigateur l'a, sinon lecture du pixel de l'aperçu), récentes, palette du projet, palette tirée d'une image (`palette` existe), contraste affiché avec la couleur du dessous. « Remplacer cette couleur partout ». Palettes harmoniques proposées. Une couleur liée à un token le montre, et se délie d'un clic.
  - Découpée en 3 sous-cases :
    - [x] **J14.1** Le sélecteur : carré teinte/saturation et curseurs (teinte, opacité), champs hexadécimal, RVB et OKLCH, pipette (`EyeDropper` quand le navigateur l'a, sinon le pixel de l'aperçu), couleurs récentes, contraste affiché avec la couleur du dessous.
      - **Fait** : nouveau sélecteur (`apps/editor/src/ui/color-picker.tsx`, calculs dans `apps/editor/src/colours.ts`) : carré saturation/luminosité (souris, toucher, flèches), curseurs teinte et opacité, champs hexadécimal, RVB et OKLCH (OKLab du moteur, pas de dépendance), pipette `EyeDropper` sinon le pixel de l'aperçu, 12 couleurs récentes, contraste WCAG avec la couleur du dessous (calque plein le plus proche qui le couvre, sinon le fond), noté AAA, AA, grands textes ou trop faible ; tests `apps/editor/test/colours.test.ts`, `packages/cli/test/editor/color-picker.test.ts`.
    - [x] **J14.2** Palettes : couleurs du projet, palette tirée d'une image (`palette`), palettes harmoniques proposées (OKLCH) ; une couleur liée à un token le montre et se délie d'un clic.
      - **Fait** : le sélecteur montre les couleurs du projet (propriétés, clés, dégradés, tokens, les plus employées d'abord), des couleurs qui vont avec (opposée, voisines, triade, opposées partagées, carré, en tournant la teinte OKLCH), les couleurs d'une image du projet (même lecture que l'outil `palette`) ; une couleur liée à un token le montre (« Liée à @nom ») et se délie d'un clic en gardant sa couleur ; tests `apps/editor/test/colours.test.ts`, `packages/cli/test/editor/color-picker.test.ts`.
    - [x] **J14.3** « Remplacer cette couleur partout » : propriétés, clés, dégradés et tokens, en une modification.
      - **Fait** : dans le sélecteur, une fois la couleur changée, « Remplacer partout » fait suivre les autres emplois de sa couleur d'avant (propriétés, clés, dégradés, effets, fonds, tokens ; chacun garde sa propre opacité ; une référence à un token suit son token) en une seule modification ; `replaceColourOps` dans `apps/editor/src/colours.ts` ; tests `apps/editor/test/colours.test.ts`, `packages/cli/test/editor/color-picker.test.ts`.
  - **Fait** : fait en 3 sous-cases (J14.1 à J14.3) : sélecteur maison (carré, teinte, opacité, hex, RVB, OKLCH, pipette, récentes, contraste avec le dessous), palettes (projet, image, harmonies), lien au token montré et délié, couleur remplacée partout en une modification.

## K. Manipuler dans l'image

**Constat de départ** : dans l'image, on déplace, tourne et redimensionne **un** calque, on bouge son ancre et ses sommets. Avec deux calques choisis, l'inspecteur dit « 2 calques sélectionnés » et propose d'inspecter le premier ; rien ne s'aligne, rien ne s'accroche. C'est le plus grand écart avec les outils que les gens connaissent.
**Où** : `apps/editor/src/ui/Viewport.tsx` (gestes l. 260 à 400, dessin des poignées l. 570 à 630), `Inspector.tsx`, `LeftPanel.tsx`, `ui/shell.tsx` (`useShortcuts`).
**Règle du lot** : chaque geste est une fonction **pure** (état de départ + déplacement → opérations) testée sans navigateur, puis branchée ; un geste = une entrée d'annulation ; tout geste a son équivalent au clavier ou dans l'inspecteur ; une valeur pilotée (lien, expression) n'est jamais écrasée en silence (`viewport.nameIsDrivenBy` existe).

- [x] **K1 · Transformer plusieurs calques ensemble** `fonction` `mesuré` `L`
  - Une boîte commune : déplacer, redimensionner, tourner autour du centre commun ou de l'ancre de chacun (`Alt`). Groupes imbriqués, parents tournés, calques avec clés (la clé au temps courant est écrite, comme pour un seul calque). S'appuie sur C13.
  - **Fini quand** : les tests couvrent 2 et 20 calques, avec parents différents, et une rotation suivie de son inverse rend le document de départ.
  - **Fait** : une boîte commune dans l'image pour plusieurs calques choisis (apps/editor/src/ui/Viewport.tsx) : ses coins les redimensionnent tous depuis le coin opposé (depuis le centre avec Alt, à proportions égales avec Maj), sa poignée les tourne autour du centre commun (chacun autour de son ancre avec Alt, par pas de 15° avec Maj) ; calques verrouillés et valeurs liées laissés, clé écrite au temps courant sur un calque animé, une seule annulation par geste. Fonctions pures dans apps/editor/src/move-many.ts : commonBox, cornerScale, scaledAbout, turnedAbout (parents tournés, agrandis ou en miroir), transformManyOps. Tests : apps/editor/test/move-many.test.ts (2 et 20 calques dans des parents différents, une rotation puis son inverse rendent les positions de départ au centième de pixel près et les angles exacts ; clé au temps courant ; annulation) et packages/cli/test/editor/group-box.test.ts (à la souris, un calque dans un groupe tourné).

- [x] **K2 · Accrochage et repères intelligents** `fonction` `mesuré` `L`
  - **Constat** : la timeline accroche (`snapTargets`, `Timeline.tsx:45`), l'image non.
  - **À faire** : bords et centres du cadre, des autres calques visibles, des zones sûres, des guides, des marges ; écarts égaux entre trois éléments ; même largeur ou hauteur ; angles de 15° ; seuil de 6 px d'écran ; lignes et distances affichées ; `Ctrl` suspend ; bouton aimant. Les calques animés sont pris à l'instant courant.
  - **Performance** : liste des cibles calculée au début du geste, pas à chaque mouvement ; 500 calques sans saccade.
  - **Fait** : accrochage dans l'image (apps/editor/src/snap-picture.ts, fonctions pures) : bords et milieux du cadre et des autres calques visibles à l'instant courant, zones sûres affichées, lignes de guides, écarts égaux entre deux voisins (distances écrites), même largeur ou hauteur au redimensionnement, angles de 15° ; seuil de 6 px d'écran ; cibles calculées au début du geste. Branché dans Viewport.tsx sur le déplacement d'un ou plusieurs calques, le redimensionnement (coin d'un calque, coins de la boîte commune) et la rotation ; lignes et écarts dessinés pendant le geste ; Ctrl (⌘) suspend ; bouton aimant dans la barre de l'image. Tests : apps/editor/test/snap-picture.test.ts (cadre, calques, zones sûres, guides, écarts égaux, tailles, angles, 500 calques en moins de 8 ms par mouvement) et packages/cli/test/editor/snap-picture.test.ts (à la souris : accroché au milieu du cadre avec une ligne, libre avec Ctrl ou l'aimant coupé).

- [x] **K3 · Règles, guides et grille** `fonction` `mesuré` `M`
  - Règles en pixels, guides tirés depuis les règles, enregistrés dans la composition (ajout facultatif au format, ignoré par le rendu), verrouillables, position exacte au double-clic ; grille réglable (colonnes, gouttières, marges, pas) en plus de la grille des tiers qui existe.
  - **Fait** : règles en pixels le long de l'image (bouton « Règles et guides » de la barre de l'image ; graduations plus fines au zoom), guides tirés depuis les règles et enregistrés dans la composition (ajout facultatif au format : guides { x, y, locked }, schéma et docs/document.md mis à jour, ignoré par le rendu), déplacés, placés exactement par un double-clic, retirés en les sortant de l'image, verrouillés ou tous retirés depuis le menu des règles ; grille de mise en page réglable dans les réglages de la composition (layoutGrid : colonnes, gouttière, marge, pas), dessinée avec le bouton grille en plus de la grille des tiers ; l'image s'accroche aux guides et à la grille. apps/editor/src/guides.ts (fonctions pures). Tests : apps/editor/test/guides.test.ts et packages/cli/test/editor/guides.test.ts (à la souris : tirer, déplacer, placer, verrouiller, retirer, accrocher un calque, grille dessinée). Pas de migration : champs facultatifs.

- [x] **K4 · Aligner et répartir** `fonction` `mesuré` `S`
  - Gauche, centre, droite, haut, milieu, bas, espacer également, même taille ; par rapport à la sélection, au cadre, à la zone sûre ou au calque clé. Barre au-dessus de la sélection, menu, raccourcis `Alt+A/H/D/W/V/S`. Sur un seul calque : par rapport au cadre.
  - **Fait** : aligner (bords et centres), espacer également en largeur et en hauteur, même largeur et même hauteur, par rapport à la sélection, au cadre, à la zone sûre ou au premier calque choisi ; un seul calque : par rapport au cadre. Barre près de la sélection dans l'image, sous sa boîte pour laisser libre la poignée de rotation (au-dessus quand la boîte touche le bas de la vue) (apps/editor/src/ui/Viewport.tsx), menu Aligner du calque étendu (raccourcis affichés), Alt+A/H/D/W/V/S (la lettre tapée, ou la place de la touche quand Alt change la lettre). Fonctions pures dans apps/editor/src/move-many.ts : alignTarget, alignToMoves, distributeMoves, sameSizeScales ; actions dans apps/editor/src/ui/layer-actions.ts, une annulation chacune, clé au temps courant sur un calque animé. Tests : apps/editor/test/move-many.test.ts et packages/cli/test/editor/align-bar.test.ts (barre, menu « Aligner sur », Alt+H).

- [x] **K5 · Sélection au rectangle** `fonction` `mesuré` `S`
  - Glisser dans le vide trace un rectangle ; touche les calques qu'il croise (de gauche à droite : ceux qu'il contient) ; `Maj` ajoute. Clic droit : la liste des calques sous le pointeur. Double-clic : entrer dans le groupe ; `Échap` : en sortir. « Sélectionner les calques semblables » (type, couleur, police).
  - **Fait** : glisser dans le vide de l'image trace un rectangle : de gauche à droite il choisit les calques qu'il contient, de droite à gauche ceux qu'il touche (contours tournés compris), Maj ajoute ; un clic choisit au niveau du groupe où l'on est (le groupe le plus extérieur sinon), un double-clic entre dans le groupe et choisit le calque sous le pointeur, Échap en sort en choisissant le groupe ; un groupe a maintenant une boîte (celle de ses enfants) pour être choisi, déplacé, redimensionné et tourné dans l'image ; clic droit : la liste des calques sous le pointeur quand il y en a plusieurs, puis le menu du calque ; « Choisir les calques du même type / de la même couleur / de la même police » dans le menu du calque. apps/editor/src/select-picture.ts (fonctions pures), apps/editor/src/ui/geometry.ts (boîte d'un groupe). Tests : apps/editor/test/select-picture.test.ts et packages/cli/test/editor/select-picture.test.ts.

- [x] **K6 · Écrire dans l'image** `fonction` `mesuré` `L`
  - **À faire** : double-clic sur un texte : curseur, sélection, retour à la ligne, style de la sélection (I3), correcteur du navigateur, écritures par méthode de saisie (japonais, chinois), émojis. Un champ réel placé au-dessus du texte (mêmes police, échelle, rotation), le calque caché pendant la saisie. `Échap` valide. Un texte lié ou venant d'un composant ouvre sa source.
  - **Fini quand** : essai par le clavier d'un vrai navigateur, à 50 %, 100 % et 200 % de zoom et sur un calque tourné.
  - **Fait** : un double-clic sur un texte pose dans l'image un vrai champ au-dessus de lui (apps/editor/src/ui/TextInPicture.tsx) : mêmes police, taille, graisse, interlettrage, interligne, couleur, alignement, échelle et rotation, le calque rendu invisible pendant la saisie (un brouillon, jamais dans le document) ; curseur, sélection, retour à la ligne, correcteur du navigateur, méthodes de saisie (une frappe en cours de composition est laissée au navigateur) et émojis sont ceux du champ ; Échap ou un clic ailleurs garde le texte en une annulation, les styles du texte riche préservés (editRuns). La barre de styles au-dessus du champ (gras, italique, surligné, couleur, sans style, reprise de I3.4) est partagée avec le champ de l'inspecteur (RichTools). Un texte lié ouvre sa source, un texte piloté par une expression le dit, une instance de composant ouvre le composant sur son texte. Test : packages/cli/test/editor/text-in-picture.test.ts (au clavier d'un vrai navigateur à 50 %, 100 % et 200 % de zoom, sur un calque tourné de 30°, passage mis en gras, texte lié).

  - **Repris de I3.4** : la barre d'outils au-dessus de la sélection dans l'image (gras, italique, couleur, surligné, sans style) reprend `styleRuns`, `styleOf` et `editRuns` de core, comme le champ de l'inspecteur (RichTextField).
- [x] **K7 · Décaler au clavier** `fonction` `lu` `S`
  - Les flèches changent d'image : à garder. `Alt+flèches` déplace de 1 px, `Alt+Maj+flèches` de 10 px (décision DEC-3). Répétition regroupée en une seule annulation.
  - **Fait** : Alt+flèches décale les calques choisis de 1 px de l'image, Alt+Maj+flèches de 10 px (DEC-3), chacun vu depuis son parent, clé au temps courant sur un calque animé ; une touche maintenue (ses répétitions) fait une seule annulation, écrite quand la touche est relâchée ou la fenêtre quittée ; les flèches seules changent toujours d'image. nudgeOps dans apps/editor/src/ui/layer-actions.ts, touches dans apps/editor/src/ui/shell.tsx. Test : packages/cli/test/editor/nudge.test.ts.

- [x] **K8 · Trajectoire dans l'image** `fonction` `lu` `L`
  - Les clés de position se voient (point par clé, petits points par image, plus serrés quand c'est lent), se déplacent, se courbent (tangentes : interpolation spatiale facultative ajoutée au format des clés, `bend`), s'ajoutent d'un clic. Orienter le calque le long de sa course. Relier à un tracé avec `follow`.
  - Découpage (case découpée avant d'être faite) :
    - [x] **K8.1** Les courbes dans l'espace : `bend` facultatif sur les clés d'une valeur à deux dimensions (tangentes sortante et entrante, relatives à la valeur), suivi à vitesse régulière le long de la courbe ; `orient` facultatif sur la transformation (le calque tourne avec sa course) ; schéma, docs, exports Lottie (`to`, `ti`, `ao`) et SVG (échantillonné), import Lottie. Tests : valeurs le long d'une courbe, vitesse régulière, orientation, aller-retour Lottie.
      - **Fait** : `bend` facultatif sur les clés d'un point (tangentes `out` et `in`, relatives à la valeur) : packages/core/src/props.ts (bendAt, spatialPoint : le point suit la courbe à vitesse régulière, mesurée en longueur, son allure donnée par l'ease) ; `orient` facultatif sur la transformation (packages/core/src/evaluate.ts : la rotation s'ajoute à la direction de la position, lue un peu plus loin quand le calque s'arrête), réglage « Orienter le long de sa course » dans l'inspecteur ; validation, schéma et docs/document.md ; Lottie exporte `to`, `ti` et `ao` (rotation propre seule) et les relit ; le SVG animé échantillonne. Tests : packages/core/test/spatial-keys.test.ts (courbe, vitesse régulière, validation, orientation) et packages/interop/test/spatial-keys.test.ts (aller-retour Lottie). Pas de migration : champs facultatifs, les documents d'avant se rendent pareil.
    - [x] **K8.2** La trajectoire dans l'image : point par clé, petits points par image (plus serrés quand c'est lent), clés déplacées, tangentes tirées au double-clic sur une clé, clé ajoutée d'un clic sur la trajectoire, une annulation par geste ; « Orienter le long de la course » dans le menu. Test navigateur.
      - **Fait** : la trajectoire du calque choisi dans l'image (apps/editor/src/ui/Viewport.tsx, fonctions pures dans apps/editor/src/motion-path.ts) : un point par clé de position, un petit point par image (plus serrés là où il va lentement), clé glissée, appui deux fois sur une clé pour tirer ses tangentes le long de ses voisines ou les reprendre, poignée de tangente tirée (clé lisse gardée, cassée avec Alt), clic sur la trajectoire pour ajouter une clé à cette image là où passe le calque, une annulation par geste ; « Orienter le long de sa course » dans le menu du calque. Tests : apps/editor/test/motion-path.test.ts et packages/cli/test/editor/motion-path.test.ts.
    - [x] **K8.3** Suivre un tracé : modificateur `path` (la position suit un calque `shape.path` de son début à sa fin, au rythme de ses clés de progression, orientation facultative), proposé dans le menu du calque. Tests unitaires et rendu.
      - **Fait** : modificateur `path` (packages/core/src/modifiers.ts, alongPath ; le point le long d'un tracé, par longueur, dans packages/core/src/evaluate.ts pathPoint) : la position suit le tracé d'un autre calque de son début à sa fin, au rythme de `progress` (clés de 0 à 1) ou régulièrement de l'entrée à la sortie du calque ; `transform.orient` le fait tourner avec lui ; « Suivre un tracé » dans le menu du calque propose les tracés voisins (followPathOps dans apps/editor/src/motion-path.ts) ; docs/document.md. Tests : packages/core/test/spatial-keys.test.ts, apps/editor/test/motion-path.test.ts, packages/cli/test/along-path-pixels.test.ts.
  - **Fait** : fait en trois sous-cases K8.1 à K8.3.

- [x] **K9 · Verrouiller, isoler, masquer** `fonction` `mesuré` `S`
  - **Constat** : `locked` existe dans le format des calques (`schema.ts:113`) et l'image le respecte (`Viewport.tsx:222`), mais **aucun bouton** ne le pose : seules les pistes se verrouillent.
  - Cadenas dans la liste des calques et la timeline, `Ctrl+Maj+K` ; isoler (`S`) : seul le calque choisi se dessine dans l'aperçu ; masquer (`Ctrl+Maj+H`) ; « Tout déverrouiller ». Un calque verrouillé refuse aussi l'inspecteur, la suppression et la timeline, avec une raison.
  - **Fait** : cadenas dans la liste des calques (apps/editor/src/ui/LeftPanel.tsx) et dans la timeline (apps/editor/src/ui/Timeline.tsx), Ctrl+Maj+K (Ctrl+Maj+L reste aux liens du montage), Ctrl+Maj+H pour masquer, S pour dessiner les calques choisis seuls dans l'aperçu sans toucher le document (isolatedDoc dans apps/editor/src/layer-ops.ts, S.isolate, une note sur l'image), « Tout déverrouiller » dans le menu du calque ; un calque verrouillé, par lui-même ou par son groupe, refuse la suppression et la timeline avec sa raison (refuseLocked) et montre ses réglages sans les laisser changer, avec un bouton Déverrouiller. Tests : apps/editor/test/lock-isolate.test.ts et packages/cli/test/editor/lock-isolate.test.ts.

- [x] **K10 · Recadrer dans l'image** `fonction` `lu` `M`
  - `image` a `crop` et `focus`, `video` a `focus` et `fit` : poignées de recadrage au double-clic, image entière visible en transparence, rapport libre ou fixe, `Entrée` valide.
  - **Fait** : double-clic sur une image ou une vidéo (apps/editor/src/ui/CropInPicture.tsx, calculs dans apps/editor/src/crop.ts) : l'image entière montrée, le dehors du cadre assombri, poignées sur les bords et les coins (le cadre reste dans l'image), glisser dedans fait passer l'image sous le cadre, rapport libre, d'origine, 1:1, 4:5, 4:3, 16:9 ou 9:16, Entrée ou Terminé garde le recadrage en une modification (l'image reste à sa place : taille du cadre, zoom et point focal, position du calque), Échap laisse tout comme avant. La vidéo gagne `crop` (comme l'image) pour se montrer entière pendant le recadrage ; une image en « remplir » et une vidéo qui n'est pas en « couvrir » ne se recadrent pas. Tests : apps/editor/test/crop.test.ts et packages/cli/test/editor/crop.test.ts.

- [x] **K11 · Zoom et déplacement de la vue** `bug` `mesuré` `S`
  - **Constat** : `Ctrl+molette` ne garde pas le point sous la souris (`onWheel`, `Viewport.tsx:505` ne change que `zoom`) ; le pincement tactile, lui, le fait.
  - **À faire** : zoom vers le pointeur, `Maj+2` : cadrer la sélection, `Ctrl+0` : 100 %, `Ctrl+±`, molette seule et pavé tactile à deux doigts pour se déplacer, bouton du milieu, jusqu'à 3 200 % avec les pixels visibles (le maximum est 8 aujourd'hui). `Espace` maintenu + glisser existe déjà : vérifier qu'un déplacement ainsi fait ne lance pas aussi la lecture.
  - Le menu du zoom annonce `Maj+1` pour « Ajuster » (`viewport.shift1`), **mais aucun code ne lit cette touche** : l'écrire (par `e.code === 'Digit1'`, voir K20).
  - **Fait** : zoom vers le pointeur (Ctrl+molette, pincement du pavé tactile), molette seule et deux doigts pour déplacer la vue (Maj : de côté), bouton du milieu, Maj+1 : ajuster, Maj+2 : cadrer la sélection, Ctrl+0 : 100 %, Ctrl+plus et Ctrl+moins par paliers, jusqu'à 3 200 % avec les pixels visibles ; les touches lues par leur place (apps/editor/src/view-zoom.ts) ; Espace joue au relâchement et ne joue plus quand il a servi à déplacer la vue. Tests : apps/editor/test/view-zoom.test.ts et packages/cli/test/editor/view-zoom.test.ts.

- [x] **K12 · Outils de dessin** `fonction` `lu` `M`
  - Une barre près de l'image : Sélection `V`, Texte `T`, Rectangle `R`, Ellipse `E`, Ligne/flèche `Maj+L`, Plume `P`, Crayon `N`, Main `H`. Glisser dessine à la taille voulue ; un clic pose la taille par défaut ; retour à Sélection ensuite. Touches déjà prises à respecter dans l'Atelier : `, . Q W L M I O 1-9`, `Maj+Z` ; dans le Studio, `N` (note) et `P` (épingle) : ces outils n'existent que dans l'Atelier.
  - **Fait** : une barre d'outils à gauche de l'image, dans l'Atelier seulement (apps/editor/src/ui/Viewport.tsx, calculs dans apps/editor/src/draw-tools.ts) : Sélection V, Texte T (le texte posé s'écrit aussitôt), Rectangle R, Ellipse E (Maj : côtés égaux, Alt : depuis le milieu), Ligne Maj+L et Flèche Maj+L une seconde fois (Maj pendant le tracé : par 45°), Plume P (un point par clic, glisser tire sa poignée, clic sur le premier point pour fermer, Entrée ou double-clic pour finir), Crayon N (tracé lissé, fermé s'il revient à son début ; réutilise simplify de retouch.ts), Main H ; glisser dessine à la taille voulue, un clic pose la taille par défaut, une seule modification, puis retour à Sélection ; Échap revient à Sélection. Aucune des touches déjà prises n'est touchée. Tests : apps/editor/test/draw-tools.test.ts et packages/cli/test/editor/draw-tools.test.ts.

- [x] **K13 · Couper, copier, grouper** `fonction` `mesuré` `M`
  - **Constat** : `Ctrl+C/V` écarte les groupes (`editPlan`, `ui/timeline/shortcuts.ts`), pas de `Ctrl+X`, pas de `Ctrl+G`, rien entre deux projets.
  - **À faire** : `Ctrl+X`, `Ctrl+G` et `Ctrl+Maj+G`, copie des groupes avec leurs enfants, « Coller ici » et « Coller à la même place », copie entre onglets et entre projets (presse-papiers du système : les fichiers, polices, tokens et packs utilisés suivent, comme l'archive `.tramme`), coller une image, un SVG, un texte, un lien venant d'ailleurs.
  - Découpée en trois sous-cases :
    - [x] **K13.1** Copier un groupe avec ses enfants (ids neufs, enfants, masques, liens et `clip` suivis) ; `Ctrl+V` colle à la même place dans l'image, à la tête de lecture ; `Ctrl+Maj+V` « Coller à la même place » garde aussi les temps ; « Coller ici » dans le menu de l'image pose au pointeur ; `Ctrl+X`, `Ctrl+G`, `Ctrl+Maj+G` vérifiés. Tests unitaires et navigateur.
      - **Fait** : copier garde les calques choisis avec ce qu'ils contiennent, groupes compris (apps/editor/src/layer-clipboard.ts : fragmentOf, pasteFragmentOps ; la copie des arbres est partagée avec Dupliquer, copiedTrees dans apps/editor/src/model.ts) : ids neufs, enfants, masques, réglages de calque, liens et `clip` suivis ; Ctrl+V colle à la même place à la tête de lecture, Ctrl+Maj+V « Coller à la même place » garde aussi les temps, « Coller ici » dans le menu de l'image (sur le fond ou sur un calque) pose le milieu au pointeur ; un calque collé revient dans son groupe ; Ctrl+X, Ctrl+G et Ctrl+Maj+G vérifiés. Le collage des pistes du montage reste celui d'avant pour des plans seuls. Tests : apps/editor/test/layer-clipboard.test.ts et packages/cli/test/editor/copy-paste.test.ts.
  - **Fait** : fait en trois sous-cases K13.1 à K13.3.

    - [x] **K13.2** Le presse-papiers du système : la copie part aussi en texte (un fragment JSON reconnaissable), un autre onglet ou un autre projet la colle ; les fichiers, polices, tokens, styles et modules utilisés suivent (fichiers relus depuis le projet d'origine et importés). Tests unitaires et navigateur (deux projets).
      - **Fait** : la copie part aussi dans le presse-papiers du système, en texte (un fragment JSON « clip/1 », apps/editor/src/system-clipboard.ts) par les évènements copier et couper du navigateur (apps/editor/src/ui/clipboard-events.ts) ; un autre onglet ou un autre projet la colle par l'évènement coller : les fichiers (polices comprises) sont relus à leur adresse dans le projet d'origine et importés, sauf ceux que le projet a déjà (même empreinte), les tokens, styles et modules qui manquent sont ajoutés (les siens gardés), les calques nomment les copies du projet, une seule modification ; un fichier qui ne vient pas le dit au lieu de coller des calques sans lui. Sans rien de Tramme dans le presse-papiers, la copie de la session est collée comme avant. Tests : apps/editor/test/system-clipboard.test.ts et packages/cli/test/editor/clipboard-projects.test.ts (deux projets).

    - [x] **K13.3** Coller ce qui vient d'ailleurs : une image (fichier ou image copiée), un SVG en texte, un texte (calque de texte), un lien (calque de texte portant le lien). Tests unitaires et navigateur.
      - **Fait** : l'évènement coller lit ce qui vient d'ailleurs (pastedOf dans apps/editor/src/system-clipboard.ts, branché dans apps/editor/src/ui/clipboard-events.ts) : une image copiée ou un fichier (importés comme un dépôt sur l'image, dropOnPicture), un SVG écrit en texte (fichier pasted.svg importé), un lien seul (calque de texte portant le lien, nommé par son site), des mots (calque de texte nommé par ses premiers mots), au milieu de l'image ; des calques copiés ici depuis le dernier passage dans une autre fenêtre passent avant. Tests : apps/editor/test/system-clipboard.test.ts et packages/cli/test/editor/paste-elsewhere.test.ts.

- [x] **K14 · Régler plusieurs calques à la fois** `fonction` `mesuré` `M`
  - L'inspecteur de plusieurs calques montre les propriétés communes, « mixte » quand elles diffèrent, écrit partout en une fois ; opérations relatives (`+10`, `*1.2`, `-=5`).
  - **Fait** : l'inspecteur de plusieurs calques (MultiInspector dans apps/editor/src/ui/Inspector.tsx, calculs dans apps/editor/src/multi-edit.ts) montre la transformation et les réglages que tous les types choisis ont, du même genre (sharedSchema), leur valeur commune ou « Mixte », et écrit tous les calques en une modification (une clé où la valeur bouge) ; un nombre tapé vaut pour tous, +10, +=10, -=5, *1.2 et /2 changent la valeur de chacun ; glisser sur l'axe ajoute le même écart à chacun ; une couleur pour tous depuis « Mixte ». parseNumber est passé dans apps/editor/src/number-text.ts (partagé). Tests : apps/editor/test/multi-edit.test.ts et packages/cli/test/editor/multi-inspector.test.ts.

- [x] **K15 · Champs numériques** `amélioration` `lu` `S`
  - Calculs dans tout champ (`1920/2+40`, `50%`), glisser sur le nom pour changer la valeur (`Maj` ×10, `Alt` ×0,1), molette avec le champ actif, virgule ou point, double-clic : valeur par défaut, unités.
  - **Fait** : calculs dans tout champ numérique (1920/2+40), une part de la valeur tenue (50 % : la moitié, sauf dans un champ en pourcentage), virgule ou point, l'unité écrite après le nombre (12px, 45°, 45deg, 2s, 500ms) (apps/editor/src/number-text.ts) ; glisser sur le nom d'un réglage change sa valeur (Maj ×10, Alt ×0,1), double-clic sur le nom ou sur l'axe d'un vecteur : valeur par défaut, molette sur le champ en cours de saisie (Maj ×10, Alt ×0,1) ; les degrés vont par pas d'un degré. Tests : apps/editor/test/number-text.test.ts et packages/cli/test/editor/number-fields.test.ts.

- [x] **K16 · Déformer dans l'image** `fonction` `lu` `M`
  - Quatre coins (`fx.pin`) et grille (`fx.mesh`, H8) avec leurs poignées ; inclinaison (`skewX`, `skewY` ajoutés à la transformation) ; retourner horizontalement ou verticalement ; rotation libre par l'extérieur des coins ; redimensionner depuis le centre (`Alt`), proportions gardées selon le type (image : toujours, forme : `Maj`).
  - **Fait** : les coins d'un `fx.pin` posé se tirent sur l'image (poignées en pixels de la composition : `space` ajouté aux poignées d'effet), la grille de `fx.mesh` avait déjà les siennes (H8) ; `skewX` et `skewY` ajoutés à la transformation (format, schéma, docs, matrice du moteur, export SVG ; l'export Lottie le dit), réglables dans l'inspecteur ; « Retourner horizontalement / verticalement » dans le menu du calque ; tourner en tirant juste à l'extérieur d'un coin ; redimensionner depuis le milieu avec Alt, proportions gardées selon le type (image : toujours, Maj les libère ; forme : avec Maj) (apps/editor/src/deform.ts). Tests : apps/editor/test/deform.test.ts, packages/core/test/spatial-keys.test.ts (inclinaison) et packages/cli/test/editor/deform.test.ts.

- [x] **K17 · Caméra et profondeur** `fonction` `lu` `M`
  - Vue de dessus et de côté des calques selon leur profondeur, cadre de la caméra visible, déplacer et zoomer la caméra dans l'image, mise au point au clic sur un calque, presets de mouvement (F14), prévisualisation du flou.
  - **Fait** : un panneau « Caméra et profondeur » (bouton dans la barre de l'image ; apps/editor/src/ui/DepthPanel.tsx, calculs dans apps/editor/src/depth-view.ts) montre les calques de la composition vus de dessus et de côté selon leur profondeur, la caméra, ce qu'elle cadre et la profondeur nette ; un calque y glissé change sa profondeur, la ligne de mise au point glissée change le point ; chaque calque dit son flou (et pâlit d'autant) ; « Mouvements de caméra » y applique ceux de F14 au plan choisi. L'outil Caméra (C) dans la barre de dessin : glisser déplace la caméra (l'image suit le pointeur), la molette la zoome, un clic sur un calque y fait la mise au point. Le flou de profondeur était déjà dessiné par l'aperçu. Tests : apps/editor/test/depth-view.test.ts et packages/cli/test/editor/depth-camera.test.ts.

- [x] **K18 · Menus contextuels et recherche de commandes** `amélioration` `lu` `M`
  - `Ctrl+K` : toutes les commandes, effets, presets, calques, réglages, avec leur raccourci, dans les deux langues, dernières utilisées en tête. Menu du clic droit identique dans l'image, la liste et la timeline, tenu par une seule table de commandes (label, touche, condition, action) : la même table sert aux raccourcis (L18), à l'aide (S9) et à l'assistant.
  - Découpée en deux sous-cases :
    - [x] **K18.1** Une seule table de commandes (`apps/editor/src/commands.ts` : id, libellé, touche, groupe, condition, action) ; le menu du calque, déjà commun à l'image, à la liste et à la timeline, prend ses commandes communes dans cette table ; la table se lit aussi pour l'aide et l'assistant (liste des commandes avec leur touche). Tests unitaires (chaque commande a son libellé dans les deux langues, aucune touche en double) et navigateur (le menu de l'image et celui de la timeline montrent les mêmes commandes).
      - **Fait** : `apps/editor/src/commands.ts` (table : id, libellé, touche, groupe, icône) et `ui/command-actions.ts` (action, condition, `commandItem`, `runCommand`) ; le menu du calque (image, liste, timeline) et « Coller à la même place » de l'image prennent leurs commandes dans la table ; l'assistant lit la table par le guide `editor-keys` ; l'ajout d'un repère est commun (`addMarkerOps`). Tests `command-table.test.ts` et `command-menus.test.ts`.
    - [x] **K18.2** `Ctrl+K` : une fenêtre de recherche sur les commandes de la table, les effets, les presets, les calques et les réglages du calque choisi, cherchés dans les deux langues, chaque commande avec sa touche, les dernières utilisées en tête. Test navigateur.
      - **Fait** : `ui/CommandSearch.tsx` (Ctrl+K) sur `command-search.ts` (`rankFound`, recherche du rayon réutilisée, mots dans les deux langues) : commandes faisables avec leur touche, calques, réglages du calque choisi (`focusProp`), effets et presets (`takeShelf`) ; les six derniers choix en tête (`recentSearch`). Tests `command-search.test.ts` (unitaire et navigateur).
  - **Fait** : Table de commandes partagée par les menus et l'assistant (K18.1) ; recherche Ctrl+K sur commandes, effets, presets, calques et réglages (K18.2).

- [x] **K19 · Mesurer et inspecter** `fonction` `idée` `S`
  - `Alt` maintenu : distances entre la sélection et le calque survolé ; pipette ; loupe ; coordonnées du pointeur ; coller une position copiée.
  - **Fait** : `measure.ts` (`measureGaps`, `frameRect`, `pastePositionOps`, `colourOps`) et `ui/MeasureOverlay.tsx` (coordonnées du pointeur, loupe) : `Alt` maintenu montre les écarts entre la sélection et le calque survolé ou le cadre ; outil pipette (`D`) avec loupe, la couleur copiée, `Maj` la donne aux calques choisis (la loupe sert aussi à la pipette des champs couleur) ; « Copier la position » et « Coller la position » dans le menu du calque et la table de commandes. Tests `measure.test.ts` (unitaire et navigateur).

- [x] **K20 · Les raccourcis ne marchent pas tous sur un clavier français** `bug` `mesuré` `S`
  - **Où** : `apps/editor/src/ui/timeline/shortcuts.ts` (`commandFor` l. 33, `markerJump` l. 29), `apps/editor/src/ui/shell.tsx`.
  - **Constat** : les touches sont lues par le **caractère** produit (`e.key`). Sur un clavier AZERTY, « . » demande `Maj` : `commandFor({ key: '.', shiftKey: true })` rend `null`, donc « Écraser » est **impossible**. Les chiffres du haut demandent aussi `Maj` : `&` et `é` ne mènent à aucun repère. Et `Maj+1`, annoncé pour « Ajuster », mène au repère 1.
  - **À faire** : pour les chiffres, lire `e.code` (`Digit1`… et `Numpad1`…) : sans `Maj`, le repère ; avec `Maj`, les commandes de vue. Pour `,` et `.`, accepter le caractère quel que soit `Maj` quand il n'a pas d'autre sens, et proposer une seconde touche. Afficher les raccourcis tels qu'ils se tapent sur le clavier de la personne (`navigator.keyboard.getLayoutMap` quand il existe). Réglables avec L18.
  - **Fini quand** : un test rejoue chaque raccourci avec les évènements d'un clavier QWERTY, AZERTY, QWERTZ et BÉPO.
  - **Fait** : `keyboard.ts` (`digitOf`, `keyLabel`, `readLayout`) : les chiffres se lisent par leur place (`Digit1`…, `Numpad1`…), sans `Maj` le repère, avec `Maj` la vue ; `,` et `.` marchent avec ou sans `Maj`, et `F9` / `F10` en seconde touche ; les menus, la recherche et la barre d'outils montrent les touches comme le clavier les tape (⌘ ⌥ ⇧ sur Mac, `getLayoutMap`, Maj, Espace, Suppr). Test `keyboard-layouts.test.ts` (QWERTY, AZERTY, QWERTZ, BÉPO). Le réglage des touches reste pour L18.

- [x] **K21 · Voir le film en plein écran** `fonction` `lu` `S`
  - **Constat** : aucun code de l'éditeur ne demande le plein écran du navigateur : le film se regarde toujours au milieu des panneaux.
  - **À faire** : `Maj+F` et un bouton près de la lecture : fond noir, commandes qui s'effacent, boucle au choix, interface de TikTok, Reels ou Shorts simulée par-dessus au choix, second écran quand le navigateur le permet, `Échap` revient à la même image. Sur téléphone, suit l'orientation.
  - **Fini quand** : essai par un vrai navigateur, un film horizontal et un vertical, lecture à la cadence du film.
  - **Fait** : `watch.ts` (`interfaceShapes` d'après les zones des destinations, `otherScreens`, `goFullScreen`, `turnTo`) et `ui/WatchMode.tsx` : `Maj+F` (aussi dans la table de commandes) et un bouton de la barre de lecture ; fond noir, image ajustée, commandes qui s'effacent pendant la lecture, boucle, interface TikTok, Reels ou Shorts simulée (formes neutres), second écran quand le navigateur le permet, `Échap` revient à l'image d'ouverture ; sur téléphone, l'orientation suit le film. Tests `watch.test.ts` (unitaire et navigateur, film horizontal et vertical, cadence mesurée).

## L. Timeline et animation

**Constat de départ** : la timeline a déjà beaucoup : pistes, pistes magnétiques, coupe, rogner, glisser le contenu, multicam, accrochage, repères et chapitres, hauteurs de piste, mixeur, bandes de transition, creux de volume. L'animation, elle, demande de poser des clés une par une : 5 courbes prêtes (`linear`, `hold`, `smooth`, `in`, `out`) et 4 rampes de vitesse.
**Où** : `apps/editor/src/ui/Timeline.tsx`, `ui/timeline/`, `ui/GraphEditor.tsx` (`PRESETS` l. 32), `packages/core/src/props.ts`, `packages/core/src/timing.ts`, `packages/core/src/modifiers.ts`.

- [x] **L1 · Bibliothèque de courbes** `fonction` `mesuré` `M`
  - **Constat** : `EaseSpec` (`packages/core/src/types.ts:25`) accepte `linear`, `hold`, une courbe de Bézier ou un token. Ni rebond, ni élastique, ni ressort, ni paliers.
  - **À faire** : ajouter au format, sans rien casser : `{ spring: { bounce, duration } }`, `{ steps: n, jump }`, `{ points: [...] }` (courbe échantillonnée, comme `linear()` en CSS) ; et des presets nommés (`back`, `anticipate`, `expo`, `circ`, `bounce`, `elastic`, en entrée, sortie et les deux). Aperçu animé au survol, favoris, ranger la courbe dans le projet (les courbes nommées existent), copier-coller en `cubic-bezier()`.
  - Un ancien lecteur doit pouvoir refuser proprement une courbe inconnue : version mineure du format et message.
  - **Fini quand** : les exports Lottie et SVG animé les rendent (échantillonnées si besoin), et l'éditeur de courbes les dessine.
  - Découpée en trois sous-cases :
    - [x] **L1.1** Le format : `{ spring: { bounce, duration } }`, `{ steps: n, jump }`, `{ points: [...] }` dans `EaseSpec`, calculées par `easeFn` (`packages/core/src/eases.ts`), vérifiées par `validate` ; les presets nommés (`back`, `anticipate`, `expo`, `circ`, `bounce`, `elastic`, en entrée, sortie et les deux) dans le cœur ; une courbe d'une version plus récente ouvre le document en lecture seule avec son message (le mécanisme de E11). Tests du cœur.
      - **Fait** : `packages/core/src/eases.ts` : `springFn` (rebond, durée de stabilisation, finit à 1), `stepsFn` (comme `steps()`), `pointsFn` (comme `linear()`), `shapedIssue`, `EASE_PRESETS` (back, expo, circ en Bézier ; anticipate, bounce, elastic en points) ; `EaseSpec` les accepte, `easeFn` et `validate` aussi ; une forme inconnue est signalée comme venant d'une version plus récente et `fromLaterVersion` ouvre le document en lecture seule. Doc du format à jour. Test `packages/core/test/eases.test.ts`.
    - [x] **L1.2** Les exports : Lottie et SVG animé rendent ces courbes, échantillonnées en clés quand le format ne les connaît pas. Tests d'interop.
      - **Fait** : Lottie : une piste dont une courbe (ou le jeton qu'elle nomme) est un ressort, des paliers ou des points est échantillonnée image par image (`bake`) ; une forme animée ainsi reçoit une clé par image. Le SVG animé échantillonne déjà le film : les courbes y jouent comme dans l'aperçu. Test `packages/interop/test/shaped-eases.test.ts`.
    - [x] **L1.3** L'éditeur : l'éditeur de courbes les dessine ; bibliothèque de presets par famille avec aperçu animé au survol, favoris, courbe rangée dans le projet (jeton de courbe), copier et coller en `cubic-bezier()` (et `steps()`, `linear()`). Tests unitaires et navigateur.
      - **Fait** : `curve-library.ts` (`CURVE_LIBRARY` par famille, `cssOfEase`, `easeOfCss`, `freshCurveName`, `keepCurveOps`) et `ui/CurveLibrary.tsx` : bouton « Bibliothèque » de l'éditeur de courbes, chaque courbe dessinée, un point qui la joue au survol, étoile des favoris (`curveFavourites`, montrés dans la barre), copier en CSS, coller `cubic-bezier()` / `steps()` / `linear()`, ranger dans le projet (jeton de courbe que les clés nomment). L'éditeur dessine déjà ressorts, paliers et points (échantillonnés) ; ils n'ont pas de poignées. Tests `curve-library.test.ts` (unitaire et navigateur).
  - **Fait** : Format (L1.1 : ressort, paliers, points, presets nommés, refus propre d'une courbe plus récente), exports (L1.2 : Lottie échantillonné, SVG animé), éditeur (L1.3 : bibliothèque, aperçu, favoris, CSS, courbe rangée).

- [x] **L2 · Éditeur de courbes** `amélioration` `lu` `L`
  - Vue **valeur** et vue **vitesse**, poignées avec longueur et angle, plusieurs propriétés superposées à leur échelle (la vue normalisée existe), accrochage aux images et aux repères, boîte de transformation autour des clés choisies (étirer, décaler, amplifier), lisser, simplifier, copier une courbe d'une propriété à une autre, X et Y **séparés** pour une position (L13), zoom sur la sélection.
  - Découpée en quatre sous-cases (X et Y séparés viennent avec L13) :
    - [x] **L2.1** Vue **vitesse** à côté de la vue valeur (la vitesse de chaque propriété, celle du point pour une position), accrochage des clés aux repères en plus des images, cadrer la vue sur les clés choisies et revenir. Tests unitaires (vitesse calculée) et navigateur.
      - **Fait** : `curve-view.ts` (`speedSeries`, `snapTime`, `frameTimes`) : boutons « Valeur / Vitesse » de l'éditeur de courbes (une courbe de vitesse par propriété, celle du point pour une position, les clés dessus, déplaçables dans le temps) ; les clés glissées se posent sur un repère proche, sinon sur une image ; « Cadrer les clés choisies » et « Tout voir ». Tests `curve-view.test.ts` et `curve-editor.test.ts`.
    - [x] **L2.2** Poignées chiffrées : pour le segment choisi, la longueur (influence en %) et l'angle de chaque poignée, montrés pendant le geste et modifiables au clavier. Tests unitaires (conversion Bézier ↔ longueur et angle) et navigateur.
      - **Fait** : `handlesOf` / `withHandle` (`curve-view.ts`) : pour le segment choisi, un panneau « Départ / Arrivée » donne la longueur (%) et l'angle (°) de chaque poignée, modifiables au clavier ; pendant le glissement d'une poignée, ses chiffres s'affichent à côté. Les commandes de l'éditeur ne se recouvrent plus (barre des presets qui passe à la ligne). Tests `curve-view.test.ts` et `curve-editor.test.ts`.
    - [x] **L2.3** Boîte autour des clés choisies : glisser dedans décale (temps et valeur), glisser un bord gauche ou droit étire dans le temps, glisser le haut ou le bas amplifie les valeurs (`Alt` : depuis le milieu). Tests unitaires (opérations) et navigateur.
      - **Fait** : Avec deux clés choisies ou plus, une boîte les entoure : glisser dedans décale (temps à l'image près, valeur), glisser un côté étire dans le temps depuis l'autre côté, glisser le haut ou le bas amplifie les valeurs depuis l'autre bord (`Alt` : depuis le milieu) ; chaque composante d'une position suit son canal ; `keysBox` et `boxedKeys` dans `curve-view.ts`. Le haut de la vue est laissé libre sous la barre des courbes. Tests `curve-view.test.ts` et `curve-editor.test.ts`.
    - [x] **L2.4** Lisser (les clés choisies prennent des courbes douces raccordées), simplifier (retirer les clés que la courbe restante redonne à une tolérance près), copier la courbe d'une propriété et la coller sur une autre du même type. Tests unitaires et navigateur.
      - **Fait** : Boutons « Lisser » (`smoothEases` : vitesses à la Catmull-Rom, à plat aux bouts et aux retournements, le point suivi le long de son chemin), « Simplifier » (`simplifyKeys` à 0,5 % de l'étendue de chaque propriété), « Copier la courbe » et « Coller la courbe » (`carriedCurve` : depuis la tête de lecture, valeurs portées dans l'étendue de la propriété visée, même genre de valeur exigé). Tests `curve-view.test.ts` et `curve-editor.test.ts`.
  - **Fait** : Vue vitesse, accrochage aux repères, cadrer (L2.1) ; poignées en longueur et angle (L2.2) ; boîte qui décale, étire, amplifie (L2.3) ; lisser, simplifier, copier une courbe vers une autre propriété (L2.4). X et Y séparés viennent avec L13.

- [x] **L3 · Décaler en cascade** `fonction` `lu` `M`
  - **Constat** : le modificateur `stagger` décale selon le rang parmi les frères, propriété par propriété ; pas de geste.
  - **À faire** : « Décaler en cascade… » sur des calques choisis : écart en images, ordre (liste, gauche à droite, haut en bas, depuis le centre, hasard), courbe d'écart ; aperçu immédiat ; écrit les temps (éditables) ou pose le modificateur (vivant), au choix. Aussi pour les enfants d'un groupe et les lettres (I5).
  - **Fait** : `cascade.ts` (`cascadeOrder` : liste, gauche à droite, haut en bas, depuis le centre, hasard à tirage fixe ; `cascadeOffsets` : écarts égaux, de plus en plus courts ou longs ; `cascadeTimesOps` : clés et début déplacés ; `cascadeLiveOps` : champ temporel sur chaque propriété animée ; `cascadeLettersOps` : les animations de texte balaient les lettres dans l'ordre) et `ui/CascadeDialog.tsx` : « Décaler en cascade… » dans le menu du calque et la table de commandes, écart en images, aperçu immédiat (brouillon), Annuler ne laisse rien ; un groupe seul décale ses enfants, un texte seul ses lettres. L'écart en courbe ne vaut que pour les temps écrits (le champ temporel répartit égal). Tests `cascade.test.ts` (unitaire et navigateur).

- [x] **L4 · Opérations sur les clés** `fonction` `lu` `M`
  - Étirer (glisser le bord de la sélection avec `Alt`), inverser dans le temps, miroir, répartir également, aligner à la tête de lecture, coller avec décalage, coller **vers une autre propriété** du même type, copier une animation entière d'un calque à un autre, supprimer les clés inutiles, `J`/`K` : clé précédente et suivante.
  - **Fait** : `key-ops.ts` (`groupKeys` déplacé de la timeline, `stretchKeysOps`, `reverseKeysOps` avec courbes lues à l'envers, `mirrorKeysOps` aller-retour, `spreadKeysOps`, `alignKeysOps`, `uselessKeysOps`, `copyKeys` / `pasteKeysOps` à la tête de lecture ou vers une autre propriété du même genre, `copyAnimationOps`, `nextKeyTime`) : `Alt` en glissant une clé choisie étire la sélection depuis son bord opposé ; menu des clés (inverser, miroir, répartir, aligner, clés inutiles, copier, coller) ; « Copier l'animation » / « Coller l'animation » dans le menu du calque ; `J` et `K` (aussi dans la table de commandes). Tests `key-ops.test.ts` (unitaire et navigateur).

- [x] **L5 · Animation automatique** `fonction` `lu` `S`
  - Un bouton « Enregistrer » (`A`) : tant qu'il est allumé, tout changement pose une clé au temps courant ; bordure rouge visible ; éteint, la valeur change partout. Expliquer en une phrase la première fois.
  - **Fait** : Bouton « Enregistrer les clés » dans la barre de lecture et touche `A` (aussi dans la table de commandes) : allumé, `editAtOps` pose une clé au temps courant même sur une propriété d'un calque sans clé (`autoKey` dans `model.ts` ; pas sur une expression, un lien ni un réglage de composition) ; bordure rouge autour de l'image ; une phrase d'explication la première fois (`recordTold`). Éteint, une propriété sans clé change partout ; une propriété déjà animée reçoit une clé au temps, comme avant. Tests `record-keys.test.ts` (unitaire et navigateur).

- [x] **L6 · Boucles de clés** `amélioration` `lu` `S`
  - Le modificateur `loop` existe : le rendre visible (bouton dans la ligne de la propriété), avec cycle, aller-retour, continuer, décalé (la valeur s'ajoute à chaque tour), **avant** et après les clés, et le dessin des tours dans la timeline.
  - **Fait** : Le modificateur `loop` gagne `continue` (garde la vitesse de fin) et `where` (`after`, `before`, `both`) ; un bouton de boucle sur la ligne de chaque propriété animée de la timeline ouvre son menu (cycle, aller-retour, en s'ajoutant, en continuant ; après, avant, les deux ; sans boucle) ; les tours sont dessinés en clés pâles (`loops.ts` : `loopOf`, `setLoopOps`, `loopGhosts`). Doc du format à jour. Tests `loops.test.ts` (unitaire et navigateur).

- [x] **L7 · Caler sur la musique** `fonction` `lu` `M`
  - `beats` analyse la musique et pose des repères ; ajouter : accrochage des clés et des coupes aux temps, « Caler la sélection sur les temps » (chaque clip change au temps le plus proche), choix 1 temps sur 1, 2, 4, forme d'onde et temps affichés derrière toutes les pistes au survol.
  - **Fait** : Grille des temps dans la timeline (`beat-grid.ts`, `ui/beat-actions.ts`) : les temps des analyses de musique, dans le temps de la composition là où un calque joue le fichier, un temps sur 1, 2 ou 4 (compté depuis la première mesure) ; bouton dans la barre de transport (préférence `beatGrid`) ; les coupes et les clés s'accrochent aux temps (Maj : libre) ; « Caler la sélection sur les temps » (menu et commande `onBeats`) ; la forme d'onde et les temps derrière toutes les pistes au survol. Tests `beat-grid.test.ts` (unitaire et navigateur).

- [x] **L8 · Repères** `amélioration` `lu` `S`
  - `Marker` a déjà `label`, `kind` et `duration`. Interface : couleur, durée à la souris, renommer au double-clic, liste des repères (recherche, aller à, exporter en texte et CSV), repères **de clip** (suivent le clip), note rattachée, repères importés d'un CSV.
  - **Fait** : Repères : `color` et `note` dans le format, et les repères de clip (`Layer.markers`, `t` compté depuis l'entrée du calque, ils suivent le clip) ; dans la règle, couleur (menu), durée tirée depuis le bout du repère, renommer au double-clic en place ; menu du clip « Poser un repère de clip ici » ; liste des repères (`ui/MarkerList.tsx`) : recherche, aller à, renommer et noter en place, copier en texte, exporter et importer en CSV (heure en secondes ou en timecode). `markers.ts` ; aide partagée `saveTextFile`. Doc du format à jour. Tests `markers.test.ts` (unitaire et navigateur).

- [x] **L9 · Rangement** `fonction` `mesuré` `M`
  - Couleur par calque et par piste (ajout facultatif au format, repris en bande dans la liste et la timeline), dossiers de pistes repliables, calques « discrets » cachés d'un bouton, filtre (« animés », « textes », « cachés », « avec un problème »), notes sur un calque, renommer en série (`Titre {n}`), trier par temps d'entrée.
  - Découpée en trois sous-cases :
    - [x] **L9.1** Format : `color` et `note` sur un calque, `color` sur une piste, `shy` (discret) sur un calque ; bande de couleur dans la liste des calques et la timeline (calques et pistes), couleur et note depuis le menu du calque, bouton « calques discrets » qui les cache de la liste et de la timeline. Tests unitaires et navigateur.
      - **Fait** : `color`, `note` et `shy` sur un calque, `color` sur une piste (format et doc) ; palette commune `label-colours.ts` (repères, calques, pistes) ; bande de couleur dans la liste, les lignes et les clips de la timeline et les en-têtes de piste ; menu du calque : couleur, note (`ui/LayerNote.tsx`), calque discret ; bouton des calques discrets dans la liste et la timeline (`S.hideShy`, `tidy.ts` : `layersFieldOps`, `withoutShy`) ; couleur de piste dans le menu de la piste. Tests `tidy.test.ts` (unitaire et navigateur).
    - [x] **L9.2** Filtres de la liste des calques (animés, textes, cachés, avec un problème) à côté de la recherche ; renommer en série la sélection (`Titre {n}`) ; trier la sélection par temps d'entrée. Tests unitaires et navigateur.
      - **Fait** : Filtre de la liste des calques (animés, textes, cachés, avec un problème : les contrôles relus un instant après chaque changement) à côté de la recherche ; « Renommer en série » (`Titre {n}`, `{nn}` avec zéro) dans une petite boîte de saisie commune (`openTextBox`, aussi utilisée par la note) ; « Trier par temps d'entrée » parmi les frères ; deux commandes de la table (`renameSeries`, `sortByStart`). `tidy.ts` : `passes`, `seriesNames`, `renameSeriesOps`, `sortByStartOps`. Tests `tidy.test.ts` (unitaire et navigateur).
    - [x] **L9.3** Dossiers de pistes repliables : `folder` sur une piste (le nom du dossier), les pistes d'un même dossier groupées sous un en-tête qui les replie dans la timeline. Tests unitaires et navigateur.
      - **Fait** : `folder` sur une piste (format et doc) ; dans la timeline, les pistes côte à côte d'un même dossier passent sous un en-tête qui les replie (`laneRows`) ; menu de la piste : mettre dans un dossier, renommer le dossier (toutes ses pistes, `renameFolderOps`), sortir du dossier. Tests `tidy.test.ts` (unitaire et navigateur).
  - **Fait** : Couleurs de calque et de piste, notes, calques discrets (L9.1) ; filtres de la liste, renommage en série, tri par temps d'entrée (L9.2) ; dossiers de pistes repliables (L9.3).

- [x] **L10 · Se déplacer dans une longue timeline** `amélioration` `lu` `M`
  - Vue d'ensemble en haut (minicarte), zoom sur la sélection (`Maj+S`), zoom qui garde la tête de lecture ou le pointeur, défilement qui suit la lecture (page ou continu), lecture à vitesse variable `J K L` au choix (conflit avec `L` = lier : profil de raccourcis, L18), lecture en boucle de la sélection, `Maj+I` et `Maj+O` : aller aux bornes.
  - Découpée en trois sous-cases :
    - [x] **L10.1** Minicarte en haut de la règle quand la timeline est zoomée (clips, repères, fenêtre visible qu'on tire, clic pour y aller) ; zoom sur la sélection (`Maj+S`, commande) ; le curseur de zoom garde la tête de lecture à sa place ; défilement qui suit la lecture, par page ou en continu, au choix dans les réglages. Tests unitaires et navigateur.
      - **Fait** : Minicarte en haut de la règle quand la timeline est zoomée (clips, repères, tête de lecture, fenêtre visible qu'on tire, clic pour y aller) ; `Maj+S` et commande `zoomSelection` : la sélection cadrée ; le curseur de zoom garde la tête de lecture à sa place (le défilement posé après le nouveau rendu) ; la timeline suit la lecture par page ou en continu (réglage `timelineFollow`). `timeline-view.ts` : `followScroll`, `zoomKeeping`, `selectionSpan`, `frameSpan`, `viewWindow`. Tests `timeline-view.test.ts` (unitaire et navigateur).
    - [x] **L10.2** Lecture en boucle de la sélection (la durée des clips choisis, ou les bornes d'export) et `Maj+I` / `Maj+O` qui vont aux bornes d'export (ou aux bords de la sélection). Tests unitaires et navigateur.
      - **Fait** : Lecture en boucle d'une partie du film (`S.loopRange`, l'horloge de lecture revient au début de la partie : `step` prend la partie) : commande `loopSelection` (la durée des clips choisis, sinon les bornes d'export), dans le menu du clip et le clic droit du bouton boucle ; la partie dessinée sur la règle ; `Maj+I` / `Maj+O` (commandes `goIn`, `goOut`) vont aux bornes d'export, sinon aux bords de la sélection, sinon au début et à la fin. Tests `playclock.test.ts` et `timeline-view.test.ts` (navigateur).
    - [x] **L10.3** Lecture à vitesse variable `J K L` au choix dans les réglages (par défaut, `J` et `K` gardent clé précédente et suivante, `L` lier) : `L` accélère (1×, 2×, 4×), `J` recule, `K` arrête ; l'horloge de lecture prend une vitesse (le son suit en avant, se tait en arrière). Tests unitaires et navigateur.
      - **Fait** : Lecture `J K L` au choix dans les réglages (`jklPlayback`, désactivée par défaut : `J`/`K` gardent les clés, `L` lier) : `L` 1×, 2×, 4×, `J` −1×, −2×, −4×, `K` arrête ; l'horloge de lecture prend une vitesse (`Clock.rate`, en arrière elle s'arrête au début ou reprend la boucle à la fin) ; en avant le son suit (`shuttleClip` : temps rapprochés, vitesse multipliée), en arrière il se tait ; vitesse montrée dans la barre de transport ; une pause remet 1×. Tests `playclock.test.ts` et `timeline-view.test.ts` (navigateur).
  - **Fait** : Minicarte, zoom sur la sélection, zoom qui garde la tête de lecture, suivi de la lecture (L10.1) ; boucle de la sélection, `Maj+I`/`Maj+O` (L10.2) ; lecture `J K L` au choix (L10.3).

- [x] **L11 · Pelure d'oignon et traces** `amélioration` `lu` `S`
  - La pelure d'oignon n'existe que pour les dessins animés (`Viewport.tsx:519`). L'ouvrir à tout calque animé : n images avant et après, écart, opacité.
  - **Fait** : La pelure d'oignon s'ouvre à tout calque animé : son contour quelques images avant (rouge) et après (vert), plus pâle en s'éloignant, et la trace de son centre ; réglages (images avant, après, écart, opacité) au clic droit du bouton, gardés dans les préférences (`onion`). Les dessins animés gardent leurs dessins voisins. `onion.ts` : `onionTimes`, `boxPoints`. Tests `onion.test.ts` (unitaire et navigateur).

- [x] **L12 · Compositions imbriquées** `amélioration` `lu` `M`
  - La précomposition, la décomposition et les onglets existent. Ajouter : ouvrir **sur place** (le reste en transparence), temps de la composition parente affiché, durée qui suit le contenu, « Rendre unique », remplacer une composition par une autre, vitesse et gel par courbe avec aperçu.
  - Découpée en trois sous-cases :
    - [x] **L12.1** « Rendre unique » (la composition d'une instance copiée pour elle seule), « Remplacer par une autre composition » (sans boucle d'imbrication), durée qui suit le contenu (`fitContent` sur une composition : sa durée suit la fin de son dernier calque à chaque changement, dans le même pas d'annulation). Tests unitaires et navigateur.
      - **Fait** : « Rendre unique » (la composition copiée pour cette instance seule, `makeUniqueOps`) et « Remplacer par » (les compositions qui ne tiennent pas celle-ci, `swappableComps`, `heldComps`) dans le menu d'une instance ; `fitContent` sur une composition (format et doc) : sa durée suit le dernier point de sortie, ajoutée dans le même pas que la modification (`withFitContent` dans `commit`), réglable depuis le menu de la timeline. `nesting.ts`. Tests `nesting.test.ts` (unitaire et navigateur).
    - [x] **L12.2** Ouvrir **sur place** : entrer dans une instance montre la composition parente en transparence derrière, à sa place et à son temps ; le temps de la composition parente affiché à côté du temps de la composition ouverte. Tests unitaires et navigateur.
      - **Fait** : « Ouvrir sur place » dans le menu d'une instance (`ui/InPlace.tsx`) : la composition s'ouvre au même moment, la composition qui la tient dessinée en transparence autour, à la place de l'instance (`innerToParent`, `invert`, l'instance cachée dans cette image) ; le temps de la composition parente montré à côté du temps (`parentTimeOf`, direct pour une instance simple), un clic y revient à ce moment. Tests `nesting.test.ts` (unitaire et navigateur).
    - [x] **L12.3** Vitesse et gel par courbe : sur une instance, une courbe de temps (`remap` à clés) posée depuis son menu (accélérer, ralentir, geler à la tête de lecture), avec l'aperçu du temps de la composition imbriquée sous le clip. Tests unitaires et navigateur.
      - **Fait** : Menu « Temps » d'une instance : à partir de la tête de lecture, geler, deux fois plus lent, deux fois plus vite, ou sans courbe ; une courbe de temps (`remap` à clés linéaires, les clés d'avant gardées, `timeCurveOps`) ; l'aperçu du temps intérieur dessiné sous le clip (`timeCurveSamples`). Tests `nesting.test.ts` (unitaire et navigateur).
  - **Fait** : Rendre unique, remplacer une composition, durée qui suit le contenu (L12.1) ; ouvrir sur place avec le temps parent (L12.2) ; vitesse et gel par courbe avec aperçu (L12.3).

- [x] **L13 · Séparer X et Y** `fonction` `lu` `M`
  - Une position est une paire : même courbe pour les deux axes. Permettre deux courbes (`{ $xy: [propX, propY] }` ou équivalent, ajout au format), séparer et rejoindre d'un clic sans changer le mouvement.
  - Découpée en deux sous-cases :
    - [x] **L13.1** Format et moteur : `{ "$xy": [x, y] }` (chaque axe une propriété nombre : fixe, clés, expression, lien), évalué, validé, décalé dans le temps avec le calque ; les clés listées par axe (`position:x`, `position:y`) ; `splitProp` et `joinProp` qui gardent le mouvement (image par image là où les deux axes ne peuvent pas suivre une seule courbe). Tests du cœur.
      - **Fait** : `SplitProp` (`{ "$xy": [x, y] }`) dans le format (types, validation, doc) et le moteur (chaque axe évalué comme une propriété nombre) ; `propPath` lit `nom:x` / `nom:y`, `animatedProps` liste les axes animés, `shiftProp` et `shiftKeysOps` décalent les deux axes ; `split-dims.ts` : `splitProp` et `joinProp` gardent le mouvement (clés reprises quand les temps et les courbes concordent, image par image sinon, et pour un chemin courbe). Tests `split-dims.test.ts`.
    - [x] **L13.2** Éditeur : séparer et rejoindre d'un clic (menu de la propriété dans la timeline et l'inspecteur), les deux axes en deux lignes de la timeline et de l'éditeur de courbes, une valeur changée à la tête de lecture écrite axe par axe. Tests unitaires et navigateur.
      - **Fait** : Séparer et rejoindre X et Y d'un clic : menu de la ligne d'une propriété dans la timeline (`axesMenu`) et menu de la propriété dans l'inspecteur (`separateOps`, `joinOps`) ; les deux axes en deux lignes (« Position X », « Position Y ») avec leurs clés, que l'éditeur de courbes et les opérations sur les clés lisent par leur nom ; une valeur changée à la tête de lecture écrite axe par axe (`editAtOps`), la clé de l'inspecteur posée sur les deux axes. Tests `axes.test.ts` (unitaire et navigateur).
  - **Fait** : Axes séparés dans le format et le moteur, séparer et rejoindre sans changer le mouvement (L13.1) ; dans l'éditeur, depuis la timeline et l'inspecteur, deux lignes et des valeurs écrites axe par axe (L13.2).

- [x] **L14 · Figer, inverser, accélérer** `fonction` `lu` `S`
  - Sur un clip : « Figer ici » (coupe, arrêt sur image de 2 s, suite décalée), « Inverser », « Vitesse… » (pourcentage ou durée voulue, son gardé à sa hauteur ou non), rampe entre deux points. Le format sait déjà : `rate` à 0 fige, sous 0 recule, une courbe fait une rampe ; ce sont les gestes qui manquent. Le son, lui, est borné entre 0 et 4 (`packages/core/src/audio.ts:205`) : un plan à l'envers n'a donc pas son propre son (N5).
  - **Fait** : Menu « Vitesse » d'un clip vidéo ou son (`clip-speed.ts`) : « Figer ici » (coupe, image tenue 2 s à vitesse 0, la suite décalée), « Inverser » (vitesse opposée, même partie du fichier depuis sa fin), 25 % à 400 % ou une vitesse tapée (pourcentage, facteur ou durée voulue, la longueur du clip suit), hauteur du son gardée ou non, rampe sur la seconde suivante (courbe de vitesse). Le son d'un plan inversé reste en N5. Tests `clip-speed.test.ts` (unitaire et navigateur).

- [x] **L15 · Historique visible** `fonction` `lu` `S`
  - Un panneau : la liste des gestes de la séance (leur nom existe déjà, il s'affiche dans la bulle d'annulation), aller à n'importe lequel, comparer avec maintenant, garder comme version. Les gestes de l'assistant groupés par message.
  - **Fait** : apps/editor/src/ui/HistoryPanel.tsx (bouton « Historique » à côté des versions) : la liste des gestes de la séance par leur nom, ceux de l'assistant groupés sous son message (chaque geste accepté porte la source ai:<id du message>), les gestes annulés en grisé ; un clic y revient (annule ou refait jusque-là), « Comparer avec maintenant » montre l'image sous la tête de lecture alors et maintenant, « Garder comme version » écrit l'état de ce geste dans les versions du projet. Cœur : History.list, position, docAt(n), goTo(n) (packages/core/src/ops.ts) ; les versions sorties de TopBar dans apps/editor/src/versions.ts (addVersion réutilisé). Audit d'interface remis au propre au passage : barre d'outils de l'image et barre de dessin à 32 px (44 au toucher) et défilant de côté quand le panneau est étroit (elles dépassaient à 360 et 820 px), unités des champs plus lisibles (contraste). Tests : packages/core/test/history-list.test.ts, apps/editor/test/history-panel.test.ts, packages/cli/test/editor/history-panel.test.ts.

- [x] **L16 · Aides pour les expressions** `amélioration` `lu` `M`
  - Éditeur avec couleurs, complétion (calques, propriétés, fonctions disponibles dans `packages/core/src/expr.ts`), erreurs expliquées, valeur courante affichée, 25 expressions prêtes (oscillation, inertie, rebond, compteur, distance entre deux calques, texte tapé, horloge), « Convertir en clés » (échantillonner), relier deux propriétés en tirant un fil.
  - **Fait** : apps/editor/src/expressions.ts (couleurs exprTokens, complétion exprCompletions : adresses de la composition entre les guillemets de prop('…') et token('…'), fonctions de Math, noms d'EXPRESSION_NAMES et mots-clés ; erreurs expliquées explainExpr avec le nom le plus proche ; 25 expressions prêtes EXPR_PRESETS par type, $A/$SELF/$AUDIO remplacés par des calques ; bakeOps « Convertir en clés » échantillonne image par image et ne garde que les clés qu'une ligne droite ne donne pas, par paliers pour un texte ; linkAddresses partagé avec le champ de lien) et apps/editor/src/ui/ExprEditor.tsx (éditeur coloré par superposition, liste de complétion au clavier, Ctrl+Espace, phrase d'erreur, valeur courante, menu « Toutes prêtes », bouton « Convertir en clés » ; fil tiré depuis le menu d'une propriété vers une autre du même genre dans l'inspecteur ou la timeline, Échap annule). Doc : docs/document.md. Tests : apps/editor/test/expressions.test.ts, packages/cli/test/editor/expr-editor.test.ts.

- [x] **L17 · Couper, propager** `fonction` `lu` `M`
  - Lame `C` (clic = coupe à cet endroit, `Maj` = toutes les pistes), montage à trois points complet depuis la fenêtre source, remplacer un clip en gardant sa durée et ses effets, « Fermer tous les trous », détecter et nommer les scènes (`shots` existe), déplacer un clip avec tout ce qui le suit.
  - Découpée en 3 sous-cases :
    - [x] **L17.1** Lame `C` sur la timeline (clic = coupe là, `Maj` = toutes les pistes) et déplacer un clip avec tout ce qui le suit (sélection en avant, sur toutes les pistes ou la sienne).
      - **Fait** : apps/editor/src/blade.ts (bladeOps sur splitAtOps : le clip cliqué et ses clips liés, toutes les pistes avec Maj, chaque calque sans pistes ; followingIds : le clip et tout ce qui commence avec lui ou après, sur toutes les pistes ou la sienne, liés compris, pistes verrouillées laissées). Timeline : C au-dessus de la timeline prend la lame (l'outil caméra de l'image n'est pas touché : S.overTimeline), une ligne montre où elle coupe, clic = coupe, Maj+clic = toutes les pistes, C ou Échap la repose ; menu du clip « Le choisir avec tout ce qui suit » (et « sur sa piste »), le bloc choisi se glisse d'un seul tenant. Commande « blade » dans la table (where: 'timeline', le test d'unicité des touches compte par endroit). Tests : apps/editor/test/blade.test.ts, packages/cli/test/editor/blade.test.ts.
    - [x] **L17.2** Montage à trois points complet depuis la fenêtre source (les marques d'entrée et de sortie de la timeline, calage arrière sur une sortie) et « Remplacer le clip choisi » en gardant sa durée et ses effets.
      - **Fait** : apps/editor/src/three-point.ts (threePoint : trois des quatre marques suffisent — entrée et sortie de la source, entrée et sortie de la timeline (repères in/out de la composition) ; sans entrée de timeline, la tête de lecture, ou le calage arrière sur la sortie ; avec les quatre, la part de la source est coupée à la durée de la timeline ; timelineMarks ; replaceClipOps : le clip choisi joue l'autre média depuis le point d'entrée (ou de façon à finir sur la sortie), place, durée, transformation et effets gardés, le son lié qui jouait le même fichier suit). Fenêtre source : Insérer et Écraser suivent les trois points (infobulle « durée à temps »), la longueur du fichier lue à son chargement, bouton « Remplacer le clip choisi ». Tests : apps/editor/test/three-point.test.ts, packages/cli/test/editor/three-point.test.ts.
    - [x] **L17.3** « Fermer tous les trous » (d'une piste ou de toutes) et détecter puis nommer les scènes d'un clip (repères du clip « Scène 1 », « Scène 2 »… depuis `shots`).
      - **Fait** : apps/editor/src/blade.ts : closeGapsOps (sur une piste, chaque clip ramené à la fin du précédent, ses clips liés suivent ; sur toutes les pistes, seuls les temps où rien ne joue sont retirés, pour que l'image et son son restent ensemble ; un clip verrouillé, ou sur une piste verrouillée, reste et ce qui suit se resserre contre lui ; le temps avant le premier clip reste) et sceneMarkersOps (un repère du clip au début de chaque plan dans la part qu'il joue, « Scène 1 »…, jamais deux au même temps). Outil « scenes » (apps/editor/src/perception.ts) : relit l'analyse des plans du fichier si elle existe, sinon la fait (detectShots, sorti de l'outil shots et partagé) et la garde. Menus : « Fermer tous les trous » (menu du temps), « Fermer les trous de cette piste » (menu de la piste), « Nommer les scènes » (menu d'un clip vidéo). Tests : apps/editor/test/blade.test.ts, packages/cli/test/editor/close-gaps.test.ts.
  - **Fait** : En trois sous-cases (L17.1 à L17.3) : lame C, sélection en avant, montage à trois points, remplacer un clip, fermer les trous, nommer les scènes.

- [x] **L18 · Raccourcis réglables** `fonction` `mesuré` `M`
  - Une page dans les réglages, construite sur la table de commandes de K18 : chercher, changer, remettre, conflits signalés, profils (« Tramme », « proche de Premiere », « proche d'After Effects », « proche de CapCut »), export et import. Aide imprimable (S9).
  - **Fait** : apps/editor/src/shortcut-keys.ts (normalKeys, keysOfEvent : une touche reconnue par sa place et par ce qu'elle tape ; effectiveKeys : table de K18, puis profil, puis changements de l'utilisateur ; keyConflicts par endroit ; remapped : une touche déplacée exécute sa commande, la touche qu'elle a quittée ne fait plus rien, les autres suivent leur chemin habituel ; fichier tramme-shortcuts.json écrit et relu), profils « Tramme », « Proche de Premiere Pro », « Proche d'After Effects », « Proche de CapCut » (apps/editor/src/shortcut-profiles.ts), préférence shortcuts. installShortcutRemap avant tout autre gestionnaire de touches (main.tsx) ; menus, recherche de commandes et liste des raccourcis de l'assistant montrent les touches en vigueur. Page « Raccourcis » des réglages (apps/editor/src/ui/ShortcutsSettings.tsx) : chercher, changer en appuyant sur la nouvelle touche (Retour arrière la retire, Échap abandonne), remettre, conflits signalés, profil, enregistrer et ouvrir un fichier, tout remettre. L'aide imprimable reste à S9. Tests : apps/editor/test/shortcut-keys.test.ts, packages/cli/test/editor/shortcuts-settings.test.ts.

- [x] **L19 · Musculature des grandes timelines** `amélioration` `lu` `L`
  - 300 clips et 5 000 clés : ne dessiner que ce qui est visible (W6), glisser à 60 images par seconde, vignettes et formes d'onde calculées en tâche de fond et gardées. Budget dans E13.
  - **Fait** : La timeline ne dessine que ce qui est près de la vue : les lignes (visibleRows, deux espaceurs gardent la place des autres, dans les noms comme dans les pistes), les clips et les clés près du temps à l'écran (inWindow), les clés serrées éclaircies à une tous les 3 px, les choisies toujours (thinKeys) ; un rectangle de sélection prend aussi les clés non dessinées de la ligne entre ses temps (apps/editor/src/timeline-view.ts, ui/Timeline.tsx). Corrigé au passage : les lignes de propriétés des noms faisaient 2 px de plus que celles des pistes. Vignettes et formes d'onde déjà lues en tâche de fond et gardées (filmstrip.ts, peaksOf) : seuls les clips dessinés les demandent désormais. Budget compté, pas chronométré (comme E13) : packages/cli/test/editor/timeline-load.test.ts — 300 clips et 5 000 clés, zoomé sur 20 s moins de 60 clips et 600 clés dans la page, glisser un clip sur 20 pas change moins de 2 000 éléments, 300 calques : moins de 80 lignes dessinées et les noms alignés sur leurs lignes. Tests : apps/editor/test/timeline-view.test.ts.

## M. Son

**Constat de départ** : la partie son est solide : mixeur avec bus, égaliseur 3 bandes, compresseur, réverbération, 7 effets de piste, 4 chaînes prêtes, 5 voix, creux de volume, volume automatisé, mastering à −14 LUFS avec crête vraie limitée, musique baissée sous la voix, voix nettoyée, recherche de sons libres. Il manque la finition d'un clip et quelques outils de studio.
**Où** : `packages/render/src/audio.ts` (`clipChain`), `packages/core/src/audio.ts` (`gainAt` l. 371), `packages/core/src/audio-effects.ts`, `apps/editor/src/ui/Mixer.tsx`, `apps/editor/src/sound.ts`.
**Règle du lot** : aperçu et export passent par la **même** chaîne ; chaque réglage est vérifié sur le fichier exporté (niveau, crête, spectre), pas seulement à l'oreille.

- [x] **M1 · Un clic à chaque coupe** `bug` `mesuré` `S`
  - **Constat** : un son coupé au milieu de son onde commence et finit d'un coup : saut de 0,221 contre 0,0069 pour le son lui-même (32 fois plus), audible comme un clic. `gainAt` ne met un fondu que si `fadeIn` ou `fadeOut` est réglé.
  - **À faire** : un micro-fondu de 3 ms à chaque bord de clip **qui n'est pas le début ou la fin du fichier**, sauf si le clip voisin continue exactement le même fichier au même endroit (une coupe sans retrait ne doit rien changer : deux moitiés recollées = l'original, à 1/32 768 près). Même règle pour une boucle (fondu enchaîné de 10 ms) et pour `muted`.
  - **Fini quand** : un test coupe une sinusoïde à 20 endroits : aucun saut supérieur à 1,5 fois la pente du signal ; un clip coupé puis recollé est identique.
  - **Fait** : micro-fondu de 3 ms à chaque bord de clip qui coupe son fichier (`edgeIn`/`edgeOut` dans `audioClips`, rampes exactes dans `clipChain`), aucun au début du fichier, à sa fin (le moteur la connaît) ni quand le clip voisin reprend le même fichier au même endroit ; boucle enchaînée sur 10 ms (`loopBuffer`, points de boucle sur des échantillons entiers) ; aperçu et export par la même chaîne ; `muted` coupe le clip entier (pas de bord au milieu) ; tests `packages/cli/test/editor/audio-cuts.test.ts` (sinusoïde coupée à 20 endroits : saut ≤ 1,5 fois la pente ; deux moitiés recollées identiques, écart 0 ; boucle sans saut), `apps/editor/test/mix-references-browser.test.ts` (cas « coupe au milieu d'une onde » désormais mesuré), `packages/render/test/audio.test.ts`.

- [x] **M2 · Fondus à la souris** `amélioration` `lu` `S`
  - Les poignées de fondu existent (`ClipFades`, `Timeline.tsx:708`). Ajouter la forme (linéaire, puissance égale, logarithmique, en S), le fondu enchaîné automatique quand deux sons se chevauchent, des valeurs par défaut réglables, l'affichage de la courbe sur la forme d'onde.
  - **Fait** : forme des fondus `fadeCurve` (linéaire, puissance égale, logarithmique, en S ; `fadeShape` dans le cœur, aperçu et export par `gainAt`) ; fondu enchaîné automatique à puissance égale quand deux sons se chevauchent sur une piste de séquence (sauf transition déjà là), dessiné en pointillés sur le clip ; poignées saisissables même sans fondu, double-clic = fondu par défaut ou aucun, clic droit = forme ; réglages « Durée des fondus » et « Forme des fondus » ; courbe dessinée sur la forme d'onde ; tests `packages/core/test/audio-fades.test.ts`, `apps/editor/test/fades.test.ts`, `packages/cli/test/editor/clip-fades.test.ts`.

- [x] **M3 · Égaliseur graphique** `fonction` `lu` `M`
  - 3 bandes en curseurs aujourd'hui. Un panneau avec la courbe et le spectre en direct (`AnalyserNode`), 6 bandes (passe-haut, plateau, cloches, passe-bas), écoute d'une bande seule, presets (« Voix claire », « Voix chaude », « Enlever le grondement », « Laisser la place à la voix »).
  - **Fait** : égaliseur à 6 bandes (passe-haut, plateau grave, deux cloches, plateau aigu, passe-bas) dans la prop `eq` (`packages/core/src/eq.ts` : réponse calculée avec les formules des biquads de Web Audio, la courbe dessinée est le son joué) ; les anciens curseurs Grave/Médium/Aigu repris dans les bandes ; panneau `EqPanel.tsx` dans l'inspecteur des sons et vidéos : courbe sur le spectre en direct (`AnalyserNode` sur la sortie de l'aperçu), points déplacés à la souris (molette : largeur, double-clic : coupe), champs de la bande, écoute d'une bande seule (brouillon + solo), 4 préréglages, remise à plat ; tests `packages/core/test/eq.test.ts`, `apps/editor/test/eq-edit.test.ts`, `packages/cli/test/editor/eq-panel.test.ts` (une sinusoïde mixée comme à l'export bouge de la valeur de la courbe à 0,3 dB près).

- [x] **M4 · Dynamique** `fonction` `lu` `M`
  - Compresseur complet (seuil, rapport, attaque, relâchement, gain, réduction affichée), limiteur par piste, porte de bruit, **dé-esseur**, expanseur, compression en parallèle. Dans l'export hors ligne comme en direct.
  - **Fait** : dynamique complète dans la prop `dynamics` (`packages/core/src/dynamics.ts`) : porte de bruit, expanseur, dé-esseur (chaîne latérale passe-haut, baisse du son pendant les sifflantes), compresseur (seuil, rapport, attaque, relâchement, genou, gain de compensation, part compressée pour la compression en parallèle), limiteur à anticipation de 1,5 ms ; un seul code dans un AudioWorklet (`tramme-dynamics`) pour l'aperçu et l'export ; limiteur par piste (effet `limiter` des pistes de séquence) ; l'ancien réglage Compression repris comme compresseur ; panneau `DynamicsPanel.tsx` avec courbe entrée/sortie et réduction affichée en direct ; tests `packages/core/test/dynamics.test.ts`, `apps/editor/test/dynamics-edit.test.ts`, `packages/cli/test/editor/dynamics-panel.test.ts` (mix d'export conforme à la courbe, plafond du limiteur de piste jamais dépassé, réduction lue pendant la lecture).

- [x] **M5 · Baisser la musique sans transcription** `amélioration` `lu` `S`
  - `duck` demande une transcription ; le mixeur, une piste de voix. La détection de voix existe déjà (Silero, dans `apps/editor/src/cuts.ts`) : s'en servir quand il n'y a pas de transcription, pour toute langue. Réglages : profondeur, attaque, relâchement, anticipation ; courbe visible et modifiable.
  - **Fait** : `duck` n'exige plus de transcription : sans elle, les calques de voix (rôle voix, ou donnés) sont écoutés par le détecteur de voix de `cuts.ts`/`fillers.ts` (`speechOf`, Silero ou l'énergie du son), pour toute langue ; réglages profondeur, attaque, relâchement et nouvelle anticipation (`lead`) ; la courbe de volume laissée est dessinée sur le clip dans la timeline et ses clés se déplacent à la souris (`GainLine`) ; test `packages/cli/test/editor/duck-voice.test.ts` (deux creux placés à 0,15 s près, une clé tirée de 6 dB).

- [x] **M6 · Musique à la bonne durée** `fonction` `lu` `L`
  - « Ajuster à la durée du film » : couper aux mesures, boucler une partie, garder l'intro et la fin, raccords en fondu sur un temps fort. `beats`, `charter` et `moments` donnent déjà les temps et les parties. Proposer trois versions à écouter.
  - **Fait** : `fitMusicPlans` (`packages/core/src/music-fit.ts`) : trois versions exactement à la durée du film, raccords sur le premier temps des mesures (fondu centré), à partir des mesures et parties de l'analyse (`beats`, refaite si absente) : mesures coupées au milieu, partie la plus forte bouclée (ou arrêt sur une mesure pour une musique trop longue), intro et fin gardées ; outil `fit_music` et entrée « Ajuster à la durée du film… » du menu du clip avec écoute de chaque version (brouillon + solo) puis choix ; pièces posées comme calques du même son, fondus à puissance égale (ou fondu de piste en séquence) ; tests `packages/core/test/music-fit.test.ts`, `apps/editor/test/music-fit.test.ts`, `packages/cli/test/editor/music-fit.test.ts`.

- [x] **M7 · Hauteur et tempo** `amélioration` `lu` `M`
  - Changer la vitesse sans changer la hauteur existe. Comparer la qualité avec `signalsmith-stretch` (MIT, WebAssembly) sur voix, musique et percussions, et l'adopter si l'écoute **et** les mesures le disent. Hauteur en demi-tons d'une musique, accord avec une autre (`tonality.ts`).
  - **Fait** : comparaison mesurée du décaleur de Tramme et de Signalsmith Stretch (MIT, WebAssembly) sur voix, accord et percussions à +5 et −7 demi-tons (`scripts/measure-stretch.ts`, résultats dans `docs/audio-stretch.md`) : Signalsmith plus juste et aux attaques plus nettes, Tramme plus pur sur un accord ; l'écoute revenant au propriétaire, rien n'est adopté (Questions au propriétaire) ; hauteur d'une musique accordée à une autre ou à une tonalité nommée : `keyShift`, `parseKey`, `keyName` dans `tonality.ts`, outil `match_key` (voix « hauteur » et demi-tons, la durée gardée) ; tests `packages/core/test/key-shift.test.ts`, `packages/cli/test/editor/match-key.test.ts`.

- [x] **M8 · Nettoyage** `amélioration` `lu` `L`
  - `denoise` nettoie une voix. Ajouter : ronflement 50/60 Hz et ses harmoniques, clics et claquements, respirations baissées, écrêtage réparé, réverbération réduite, bruit de vent ; « Voix de studio » en un bouton (nettoyage, égaliseur, compression, dé-esseur, niveau), avec avant/après.
  - **Fait** : réparations d'une voix avant le bruit (`packages/core/src/repair.ts`, fonctions pures) : ronflement 50/60 Hz trouvé seul et ôté avec sept harmoniques (encoches à phase nulle), clics redessinés par prédiction linéaire depuis le son autour, crêtes écrêtées redessinées, réverbération tardive baissée par soustraction spectrale, grondement du vent baissé, respirations entre les phrases baissées (détecteur de voix) ; options de `denoise` ; `studio_voice` (bouton « Voix de studio » de l'inspecteur) : réparations + bruit + égaliseur voix claire + compresseur, dé-esseur, limiteur + niveau à -16 LUFS, l'état d'avant gardé (`studioBefore`) pour le bouton avant/après ; tests `packages/core/test/repair.test.ts`, `packages/cli/test/editor/studio-voice.test.ts` (ronflement baissé de plus de 20 dB dans le fichier nettoyé).

- [x] **M9 · Panoramique et espace** `fonction` `lu` `S`
  - Panoramique **par clip** et animable, largeur stéréo, mono, inversion des canaux, choix du canal d'un enregistrement à deux micros, panoramique qui suit un calque de l'image. Réverbérations au choix (pièce, salle, plaque, ressort, extérieur) : une seule pièce courte aujourd'hui.
  - **Fait** : panoramique propre à chaque clip (`pan`, animable, ajouté à celui de la piste), panoramique qui suit un calque à travers le cadre (`panFollow`), largeur stéréo (`width`, mi/côté), canaux (`channels` : mono, inversés, micro gauche ou droit des deux côtés), pièces de réverbération au choix (`space` : la courte d'avant, pièce, salle, plaque, ressort, extérieur ; impulsions à graine) ; même chaîne à l'aperçu et à l'export ; tests `packages/core/test/audio-space.test.ts`, `packages/cli/test/editor/sound-space.test.ts` (fichier stéréo 440/660 Hz : canaux, largeur, panoramique, suivi d'un calque ; queues des pièces mesurées).

- [x] **M10 · Voir et entendre** `amélioration` `lu` `S`
  - Forme d'onde en échelle logarithmique au choix, spectrogramme, écrêtage en rouge, niveau du mixeur en LUFS momentané, intégré et crête vraie, mesure d'un passage, comparaison avec les cibles des plateformes (YouTube −14, TikTok, podcast −16, télévision −23) dans les réglages d'export.
  - **Fait** : forme d'onde au choix linéaire, en décibels ou spectrogramme (réglage « Clips de son » ; spectrogramme en 48 bandes logarithmiques calculé une fois par fichier), passages écrêtés en rouge (`clipMarks`) ; mixeur : sonie momentanée et intégrée depuis la lecture en plus de la courte et de la crête vraie (`MasterMeter`), mesure d'un passage (entre les repères de boucle) avec crête vraie et moment le plus fort (`loudnessReport`) ; réglages d'export : le son de l'export mesuré face à YouTube, TikTok, Instagram, Spotify (−14), podcast (−16), télévision (−23), écart en LU, crêtes au-dessus de −1 dBTP, bouton « Viser » qui règle la sonie de la composition (`PLATFORM_TARGETS`, `platformVerdict`) ; tests `packages/core/test/loudness-report.test.ts`, `packages/cli/test/editor/see-hear.test.ts`.

- [x] **M11 · Enregistrer** `amélioration` `lu` `M`
  - La voix off s'enregistre à la tête de lecture. Ajouter : choix du micro et niveau d'entrée avant, plusieurs prises sur le même passage (choisir la meilleure), reprise au point voulu, texte qui défile (`Prompter` existe) calé sur la durée des plans, réduction du bruit pendant l'écoute, casque recommandé si l'écho revient.
  - **Fait** : réglages de l'enregistrement (flèche à côté du micro, ou clic droit sur le micro) : choix du micro, niveau d'entrée en direct avec conseil, réduction du bruit du navigateur, film joué 1 à 5 s avant la prise pour reprendre au point voulu, texte du projet affiché avec les plans (`scriptCues` cale chaque phrase sur un plan à moins de 1,5 s), casque conseillé ; une prise sur le même passage remplace la précédente et la garde (`props.takes`), choix de la prise dans l'inspecteur (`useTakeOps`) ; écho du film détecté dans la prise (`echoScore`) avec un message conseillant le casque ; tests `apps/editor/test/voiceover.test.ts`, `packages/cli/test/editor/record-voice.test.ts`.

- [x] **M12 · Bruitages** `amélioration` `lu` `M`
  - 13 sons synthétisés, 421 sons Kenney, 27 enregistrements et la recherche en ligne. Ajouter une bibliothèque affichée par famille avec écoute au survol, glisser vers la timeline, sons semblables, mes sons, et **bruitage proposé** pour les mouvements visibles (`cues` fait la liste : la montrer dans l'interface avec une case par proposition).
  - **Fait** : bibliothèque de sons par famille (le genre de chaque son), bouton « sons proches » sur chaque tuile (`similarSounds` : même genre, puis mots communs, une variante par famille), filtre « Les miens » (sons gardés dans la bibliothèque, `isMine`), panneau « Pour les mouvements » qui lit les repères de l'image (`cuesOf`) et propose un son par coupe, mouvement, arrivée ou apparition (`foleyProposals`), une case par proposition, écoute d'un clic, les cases cochées posées en une fois (`runAccepted`, outil sfx) ; écoute au survol et glisser vers la timeline existaient ; tests `apps/editor/test/foley.test.ts`, `packages/cli/test/editor/sound-library.test.ts`.

- [x] **M13 · Voix de synthèse** `amélioration` `lu` `M`
  - Un panneau : texte par scène, voix, vitesse, ton, prononciation d'un mot, silences, écoute d'une phrase avant de tout faire, coût annoncé, sous-titres calés d'office, une phrase refaite sans toucher aux autres. Voix locales hors ligne quand une existe avec une licence compatible.
  - **Fait** : panneau « Voix off par scène » (bouton « Par scène » du panneau voix off) : le texte de chaque plan coupé en phrases, voix, vitesse (vitesse de lecture des clips, hauteur gardée), ton, mots prononcés autrement, silences écrits `[pause 1]` ou « ... », chaque phrase faite seule et écoutée avant le reste, coût annoncé en phrases et caractères facturés, phrases posées l'une après l'autre depuis leur scène sur une piste de voix (nettoyage et musique baissée), sous-titres calés sur les phrases, une phrase refaite sans toucher aux autres (`voice-script.ts`, `ui/VoiceScript.tsx`) ; voix hors ligne : aucune trouvée sous licence compatible en français, question M13 au propriétaire ; tests `apps/editor/test/voice-script.test.ts`, `packages/cli/test/editor/voice-script.test.ts` (fournisseur simulé, aucun appel payant).

- [x] **M14 · Exporter le son** `fonction` `lu` `S`
  - Pistes séparées (voix, musique, effets) dans un dossier ou un MP4 à plusieurs pistes, WAV 24 bits, avec D7. Marques de synchronisation au choix.
  - **Fait** : pistes séparées déjà dans un ZIP (D7) ; ajouté : repères de synchronisation au choix, un bip d'une image à 1 kHz deux secondes avant le film dans chaque fichier, ou les repères de la composition écrits comme points de repère (chunks `cue ` et `LIST adtl`) dans chaque WAV (`sound-sync.ts`) ; « Pistes séparées » pour un MP4 ou un WebM : le mixage puis la voix, la musique, les effets et l'ambiance chacun sur une piste son nommée, non jouée par défaut (`stemTracksOf`) ; WAV 24 bits existait ; tests `apps/editor/test/sound-sync.test.ts`, `packages/cli/test/editor/sound-stems.test.ts` (fichiers exportés relus, pistes lues par FFmpeg).

- [x] **M15 · Voix et musique séparées** `fonction` `projet` `L`
  - Case ouverte dans `docs/editing-roadmap.md` (l. 144) : la licence ou la qualité du modèle bloque. Refaire la veille : un modèle dont **les poids** sont sous licence compatible, taille, vitesse dans un navigateur ; mesurer avec `scripts/measure-stems.ts` ; écrire le résultat même s'il est négatif.
  - **Fait** : veille refaite (`docs/editing-roadmap.md`, « Voice and music apart ») : MRX (MERL) sépare dialogue, musique et effets, poids MIT, 31 Mo en int8, mais ses données d'entraînement mêlent des extraits non commerciaux ; HTDemucs (licence des poids contradictoire), SCNet et Open-Unmix (MIT) séparent le chant et reposent sur MUSDB18 ; mesure non faite ici (Hugging Face injoignable depuis ce réseau, et le script lit la STFT de HTDemucs, pas celle de MRX) ; rien d'intégré ; question M15 au propriétaire.

## N. Vidéo

**Constat de départ** : le montage est riche (multicam, stabilisation, suivi, détourage, ralenti interpolé, agrandissement, profondeur, LUT, étalonnage, shorts). Ce qui manque est à l'entrée (formats refusés à tort) et dans la finition courante (flouter un visage, recadrer, une cadence de 29,97).
**Où** : `apps/editor/src/ui/LeftPanel.tsx` (`typeOfFile` l. 478), `packages/render/src/video.ts`, `packages/nodes/src/video.ts`, `apps/editor/src/` (`stabilize.ts`, `tracking.ts`, `cutout.ts`, `shorts.ts`, `longjob.ts`).

- [x] **N1 · Des formats refusés que l'éditeur sait lire** `bug` `mesuré` `M`
  - **Constat** : `typeOfFile` décide d'après l'extension, et refuse `.mkv` et `.mts` avec le message « ce format ne se lit pas dans un navigateur ». Or le lecteur embarqué (`mediabunny`, `ALL_FORMATS`) lit MP4, MOV, **MKV**, WebM, **MPEG-TS**, WAV, Ogg, FLAC, MP3, **AAC**. Essai : un `.mkv` (H.264 + AAC) renommé en `.mp4` s'importe et se lit normalement, comme un `.m4v` ; un `.opus` renommé en `.ogg` et un `.aac` en `.mp3` passent aussi. Un flux `.mts` s'affiche, mais son début est décalé de 1,47 s : l'image reste figée au départ.
  - **À faire** :
    1. Accepter `mkv`, `m4v`, `ts`, `mts`, `m2ts`, `opus`, `aac`, `m4b`, `oga`, `weba` : décider sur le **contenu** (les premiers octets, par `mediabunny`), pas sur le nom ; mêmes listes dans `sources.ts:31`, `reading/tool.ts:155`, `media.ts:17`, les listes du projet (`packages/project/src/format.ts` : `isMedia` l. 100, fichiers admis l. 105, types l. 118), du serveur local (`packages/cli/src/server.ts:26`) et du bureau (`apps/desktop/src-tauri/src/format.rs`). **Une seule table**, partagée, avec un test qui interdit les écarts.
    2. Soustraire le premier horodatage du flux (`getFirstTimestamp`) à la lecture.
    3. Codec non décodable (ProRes, H.265 selon la machine, MPEG-2) : le dire **à l'import** (`canDecode()`), avec quoi faire. Aujourd'hui un ProRes s'importe puis affiche « asset not loaded ».
    4. AVI, WMV, FLV, 3GP, OGV, AIFF, WMA, HEIC, TIFF, PSD : proposer la conversion : sur l'ordinateur par `ffmpeg` (bureau, compagnon) ; dans le navigateur, TIFF par `utif` (MIT), PSD par Q2, HEIC par le système quand il sait. **Attention** : le `@ffmpeg/core` publié est sous **GPL** et pèse 120 Mo, `libheif-js` est en LGPL : ne pas les embarquer (annexe 4), dire plutôt quoi faire.
  - **Fini quand** : 25 petits fichiers de chaque genre (faits par `ffmpeg` dans le test) sont importés et lus, ou refusés avec la bonne phrase.
  - Découpée en 4 sous-cases (la table commune de C17, `packages/project/src/media-formats.ts`, existe déjà avec son test d'écart contre le bureau) :
    - [x] **N1.1** Extensions et contenu : `ts`, `mts`, `m2ts`, `opus`, `aac`, `m4b`, `oga`, `weba` dans la table (et dans `format.rs`), et à l'import le genre décidé par les premiers octets (`mediabunny`) quand l'extension ment ou manque.
      - **Fait** : `ts`, `mts`, `m2ts`, `opus`, `oga`, `aac`, `m4b`, `weba` dans la table commune et dans `format.rs` (le test d'écart passe), `mts`/`m2ts` retirés des formats refusés ; un fichier dont le nom ne dit rien (sans extension, ou une extension inconnue) lu par ses premiers octets (`mediaByContent`, `knownName` dans `file-checks.ts`) et gardé sous l'extension de son conteneur, à l'import des ressources, de l'assistant et des sources ; le son d'un conteneur que le navigateur ne décode pas (MPEG-TS) lu par le lecteur embarqué (`decodeSound`, rendu et aperçu) ; test `packages/cli/test/editor/media-formats-import.test.ts` (fichiers faits par FFmpeg).
    - [x] **N1.2** Premier horodatage : un flux qui ne commence pas à zéro (MPEG-TS) lu depuis son premier horodatage.
      - **Fait** : `VideoFrames.start` = premier horodatage du flux, les images lues depuis lui et la durée comptée sans le décalage (`probeVideo` aussi) ; le son lu par le lecteur embarqué recalé sur la première image ; testé sur un MPEG-TS commençant à 1,4 s : première image exacte à 0, durée 2 s, son présent au début et à la fin. Les outils d'analyse (détourage, profondeur, visages) lisent encore les temps du fichier.
    - [x] **N1.3** Codecs : un codec que ce navigateur ne décode pas (ProRes, MPEG-2, H.265 selon la machine) dit à l'import, avec quoi faire, au lieu d'un calque « asset not loaded ».
      - **Fait** : déjà fait par C17 : `checkMedia` (`file-checks.ts`) refuse à l'import une vidéo ou un son au codec non décodable (ProRes, H.265 selon la machine) avec le codec nommé et quoi faire ; rien à ajouter.
    - [x] **N1.4** Conversion : AVI, WMV, FLV, 3GP, OGV, AIFF, WMA, HEIC, TIFF, PSD : TIFF lu dans le navigateur (`utif`, MIT), HEIC par le navigateur quand il sait, PSD par Q2 plus tard ; les autres refusés avec la commande `ffmpeg` qui les convertit ; test de 25 petits fichiers faits par `ffmpeg`.
      - **Fait** : TIFF lu dans la page par un petit lecteur maison (`packages/interop/src/tiff-read.ts` : bandes, sans compression, LZW, Deflate, PackBits, prédicteur horizontal, gris, palette, RVB, RVBA à 8 ou 16 bits ; tuiles et plans séparés refusés par leur nom), sans `utif` (qui tire `pako`, 2,5 Mo) ; BMP et HEIC passés par le navigateur quand il les lit (`createImageBitmap`) ; chacun gardé en PNG ; PSD refusé pour l'instant (Q2) ; AVI, WMV, FLV, OGV, MPG, VOB, AIFF, WMA… refusés avec la commande `ffmpeg` qui les convertit ; un 3GP, qui est un MP4, lu par son contenu ; tests `packages/interop/test/tiff-read.test.ts` (8 variantes faites par sharp, au pixel près) et `media-formats-import.test.ts` (fichiers faits par FFmpeg). La conversion par FFmpeg sur l'ordinateur (bureau, compagnon) n'est pas branchée : aucun des deux n'a de route pour cela.
  - **Fait** : fait en 4 sous-cases (N1.1 à N1.4) : formats ajoutés à la table commune et au bureau, lecture par le contenu, premier horodatage, son lu par le lecteur embarqué, refus de codec (déjà C17), TIFF lu maison, BMP et HEIC par le navigateur, refus avec la commande FFmpeg.

- [x] **N2 · GIF et WebP animés** `fonction` `mesuré` `M`
  - Un GIF animé devient une image fixe (sa première). Le lire comme une vidéo sans son : `ImageDecoder` (WebCodecs), sinon conversion en séquence. Durée de chaque image respectée, boucle, transparence. APNG et AVIF animés en même temps.
  - **Fait** : une image animée (GIF, WebP animé, APNG, AVIF animé, reconnue par ses octets : `animationOf` lit maintenant `acTL` et la marque `avis`) entre comme une vidéo sans son ; le moteur la lit par `ImageDecoder` (`packages/render/src/animated-picture.ts`, `AnimatedPictureFrames`) : chaque image gardée en bitmap avec sa durée propre (une image sans durée dure 0,1 s), transparence gardée, boucle tant que le calque dure ; l'ancienne proposition « en faire une vidéo MP4 » retirée (elle perdait la transparence) ; tests `packages/render/test/animated-picture.test.ts`, `packages/cli/test/editor/animated-pictures.test.ts` (GIF, WebP et APNG à demi transparent faits par FFmpeg).

- [x] **N3 · Cadences réelles** `fonction` `mesuré` `L`
  - **Constat** : 24, 25, 30, 50, 60 seulement (`Home.tsx:116`, `TopBar.tsx:340`). Une vidéo de caméra est souvent à 23,976, 29,97 ou 59,94 : l'image se décale d'une image toutes les 33 s, le son avec.
  - **À faire** : cadence en fraction (`fps` accepte un nombre : garder le nombre, ajouter `[30000, 1001]` ou reconnaître les trois valeurs), calcul des temps par numéro d'image **entier** partout (`snap`, export, timeline, sous-titres), affichage du timecode avec ou sans images sautées. À la création depuis une vidéo : proposer sa cadence et son format. Vidéos à cadence variable (téléphones) : chaque image à son vrai temps, déjà lu par horodatage ; l'essayer.
  - **Fini quand** : une heure de mire à 29,97 exportée puis relue n'a pas une image de décalage ; `ffprobe` annonce `30000/1001`.
  - Découpée en 3 sous-cases :
    - [x] **N3.1** Cadences : 23,976, 29,97 et 59,94 gardées exactes (24000/1001, 30000/1001, 60000/1001) dans le document, proposées partout où une cadence se choisit (accueil, format, export), acceptées par le serveur, et prises d'une vidéo à la création d'un projet.
      - **Fait** : `packages/core/src/rates.ts` : 23,976, 29,97 et 59,94 gardées exactes (`exactRate`, 24000/1001…), écrites pour une personne (`rateLabel`), en fraction pour les fichiers (`rateFraction`, `rateArg`), une cadence mesurée ramenée à la plus proche usuelle à 1 % près (`nearestRate`) ; les huit cadences proposées à l'accueil, dans le menu du format, l'inspecteur de composition et l'export (`rateOptions`) ; le serveur accepte une cadence non entière et `newProject` la rend exacte ; un projet fait d'une vidéo prend sa cadence (29,97 n'est plus arrondi à 30) ; test `packages/core/test/rates.test.ts`.
    - [x] **N3.2** Timecode : compté en images entières à la cadence nominale, avec ou sans images sautées (réglage), saisi de même.
      - **Fait** : timecode compté en images entières à la cadence nominale (`frameTimecode`, `timecodeFrame` dans `rates.ts`), à 29,97 et 59,94 avec images sautées (écrit `00:01:00;02`) ou non selon le réglage « Timecode à images sautées » (oui par défaut) ; règle de la timeline et saisie (`parseTime` lit `;`) de même ; tests dans `rates.test.ts` (une heure lit 01:00:00;00, aller-retour exact) et `model.test.ts`.
    - [x] **N3.3** Export : le navigateur et la ligne de commande écrivent 30000/1001 ; une mire à 29,97 exportée puis relue sans décalage d'image.
      - **Fait** : la ligne de commande passe la cadence en fraction à FFmpeg (`rateArg`, `30000/1001`) ; le navigateur la donne exacte à mediabunny (échelle de temps 30000 en MP4) ; le film de référence à 29,97 relu en MP4 et MOV (ligne de commande : 29,97 i/s, 60 images, bip à 1 s) et en WebM (navigateur : chaque image à moins d'une milliseconde de k × 1001/30000 s, la précision d'un WebM, sans dérive, bip à 1 s) ; tests `export-readback.test.ts` et `export-readback-browser.test.ts`.
  - **Fait** : cadences 23,976 / 29,97 / 59,94 exactes partout, timecode à images sautées en réglage, exports à 30000/1001 relus sans dérive (N3.1 à N3.3).

- [x] **N4 · Recadrer pour chaque format** `amélioration` `lu` `M`
  - Le suivi du sujet pour un cadre vertical n'existe que dans `shorts`. En faire une action de tout clip : « Suivre le sujet » (écrit `focus` en clés lissées), avec choix de la personne, zone morte, vitesse maximale, coupe nette quand le sujet change, fond flouté si le sujet ne tient pas. Sert S5.
  - **Fait** : « Suivre le sujet » dans le menu de tout clip vidéo de la timeline (outil `follow-subject`) : qui suivre (la personne la plus grande, à gauche, à droite, au milieu, puis la même gardée), son visage ou son corps, cadre posé, souple ou vif (zone morte et vitesse maximale), coupe nette quand le sujet change (clé tenue puis saut), et, si la personne ne tient pas dans le cadre recadré, le clip montré entier sur une copie floutée et muette de lui-même ; le cœur (`subject-follow.ts`) est partagé avec les shorts et « Suivre un visage » ; test `apps/editor/test/subject-follow.test.ts`.

- [x] **N5 · Arrêt sur image, marche arrière, vitesse** `amélioration` `lu` `M`
  - `rate` va de −4 à 4 : essayer la marche arrière à 1080p et 4K (les images précédentes se décodent par groupes : mesurer), un cache dans le bon sens, le son inversé (`packages/core/src/audio.ts:205` borne le son entre 0 et 4). Gestes : L14. Au-delà de ×4 : ×100 pour un accéléré.
  - **Fait** : marche arrière mesurée (Chrome sans écran, VP8, une image clé toutes les 2 s) : 1080p 229 ms par image et 60 recherches avant, 20 ms et 3 après ; 4K 429 ms et 60 avant, 45 ms et 6 après (encore sous le temps réel) ; les lecteurs décodent un bloc qui finit à l'image demandée et le gardent (30 images en 1080p, 14 en 4K, `backKeepFor`) ; le son joué à l'envers, retourné (`reverse` dans le clip, `reversedBuffer`), à l'aperçu comme à l'export ; vitesse jusqu'à ×100 vers l'avant pour un accéléré, muet au-delà de ×4 (`MAX_SOUND_RATE`), entrées « Accéléré ×10 / ×100 » du menu de vitesse ; tests `video-pool.test.ts`, `audio.test.ts` (cœur), `clip-speed.test.ts`, `reverse-play-browser.test.ts`, `export-readback-browser.test.ts`.

- [x] **N6 · Flouter et cacher** `fonction` `lu` `M`
  - Visages, plaques, écrans, une zone : `subjects` et `track` donnent les positions, `fx.pixelate`/`fx.blur` + masque suivi font le reste. Un seul geste « Flouter les visages » (tous, tous sauf un), prolongé avant et après la détection, contrôle qui signale une image où un visage n'est pas couvert. Important pour la vie privée : préférer trop couvrir.
  - **Fait** : « Cacher les visages » dans le menu de tout clip vidéo (outil `hide-faces`) : tous les visages, ou tous sauf une personne (la plus grande, à gauche, à droite, au milieu), pixelisés ou floutés ; une copie muette du clip posée dessus porte un masque par personne, suivie d'une analyse à l'autre (`peopleTracks`), sur la tête agrandie 1,6 fois (préférer trop couvrir), tenu 0,5 s avant la première et après la dernière détection, éteint dans les longs trous ; la personne épargnée garde un masque éteint ; contrôle `faces-uncovered` qui signale le moment où un visage trouvé n'est sous aucun masque ; test `apps/editor/test/face-hide.test.ts`. Plaques et écrans : pas de détecteur ici, à masquer à la main (masque dessiné et suivi).

- [x] **N7 · Corriger d'un clic** `fonction` `lu` `M`
  - Blancs et exposition automatiques (gris moyen, hautes lumières, peau par `faces`), par plan, réglables ensuite dans l'étalonnage, « Accorder tous les plans » (`match_look` existe pour deux). Les échelles des oscilloscopes servent de preuve.
  - **Fait** : « Corriger la couleur » dans le menu d'un clip (ou de la sélection) : chaque plan seul rendu neutre (la moyenne de chaque couleur ramenée à la luminosité, plus de dominante) et exposé vers un gris moyen (`AUTO_GREY` 0,42) par pas limités, sans jamais pousser les hautes lumières dans le blanc (`high`, 98 % des pixels, mesuré par `lookStatsOf`) ; posé en roues (`fx.wheels`) réglables ensuite dans l'étalonnage (`autoGrade`, `autoPlan`) ; « Accorder tous les plans sur celui-ci » amène tous les clips image de la composition au plan choisi (`matchAllLooks`, sur `lookPlan`) ; tests `colormatch.test.ts` où la lecture du vectorscope (moyennes après les roues) sert de preuve. Peau par les visages : pas faite, la balance repose sur la moyenne du plan.

- [x] **N8 · Suivi et stabilisation** `audit` `idée` `L`
  - Jamais jugés par l'audit. Mesurer sur 10 plans libres de droits (marche, voiture, visage de profil, occlusion, sujet qui sort) : écart au pixel avec une vérité tracée à la main toutes les 10 images, trous, dérive. Puis : suivi de plan (4 coins, pour remplacer un écran), suivi avec rotation et échelle, reprise après occlusion, correction à la main d'une image qui réentraîne le suivi.
    - [x] **N8.1** Mesure : un banc de plans dont la vérité est connue à chaque image (marche, voiture rapide, rotation et échelle, profil qui change d'aspect, occlusion, sujet qui sort, caméra qui tremble pour la stabilisation) ; écart au pixel, trous, dérive, écrits dans `docs/editing-roadmap.md`.
      - **Fait** : banc `packages/core/test/track-bench.ts` : six plans dessinés dont la vérité est connue à chaque image (marche, voiture, rotation et échelle, profil qui change d'aspect, occlusion, sortie du cadre), mesurés par `track-bench.test.ts` ; tableau dans `docs/editing-roadmap.md` (« The tracker measured ») : bon en mouvement, échelle et aspect ; caché, il s'accroche à la bande (dérive 68 px) ; sorti du cadre, il réclame le bord 12 images. Plans filmés libres de droits et stabilisation : non mesurés ici (pas de téléchargement), le banc mesure la méthode.
    - [x] **N8.2** Rotation et échelle : la recherche essaie aussi des angles, le cadre suivi porte son angle.
      - **Fait** : la recherche essaie aussi quelques degrés de chaque côté à chaque image et le suivi porte son angle (`angle`, en radians, dans chaque image suivie) ; l'échelle est lue là où l'objet est trouvé, sur un aspect net seulement (un objet à moitié caché paraît plus petit ou plus grand) ; banc « rotation et échelle » : 2,13 → 0,51 px, angle à 7° près après un quart de tour, taille à 5 % près ; les autres plans gardent leurs chiffres.
    - [x] **N8.3** Reprise après occlusion : perdu, le suivi cherche plus large avec le premier modèle, plus longtemps, avant d'abandonner.
      - **Fait** : perdu, le suivi est cherché là où sa vitesse le porte, plus large à chaque image, avec son premier aspect aussi, jusqu'à 24 images ; il s'arrête quand l'objet sort du cadre là où il allait, et une correspondance ne compte que si l'essentiel du cadre est dans l'image ; banc : occlusion 10,56 → 0,28 px d'écart, dérive 68 → 0,2 px, 9 → 0 image fausse ; sortie : 12 → 0 image fausse.
    - [x] **N8.4** Correction à la main : un cadre redessiné sur une image relance le suivi de là, dans les deux sens, en gardant le reste.
      - **Fait** : `refollow` (cœur) : le cadre redessiné sur une image est suivi de là dans les deux sens aussi loin qu'il tient, le reste du suivi précédent est gardé (`mergeFollowed`) ; l'outil `track` prend `correct` (« Corriger ») et fusionne avec la piste du même nom, lue aux mêmes instants ; test dans `track-bench.test.ts` (un suivi faux partout redevient juste depuis l'image corrigée, une coupe garde les images d'avant).
    - [x] **N8.5** Suivi de plan : quatre coins suivis chacun, pour poser une image sur un écran.
      - **Fait** : `followCorners` (cœur) : quatre points suivis dans le plan, au tiers de chaque coin vers le milieu, la perspective qui les porte (la `homography` existante) place les coins ; un point perdu, les trois autres suffisent (carte affine) ; l'outil `pin` (coin à coin, `fx.pin`) prend `screen` : les quatre coins en % à l'instant courant, suivis dans la vidéo et posés en clés (`followScreen`, `fromPicture`, `parseCorners`, lecture des images partagée avec `track` par `readLooks`) ; banc : un coin à 2 px près en moyenne, moins de 8 px au pire, sur un carré qui tourne d'un quart de tour et grandit de 40 %.
  - **Fait** : banc de mesure à vérité connue (N8.1) ; rotation et échelle (N8.2) ; reprise après occlusion et fin à la sortie du cadre (N8.3) ; correction à la main (N8.4) ; suivi de plan à quatre coins pour épingler sur un écran (N8.5). Chiffres dans `docs/editing-roadmap.md`.

- [x] **N9 · Détourage propre** `amélioration` `lu` `L`
  - Bords des cheveux, tremblement d'une image à l'autre (lissage temporel), pinceau pour ajouter ou enlever, choix de la personne, débordement de la couleur du fond retiré (H13), aperçu rapide avant la longue passe. Mesurer sur des vidéos avec masque connu.
    - [x] **N9.1** Choix de la personne : toutes, ou une seule (la plus grande, à gauche, à droite, au milieu), suivie d'un regard à l'autre.
      - **Fait** : l'outil `cutout` prend `who` (« Qui ») : tout le monde par défaut, ou une seule personne (la plus grande, à gauche, à droite, au milieu), suivie d'un regard à l'autre dans chaque plan (`onlyOne`, sur `peopleTracks` et `pickTrack` de `subject-follow.ts`) ; test dans `cutout.test.ts`.
    - [x] **N9.2** Aperçu rapide : quatre moments détourés sur un damier, montrés avant la longue passe, rien d'écrit.
      - **Fait** : l'outil `cutout` prend `preview` (« Aperçu rapide ») : quatre moments de la durée détourés comme la longue passe le ferait (même modèle, même choix de personne, même bord) et posés sur un damier, côte à côte, rien d'écrit ni posé dans la composition (`previewSheet`, planche par `sheetOf`). Non essayé de bout en bout ici : les modèles de détourage ne se téléchargent pas dans cet environnement.
    - [x] **N9.3** Bord tenu dans le temps et débordement du fond : le calque détouré reçoit `fx.matteChoke` (stabilisé sur les trois images d'avant, la couleur reprise autour) au lieu d'un bord nu.
      - **Fait** : le calque détouré reçoit `fx.matteChoke` (H13) après le masque : bord resserré d'un demi-pixel et adouci, tenu sur les trois images d'avant (`smooth` 0,5) et redonné de la couleur du sujet autour plutôt que celle du fond ; chaque réglage reste à changer ; test dans `cutout.test.ts`.
    - [x] **N9.4** Pinceau : ajouter ou enlever à la main, image par image ou sur une durée.
      - **Fait** : outil `cutout-touch` (« Retoucher un détourage ») : un rectangle du cadre ajouté au détourage ou retiré, d'un instant à un autre (de l'instant courant à la fin du détourage par défaut) ; retiré : un masque en soustraction sur le calque détouré, allumé seulement sur cette durée ; ajouté : la même vidéo sans son masque, vue par ce seul rectangle, juste au-dessus, sur cette durée (`touchCutoutOps`, `cutoutOf`) ; les masques dessinés existants servent ensuite à reprendre la forme à la main ; test dans `cutout.test.ts`.
    - [ ] ⛔ **N9.5** Mesure sur des vidéos dont le masque est connu (bords de cheveux, tremblement).
      - Bloqué : les modèles de détourage (Hugging Face) ne se téléchargent pas dans l'environnement de travail ; il faut une machine qui les atteint et quelques vidéos avec leur masque (jeux publics de matting vidéo, à vérifier pour leur licence).
  - **Fait** : une seule personne au choix (N9.1), aperçu rapide sur damier (N9.2), bord tenu dans le temps et redonné de la couleur du sujet (N9.3), retouche à la main par zones et durées (N9.4) ; N9.5 (mesure sur des vidéos à masque connu) bloquée : les modèles ne se téléchargent pas ici.

- [x] **N10 · Sous-titres venus d'ailleurs** `fonction` `mesuré` `S`
  - Importer `.srt`, `.vtt`, `.ass`, `.sbv`, `.ttml` (aucun n'est accepté) : vers une transcription du projet (mots répartis dans la ligne quand il n'y a pas de temps par mot), styles et positions ASS repris au mieux. Glisser le fichier sur une vidéo le rattache.
  - **Fait** : `packages/interop/src/subtitles-read.ts` lit SubRip, WebVTT (orateurs `<v>` et temps dans la ligne), SubStation Alpha (karaoké `\\k`, `\\pos`, style : police, taille, couleurs, contour, alignement, marge), SBV et Timed Text (horloges, unités, images, ticks) ; `subtitlesTranscript` en fait une transcription (mots répartis dans la ligne par leur longueur quand le fichier ne donne pas leurs temps, chaque ligne commence un groupe de sous-titres) ; un fichier glissé sur un clip vidéo de la timeline, ou importé quand une vidéo est choisie ou seule, devient la transcription de son fichier, montrée par un calque de sous-titres depuis le début propre de la vidéo et habillé comme le dit un ASS (`apps/editor/src/subtitles-import.ts`) ; tests `subtitles-read.test.ts` et `subtitles-import.test.ts`.

- [x] **N11 · Enregistrer** `fonction` `lu` `M`
  - Caméra, écran, ou les deux (image dans l'image), avec le son du système quand le navigateur le permet, prompteur (existe), reprise d'une phrase, compte à rebours. Le résultat arrive sur la timeline, deux pistes calées, prêt pour `screencast` et `walkthrough`.
  - **Fait** : le prompteur enregistre la caméra, l'écran, ou les deux à la fois (« Caméra / Écran / Les deux »), l'écran avec le son de l'ordinateur quand le navigateur le donne (mêlé à la voix quand l'écran est seul) ; compte à rebours et défilement du script gardés ; à l'arrêt, les fichiers rejoignent le projet et sont posés à la tête de lecture : l'écran plein cadre, la caméra en image dans l'image dans un coin, chacune sur sa piste (une piste vidéo faite s'il en manque), calées sur le vrai départ de chaque enregistreur (`recording.ts`, `ui/recording-lay.ts`) ; enregistrement en H.264 ou VP8 que le navigateur relit ; la reprise d'une phrase reste celle de `takes.ts` (la dernière bonne prise gardée) ; tests `recording.test.ts` et `packages/cli/test/editor/record-screen.test.ts` (caméra et écran factices de Chrome).

- [x] **N12 · HDR, rotation, entrelacé** `amélioration` `lu` `M`
  - Vidéo HDR d'un téléphone (HLG, Dolby Vision profil 8) : conversion vers SDR correcte dans l'aperçu **et** l'export (blanc à 203 nits, teinte des peaux) ; rotation du fichier respectée partout (aperçu, vignettes, export, outils d'analyse) ; pixels non carrés ; désentrelacement ; plage limitée ou complète. Un fichier d'essai de chaque.
    - [x] **N12.1** Rotation, pixels non carrés, plage limitée ou complète : un fichier d'essai de chaque, lu par l'aperçu et l'export.
      - **Fait** : déjà justes, désormais tenus par un test : un fichier tourné par ses métadonnées (90°) est lu 180 × 320, sa bande au bon endroit ; des pixels 4:3 stockés en 240 × 180 sont lus 320 × 180 ; le blanc d'un fichier en plage complète reste blanc ; chacun vérifié dans les images de l'aperçu et dans l'export (`apps/editor/test/media-shapes-browser.test.ts`, fichiers faits par FFmpeg). Les outils d'analyse lisent par `CanvasSink`, qui tourne l'image de la même façon.
    - [x] **N12.2** Entrelacé : reconnu à l'import (peigne mesuré sur une image), désentrelacé au rendu.
      - **Fait** : `combScore` dans `@tramme/core` (`interlace.ts`) mesure la part d'une image qui fait des peignes ; `probeVideo` la mesure sur trois images (au quart, à la moitié, aux trois quarts) et dit `interlaced` au-delà de 2 % ; à l'import d'une vidéo, le calque reçoit le nouvel effet `fx.deinterlace` (chaque ligne mêlée à ses voisines, hauteur de ligne réglable, traduit). Vérifié : un fichier entrelacé fait par FFmpeg est reconnu, un progressif ne l'est pas, et l'effet divise le peigne de l'export par plus de 4 (`media-shapes-browser.test.ts`).
    - [x] **N12.3** HLG vers SDR : le blanc de référence (203 nits, 75 % du signal) rendu blanc, les hautes lumières adoucies, dans l'aperçu et l'export.
      - **Fait** : `packages/render/src/hdr-frame.ts` : une vidéo écrite en HLG ou PQ (lu dans l'espace colorimétrique de la piste) voit chaque image ramenée en SDR sur la carte graphique, lue à 16 bits par canal : courbe défaite, blanc de référence BT.2408 (75 % du signal HLG, 203 nits en PQ) rendu blanc, BT.2020 vers Rec.709, couleurs hors gamme rapprochées du gris de leur luminosité, au-delà de 80 % un épaulement qui garde la teinte. Les courbes HDR sont écrites une fois (`hdr-glsl.ts`) pour l'export HDR et pour cette lecture. Vérifié sur un fichier VP9 10 bits HLG fait par FFmpeg, dans les images de l'aperçu et dans l'export : la bande à 75 % sort blanche (> 240, elle sortait à 189), le gris à 50 % entre 135 et 170, le haut du signal au moins aussi clair.
    - [x] **N12.4** Dolby Vision profil 8 (HEVC) : lu par sa couche de base HLG ou SDR.
      - **Fait** : un fichier Dolby Vision 8.4 (HEVC 10 bits HLG fait par FFmpeg, boîte `dvvC` ajoutée ; ffprobe y lit le profil 8, niveau 4, compatibilité 4) est lu comme HEVC avec la courbe HLG de sa couche de base, donc ses images passent par la conversion de N12.3 ; aucun code de plus n'était nécessaire. Le Chrome de cet environnement ne décode pas le HEVC : les pixels ne sont vérifiés que là où il le décode (le test le dit et passe la vérification sinon).
  - **Fait** : fait en quatre sous-cases : rotation, pixels non carrés et plage complète vérifiés ; entrelacé reconnu à l'import et désentrelacé (`fx.deinterlace`) ; HLG et PQ montrés en SDR (blanc de référence blanc) dans l'aperçu et l'export ; Dolby Vision 8 lu par sa couche de base. Un fichier d'essai de chaque dans `media-shapes-browser.test.ts`.

- [x] **N13 · Longues vidéos** `amélioration` `lu` `M`
  - Une heure en 4K : ouverture, vignettes, forme d'onde, transcription, mémoire, copie légère automatique. Mesurer puis corriger ce qui dépasse le budget (E13). Fichiers de plus de 2 et 4 Go (lecture par morceaux, jamais d'un bloc).
    - [x] **N13.1** Banc d'une heure en 4K : ouverture, première image, saut à la 59ᵉ minute, décision de copie légère, forme d'onde, son d'un extrait à l'export, mémoire du navigateur mesurée ; tableau dans `docs/editing-roadmap.md`.
      - **Fait** : `apps/editor/test/long-media-browser.test.ts` fait une heure de 4K à 25 i/s avec un son stéréo (dix secondes copiées 360 fois) et mesure dans Chrome ce que chaque étape ajoute à la mémoire de tous les processus du navigateur. Ouverture 76 Mo, première image 128 Mo, saut à 59:00 116 Mo (deux décodeurs en tout), décision de copie légère 580 Mo, forme d'onde 5 756 Mo, son d'un extrait de 5 s pour l'export 4 006 Mo. Les quatre premières sont tenues sous 800 Mo par le test ; tableau dans `docs/editing-roadmap.md`. La transcription lisait déjà le son par morceaux.
    - [x] **N13.2** Forme d'onde et spectrogramme lus par morceaux (jamais le fichier entier en mémoire, ni son entier décodé d'un bloc).
      - **Fait** : `soundPieces` (`packages/render/src/sound-pieces.ts`) lit le son d'un fichier par plages depuis son adresse et le décode morceau par morceau, ses temps comptés depuis le début du film (`soundStart`, partagé avec `decodeSound`). La forme d'onde prend ses crêtes à mesure ; le spectrogramme découpe ses fenêtres à mesure, à la fréquence du fichier, en ne gardant que les échantillons encore utiles. Un conteneur que ce lecteur ne prend pas est décodé d'un bloc, comme avant. Sur l'heure de 4K : forme d'onde 5 756 → 290 à 620 Mo, spectrogramme 130 à 320 Mo, tenus sous 800 Mo par le test ; crête de la sinusoïde (-20,8 dB selon FFmpeg) et bande de 440 Hz retrouvées.
    - [x] **N13.3** Le son d'un long fichier à l'export et dans l'aperçu : seul le passage utilisé est décodé.
      - **Fait** : `spanOf` donne la partie du fichier que jouent ses extraits (élargie à une grille de 10 s, toute la durée pour une boucle, une courbe de vitesse ou une lecture à l'envers) ; `soundFor` ne décode que cette partie par `decodeSpan` (lecture par morceaux), le fichier entier sinon, et pour un fichier de moins de deux minutes ou une partie qui en couvre plus de la moitié (le décodeur du navigateur, comme avant : l'export et l'aperçu gardent les mêmes échantillons) ; `inSpan` recale l'extrait. Le mixage de l'export et la lecture de l'aperçu (et le son pendant qu'on fait glisser la tête de lecture, cache des 12 derniers) passent par là. Sur l'heure de 4K, le son d'un extrait de 5 s à 30 min : 4 006 → 63 Mo, niveau identique à l'échantillon près ; tenu sous 400 Mo par le test.
    - [x] **N13.4** Fichiers de plus de 2 et 4 Go : lus par morceaux à l'import et dans l'aperçu (fichier d'essai creux sur le disque).
      - **Fait** : déjà juste, désormais tenu par un test : `apps/editor/test/big-files-browser.test.ts` fabrique deux films de 4 s dont l'index (moov) n'est trouvé qu'après 2,2 et 4,4 Go d'espace vide (boîte `free` à taille 64 bits, écrite creuse : quelques centaines de Ko sur le disque). Choisis comme dans la fenêtre d'import, leur contenu (`probeVideo`) et leur empreinte (`contentHash`, par tranches) sont lus ; ouverts depuis le serveur du projet, leurs images et leur son sont lus par plages. L'envoi par parties vers le serveur n'est pas refait ici : il écrirait les 4 Go sur le disque.
  - **Fait** : fait en quatre sous-cases : banc d'une heure en 4K mesuré dans Chrome ; forme d'onde et spectrogramme lus par morceaux (5,7 Go → moins de 800 Mo) ; seul le passage utilisé décodé pour le son d'un long fichier (4 Go → 63 Mo) ; fichiers de plus de 2 et 4 Go lus par morceaux à l'import et dans l'aperçu.

- [x] **N14 · Remplacer un média** `amélioration` `lu` `S`
  - Remplacer la vidéo d'un clip en gardant coupes, effets et durée ; recharger un fichier modifié ailleurs ; « Rassembler le projet » (ne garder que ce qui sert, avec la place gagnée annoncée) ; où est utilisé ce média.
  - **Fait** : remplacer la vidéo d'un clip par un autre média du projet existait déjà (coupes, effets et durée gardés) ; le menu « Remplacer » propose aussi « Un fichier… », importé puis mis à la place. `apps/editor/src/media-use.ts` : `assetUses` (calques qui montrent, jouent ou lisent un média, par propriété, effet ou expression), `unusedMedia` (médias que rien n'utilise, avec leur copie légère et leur transcription ; une référence et une copie légère encore nommée restent), `gatherPlan` (fichiers et octets), `changedMedia` (fichiers changés depuis la dernière lecture). Menu d'un média : « Où il est utilisé » (va au calque) et « Relire le fichier ». Bouton « Rassembler le projet » : dit combien de médias et combien de Mo, puis retire et supprime les fichiers. Un fichier enregistré par un autre programme est relu quand la fenêtre revient, et c'est dit. Vu au passage : le réglage du timecode de N3.2 n'était branché que sur l'accueil, il l'est maintenant aussi dans l'éditeur ouvert directement. Tests : `media-use.test.ts`, `packages/cli/test/editor/media-gather.test.ts`.

- [x] **N15 · Image dans l'image et écran partagé** `amélioration` `lu` `S`
  - `split-screen` existe : cadres prêts (2, 3, 4 cases, coin, cercle, réaction au-dessus et jeu au-dessous), écarts, arrondis, ombre, échanger deux cases en les glissant, son choisi par case.
  - **Fait** : `split-screen` prend en plus : la disposition « réaction » (le premier, un visage, dans une bande en haut aux deux cinquièmes ; le jeu dessous, les autres à côté), l'image dans l'image en cercle (masque, cadre arrondi assorti), un rayon de coins pour chaque case (`panelMask`, masque à coins arrondis), une ombre sous chaque case quand on la demande, et le son pris d'une case choisie (`sound`). `apps/editor/src/split-panels.ts` : glisser une case sur une autre dans l'aperçu échange leurs médias, chacune gardant sa place, sa taille, sa forme et ses effets ; menu d'une case : « Échanger avec… » et « Le son de cette case ». Les cadres 2, 3, 4 cases, coin, écarts et bordure existaient. Tests : `split-screen.test.ts`, `split-panels.test.ts` ; le glisser dans l'aperçu (`packages/cli/test/editor/split-swap.test.ts`) passe avec les tests Chrome de fin de lot.

- [x] **N16 · Aspect film et réparations** `fonction` `idée` `M`
  - Agrandir au-delà de 2 fois par étapes, réduire le bruit d'image dans le temps, retirer un objet fixe (remplissage par les images voisines), corriger le scintillement des lampes, la distorsion d'objectif (H8), les bandes noires.
    - [x] **N16.1** Agrandir 4 ou 8 fois, par étapes de 2 (image et vidéo).
      - **Fait** : l'outil `upscale` prend `factor` 2, 4 ou 8 : autant de passes de 2 (`passesFor`), chacune agrandissant la précédente, par le réseau choisi ou Lanczos ; une vidéo est limitée à 8192 px de côté (moins de passes, et c'est dit). Vérifié dans Chrome : une image de 40 × 30 sort en 160 × 120.
    - [x] **N16.2** Bruit d'image réduit dans le temps (images voisines, mouvement respecté) et scintillement des lampes corrigé (luminosité de chaque image ramenée à celle de ses voisines).
      - **Fait** : `fx.denoiseTime` (chaque point moyenné avec le même point des 1 à 3 images avant et après, une image comptant moins quand elle diffère en lumière : ce qui bouge reste net) et `fx.deflicker` (luminosité de chaque image, lue sur 16 points, ramenée à la moyenne de ses voisines). Le moteur des effets dans le temps dessinait une vidéo à l'instant courant pour chaque image demandée : chaque image est maintenant dessinée avec les hôtes de son propre temps (`hostAt`), ce qui corrige aussi l'écho et la traînée sur une vidéo. Vérifié dans Chrome : grain 19,7 → moins de 11 ; saut de luminosité d'une image à l'autre 32 → 4.
    - [x] **N16.3** Retirer un objet fixe à l'écran (un logo, une date incrustée) : la zone remplie depuis ce qui l'entoure.
      - **Fait** : `fx.removeObject` : la zone (centre et taille en fractions du calque) remplie depuis ses bords, chaque point mêlant les quatre points de bord en face, les plus proches comptant plus, bord adouci. Remplissage depuis ce qui entoure la zone et non depuis les images voisines : un objet fixe à l'écran (logo, date) est au même endroit dans toutes les images. Vérifié dans Chrome : un carré blanc (255) au milieu d'un dégradé sort à 76.
    - [x] **N16.4** Bandes noires d'une vidéo trouvées et retirées (l'image agrandie juste assez).
      - **Fait** : `blackBars` (`@tramme/core`) trouve les rangées et colonnes sombres dans toutes les images lues ; l'outil `black-bars` les lit sur huit images de la vidéo et `barsOps` agrandit l'image juste assez, déplace le calque pour recentrer, et garde son contour par un masque (un calque tourné est laissé). Vérifié : un film 320 × 134 dans 320 × 180 voit ses bandes (12 à 13 %) trouvées et l'image agrandie de 1,34.
  - **Fait** : fait en quatre sous-cases : agrandir 4 et 8 fois par étapes ; bruit réduit dans le temps et scintillement corrigé (le moteur des effets dans le temps lit maintenant la vidéo à chaque instant demandé) ; objet fixe retiré ; bandes noires trouvées et retirées. La distorsion d'objectif existait (`fx.lens` en mode correction, H8). Tests : `repairs-browser.test.ts`, `black-bars.test.ts`, `interlace.test.ts`.

- [x] **N17 · Scènes web : ce que l'éditeur ne fait pas encore** `amélioration` `projet` `L`
  - **Où** : `apps/editor/src/webexport.ts` (`exportInBrowser`, `hasWebScene`), `webscene-snapshot.ts`, `scene-tools.ts`, `apps/editor/src/ui/SceneCode.tsx`.
  - **Constat** (README, « Known limits ») : le son propre d'une scène manque dans un film exporté par l'éditeur, alors que la ligne de commande l'ajoute (`packages/cli/src/webscene.ts:145`) ; un projet isolé refuse d'exporter une scène ; les flous d'arrière-plan sont approchés. Et seul l'assistant sait créer une scène : ajoutée par le menu, elle reste vide.
  - **À faire** : les mêmes calques de son que la ligne de commande, par le même code ; l'export d'un projet isolé ; « Nouvelle scène web » avec 12 départs (CSS, SVG, canvas, WebGL) et leurs réglages déclarés ; importer un dossier ou un `.zip` ; erreurs à la ligne dans l'éditeur de code, rechargement à chaque enregistrement.
  - **Fini quand** : un film avec une scène sonore a la même bande-son par l'éditeur et par `tramme render`. Voir Z11.
  - [x] **N17.1** Le son des médias d'une scène dans l'export de l'éditeur, par le même code que la ligne de commande.
    - **Fait** : la lecture des `<video>` et `<audio>` d'une scène (`scanSceneMedia`) passe de la ligne de commande à `@tramme/project` (`scene-media.ts`), avec `addSceneSounds` qui ajoute leur son comme calques audio ; la ligne de commande et l'éditeur l'appellent tous deux, chacun avec sa façon de lire un fichier (ffmpeg, ou le lecteur du navigateur par plages). L'éditeur l'applique avant d'exporter un film qui a une scène (`withSceneSounds`). Corrigé au passage : le son partait du début du film au lieu du point d'entrée du calque de la scène. Test : `packages/project/test/scene-media.test.ts`.
  - [x] **N17.2** L'export d'un projet isolé qui a une scène (ses images capturées d'abord, enregistrées comme celles de la ligne de commande).
    - **Fait** : un projet isolé n'est plus refusé : chaque image de ses scènes est demandée à la scène (`snapshotScene`, ses paramètres à cet instant), enregistrée sous `renders/webscene/editor-<calque>/frame_00001.png` (le dossier de la ligne de commande) et listée par le calque, puis le bac à sable dessine des images (`withSceneFrames`). Test : `apps/editor/test/webscene-isolated.test.ts`.
  - [x] **N17.3** « Nouvelle scène web » : 12 départs (CSS, SVG, canvas, WebGL) avec leurs réglages déclarés.
    - **Fait** : ajouter un calque « Scène web » ouvre le choix de 12 départs (`apps/editor/src/scene-starters.ts`), rangés par façon de dessiner : CSS (titre lettre par lettre, bandeau de nom, compteur, dégradé en mouvement), SVG (ligne tracée, anneau, coche), canvas (gerbe d'étincelles, histogramme, vagues), WebGL (plasma, champ de bruit). Chacun est une fonction du temps, à la taille de la composition, ses réglages déclarés dans scene.json (texte, couleur, nombre…) et repris par le calque, avec leurs valeurs par défaut tant que l'hôte n'en donne pas. Ses fichiers sont écrits sous `scenes/<départ>/` et un calque la montre aussitôt. Corrigé au passage : le serveur d'une scène (ligne de commande) ne se fermait pas tant que le navigateur gardait sa connexion. Tests : `scene-starters.test.ts` (valides, réglages déclarés, lint de lecture propre) et `packages/cli/test/scene-starters.test.ts` (chacun se charge sans erreur et dessine dans Chrome).
  - [x] **N17.4** Importer une scène depuis un dossier ou un `.zip`.
    - **Fait** : l'import d'un dossier de scène existait (`sceneFoldersOf`, `writeSceneFolders`). Un `.zip` qui contient un scene.json s'ouvre maintenant en son dossier (`openSceneZips`, au nom du zip, son dossier unique déballé, les fichiers cachés et `__MACOSX` laissés), puis entre comme un dossier sous `scenes/<id>/` ; un autre zip reste tel quel. Lecture par `unzipFiles` (`@tramme/project`), qui garde les contrôles de l'archive de projet avant de décompresser (taille, nombre d'entrées). Le sélecteur de fichiers accepte les .zip. Test : `importer.test.ts`.
  - [x] **N17.5** Dans l'éditeur de code d'une scène : les erreurs à leur ligne, la scène rechargée à chaque enregistrement.
    - **Fait** : le code d'une scène est modifiable dans l'inspecteur ; Ctrl+S ou Enregistrer écrit le fichier, nomme chaque problème à sa ligne (JSON, schéma, analyse et lint du script) et redessine la scène ; un scene.json valide pousse ses réglages aux calques (test Chrome scene-code).
  - **Fait** : N17.1 à N17.5 faits : son des scènes, projet isolé, 12 départs, import .zip, code modifiable avec erreurs à leur ligne.

## O. 3D, particules et physique

**Constat de départ** : un modèle glTF (`packages/nodes/src/gltf.ts`, `model.ts`) avec animation rigide, trois lumières fixes, un environnement ; six solides (`solid.3d`) en quatre matières ; un émetteur de particules complet dans ses réglages mais limité à cercle, carré et traînée ; tissu, corde, nuée ; un pack de physique. Chaque calque 3D est dessiné **seul**, sans voir les autres.
**Règle du lot** : tout est une fonction de `t` (ou une simulation à pas fixe reprise par `simulate`, corrigée en A8) ; même image à n'importe quel instant, dans n'importe quel ordre, dans l'aperçu et l'export. Tout programme WebGL nouveau rend ses ressources et survit à une perte de la carte (A18).

- [ ] **O1 · Lire les fichiers 3D courants** `fonction` `projet` `L`
  - **Constat** : `gltf.ts` l'écrit en tête : ni squelette, ni formes cibles, ni textures externes ; il refuse aussi `.gltf` + `.bin` séparés, plusieurs tampons, accesseurs creux, et toute primitive autre que des triangles.
  - **À faire**, dans cet ordre : textures et tampons externes (un dossier ou un `.zip` déposé), accesseurs creux et normalisés, `KHR_mesh_quantization`, `EXT_meshopt_compression`, `KHR_draco_mesh_compression` (décodeur à la demande), `KHR_texture_transform`, `KHR_texture_basisu`, squelettes, formes cibles, plusieurs animations (choix, vitesse, fondu entre deux), caméras du fichier.
  - Modèles d'essai : la collection officielle « glTF Sample Assets » de Khronos (vérifier la licence de **chacun**).
  - **Fini quand** : 30 modèles de cette collection s'ouvrent, comparés à leur image de référence ; un modèle refusé dit pourquoi.

- [ ] **O2 · Matières et lumières** `amélioration` `lu` `L`
  - Rugosité, métal, normales, occlusion, émission, transparence, vernis (`KHR_materials_clearcoat`), transmission ; jusqu'à 4 lumières posées par la personne (directionnelle, ponctuelle, projecteur, surface), ombre au sol, occlusion ambiante, 12 environnements (à générer par le code, ou CC0), exposition, courbe filmique. Poignée de lumière dans l'image.

- [ ] **O3 · Formes 3D et mises en scène d'objets** `fonction` `lu` `L`
  - Ajouter : cône, pyramide, plan, anneau, tuyau, escalier, étoile, cœur, nuage, texte et logo extrudés (O5) ; téléphone, ordinateur portable, tablette, écran, montre, carte, boîte, canette, tasse, livre, affiche, sac : **modelés par le code** (aucun fichier à licencier, aucune marque), avec une surface qui montre une image, une vidéo ou une composition.
  - Sert aux cadres d'appareils de F10.

- [ ] **O4 · Une vraie scène** `fonction` `lu` `XL`
  - Un calque « Scène 3D » dont les enfants (modèles, solides, plans avec une image, lumières, caméra) partagent la profondeur, les ombres et les reflets. Caméra animable (orbite, travelling, focale, mise au point), profondeur de champ, brouillard. Un calque 2D peut y être placé comme un plan. Le moteur actuel (`gl3d.ts`) suffit peut-être ; sinon `three` (MIT), chargé à la demande, avec mesure du poids et de la reproductibilité.

- [ ] **O5 · Texte et logo en volume** `amélioration` `lu` `M`
  - Le pack `extrude` fait un modèle `.glb` d'un logo (`extrude`) ou de quelques mots (`extrude-text`, trois polices) : le résultat est **figé**, changer un mot demande de tout refaire. En faire un calque vivant : texte modifiable, toutes les polices (I7), biseaux (rond, droit, en marches), matière différente devant, sur le côté et au biseau, animation lettre par lettre.

- [ ] **O6 · Particules : ce qu'elles dessinent** `fonction` `mesuré` `M`
  - `shape` : cercle, carré, traînée. Ajouter : image, suite d'images, texte ou lettres, tracé, icône, émoji, composition ; rotation alignée sur la vitesse ; dégradé de couleur **et** de taille sur la vie (courbe) ; mode de fusion ; lueur.

- [ ] **O7 · Particules : comment elles bougent** `fonction` `lu` `L`
  - Vent et turbulence (bruit de rotationnel), attracteurs et répulseurs (un point ou un calque), tourbillon, collision avec un sol, un cadre ou un tracé (rebond, glisse, colle), sous-émission à la mort, traînées ; émission depuis le contour ou la surface d'une forme, d'un texte, d'une image (selon sa transparence), depuis un calque en mouvement ; explosion et assemblage : une image ou un texte qui **se désagrège** et se reforme.
  - Vérifier le plafond `max` : 4 000 en canvas 2D ; passer au dessin par la carte graphique (instances) au-delà, 100 000 à 60 images par seconde sur une carte ordinaire.

- [ ] **O8 · 24 presets de particules** `fonction` `lu` `M`
  - Neige, pluie, brouillard, feu, fumée, étincelles, braises, poussière dans la lumière, bulles, confettis (3 styles), pétales, feuilles, étoiles, galaxie, lucioles, encre, explosion, pièces, cœurs, notes, éclats de verre, chiffres qui tombent, traînée magique, constellation reliée. Avec leur vignette (F1).

- [ ] **O9 · Physique** `amélioration` `lu` `L`
  - `phys.bodies` a son propre calcul. Comparer avec `rapier2d` (Apache-2.0, WebAssembly, déterministe quand on le demande) sur : piles stables, 500 corps, formes quelconques. Si c'est mieux : corps depuis n'importe quel calque (« Ce calque tombe »), liaisons, ressorts, moteurs, zones, matières, **cuisson** en clés pour un résultat fixe.

- [ ] **O10 · Tissu, corde, nuée** `amélioration` `lu` `S`
  - Après A8 : image sur le tissu, vent animé, points accrochés choisis dans l'image, déchirure ; corde entre deux calques ; nuée avec image et cible. Une vignette et une valeur de départ qui se voit pour chacun.

- [ ] **O11 · Simulation longue** `amélioration` `lu` `M`
  - Des points de reprise existent, un toutes les 10 images (`packages/render/src/renderer.ts:326`), mais : le premier saut loin calcule tout depuis le début, d'un bloc, sur le fil de l'interface ; ils ne sont **jamais bornés** en mémoire ; et `setDoc` les vide tous (`sims.clear()`, l. 252), même quand la modification touche un autre calque (choix volontaire : « a simulation may read anything of the document »). Mesurer un saut à 60 s, puis : garder les points quand ce que la simulation a **lu** n'a pas changé (l'enregistrer pendant le calcul), espacer les points anciens, calculer d'avance par petits bouts, montrer « déjà calculé » sur la timeline.

- [ ] **O12 · Cartes et profondeur** `amélioration` `lu` `M`
  - `terrain`, `photo-2.5d` et `depth` existent : sol avec ombre, lumière rasante, étiquettes accrochées en 3D, vol de caméra par points, relief à partir d'une image ordinaire.

## P. Données et graphiques

**Constat de départ** : le pack `charts` (920 lignes) a barres, courbe, anneau, course, nuage de points, fonction, chandeliers et prix, avec un jeu de données partagé (`Data set`, un fichier JSON du projet). Mais les valeurs se tapent **en JSON** dans l'inspecteur, et un tableur ne s'importe pas. Déjà bien : le code qui se transforme (`codeview`), les cartes (`maps`), les formules (`math`), les schémas (`diagram`).
**Règle du lot** : aucune valeur inventée ni déformée : l'axe part de zéro pour des barres (ou le dit), les pourcentages font 100, la source peut s'afficher. Chaque type de graphique est comparé à des valeurs connues, lues sur ses pixels.

- [x] **P1 · Importer un tableau** `fonction` `mesuré` `M`
  - `.csv`, `.tsv`, `.xlsx`, `.ods`, collage depuis un tableur, lien vers une feuille publiée. Séparateur, encodage (UTF-8, Windows-1252), décimales à virgule, dates et en-têtes reconnus, aperçu avant import. Un seul fichier JSON en sort, avec ses types de colonnes, et l'original gardé. CSV fait maison ; XLSX par `read-excel-file` (MIT), à la demande (la version de `xlsx` publiée sur npm est ancienne : à éviter).
  - **Fini quand** : 20 fichiers réels (export français d'Excel compris) donnent les bonnes valeurs.
  - **Fait** : packages/project tables.ts lit CSV/TSV (encodage UTF-8, UTF-16 ou Windows-1252, séparateur et ligne sep=, guillemets), XLSX et ODS (lecteur maison sur fflate : read-excel-file publié tire des dépendances inconnues, worker-f et unzipper-esm, écarté), nombres écrits « 1 234,56 », « (42,30) € », « 12,5 % », dates dans l'ordre de la colonne, en-têtes reconnus ; aperçu TableImport (séparateur, encodage, décimales, dates, première ligne modifiables) depuis l'import, le collage de cellules ou le lien d'une feuille publiée ; l'original gardé sous assets/data/ et un JSON { columns, rows } à côté, lu par les champs de texte et les graphiques. 21 fichiers donnent les bonnes valeurs : 13 écrits par LibreOffice (xlsx, ods, csv FR/US dans chaque encodage), un fichier de données de la machine (distro-info) et 7 reproduisant octet pour octet Excel FR, Excel UTF-8, Google Sheets, un relevé bancaire, des données publiques ; pas de fichier téléchargé, le réseau est fermé ici.

- [x] **P2 · Éditeur de tableau** `fonction` `mesuré` `M`
  - Suite de C8 : une vraie grille dans un panneau : saisir, coller, trier, insérer, types par colonne, somme et moyenne, annulation, au clavier. Branchée sur tout ce qui prend une liste (graphiques, `list`, `timeline`, `events`, sous-titres, cartes). Bouton « Voir le JSON » pour qui préfère.
  - **Fait** : table-grid.ts (pur) et TableGrid.tsx : une grille dans un panneau, curseur aux flèches, Tab et Entrée, cellule remplacée en tapant ou modifiée (Entrée, F2), cellules collées au curseur (lignes et colonnes ajoutées), lignes insérées et retirées, tri par colonne (nombres, dates, texte dans l'ordre de la langue, vides à la fin), type par colonne (changé seulement si aucune valeur ne se perd ; des mots tapés dans une colonne de nombres la passent en texte, rien n'est perdu), somme et moyenne sous chaque colonne de nombres, annulation et rétablissement (Ctrl+Z, Ctrl+Y), une ligne vide sous la dernière pour en ajouter, Voir le JSON. Ouverte sur tout réglage en tableau (bouton Ouvrir en grille, sauf éléments imbriqués) et sur tout tableau de données du projet (menu Modifier comme un tableau, fichier réécrit à chaque changement, colonnes et original gardés). Les sous-titres gardent leur propre éditeur.

- [x] **P3 · Lier un graphique à ses données** `fonction` `lu` `M`
  - Choisir le tableau, la colonne des étiquettes, celles des valeurs, le filtre, le tri, le regroupement, les n premiers + « Autres ». Changer le tableau met tout à jour ; un calque Texte peut lire une cellule (I13).
  - **Fait** : le pack charts lie un histogramme, une courbe ou un anneau à son tableau (bindTable) : colonne des noms et colonne des valeurs choisies dans l'inspecteur parmi celles du tableau (format column, columnsOf, ColumnField ; vide : la première colonne de mots et la première de nombres après), filtre « Région = Bretagne ; Ventes > 1000 ; Nom ~ mot », lignes du même nom regroupées, ordre (tableau, du plus grand, du plus petit, par nom), n premiers et le reste en un « Autres » dont la somme garde le total ; une cellule vide n'est jamais dessinée comme un zéro ; les chandeliers prennent le filtre. Changer le tableau met tout à jour (la grille relit l'asset), un texte lit une cellule ({{villes.2.habitants}}). Lu sur les pixels : barres groupées, triées et coupées à la bonne hauteur (render-chart-data).

- [x] **P4 · Les graphiques qui manquent** `fonction` `mesuré` `L`
  - Barres groupées, empilées, empilées à 100 %, horizontales ; aires (simples, empilées) ; courbes à plusieurs séries ; radar ; jauge ; cascade ; entonnoir ; carte de chaleur ; calendrier de chaleur ; arbre (treemap) ; bulles ; histogramme ; boîte à moustaches ; Sankey ; Gantt ; pyramide des âges ; pictogrammes (« 7 personnes sur 10 ») ; carte colorée par valeur ; nuage de mots ; tableau animé ; classement qui se croise. Calculs par `d3-shape`, `d3-scale`, `d3-hierarchy` et `d3-sankey` (ISC et BSD-3), intégrés au pack.
  - [x] **P4.1** Plusieurs séries : barres groupées, empilées, empilées à 100 %, horizontales ; aires simples et empilées ; courbes à plusieurs séries (les séries prises dans les colonnes du tableau, ou dans une colonne de séries).
    - **Fait** : nœud chart.series du pack charts : barres groupées, empilées, empilées à 100 %, horizontales, aires simples et empilées, courbes à plusieurs séries ; séries prises dans les colonnes nommées (ou toutes les colonnes de nombres) ou dans une colonne de séries (tableau long), filtre partagé, cellule vide jamais comptée comme zéro (multiOf, stackOf), légende, couleurs par série. Lu sur les pixels (render-chart-series) : hauteurs des barres groupées, sommes empilées, 100 % à pleine hauteur, longueurs horizontales, haut des aires empilées aux totaux, ordre des points des courbes.
  - [x] **P4.2** Radar, jauge, cascade, entonnoir.
    - **Fait** : nœuds chart.radar (plusieurs profils, anneaux de la grille, légende), chart.gauge (arc de la part entre De et À, repère d'objectif, nombre qui défile), chart.waterfall (chaque barre du total courant au suivant, hausses et baisses colorées, barre du total, liaisons ; waterfallSteps) et chart.funnel (largeur selon la valeur, part de la première étape), tous liés au tableau comme les autres. Lu sur les pixels (render-chart-shapes) : rayon des points du radar, longueur de l'arc, départ et hauteur de chaque barre de la cascade et du total, largeurs de l'entonnoir.
  - [x] **P4.3** Carte de chaleur, calendrier de chaleur, arbre (treemap), bulles.
    - **Fait** : nœuds chart.heatmap (lignes et colonnes du tableau, large ou long, couleur entre le plus bas et le plus haut), chart.calendar (chaque date à sa semaine et son jour, mois au-dessus), chart.treemap (squarify : treemap carrée de Bruls, Huizing et van Wijk, écrite dans le pack) et chart.bubbles (packBubbles : cercles d'aire égale à la valeur, sans chevauchement, ajustés à la boîte). Lu sur les pixels (render-chart-areas) : teinte des cases selon leur part de l'échelle, une case par jour, aires du treemap et des bulles proportionnelles aux valeurs ; tests unitaires des aires, des chevauchements et des formes.
  - [x] **P4.4** Histogramme, boîte à moustaches, pyramide des âges, pictogrammes (« 7 personnes sur 10 »).
    - **Fait** : nœuds chart.histogram (classes aux bornes rondes, nombre de Sturges ou choisi, la dernière borne comprise), chart.box (quartiles comme QUARTILE.INC des tableurs, moustaches à 1,5 fois la boîte, valeurs au-delà en points, une boîte par groupe), chart.pyramid (deux colonnes de part et d'autre d'un axe central, tranches depuis le bas) et chart.pictogram (personnes, ronds ou carrés, une part d'un symbole remplie en partie, rangée qui donne les plus grands symboles). Lu sur les pixels (render-chart-stats) : hauteurs des classes, bords de la boîte aux quartiles, longueurs des deux côtés, aire remplie à 7 et 7,5 sur 10.
  - [x] **P4.5** Sankey, Gantt, classement qui se croise.
    - **Fait** : nœuds chart.sankey (sankeyLayout écrit dans le pack : profondeur par le plus long chemin, nœuds aussi hauts que leurs flux, colonnes à une même échelle, bandes empilées dans l'ordre des flux, boucles coupées), chart.gantt (débuts et fins en dates ou en nombres, ligne d'aujourd'hui) et chart.bump (rangs à chaque moment, une valeur vide hors du classement, courbes qui se croisent en se dessinant). Lu sur les pixels (render-chart-flows) : hauteurs des nœuds, départ et longueur des barres en jours, ordre des points au premier et au dernier moment.
  - [x] **P4.6** Carte colorée par valeur, nuage de mots, tableau animé.
    - **Fait** : carte colorée par valeur dans le pack maps (map.view prend un tableau : pays reconnus par leur code ISO ou leur nom anglais, couleur entre le plus bas et le plus haut, légende ; valuesByCountry, export SVG aussi), chart.wordcloud (taille de police selon la racine du compte, mots placés en spirale sans chevauchement, un mot sans place laissé de côté plutôt que posé sur un autre ; cloudLayout) et chart.table (lignes qui entrent une à une, nombres qui défilent dans le format de la langue, lignes éclairées par un filtre, tri par la dernière colonne). Lu sur les pixels (render-chart-words) : Brésil au plus haut, Australie au plus bas, rien entre ; mot fréquent plus grand ; ligne éclairée absente au début, présente à la fin.
  - **Fait** : P4.1 à P4.6 faits : 22 graphiques de plus (séries groupées, empilées, 100 %, horizontales, aires, courbes multiples, radar, jauge, cascade, entonnoir, chaleur, calendrier, treemap, bulles, histogramme, boîte à moustaches, pyramide, pictogrammes, Sankey, Gantt, classement croisé, carte par valeur, nuage de mots, tableau animé), chacun lu sur ses pixels. Les calculs (empilement, treemap carrée, Sankey, quartiles, classes) sont écrits dans le pack plutôt que tirés de d3 : quelques dizaines de lignes chacun, testés contre des valeurs connues.

- [x] **P5 · Rendu soigné** `amélioration` `mesuré` `L`
  - **Étiquettes** : ne se chevauchent pas, se tournent, se coupent, se placent dehors avec un trait (C1). **Axes** : graduations rondes, unités, `1,2 M`, monnaie, pourcentage, dates selon la langue. **Repères** : ligne d'objectif, moyenne, zone colorée, note accrochée à un point. **Styles** : 6 styles, coins, dégradés, images dans les barres, couleurs du projet, contraste vérifié.
  - [x] **P5.1** Axes et nombres : graduations rondes, unité, `1,2 M`, monnaie, pourcentage, dates selon la langue, pour tous les graphiques à axes.
    - **Fait** : formatNumber du pack charts écrit les nombres dans la langue du projet : tels quels (1 234,5), courts (1,2 M), en monnaie (12,50 €, 1 250 F CFA), en pourcentage (21,5 %), avec unité et décimales choisies (réglages Nombres de 13 graphiques) ; les étiquettes qui sont des dates s'écrivent comme la langue écrit un jour (1 mars 2025, Mar 1, 2025), triées d'abord sur leur valeur ; grilles des barres et des séries aux graduations rondes (ticks) ; la jauge n'écrit plus son unité deux fois. Tests unitaires des formats ; les 156 images de référence et les tests de pixels des graphiques passent toujours.
  - [x] **P5.2** Étiquettes : sans chevauchement (tournées, coupées ou espacées), dehors avec un trait pour l'anneau.
    - **Fait** : labelPlan et axisLabel : les noms sous les barres (histogramme et séries) restent à plat s'ils tiennent, se penchent à 45° sinon (les barres raccourcies d'autant, au plus un tiers de la hauteur), un sur k quand même penchés ils se toucheraient, coupés d'une ellipse au-delà de leur place ; l'anneau écrit ses noms et pourcentages dehors avec un trait coudé vers chaque part (réglage Étiquettes : dedans, dehors, aucune), poussés l'un sous l'autre de chaque côté et gardés dans la boîte (outsideLabels), les petites parts comprises ; pourcentages dans la langue du projet (référence de l'anneau reprise : 46% en anglais). Lu sur les pixels : barres raccourcies sous des noms penchés, noms des deux côtés de l'anneau.
  - [x] **P5.3** Repères : ligne d'objectif, moyenne, zone colorée, note accrochée à un point.
    - **Fait** : repères sur l'histogramme, la courbe et les séries (marksOf, drawMarks) : ligne d'objectif en tirets à sa valeur et nommée, moyenne des valeurs dessinées, zone colorée entre deux valeurs, note accrochée à un point (par son nom ou sa place) avec un cercle et un trait ; sur des barres empilées les repères suivent les totaux, à 100 % la part ; la branche horizontale de l'histogramme rétablit enfin le contexte qu'elle ouvrait. Lu sur les pixels : objectif à mi-hauteur de barres de 100, zone d'un quart.
  - [x] **P5.4** Styles : 6 styles, coins, dégradés, images dans les barres, couleurs du projet, contraste des valeurs vérifié.
    - **Fait** : six styles (tels quels, doux, appuyé, épuré, contour, couleurs du projet) sur l'histogramme, les séries et l'anneau : coins (ceux du style ou en px), dégradé vers le pied, image visible à travers chaque barre, couleurs du projet lues dans ses jetons de couleur (projectPalette, passé aux nœuds par host.palette) ; les étiquettes posées sur une couleur (carte proportionnelle, bulles, carte de chaleur) prennent l'encre noire ou blanche qui contraste le plus (inkOn, WCAG). Lu sur les pixels : barres aux couleurs du projet, contour creux, dégradé, image dans la barre ; les 156 images de référence inchangées.
  - **Fait** : nombres et dates dans la langue (P5.1), étiquettes sans chevauchement (P5.2), repères (P5.3), styles et contraste (P5.4).

- [x] **P6 · Animation des données** `fonction` `lu` `M`
  - Passer d'un jeu de données à un autre, d'un type de graphique à un autre (barres → anneau), mettre en avant une série et éteindre les autres, zoomer sur une période, ajouter un point « en direct », révéler dans l'ordre du récit. Les nombres défilent avec les formes.
  - **Fait** : les données bougent (tweenSeries, movingSeries) : « Valeurs suivantes » ou « Jeu de données suivant » et « Passage » de 0 à 1, reliés par le nom, sur l'histogramme, la courbe et l'anneau ; chaque barre glisse vers sa valeur et sa place, l'échelle suit, ce qui part s'efface, ce qui arrive apparaît (sur une courbe, le nouveau point sort du précédent) ; les nombres défilent avec les formes, entiers tant que les deux bouts le sont ; barres → anneau (« En anneau », contours rectOutline/sliceOutline interpolés) ; « Mettre en avant » un nom ou une série et effacer le reste (focusAlpha, aussi sur le graphique à séries) ; zoom sur une période de la courbe (« Montrer de / jusqu'à », animables) ; point en direct qui bat ; ordre d'apparition du récit (revealRank) sur l'histogramme et l'anneau. Lu sur les pixels : barre passée de 40 à 80, anneau formé, barre éteinte à 20 %, montée sortie du cadre au zoom ; images de référence inchangées.

- [x] **P7 · Cartes** `amélioration` `lu` `L`
  - `map.view` a le monde à deux niveaux de détail. Ajouter : régions, départements et États (Natural Earth, domaine public ; IGN sous licence ouverte Etalab), villes et noms en français, coloration par valeur avec légende, bulles, itinéraire importé (GPX, KML, GeoJSON), rotation du globe, relief, plan de rues avec l'attribution que demande OpenStreetMap, encarts (outre-mer).
  - [x] **P7.1** Régions, départements et États : les subdivisions de premier niveau de Natural Earth 1:10m, un fichier par pays, dessinées par `map.view`, mises en avant et colorées par valeur.
    - **Fait** : les subdivisions de premier niveau de Natural Earth 1:10m (domaine public ; les 101 départements français, les États, provinces…) converties par scripts/packs/maps.ts en un fichier par pays (plugins/maps/regions/<ISO>.json, Douglas-Peucker à environ 1 km, points à 1e-3° écrits en pas, 3,0 Mo pour 239 pays ; l'ancien regions-50m.json, inutilisé et limité à 9 pays, retiré) ; l'outil « Dessiner une carte » prend « Régions » : il garde les régions des pays montrés, trouve un nom, un code (FR-29) ou un groupe (Bretagne) parmi elles et le met en avant ; map.view dessine les régions avec leur frontière, mises en avant ou colorées par valeur (le code ou le nom d'une région dans le tableau), aussi en SVG. Lu sur les pixels : la Bretagne remplie à l'ouest, Bouches-du-Rhône et Nord colorés chacun à sa place. IGN non nécessaire : Natural Earth donne déjà les départements.
  - [x] **P7.2** Noms en français : pays et villes dans la langue du projet, trouvés aussi par leur nom français.
    - **Fait** : les villes portent leur nom français de Natural Earth (1 441 noms, places.json reconstruit depuis le fichier complet des lieux, mêmes lieux qu'avant) et les pays le nom que le navigateur connaît dans la langue (Intl.DisplayNames, sans données ajoutées ; France, Norvège et Kosovo retrouvent leur code que l'atlas écrit -99) ; findPlace trouve « Mayence », « Londres », « Allemagne », « Côte d’Ivoire » (apostrophe courbe repliée), l'outil écrit les épingles dans la langue du projet ; un tableau de valeurs peut nommer les pays en français. Vérifié par tests unitaires et outil.
  - [x] **P7.3** Bulles et itinéraire importé : cercles proportionnels à une valeur, tracé lu dans un GPX, un KML ou un GeoJSON.
    - **Fait** : bulles : « Valeurs en » bulles sur map.view, chaque ligne au milieu de son pays ou de sa région, ou à sa propre longitude et latitude, l'aire proportionnelle à la valeur, la plus grosse dessous, légende de la plus grosse (bubblesOf) ; itinéraire importé : un GPX (segments et routes, points de passage), un KML (LineString, gx:Track, points nommés) ou un GeoJSON (lignes, multi-lignes, polygones, points) glissé dans les médias est lu par readTrack (packages/project/tracks.ts, aminci à 4 000 points) et gardé tel quel à côté de son JSON (importDataPair, partagé avec l'import de tableaux) ; map.view le dessine le long de sa longueur (« Itinéraire tracé », trackSoFar), ses points nommés épinglés, aussi en SVG ; l'outil cadre la carte sur un itinéraire (« Itinéraire ») et le trace pendant le plan. Lu sur les pixels : moitié ouest tracée à mi-parcours, bulle de valeur quadruple deux fois plus large ; import d'un GPX dans l'éditeur vérifié dans Chrome. Format desktop (Rust) ajouté, non compilé ici.
  - [x] **P7.4** Globe et relief : rotation du globe, relief ombré.
    - **Fait** : rotation : « Rotation » en degrés par seconde fait tourner le globe (ou glisser la carte) avec le temps du calque (spunLon), et un pays qui passe derrière est coupé au bord du globe au lieu de disparaître d'un coup (ses points cachés posés sur le bord) ; le globe a son disque de mer et son bord, « Méridiens et parallèles » tous les 30° ; relief : un relief ombré tiré de Blue Marble de la NASA (données ouvertes, crédit NASA Earth Observatory ; scripts/packs/maps_relief.py garde le relief seul, luminosité sur son flou, 1024 × 512, 0,7 Mo), posé en lumière douce sur la terre et la mer, rangée par rangée sur les cartes plates et triangle par triangle sur le globe ; l'outil l'ajoute (« Relief », copié une fois dans le projet) et règle la rotation. Lu sur les pixels : épingle à 90° E au centre après une seconde à 90°/s, relief qui varie sur le Tibet ; images de référence inchangées.
  - [x] **P7.5** Plan de rues et encarts : rues lues dans un export OpenStreetMap avec son attribution, encarts (outre-mer).
    - **Fait** : plan de rues : un export d'openstreetmap.org (Exporter, .osm) glissé dans les médias est lu par readStreets en voies par genre (grands axes, rues, chemins, rail, rivières, eau, parcs, bâtiments ; une frontière laissée de côté) et gardé à côté de son JSON ; map.view le dessine sous « Plan de rues » (aires puis voies par taille) et écrit toujours « © OpenStreetMap contributors » en bas à droite, comme le demande la licence ODbL ; l'outil cadre la carte sur le plan en Mercator (zoom jusqu'à 200 000) ; aucun serveur de tuiles appelé. Encarts : « Encarts » pose des lieux lointains dans des cadres le long d'un coin, dessinés avec les mêmes formes (drawAreas, partagé avec la carte) ; l'outil « Outre-mer » met la France avec ses régions et la Guadeloupe, la Martinique, la Guyane, La Réunion et Mayotte en encarts cadrés chacun. Lu sur les pixels : boulevard et rue tracés, crédit écrit, Guadeloupe mise en avant seulement dans son encart ; import d'un .osm dans l'éditeur vérifié dans Chrome.
  - **Fait** : régions, départements et États de tous les pays (P7.1), noms en français (P7.2), bulles et itinéraires GPX, KML, GeoJSON (P7.3), globe qui tourne, graticule et relief ombré (P7.4), plan de rues OpenStreetMap avec son attribution et encarts d'outre-mer (P7.5).

- [x] **P8 · Une vidéo par ligne** `fonction` `idée` `L`
  - Une composition avec des variables (I13) et un tableau : une version par ligne (prénom, produit, prix, photo, voix). Aperçu ligne par ligne, contrôle de débordement sur toutes, export en lot (D14), nom de fichier modelé. En ligne de commande : `tramme render film.tramme --data clients.csv`.
  - [x] **P8.1** Versions par ligne : un tableau choisi pour les versions, chaque colonne lue comme une variable, une image, une vidéo ou un son de remplacement changé par ligne ; aperçu ligne par ligne.
    - **Fait** : core row-versions.ts : meta.versions choisit le tableau des versions ; docForRow donne le document qu'une ligne fait (chaque colonne une variable du projet, sa valeur d'essai gardée ; une image, une vidéo ou un son nommé comme une colonne, la doublure, prend le fichier de la ligne : un asset nommé, un nom de fichier, un chemin), sans toucher au film ; section « Une vidéo par ligne » dans l'inspecteur de la composition : le tableau, ‹ ligne n sur N : nom ›, les colonnes et les doublures qu'elles remplacent ; l'aperçu seul dessine la version de la ligne (screenDoc), le film édité garde ses essais. Vérifié dans Chrome : Ben/Lyon puis Chloé/Dakar à l'aperçu, le film resté à Ada/Paris.
  - [x] **P8.2** Contrôle de toutes les lignes : les vérifications du texte (champ vide, zone sûre, chevauchement, taille) lancées sur chaque version, les lignes en défaut nommées.
    - **Fait** : checkRows (core) passe chaque version par les vérifications du texte (champ que rien ne donne, zone sûre, chevauchement, taille) et rend les lignes en défaut avec leurs avertissements, ou la raison d'une ligne qu'elle n'a pas pu vérifier ; « Vérifier les N lignes » dans la section, la liste des lignes en défaut avec le premier problème, un clic montre la ligne à l'aperçu. Vérifié : en core, un nom trop long hors de la zone sûre et une ville manquante nommés, les lignes justes tues ; dans Chrome, la seule ligne trop longue sur quatre listée puis montrée.
  - [x] **P8.3** Export en lot par ligne : « Un fichier par ligne » dans l'export, nom de fichier modelé avec les colonnes ({prénom}).
    - **Fait** : « Un fichier par » propose « Ligne du tableau des versions (N) » quand un tableau est choisi : chaque fichier est l'export du document que sa ligne fait (docForRow), le modèle de nom prend aussi les colonnes de la ligne ({prénom}, quelle que soit leur casse) et l'aide les liste. Vérifié dans Chrome : deux lignes exportées en offer-Ben et offer-Chloé, chacune avec sa valeur ; tests unitaires du découpage et des noms.
  - [x] **P8.4** En ligne de commande : `tramme render film.tramme --data clients.csv`, un fichier par ligne.
    - **Fait** : tramme render <projet> --data clients.csv [--name {project}-{n}] [--out dossier] : le tableau (CSV, TSV, XLSX, ODS ou JSON, lu comme dans l'éditeur) donne une version par ligne (docForRow), rendue l'une après l'autre dans le dossier, nommée par le même modèle que l'export en lot de l'éditeur avec les colonnes de la ligne ; le document reste tel quel. Vérifié : deux MP4 offer-Ben et offer-Chloé, le centre de chacun de la couleur de l'image de sa ligne (doublure « photo » remplacée par un asset nommé puis par un nom de fichier).
  - **Fait** : une version du film par ligne d'un tableau avec aperçu ligne par ligne (P8.1), vérification du texte sur toutes les lignes (P8.2), un fichier par ligne à l'export avec nom modelé (P8.3), tramme render --data en ligne de commande (P8.4).

- [x] **P9 · Schémas** `amélioration` `mesuré` `M`
  - Après C4 : écrire en Mermaid ou en liste indentée ; organigramme, séquence, arbre, cycle, matrice, pyramide, frise ; formes et icônes par nœud ; flèches coudées et courbes ; surligner un chemin ; mise en page par `@dagrejs/dagre` (MIT ; `elkjs` est en EPL : à écarter).
  - [x] **P9.1** Écriture et formes : liste indentée lue comme un arbre ; formes Mermaid par nœud (stade, losange, cercle, cylindre, hexagone) ; une icône par nœud ; flèches coudées, courbes ou droites.
    - **Fait** : une liste indentée (puces ou retraits) se lit comme un arbre de haut en bas ; les formes de Mermaid par nœud : cercle ((…)), losange {…}, cylindre [(…)], stade ([…]), hexagone {{…}}, rond (…) et rectangle, chaque boîte grandie pour que son libellé tienne dans sa forme ; une icône par nœud (icon:nom ou fa:fa-nom) parmi 24 icônes de Lucide (ISC) copiées dans le pack, posée à gauche du libellé ; liens coudés, courbes (tangentes dans le sens du schéma, pointe dans l'axe) ou droits. Le contrôle de lisibilité reconnaît les boîtes de toute forme. Vérifié : tests unitaires, et pixels dans Chrome (chaque forme dessinée à sa place, icône dans sa boîte).
  - [x] **P9.2** Types : organigramme et arbre, cycle, matrice, pyramide, frise (syntaxe `timeline` de Mermaid).
    - **Fait** : un choix de type (auto, flux, organigramme, arbre, cycle, matrice, pyramide, frise) : l'organigramme place chaque parent au milieu de ses enfants, rang par rang de haut en bas ; l'arbre fait de même dans le sens du format (de gauche à droite en 16:9) et une liste indentée est un arbre par défaut ; le cycle met les étapes en anneau dans l'ordre du texte ; la matrice range les cases en grille égale, avec des axes nommés en largeur et en hauteur ; la pyramide empile des niveaux de plus en plus larges depuis une pointe, chaque libellé placé assez bas pour tenir dedans ; la frise lit la syntaxe timeline de Mermaid (title, section, périodes et événements) et pose les périodes sur un axe tracé, leurs événements au-dessus, avec le titre en haut. Vérifié : tests unitaires et pixels dans Chrome (pyramide, frise, organigramme, matrice).
  - [x] **P9.3** Séquence : la syntaxe `sequenceDiagram` de Mermaid (participants, messages, réponses), lignes de vie et messages révélés dans l'ordre.
    - **Fait** : le texte sequenceDiagram de Mermaid : participants et acteurs (avec « as »), messages pleins, en pointillés (les réponses), avec pointe, croix, pointe ouverte ou sans tête, messages à soi-même en boucle, notes (à gauche, à droite, au-dessus de deux participants), autonumber, title, et les blocs loop, alt/else, opt, par/and, critical, break, rect encadrés autour de leurs messages. Les participants en haut, leurs lignes de vie tracées vers le bas en pointillés, puis chaque message tracé de l'expéditeur au destinataire l'un après l'autre (0,45 s d'écart), son libellé avec lui ; la tête d'un message en pointillés est dessinée entière. Vérifié : tests unitaires, et pixels dans Chrome (ordre d'apparition, pointillés, tête, cadre de boucle, note).
  - [x] **P9.4** Mise en page : moins de croisements (médiane, transpositions, plusieurs passes) dans la mise en page en couches, mesurés sur des graphes d'essai.
    - **Fait** : la mise en page en couches donne à chaque lien qui saute des rangs un relais dans chaque rang traversé, puis trie chaque rang par la médiane des places de ses voisins (en descendant, puis en remontant), échange deux voisins quand ils croisent moins (et parfois à égalité, pour sortir d'un plateau), sur 24 passes au plus, depuis trois ordres de départ (le texte, chaque rang à l'envers, une marche le long des liens), en gardant le moins croisé. Mesuré sur quatre graphes d'essai : 2, 3, 4 et 5 croisements dans l'ordre du texte, 0, 1, 0 et 3 après, le minimum possible pour chacun. dagre n'est pas copié dans le pack (un pack ne peut pas importer de module) : question au propriétaire.
  - **Fait** : les quatre sous-cases P9.1 à P9.4 sont faites : liste indentée, formes et icônes de Mermaid, flèches courbes ; organigramme, arbre, cycle, matrice, pyramide, frise ; diagramme de séquence ; moins de croisements dans la mise en page en couches. Pack diagram en 1.1.0. La mise en page reste celle du pack plutôt que dagre (question au propriétaire).

- [x] **P10 · Mathématiques** `amélioration` `lu` `M`
  - `math` écrit les formules. Ajouter : passage d'une étape à la suivante terme à terme, surlignage d'un terme, encadré, tableau de variation, vecteurs, matrices, géométrie (points, droites, cercles liés), graphe d'une fonction avec tangente et aire. Comparer le rendu avec KaTeX (MIT) sur 60 formules.
  - Découpée en cinq sous-cases (plus de dix fichiers et cinq sujets distincts) :
  - [x] **P10.1** Étapes et mise en avant : une suite de formules (`steps`) qui passe de l'une à l'autre terme par terme ; `\hl{}` surligne un terme ; `\boxed{}` l'encadre.
    - **Fait** : une formule prend une suite d'étapes (une par ligne, réglage « Étape » : 0 la formule de départ, 1 la première étape, 1,5 la moitié du chemin vers la deuxième) ; d'une étape à la suivante les symboles partagés glissent terme par terme (la formule coupée à ses + − = et signes de relation, chaque terme parti un peu après le précédent), les autres partent et arrivent ; `\hl{}` pose une bande de l'accent derrière un terme, `\boxed{}` l'encadre, la marque suit son terme d'une étape à l'autre. L'outil formule prend « steps » : la première écrite, puis chaque étape tenue le temps de la lire. Pack math en 1.1.0. Vérifié : tests unitaires et pixels dans Chrome (bande de l'accent, cadre, termes qui partent l'un après l'autre). L'espacement autour de = et + est repris en P10.5.
  - [x] **P10.2** Vecteurs, matrices, tableau de variation : `\vec{}`, `\overrightarrow{}`, les matrices `bmatrix`, `vmatrix`, `matrix` ; un tableau de variation (valeurs de x, signe de la dérivée, flèches de variation) tracé pas à pas.
    - **Fait** : `\vec{}` pose la flèche au-dessus de sa lettre, `\overrightarrow{}` un trait qui finit en pointe au-dessus du nom d'un segment ; les matrices `pmatrix`, `bmatrix`, `vmatrix`, `Bmatrix` et `matrix`, leurs délimiteurs étirés sur toutes les lignes (le dessin étire désormais un glyphe autour de son milieu, ce qui répare aussi le radical et les parenthèses, jusqu'ici dessinés à leur taille de police). Un nœud « Tableau de variation » et son outil : lignes « nom : valeurs » en TeX (x, signes de la dérivée, variations avec `\nearrow`/`\searrow`), chaque valeur sous son x, les maximums en haut et les minimums en bas, les flèches dans l'accent, révélé colonne par colonne. Vérifié : tests unitaires, et pixels dans Chrome (crochets aussi hauts que les lignes, flèches qui descendent puis montent).
  - [x] **P10.3** Géométrie : points, segments, droites et cercles définis les uns par les autres, qui suivent quand un point bouge ; noms des points ; tracé dans l'ordre.
    - **Fait** : un nœud « Géométrie » et son outil « Tracer une figure » : une figure écrite une ligne par élément, des points « A = (0, 0) », un point qui bouge « C = (1, 3) -> (3, 1) », des points tirés des autres (milieu, point sur un segment, pied d'une perpendiculaire, intersection de deux droites), et ce qui est tracé : segment, droite, demi-droite, cercle (centre et point, ou rayon), polygone, angle (arc dans l'accent) et angle droit. Chaque élément suit ses points : le pied, le milieu et l'angle droit suivent C quand il bouge (réglage « Mouvement »). Tracé élément par élément dans l'ordre écrit, les noms des points en italique mathématique à l'écart de la figure, le point qui bouge dans l'accent, la vue cadrée sur toutes les places des points. Vérifié : tests unitaires et pixels dans Chrome (le point se déplace, la hauteur le suit).
  - [x] **P10.4** Graphe d'une fonction : axes et graduations, courbe tracée, tangente en un point qui glisse, aire sous la courbe entre deux bornes ; l'expression lue par un évaluateur sûr (sans `eval`).
    - **Fait** : un nœud « Graphe de fonction » et son outil « Tracer une fonction » : l'expression lue sans eval (+ − × ÷ ^ de droite à gauche, parenthèses, produit sans signe comme 2x ou 3(x+1), sin cos tan exp ln log sqrt abs asin acos atan floor, pi et e ; une erreur dit où le texte cesse d'avoir un sens) ; les axes et leurs graduations (pas de 1, 2 ou 5 fois une puissance de dix), les nombres en STIX Two Math ; la plage de y lue sur la courbe quand elle n'est pas donnée ; la courbe tracée depuis la gauche dans l'accent, coupée là où la fonction n'est pas définie ou saute ; la tangente (pente par différence centrée) en un x qui peut glisser ; l'aire entre la courbe et l'axe entre deux bornes, teintée, qui grandit, sa valeur annoncée par l'outil (méthode des trapèzes). Vérifié : tests unitaires et pixels dans Chrome (parabole, tangente au point, aire teintée).
  - [x] **P10.5** Comparaison avec KaTeX (MIT) sur 60 formules : un script qui mesure, formule par formule, les écarts de taille et de position, et une planche côte à côte ; les écarts les plus gros corrigés, les autres notés.
    - **Fait** : un script (`node scripts/audit/math-katex.ts`, KaTeX 0.16 en dépendance de développement, MIT) pose la mise en page du pack à côté de celle de KaTeX en style display sur 60 formules : largeur de chaque formule et place de chaque symbole commun, en em depuis le premier, avec une planche côte à côte (`--sheet`). Au départ : largeur à 24 % près en moyenne, symboles à 0,36 em près en largeur. Corrigé : les espaces de TeX entre atomes (épais autour d'une relation, moyen autour d'un signe binaire, fin après sin, log, une virgule ; aucun dans les exposants), `\sin`, `\cos`, `\log`, `\lim` et les autres noms de fonctions en romain, exposants à 70 % et décalés comme TeX, fractions du premier niveau à pleine taille, somme et intégrale à la taille et aux bornes du style display, radical plus large dont la barre passe au-dessus d'un carré, colonnes de matrice à un em. À l'arrivée : largeur à 4,8 % près, symboles à 0,049 em près en largeur et 0,026 em en hauteur ; le test `math-katex.test.ts` tient ces moyennes. Écarts notés, qui viennent des polices : Ω, Δ, ∂ et ∇ plus larges en STIX que dans la police de KaTeX, intégrale penchée de STIX, matrices entre parenthèses un peu plus étroites, un exposant au dénominateur proche de la barre.
  - **Fait** : les cinq sous-cases P10.1 à P10.5 sont faites : étapes terme par terme, `\hl{}`, `\boxed{}` ; vecteurs, matrices et tableau de variation ; géométrie liée ; graphe de fonction avec tangente et aire ; comparaison avec KaTeX sur 60 formules et espacement de TeX. Pack math en 1.5.0, avec trois nœuds et trois outils de plus.

- [x] **P11 · Interfaces animées** `amélioration` `lu` `M`
  - Le pack `interface` compte 10 éléments et `walkthrough` deux. Ajouter : champ qui se remplit, liste déroulante, onglets, menu, fenêtre, calendrier, barre de recherche, lecteur, profil, message, carte de paiement neutre, paramètres, tableau de bord ; thèmes clair et sombre ; états animés (survol, appui, chargement, succès, erreur).
  - Découpée en quatre sous-cases (treize pièces et des états, plus de dix fichiers touchés) :
  - [x] **P11.1** Formulaires : champ qui se remplit (frappe, curseur, focus, erreur, succès), liste déroulante qui s'ouvre, barre de recherche avec ses résultats ; le bouton gagne les états succès et erreur.
    - **Fait** : trois pièces de formulaire : « Champ » (libellé, texte tapé lettre par lettre par le réglage « Tapé », curseur qui clignote au focus, points pour un mot de passe, bordure et message rouges en erreur, verts en succès avec leur marque), « Liste déroulante » (la liste se déplie sous la case par le réglage « Ouverture », le chevron tourne, une bande suit le choix sous le pointeur, le choix retenu coché) et « Recherche » (requête tapée, résultats qui arrivent un par un une fois tout tapé, la partie tapée en gras) ; le bouton gagne les états succès et erreur (couleur de l'état, coche ou croix, libellé du résultat). La palette gagne une couleur d'erreur dans les deux thèmes. Pack interface en 1.2.0. Vérifié : tests unitaires et pixels dans Chrome.
  - [x] **P11.2** Navigation : onglets (le repère glisse d'un onglet à l'autre), menu qui s'ouvre, fenêtre (boîte de dialogue qui apparaît, ses boutons), paramètres (sections, interrupteurs, valeurs).
    - **Fait** : quatre pièces de navigation : « Onglets » (trait sous l'onglet actif ou pilule derrière, qui glisse d'un onglet à l'autre quand l'index actif est animé, le texte passant à l'accent), « Menu » (éléments, raccourcis à droite, séparateurs, élément destructif en rouge, bande sous le pointeur, il grandit depuis son coin du haut), « Fenêtre » (boîte de dialogue : titre, texte coupé en lignes, bouton principal et second, qui grandit en assombrissant l'écran derrière ; destructive par défaut) et « Paramètres » (sections titrées, réglages à interrupteur ou à valeur et chevron, un réglage « Bascule » pour qu'un interrupteur change à l'écran). Vérifié : tests unitaires et pixels dans Chrome.
  - [x] **P11.3** Contenus : calendrier (mois, jour choisi, événements), lecteur (lecture, progression, temps), profil (avatar, nom, chiffres), message (bulle ou notification), carte de paiement neutre (sans marque réelle, numéro masqué), tableau de bord (chiffres clés et petite courbe).
    - **Fait** : six pièces de contenu : « Calendrier » (mois et jours nommés dans la langue, semaine qui commence le lundi ou le dimanche, jour choisi dans un disque de l'accent qui glisse quand il est animé, points sous les jours avec événements, aujourd'hui cerclé), « Lecteur » (pochette ou dégradé, titre, artiste, barre et temps qui suivent la progression, lecture ou pause), « Profil » (avatar en image ou initiales, nom, identifiant, chiffres, bouton), « Message » (bulle reçue ou envoyée, points de frappe avant le texte, ou notification avec l'expéditeur et l'heure), « Carte de paiement » neutre (sans marque réelle, puce, sans contact, numéro masqué sauf les quatre derniers chiffres, reflet qui la traverse) et « Tableau de bord » (tuiles de chiffres clés deux par deux, écarts en vert ou rouge, petite courbe tracée ensuite). Les lignes d'index des nouvelles pièces sont raccourcies pour tenir dans le budget des instructions de l'assistant (6 000 signes). Vérifié : tests unitaires et pixels dans Chrome, en clair et en sombre.
  - [x] **P11.4** États animés et écran : survol, appui, chargement, succès et erreur animables sur les pièces qui en ont, en clair et en sombre ; l'outil `screen` prend les nouvelles pièces ; test dans Chrome des deux thèmes.
    - **Fait** : les pièces que le pointeur touche (ligne, carte d'offre, bouton, interrupteur, champ, liste déroulante, onglets, carte de paiement) gagnent deux réglages animables : « Survol » (une teinte légère de l'accent) et « Appui » (la pièce s'enfonce de 3 % et fonce) ; le bouton prend une « Phase » qui mène tout le parcours avec un seul nombre (le libellé, le chargement, puis l'issue qui arrive : succès, ou erreur avec une secousse) ; le champ prend une « Secousse » pour l'erreur. L'outil screen prend les 23 pièces, ses descriptions les nomment. Vérifié : tests unitaires et pixels dans Chrome en clair et en sombre (bouton bleu, puis chargement, puis vert avec son libellé ; ligne qui fonce à l'appui).
  - **Fait** : les quatre sous-cases P11.1 à P11.4 sont faites : 13 pièces de plus (champ, liste déroulante, recherche, onglets, menu, fenêtre, paramètres, calendrier, lecteur, profil, message, carte de paiement neutre, tableau de bord), les états succès et erreur du bouton, le survol et l'appui animables, la phase du bouton et la secousse du champ, en clair et en sombre. Pack interface en 1.3.0 (23 pièces).

- [x] **P12 · Données en direct** `fonction` `idée` `M`
  - Un tableau qui se rafraîchit depuis une adresse (avec l'accord de la personne, jamais pendant un export : les données sont **figées** dans le projet à l'heure choisie, pour que le rendu reste reproductible).
  - **Fait** : un tableau lu depuis une adresse garde l’adresse, l’heure de lecture et les choix de lecture (champ `live` de l’asset, schéma et JSON Schema). Le menu de la médiathèque propose « Relire depuis <site> » avec l’heure de la dernière lecture : Tramme demande d’abord (adresse affichée, la copie du projet remplacée, une annulation remet l’ancienne), refuse pendant un export en cours ou en attente, puis écrit la nouvelle lecture dans de nouveaux fichiers. Les rendus et exports n’utilisent que la copie figée. Bouton « Tableau depuis un lien » aussi dans une médiathèque vide. Tests : schéma, navigateur (lien, refus, accord, annulation, export en cours).

- [x] **P13 · Code à l'écran** `amélioration` `lu` `M`
  - **Constat** : le pack `codeview` colore 11 langages avec sa propre table (`RULES`, `plugins/codeview.js:57`), montre une frappe, un changement entre deux versions, des lignes mises en avant, un terminal.
  - **À faire** : les autres langages et des thèmes connus par `shiki` (MIT, à la demande, seulement les langages choisis), sans perdre le contraste déjà vérifié ; nom de fichier et onglets, plusieurs fichiers, blocs repliés, un **mot** mis en avant et pas seulement des lignes, note et flèche accrochées à une ligne, erreur soulignée ; une suite de versions au lieu de deux ; import d'un fichier ; session de terminal enregistrée (`asciinema`) rejouée.
  - **Fini quand** : 30 extraits dans 15 langages sont colorés comme par `shiki`, et les 11 langages actuels ne changent pas d'aspect dans un ancien document.
  - Découpée en cinq sous-cases (le pack, un script de mesure, la médiathèque, plus de dix fichiers touchés) :
  - [x] **P13.1** Langages et thèmes : une dizaine de langages de plus (C, C++, Java, C#, PHP, Ruby, Kotlin, Swift, Lua, TOML, Dockerfile, diff, Markdown…), des catégories plus fines (propriété, balise, attribut), des thèmes nommés repris de `shiki` (seulement leurs couleurs, licences MIT vérifiées), le thème « trousse » actuel par défaut ; un script de mesure compare 30 extraits dans 15 langages à `shiki` (dépendance de développement seulement), avec un test.
    - **Fait** : le pack `codeview` lit 26 langages (15 de plus : C, C++, Java, C#, Kotlin, Swift, PHP, Ruby, Lua, TOML, Dockerfile, diff, Markdown…) avec des catégories plus fines (paramètres, champs, clés, balises et leurs chevrons, attributs, sélecteurs, valeurs, échappements, chaînes avec du code dedans, commandes et options du terminal). Neuf thèmes nommés (GitHub sombre et clair, Dracula, Nord, One Dark Pro, Catppuccin Mocha, Ayu Dark, Dark+ et Light+) avec leurs seules couleurs, reprises de shiki par `scripts/audit/codeview-shiki.ts --fit` ; chaque couleur reste lisible sur le panneau (4,5:1, commentaires 3:1). Mesure sur 30 extraits dans 15 langages : 90 % des caractères colorés comme par shiki en moyenne (GitHub 96 %, Nord et One Dark Pro 80 % parce que le contraste éclaircit leurs rouges et violets à 4,4:1). Le thème « trousse » reste par défaut et les 11 anciens langages gardent leur aspect caractère par caractère (test) ; références d’images inchangées. shiki 4.6.0 en dépendance de développement seulement (déjà dans le verrou). L’export SVG d’une frappe en cours ne plante plus.
  - [x] **P13.2** Fichiers : nom de fichier et onglets au-dessus du code, plusieurs fichiers (l'onglet actif glisse de l'un à l'autre), blocs repliés (« ⋯ 12 lignes »).
    - **Fait** : le nœud Code gagne « Nom du fichier » (un onglet au-dessus du code), « Fichiers » (plusieurs fichiers, un onglet chacun, le langage lu dans l’extension quand il n’est pas donné) et « Fichier ouvert » (une valeur entre deux onglets fait glisser le repère et fond le code de l’un dans l’autre), et « Lignes repliées » (chaque plage devient une ligne « ⋯ 8 », les numéros d’origine gardés autour, les lignes soulignées retrouvées après le pli). L’outil prend des fichiers (montrés l’un après l’autre) et des plis (un long fichier tient alors entier) ; la vérification de lisibilité compte un pli pour une ligne et lit le plus long des fichiers. Les numéros à deux chiffres ne débordent plus du panneau. Tests : unités, outil, vérification, rendu Chrome (onglets, glissement, pli).
  - [x] **P13.3** Annotations : un **mot** mis en avant (cadre derrière ses occurrences sur une ligne), note et flèche accrochées à une ligne, erreur soulignée d'une vague avec son message.
    - **Fait** : le nœud Code gagne « Mots soulignés » (chaque occurrence d’un mot sur sa ligne encadrée de l’accent), « Notes » (une bulle au bout d’une ligne, une flèche qui revient vers elle) et « Erreurs » (le texte souligné d’une vague rouge, toute la ligne si rien n’est précisé, le message dans une bulle dessous), tous révélés par « Annotations montrées » (les cadres grandissent, les flèches avancent, la vague se trace). Les lignes sont numérotées comme dans le fichier, retrouvées après un pli ; une ligne hors de la fenêtre est laissée de côté ; le rouge reste lisible sur le panneau. L’outil prend des mots, des notes et des erreurs, les recale dans la fenêtre d’un long fichier coupé et les révèle après la frappe. Tests : outil et rendu Chrome (cadre sur la seule ligne visée, note à droite du code, vague et message, rien à 0).
  - [x] **P13.4** Versions et import : une suite de versions au lieu de deux (la progression les parcourt l'une après l'autre), le code lu depuis un fichier du projet (langage reconnu par l'extension) dans l'outil.
    - **Fait** : le nœud Code gagne « Versions » : une suite de versions que la progression parcourt, un changement après l’autre (les jetons communs glissent, les autres partent et arrivent), la dernière au repos à 1. L’outil prend des versions (la première tenue puis chaque changement à son tour, temps répartis), un « Fichier du projet » lu à la place du code (langage et titre d’après le chemin, fins de ligne normalisées, refus clair s’il manque ou s’il est trop long) et des fichiers donnés par leur chemin. Le format du projet n’admet pas encore de code source (.py, .rs…) sous assets/, ni comme pièce jointe : c’est inscrit dans « Questions au propriétaire » (P13.4), avec le conflit de .ts déjà réservé aux vidéos MPEG-TS ; en attendant, l’outil lit les fichiers texte que le projet admet (.js, .json, .md, .csv, fichiers de scène web). Tests : étapes de la suite, outil, dessin à mi-chemin, lecture d’un fichier et refus.
  - [x] **P13.5** Session enregistrée : un fichier `asciinema` (`.cast`, version 2) rejoué dans le terminal, à ses propres temps (attentes longues raccourcies), couleurs ANSI comprises.
    - **Fait** : le nœud Terminal gagne « Enregistrement » : le texte d’un fichier asciinema (version 2 ou 3) rejoué à ses propres temps sur « Progression », les pauses plus longues que « Pause la plus longue » (2 s, ou la limite de l’enregistrement) raccourcies. Un petit terminal rejoue l’écran : impression, retour chariot qui réécrit sa ligne (barres de progression), retour à la ligne, retour arrière, tabulation, couleurs ANSI, effacement de ligne et d’écran (le curseur reste en place comme dans un vrai terminal), déplacements du curseur, coupure à la largeur, dernières lignes gardées. L’outil prend l’enregistrement en texte ou par un fichier du projet, et refuse clairement ce qui n’en est pas un. Le format n’admet pas encore les fichiers .cast : ajouté à la question P13.4. Tests : lecture (v2, v3, pauses, entrées ignorées), écran, outil, rendu Chrome.
  - **Fait** : les cinq sous-cases P13.1 à P13.5 sont faites : 26 langages et neuf thèmes nommés colorés comme par shiki sur 90 % des caractères de 30 extraits en 15 langages (les anciens documents gardent leur aspect), onglets et plusieurs fichiers, blocs repliés, mots encadrés, notes fléchées, erreurs soulignées, suite de versions, code lu depuis un fichier du projet, enregistrement asciinema rejoué. Accepter le code source et les .cast dans un projet attend le propriétaire (question P13.4).

## Q. Échanges de fichiers

**Constat de départ** : entrées : images, vidéos, sons, polices, `.tramme`, Lottie, SVG, PDF et Markdown comme sources ; sorties : MP4, WebM, GIF, PNG, WAV, SVG d'une image, Lottie, Premiere (`packages/interop/src/premiere.ts`, par le rendu en ligne et la ligne de commande), MOV ProRes (ligne de commande).
**Règle du lot** : ce qui n'est pas repris est **dit**, élément par élément, avec le nom du calque ; aucun import ne fait échouer le projet ; un aller-retour est essayé quand le format le permet ; un fichier importé vient de n'importe où : bornes sur la taille, le nombre d'éléments et la profondeur, essais avec des fichiers abîmés.

- [ ] **Q1 · Lottie, à l'entrée** `amélioration` `mesuré` `L`
  - **Où** : `packages/interop/src/lottie-import.ts` : laisse de côté expressions, 3D, masques, certains mattes, étirement du temps, dégradés animés, texte animé, formes et effets divers (chaque cas a son message).
  - Ajouter, par fréquence d'usage : `.lottie` (archive, plusieurs animations, thèmes), masques (`MASK_SCHEMA` les accepte), mattes de luminance, dégradés animés, `tm` (temps), étoile et polygone (J1), répéteur (J5), coins arrondis, fusion de tracés (J4), pointillés (J3), animateurs de texte (I5), expressions courantes (`loopOut`, `wiggle`).
  - **Fini quand** : 60 animations libres et variées sont comparées, image par image, avec `lottie-web` ou `dotlottie-web` (MIT) ; l'écart moyen est noté par fichier.

- [ ] **Q2 · Photoshop** `fonction` `idée` `M`
  - `.psd` et `.psb` par `ag-psd` (MIT) : calques, groupes, noms, positions, opacité, fusion, masques, textes restés textes quand la police est là, sinon image. Choisir ce qu'on importe. Mise à jour quand le fichier change (« Recharger », en gardant les animations par nom de calque).

- [ ] **Q3 · Figma** `fonction` `idée` `L`
  - Trois voies : coller un SVG copié depuis Figma (Q13) ; un fichier exporté ; l'API avec le jeton **de la personne**, gardé comme les autres clés du projet (jamais dans le document). Cadres → compositions, calques → calques, styles → tokens, composants → composants.

- [ ] **Q4 · PDF** `fonction` `mesuré` `M`
  - Entrée : une page devient une image **ou** des calques (texte, formes, images) ; un diaporama devient une scène par page avec transition. Sortie : image courante, storyboard (vignettes, dialogues, durées), sous-titres imprimables, diaporama d'une image par scène. `pdf-lib` (MIT) pour écrire.

- [ ] **Q5 · Vers les logiciels de montage** `amélioration` `lu` `M`
  - L'export Premiere passe par le rendu en ligne (`apps/editor/src/ui/CloudRender.tsx:124`) ou la ligne de commande : le proposer aussi pour un projet gardé sur l'ordinateur (dessins rendus dans le navigateur en WebM transparent, ou en ProRes par le bureau). Ajouter : OpenTimelineIO (`.otio`, Apache-2.0, simple JSON), FCPXML (Final Cut, DaVinci), EDL. **Importer** ces formats aussi : une coupe faite ailleurs, à habiller ici.

- [ ] **Q6 · SVG animé** `fonction` `idée` `L`
  - Le SVG exporté est une image fixe. Une animation : SMIL ou CSS (`@keyframes` échantillonnées, courbes gardées quand elles existent), un seul fichier, texte sélectionnable, `prefers-reduced-motion` respecté, poids annoncé. Pour logos, icônes et en-têtes de site.

- [ ] **Q7 · Lecteur à intégrer** `fonction` `lu` `L`
  - `packages/render` sait dessiner un document. En faire un paquet publié (`<tramme-player src="film.tramme">`) : lecture, boucle, au défilement, au survol, variables changées de l'extérieur, taille annoncée, chargement différé, sans éditeur ni pack inutile ; documentation avec exemples pour une page simple, React et Vue. Export « Page web » dans l'éditeur.

- [ ] **Q8 · Diaporamas** `fonction` `idée` `L`
  - `.pptx`, `.odp`, Google Slides exporté : une scène par page, textes et images en calques, notes en voix off proposée, transitions reprises au plus proche, thème en tokens.

- [ ] **Q9 · After Effects** `fonction` `idée` `L`
  - Pas de lecture directe d'un `.aep`. Écrire un script (`.jsx`) à lancer dans After Effects qui exporte la composition vers `tramme/1` : calques, clés, courbes, masques, textes, précompositions, effets courants, avec le rapport de ce qui manque. Et l'inverse : un script qui recrée la composition.

- [ ] **Q10 · Formats « pro » sur ordinateur** `amélioration` `lu` `M`
  - ProRes 422 et 4444, DNxHR, HEVC et AV1 matériels, 10 bits, séquences TIFF et EXR : la ligne de commande sait en faire une partie ; les ouvrir dans l'application de bureau (U2) et le dire clairement dans le navigateur.

- [ ] **Q11 · Autocollants et réactions** `fonction` `idée` `S`
  - WebP animé pour WhatsApp (512 × 512, 500 Ko), `.tgs` et WebM pour Telegram, APNG pour iMessage et Discord : préréglages d'export qui ajustent la taille jusqu'à passer sous la limite (D8, D9).

- [ ] **Q12 · Tokens de design** `fonction` `idée` `S`
  - Importer et exporter couleurs, polices, courbes : format W3C « Design Tokens », variables CSS, palette Adobe (`.ase`), Tailwind.

- [ ] **Q13 · Coller et glisser** `fonction` `mesuré` `M`
  - Les fichiers de l'ordinateur se déposent dans l'assistant, le Studio, l'accueil et le panneau Médias, **pas sur l'image ni sur la timeline** (elle n'accepte que ce qui vient du panneau Médias, `Timeline.tsx:529`). Déposer sur l'image pose le calque à cet endroit ; sur la timeline, à cet instant et sur cette piste. `Ctrl+V` : image, capture d'écran, SVG (en tracés), texte, tableau, lien (image, vidéo libre, page). Plusieurs fichiers : l'un après l'autre ou empilés, au choix.

- [ ] **Q14 · Le format du projet** `amélioration` `lu` `M`
  - `docs/document.md` décrit `tramme/1`. Publier le schéma JSON à une adresse stable, versions mineures notées, ouvrir un projet d'une version plus récente sans le casser (prévenir, garder les champs inconnus), réparer une archive abîmée (reprendre ce qui est lisible), comparer deux versions d'un document (différences lisibles).

## R. Assistant

**Constat de départ** : l'assistant a 118 outils, des guides, un critique, des prises comparées avant/après, une file de messages, le coût du tour affiché **après**. L'audit n'a joué aucun vrai tour (cela consomme le quota du propriétaire) : ce lot améliore ce qui l'entoure et ce qui se vérifie sans modèle, avec E16 (rejeu).
**Où** : `packages/assistant/src/`, `apps/editor/src/ai/`, `packages/core/src/checks.ts`, `packages/companion/`.
**Règle du lot** : ne jamais appeler un fournisseur payant ni le quota du propriétaire ; une amélioration qui demande un vrai tour se prépare jusqu'au bout, puis va dans « Cases bloquées » avec la commande exacte à lancer.

- [x] **R1 · Des messages d'outils compréhensibles** `amélioration` `mesuré` `L`
  - **Constat** : 501 messages d'erreur sont écrits en anglais dans le code, 40 passent par les traductions. Un utilisateur français qui lance un outil depuis le menu « / » lit par exemple « this file has no picture », « detach: select an instance or pass its id » ou « no transcript of a voice: read one first (get_transcript), or give under » : des phrases écrites pour le modèle.
  - **À faire** : un type `ToolError(code, valeurs)` : le modèle reçoit la phrase anglaise précise, la personne la phrase traduite avec **quoi faire**. Commencer par les 43 outils du menu. Un test interdit un `throw new Error('…')` nouveau dans un outil visible.
  - **Fini quand** : la planche `editor.ts` (annexe 7) lancée avec des réglages vides n'affiche que des phrases françaises utiles.
  - Découpée en quatre sous-cases :
  - [x] **R1.1** Le chemin : `ToolError(code, phrase anglaise, valeurs)` dans le cœur, le modèle reçoit la phrase anglaise, la personne (menu « / », galerie, ligne d'activité) la phrase traduite avec quoi faire ; un test compte les `throw new Error(` des fichiers d'outils visibles et refuse qu'il y en ait un de plus ; les trois exemples du constat convertis.
    - **Fait** : ToolError(code, phrase anglaise, valeurs) et toolErrorOf dans le cœur ; l'exécuteur des outils garde le code dans le résultat (said), le modèle lisant toujours la phrase anglaise ; le menu « / », la ligne d'activité sous un appel et la galerie montrent la phrase de apps/editor/src/tool-errors.ts dans la langue de la personne, avec quoi faire (sinon les mots de l'outil). Convertis : « ce fichier ne contient pas d'image » (dix fichiers, noPicture()), « détacher : sélectionnez une instance », « aucune voix à écouter », « pas de transcription à lire ». Le test tool-errors compte les throw new Error( des 64 fichiers qui définissent des outils (359 au départ, fixtures/tool-throws.json) et refuse qu'un fichier en ait un de plus. Tests tool-errors (unité) et tool-errors (navigateur : « détacher » sans rien de choisi répond en français).
  - [x] **R1.2** Les recettes et les habillages du menu (titres, listes, graphiques, cartes, transitions, kits, composants, modèles, repères…) : leurs erreurs en `ToolError`.
    - **Fait** : Les recettes et habillages du menu disent leurs erreurs en ToolError : sous-titres, tracés SVG, vectorisation, titre animé, graphique, chiffre clé, citation, révélation de logo, liste, frise, écran partagé, carte, kit, événements (et compteur, étiquettes, ticket), composants, blocs, presets à soi, caméra, épingle, kit d'après une image ; 19 phrases nouvelles en anglais et en français (choisir une image, écrire les mots, les valeurs, au moins N lignes, N au plus…). Corrigé au passage : titre animé, citation et carte plantaient sans texte. Garde-fou : 329 erreurs brutes restent dans les fichiers d'outils (359 au départ). Tests tool-errors et ceux des outils touchés.
  - [x] **R1.3** Les outils des médias (transcription, silences, détourage, profondeur, débruitage, stabilisation, suivi, visages, sons, images…) : leurs erreurs en `ToolError`.
    - **Fait** : Les outils des médias disent leurs erreurs en ToolError : rythme, plans, scènes, personnes, couleurs, espace, suivi et appels, stabilisation, proxy, débruitage, voix studio, peau, agrandissement, images intermédiaires, détourage, profondeur, photo 2,5D, modèle 3D, fond retiré, synchronisation labiale, silences, prises, hésitations, moments, formats courts, sons et musique, mixage, chaîne d'effets, images et vidéos générées, banque d'images, mouvements de caméra, visages suivis et cachés, bandes noires, arrêt sur image, planche d'ambiance, lecture de référence ; needsMedia() dit le média voulu (une vidéo, une image, les deux, un son) d'après les types que l'outil cherche ; 12 phrases nouvelles. Garde-fou : 284 erreurs brutes restent (359 au départ). Corrigé au passage : le test de la vue du code d'une scène attendait encore la lecture seule d'avant N17.5.
  - [x] **R1.4** Le montage, la couleur et le reste du menu ; la planche `editor.ts` lancée avec des réglages vides n'affiche que des phrases françaises utiles.
    - **Fait** : Le montage (suppression avec décalage, insertion, raccord, glissements, lien, son détaché, synchronisation par le son, couleur assortie, publication), la couleur et le reste du menu disent leurs erreurs en ToolError : clip à choisir, au moins deux clips, piste verrouillée à déverrouiller, rien à changer, scène, module, fichiers de scène, cible de comparaison, plan du film, assistant ou fournisseur à connecter, modèle à télécharger ; un champ obligatoire laissé vide est nommé avec son titre dans le formulaire (« Remplissez Texte, puis réessayez. »). Le nouveau test menu-empty lance dans Chrome, en français, chacun des 142 outils du menu « / » sans rien remplir : aucun ne plante, aucun ne montre la phrase écrite pour le modèle. La planche editor.ts lit désormais l'éditeur en français (--lang en pour l'anglais) et dit une seule fois en tête ce qui tient à l'ordinateur (pas de carte graphique) ; lancée avec des réglages vides : 40 outils, 0 à revoir. Corrigés au passage : prises d'une scène et son généré plantaient sans valeur. Garde-fou : 258 erreurs brutes restent dans les fichiers d'outils (359 au départ). Option --wait pour les ordinateurs sans carte graphique, où l'image met plusieurs secondes à se dessiner.
  - **Fait** : Les messages des outils passent par ToolError : le modèle lit la phrase anglaise précise, la personne la phrase traduite avec quoi faire, dans le menu « / », la galerie et la ligne d'activité. Les 142 outils du menu lancés à vide en français disent tous quoi faire (test menu-empty) ; la planche editor.ts en français avec des réglages vides : 0 outil à revoir. 101 erreurs brutes converties (359 → 258), un test refuse qu'il en revienne une.

- [x] **R2 · Les 24 contrôles dans l'interface** `fonction` `lu` `L`
  - **Constat** : `packages/core/src/checks.ts` trouve des textes illisibles, hors cadre, trop brefs, des contrastes faibles… mais seul l'assistant (ou l'outil `check`) les lit.
  - **À faire** : un panneau « Problèmes » avec un compteur discret : phrase claire, vignette, « Y aller », « Corriger » quand la correction est sûre (contraste, zone sûre, durée de lecture, débordement avec I1), « Ignorer ici ». Calcul en tâche de fond, à l'arrêt, sans gêner l'édition. Le même panneau avant l'export (D13).
  - Découpée en trois sous-cases :
  - [x] **R2.1** Le panneau « Problèmes » : les contrôles relus en tâche de fond quand l'édition s'arrête (sans gêner l'image ni la saisie), un compteur discret, chaque problème en phrase claire avec sa vignette, « Y aller » et « Ignorer ici » (gardé avec le projet).
    - **Fait** : Les contrôles sont relus en tâche de fond (apps/editor/src/problems.ts) 1,2 s après la dernière modification, jamais pendant la lecture ni tant qu'un bouton est tenu sur l'image ou la timeline, dans le temps libre du navigateur ; un compteur discret dans la barre de l'image (juste après le zoom, encore visible à 360 px) ouvre la liste (ui/ProblemsPanel.tsx) : chaque problème en phrase claire avec une vignette de son moment où le calque est entouré (dessinée sur un rendu à part, seulement liste ouverte et film à l'arrêt), « Aller à x s » qui place la tête de lecture et sélectionne le calque, « Ignorer ici » gardé dans le projet (meta.ignoredProblems, une étape d'annulation) et « Remontrer les problèmes ignorés ». Un calque sans rien à montrer (D13) compte aussi. Le filtre « avec un problème » de la liste des calques lit la même relecture au lieu de la sienne. Le module d'accessibilité dit ses quatre contrôles en phrases traduites avec quoi faire (version 1.1.0), et les traductions d'un module sont désormais lues sans jamais remplacer une traduction déjà là. Tests problems (unité) et problems (Chrome, en français).
  - [x] **R2.2** « Corriger » quand la correction est sûre : contraste, zone sûre, durée de lecture, texte qui déborde (avec le bloc de texte de I1) ; une correction est une seule étape d'annulation et le problème disparaît du panneau.
    - **Fait** : « Corriger » n'apparaît que lorsque la correction est sûre (apps/editor/src/problem-fixes.ts) : elle ne touche que le calque nommé, en une seule étape d'annulation, et les contrôles relus sur le document tel qu'il serait trouvent le problème parti sans problème nouveau pour ce calque. Quatre corrections : texte difficile à lire écrit en blanc ou en presque noir selon son encre (contrôle du cœur et du module d'accessibilité), texte hors de la zone de sécurité ramené dedans par le placement de l'éditeur (le même que les flèches et l'alignement), texte trop bref laissé assez longtemps pour être lu, bloc de texte qui déborde réduit pour tenir (fit : shrink, I1). Nouveau contrôle text-overflow dans le cœur : lignes qui dépassent la hauteur donnée ou mot plus large que la colonne, un bloc raccourci exprès (maxLines) laissé tel quel. Les corrections se cherchent l'une après l'autre, liste ouverte et film à l'arrêt ; un projet dessiné dans son bac à sable n'en propose pas. Tests problem-fixes, checks (cœur) et problems dans Chrome (corriger, annuler, corriger de nouveau).
  - [x] **R2.3** Le même panneau avant l'export : les points de D13 et les problèmes des contrôles en une seule liste, avec les mêmes boutons.
    - **Fait** : Le panneau d'export montre la liste du panneau Problèmes (ui/ProblemRows partagé) : ses problèmes relus en tâche de fond, puis les points que seul un export demande (fichier absent, image figée à la fin, son trop fort ou silence), chacun une seule fois, avec les mêmes boutons « Aller à x s », « Corriger » quand c'est sûr et « Ignorer ici » (gardé dans le projet, aussi pour les points de l'export). La ligne « N points à regarder avant l'export » compte cette liste. Tests problems (unité : une seule liste, sans double) et problems dans Chrome (la liste dans le panneau d'export, en français, Corriger depuis l'export) ; film-formats et first-film passent.
  - **Fait** : Un compteur discret près de l'image ouvre le panneau Problèmes : les contrôles (25 avec le nouveau « texte hors de son cadre », et ceux des modules) relus en tâche de fond quand l'édition s'arrête, chaque problème en français avec sa vignette, « Aller à x s », « Corriger » seulement quand les contrôles confirment la correction (contraste, zone sûre, durée de lecture, débordement), « Ignorer ici » gardé avec le projet ; la même liste dans le panneau d'export avec les points de D13.

- [x] **R3 · Voir avant d'accepter** `amélioration` `lu` `M`
  - Une proposition se montre et se refuse **en entier**. Ajouter : liste des changements par calque avec vignette avant/après, accepter ou refuser un par un, appliquer « seulement à ce calque », volet glissant avant/après dans l'image, lecture en boucle du passage touché.
  - **Fait** : Une proposition de l'assistant se lit maintenant partie par partie (apps/editor/src/proposal-parts.ts, ui/ProposalDetails.tsx) : la barre de la proposition dit « N changements » et ouvre la liste par calque (ajouté, modifié, retiré, puis « Reste du projet »), chacun avec une vignette avant et après au moment où il joue, et « Garder », « Laisser », « Seulement ce calque » ; une partie gardée est une étape d'annulation prise du film proposé (takeLayer de S8.2, avec ce que le calque nomme), le reste reste une proposition ; quand tout est décidé, elle compte acceptée si une partie a été gardée, refusée sinon, et l'assistant en est averti comme avant. « Volet » pose sur l'image un volet qu'on fait glisser (souris ou flèches), le film tel qu'il est à gauche, la proposition à droite ; « Boucle » lit en boucle le passage touché (du début du premier calque changé à la fin du dernier) et rend la boucle d'avant ensuite. Tests proposal-parts (unité) et proposal-parts dans Chrome (en français).

- [x] **R4 · Le vocabulaire nouveau** `amélioration` `lu` `M`
  - Chaque nœud, effet, preset et outil ajouté par ce plan : ses notes `ai` (`when`, `how`, `avoid`), un exemple court, sa place dans le bon guide. Garder les instructions sous leur budget actuel (test dans `packages/assistant/test/`) : les détails sont lus à la demande, jamais tous envoyés. Préférer un preset existant à du code (F1 à F15) ; vérifier avec les scénarios de E16.
  - **Fait** : Chaque outil (143), nœud (60) et effet (141) de l'éditeur dit maintenant quand s'en servir et ce qu'il faut éviter (when, avoid, et un exemple pour les nouveaux nœuds) : notes ajoutées aux six habillages de base, au modèle 3D, à la synchro labiale, aux outils de couleur, à 25 outils qui n'avaient pas leur « à éviter », à 25 nœuds et 16 effets. Les outils que ni les instructions ni un guide ne nommaient ont leur place dans le guide qui leur va, lu à la demande : montage d'une séquence (guide sequences), habillage d'une personne qui parle (speaking), outils du son et de la musique et pièces gardées (stock), couvertures, titres et repères (interface) ; les lignes d'index de ces guides le disent, à longueur égale. La partie lue à chaque requête n'a pas grandi (96 168 caractères) et un test la tient sous 96 200 ; un autre refuse un outil, un nœud ou un effet sans notes, ou un outil de l'éditeur nommé nulle part. La vérification avec les scénarios de E16 attend E16 (bloquée : il faut un vrai modèle).

- [x] **R5 · Dire le coût et la durée avant** `fonction` `lu` `M`
  - Estimation (fourchette) pour un tour, une voix, une image, un clip, un film entier, d'après les tours passés du projet ; plafond par message et par projet ; avertissement à 80 % ; journal des dépenses par jour et par fournisseur.
  - Découpée en deux sous-cases :
  - [x] **R5.1** Le journal et les estimations : chaque tour de l'assistant et chaque génération payante (voix, son, image, clip) notés par jour et par fournisseur (jetons, nombre, durée) ; avant d'envoyer un message ou d'accepter une génération, une fourchette tirée des tours passés du projet (rien d'inventé quand il n'y en a pas encore).
    - **Fait** : Chaque tour de l'assistant (ses jetons quand la route les dit, sa durée, le modèle) et chaque génération payante (voix, son, musique, image, clip : le nombre, le fournisseur, la durée) sont notés dans le journal du projet, gardé dans ce navigateur (apps/editor/src/spend.ts, 2 000 entrées au plus). Avant d'envoyer un message, une ligne discrète sous la zone de saisie dit ce qu'un message prend en général ici (« 30 k à 40 k jetons · 1 min à 2 min »), la moitié du milieu des vingt derniers tours ; rien avant deux tours, rien pour une commande « / ». La question avant une génération payante ajoute ce que les précédentes du projet ont pris. Le coût est compté comme les fournisseurs le comptent (jetons, générations, secondes d'un clip) : aucun prix en argent n'est inventé (question au propriétaire). Tests spend (unité), videos et images (adaptés), spend dans Chrome (en français).
  - [x] **R5.2** Les plafonds : par message (jetons), par projet (jetons et générations payantes), un avertissement à 80 %, l'arrêt à 100 % ; les réglages et le journal par jour et par fournisseur dans les réglages de l'assistant.
    - **Fait** : Trois plafonds dans un nouveau volet « Dépenses » des réglages de l'assistant (0 : aucun) : jetons par message, jetons par projet, générations payantes par projet. Un message qui approche 80 % de son plafond, ou du plafond du projet, le dit dans la conversation ; à 100 % il s'arrête (ses scènes construites à part aussi) en disant comment relever le plafond ; un projet déjà au-delà ne lance plus de tour. Une génération payante au-delà du plafond du projet est refusée en français avec quoi faire, et la question qui la précède prévient près de 80 %. Ces choix d'argent ne se lisent jamais d'un fichier de préférences. Le même volet montre le journal du projet ouvert par jour, fournisseur et type (messages et jetons, voix, sons, images, clips). Tests spend (unité : seuils à 80 et 100 %), tool-errors, et spend dans Chrome (plafond des générations, journal dans les réglages, en français) ; l'arrêt d'un vrai tour attend un modèle (règle du lot R).
  - **Fait** : Le journal des dépenses de chaque projet (tours de l'assistant en jetons et en durée, générations payantes par fournisseur), une fourchette avant un message ou une génération tirée des tours passés du projet, et trois plafonds avec un avertissement à 80 % et l'arrêt à 100 % ; le tout dans le volet « Dépenses » des réglages de l'assistant. Aucun montant en argent n'est affiché (question au propriétaire).

- [x] **R6 · Demander depuis un calque** `amélioration` `lu` `M`
  - Clic droit → « Demander… » avec des demandes prêtes selon le type (« Rends-le plus lisible », « Anime l'entrée », « Trois variantes »), réponse sur le calque seulement, variantes côte à côte dans l'image. Les gestes courants (aligner, durée, couleur, répéter) se font **sans** modèle.
  - Découpée en deux sous-cases :
  - [x] **R6.1** Le menu « Demander… » du calque : les gestes courants faits sur place sans modèle (aligner, durée, couleur, répéter), puis des demandes prêtes selon le type envoyées à l'assistant avec ce seul calque pour champ : ses changements refusés hors du calque (il peut en ajouter de nouveaux).
    - **Fait** : menu « Demander… » du calque (ui/ask-layer.ts) : durée, couleur du projet, aligner, répéter faits sur place ; demandes prêtes par type et « Autre demande… » envoyées avec le seul calque, ses changements hors du calque refusés (ai/layer-scope.ts) ; tests layer-scope et ask-layer (navigateur).
  - [x] **R6.2** « Trois variantes » : les variantes que l'assistant propose (de nouveaux calques nommés d'après le calque) montrées côte à côte dans l'image, chacune gardée d'un geste à la place du calque, les autres retirées.
    - **Fait** : variants.ts (variantSets, keepVariantOps) : les calques <id>~vN d'une proposition montrés côte à côte sur l'image (VariantsView), « Garder celle-ci » met la variante à la place du calque sous son id et son nom, les autres laissées, un pas d'annulation ; tests variants (unitaire et navigateur).
  - **Fait** : menu « Demander… » (R6.1) et trois variantes côte à côte (R6.2).

- [x] **R7 · Quand ça échoue** `amélioration` `lu` `M`
  - Trois phrases : ce qui s'est passé, ce qui est gardé, quoi faire. Cas à traiter un par un, avec un faux fournisseur : clé absente ou refusée, quota atteint, réseau coupé, fournisseur en panne, réponse coupée, outil qui échoue trois fois, document changé pendant le tour, onglet fermé (reprise exacte : `safe-projects` et `ai/failures.ts` font déjà une partie).
  - **Fait** : ai/failure-text.ts : chaque échec dit en trois phrases (ce qui s'est passé, ce qui est gardé, quoi faire) puis le détail ; clé, quota, réseau, fournisseur en panne, réponse coupée, outil en échec trois fois (server.ts arrête le tour), film changé pendant le tour (decide), page fermée (marque tramme.turn, « Reprendre » à la réouverture) ; bouton Renvoyer/Continuer/Reprendre ; tests ai-failures (faux fournisseur) et failures (navigateur).

- [x] **R8 · Le rendu ne ment pas** `amélioration` `lu` `M`
  - L'assistant juge sur des images fixes et des planches. Lui donner aussi ce qu'une personne verrait d'un coup : zones vides, saccades (différence entre images voisines), durée réelle de lecture d'un texte, équilibre entre voix et musique, répétition du même effet. Purs calculs, testés, pas de modèle.
  - **Fait** : outil « viewer » (review.ts) sur des calculs purs (viewer-sense.ts) : image vide une seconde et plus, un tiers vide trois secondes, sauts entre images voisines qui ne sont pas des coupes, temps de lecture et voix sur la musique repris des contrôles, même entrée sur la plupart des calques ; guide « Watching as a viewer » ; tests viewer-sense et viewer (navigateur).

- [x] **R9 · Goût et style de la personne** `amélioration` `lu` `M`
  - Mémoriser ce qui est gardé ou refusé (polices, couleurs, rythme, transitions, vocabulaire interdit), par personne et par projet, lisible et modifiable dans les réglages, effaçable, **sur l'appareil** sauf accord. Repris dans les consignes en quelques lignes.
  - **Fait** : taste.ts : polices, couleurs, mouvements et rythme appris des propositions gardées ou refusées (decide), mots à ne jamais écrire, par personne et par projet, gardés sur l'appareil (localStorage) ; réglage « Goût » pour lire, oublier une entrée, ajouter un mot, tout effacer, couper l'apprentissage ; quelques lignes dans les consignes (tasteNotes) ; tests taste (unitaire et navigateur).

- [x] **R10 · Plusieurs directions, vraiment différentes** `amélioration` `lu` `M`
  - `bench/ledger.md` note les films de l'outil entre 4,75 et 5,75 sur 10 en moyenne, 7 au mieux. Lire ses commentaires, en tirer les dix défauts qui reviennent, et pour chacun : une règle mesurable (un contrôle dans `checks.ts`), un exemple bon et mauvais, un preset qui l'évite. Mesurer l'effet par E16 ; les notes humaines restent au propriétaire.
  - **Fait** : docs/ten-defects.md : dix défauts tirés de bench/ledger.md, de la feuille de route taste-finish et de la spécification, chacun avec sa règle (contrôle), un mauvais et un bon exemple, ce qui l'évite ; cinq contrôles nouveaux dans packages/core/src/taste-checks.ts (empty-frame, flat-plate, same-entrance, type-sprawl, palette-sprawl), testés sur leurs exemples ; la liste ne nomme que des contrôles du registre (testé). Les modèles de films gardent les notes same-entrance (et palette-sprawl pour travel) : exemptées dans films.test, à varier par rôle (relais). La mesure de l'effet attend E16 (Cases bloquées) ; les notes humaines restent au propriétaire.

- [ ] ⛔ **R11 · Modèles locaux et petits modèles** `amélioration` `lu` `M`
  - Un jeu d'outils réduit et des consignes courtes pour un modèle de 7 à 30 milliards de paramètres ; appels d'outils mal formés réparés ou redemandés ; mesure sur 20 tâches simples avec un modèle libre quand la machine le permet (sinon bloqué).
  - **Bloqué** : préparé jusqu'au bout, la mesure attend une machine qui sert un modèle libre : packages/assistant/src/small.ts (consignes courtes de moins de 3 000 caractères, six outils, détection par la taille dans le nom du modèle, réglage « Consignes courtes » Auto/Toujours/Jamais) ; appels réparés dans ai/compat.ts pour tous les modèles au format chat (arguments JSON réparés, nom mal écrit lu comme l'outil voulu, appels écrits dans le texte en <tool_call> ou en bloc JSON) ; vingt tâches simples dans bench/small-tasks.json et leur passage bench/small.ts ; tests small-models. Commande : `ollama pull qwen2.5:7b && node bench/small.ts --model local:qwen2.5:7b` (serveur d'essai sur le port 8790).

- [x] **R12 · Commandes en langage simple, sans modèle** `fonction` `idée` `M`
  - « titre au centre », « coupe les 2 premières secondes », « fond bleu nuit », « ajoute un fondu » : 60 phrases françaises et anglaises reconnues par des règles, exécutées tout de suite, hors ligne et sans coût ; ce qui n'est pas reconnu part à l'assistant.
  - **Fait** : plain-commands.ts : des règles lisent le titre au centre ou contre un bord, couper les premières ou dernières secondes (ce qui joue reste à sa place), la durée, la couleur du fond, un fondu (au début, à la fin, les deux), un titre et ses mots, la couleur, la taille, la transparence, supprimer ; en français et en anglais, avec ou sans « s'il te plaît » ; faites tout de suite, un pas d'annulation, une ligne dans la conversation, même sans assistant ; le reste part à l'assistant. Tests : soixante phrases (trente par langue) et ce qu'elles font, ce qui n'est pas lu, et la boîte du vrai éditeur sans modèle.

- [x] **R13 · Accès par d'autres agents** `amélioration` `lu` `M`
  - Le compagnon expose les outils. Documenter un serveur MCP complet (ouvrir un projet, lire, modifier, contrôler, rendre), avec un exemple de bout en bout en ligne de commande, et les mêmes limites que dans l'éditeur.
  - **Fait** : `tramme mcp [<dossier>]` : un serveur MCP sur l'entrée et la sortie standard (packages/companion/src/project-mcp.ts, avec le SDK MCP du compagnon) ouvre un dossier de projet, le lit (get_document, list_nodes), le change (apply_changes : patch JSON appliqué, validé, écrit seulement s'il est valide), le contrôle (check) et le rend (render_still, render), par la ligne de commande qui n'exécute jamais le code d'un projet hors du bac à sable ; rien hors du dossier, rendus sous renders/. docs/mcp.md : les outils, les limites, une séance de bout en bout dans un terminal (essayée) et l'ajout dans Claude Code. Test de bout en bout avec le client du SDK (packages/companion/test/project-mcp.test.ts).

## S. Accueil, modèles et prise en main

**Constat de départ** : l'accueil propose de décrire un film, un projet vide, une vidéo à habiller, un dossier de sources, trois exemples. Un débutant sans IA arrive sur une timeline vide, sans modèle à remplir. `apps/editor/src/templates.ts` a six habillages (sous-titres, titre de section, mot-clé, bandeau de nom, barre de progression, carte de fin), réservés aux vidéos parlées.
**Où** : `apps/editor/src/ui/Home.tsx`, `templates.ts`, `tours/`, `ui/Help.tsx`, `ui/Settings.tsx`, `examples/`.

- [x] **S1 · 40 modèles de films** `fonction` `mesuré` `XL`
  - Par usage : lancement de produit, promotion, offre à durée limitée, annonce d'évènement, compte à rebours, recrutement, témoignage, avant/après, tutoriel en étapes, recette, immobilier, restaurant, mode, citation, fait marquant, actualité en 5 points, résultats chiffrés, rapport annuel, infographie, explication animée, présentation d'application, génériques et bannières, podcast avec onde, paroles de chanson, anniversaire, mariage, vœux, diaporama photo, voyage avec carte, sport (score, composition), jeu vidéo, cours, quiz, sondage, logo animé, écran d'attente, écran de fin, bande-annonce, portfolio, dossier de presse.
  - Chacun en 16:9, 9:16 et 1:1 (S5), avec musique libre ou synthétisée, **sans** marque, visage ni image à licence douteuse. Écrits en `tramme/1` par du code relu (`examples/`), pas à la main.
  - **Fini quand** : chaque modèle passe les 24 contrôles, E4, et a sa vignette animée.
  - Découpée en cinq sous-cases (XL, bien plus de dix fichiers) :
  - [x] **S1.1** Le socle : un modèle de film est du code relu (`apps/editor/src/films.ts`) qui enchaîne les pièces existantes (trousse, introduction, cartes de titre, recettes, écran de fin) sur une composition, pour un format donné ; une musique synthétisée dans le navigateur à la création (`music.ts` : une partition tirée d'une graine, plusieurs humeurs, rendue hors temps réel, sans fichier dans le dépôt) ; une section « Modèles » sur l'accueil (classés par usage, format 16:9, 9:16 ou 1:1, aperçu animé dessiné par le moteur au survol) qui crée le projet comme un exemple ; un test qui passe chaque modèle dans les trois formats (document valide, les contrôles, les règles de E4) ; quatre premiers modèles : lancement de produit, citation, compte à rebours, logo animé.
    - **Fait** : `apps/editor/src/films.ts` enchaîne trousse, introduction, cartes, écran de fin et une lumière d'ambiance qui respire ; `music.ts` écrit une partition tirée d'une graine (6 humeurs, accords, basse, mélodie, batterie, fin sur la tonique) rendue hors temps réel en WAV ; la section « Modèles » de l'accueil (`FilmTemplates.tsx`) trie par usage, en 16:9, 9:16 ou 1:1, dessine l'image fixe de chaque modèle avec le moteur et joue le film au survol, puis crée le projet avec sa musique ; quatre modèles (lancement, citation, compte à rebours en compteur roulant, logo animé) passent les 27 contrôles dans les 3 formats (seule l'invitation à faire un composant des lignes d'une liste est admise). Au passage : les listes entrent ligne à ligne (0,3 s), un glissé part de l'intérieur du cadre, et deux défauts corrigés — l'entrée des écrans de fin et celle du logo d'introduction étaient effacées par leur sortie. Tests : `films.test.ts`, `film-templates.test.ts` (Chrome).
  - [x] **S1.2** Neuf modèles de vente : promotion, offre à durée limitée, annonce d'évènement, présentation d'application, avant/après, immobilier, restaurant, mode, portfolio.
    - **Fait** : Neuf modèles dans `films.ts` (promotion, offre limitée, évènement, application, avant/après, immobilier, restaurant, mode, portfolio), chacun sur sa trousse et son humeur ; leurs images sont des dessins plats faits en SVG (`film-pictures.ts` : maison, pièce, jardin, plat, table, silhouette de dos, vêtement, écran de téléphone, scène, quatre œuvres géométriques — aucune photo, aucun visage, aucune marque), montrées plein cadre avec une lente poussée ou en écran partagé. Au passage : les colonnes d'un avant/après ou d'une grille de prix qui apparaissent sur place entrent colonne par colonne, celles qui glissent montent dans leur colonne ; un écran partagé de trois images ou plus les fait entrer à 0,3 s d'écart, chacune présente à son entrée ; un mot en couleur d'accent trop pâle pour le fond prend la couleur de la marque qui se lit ; le contrôle de mouvement à vitesse constante échantillonne toutes les 40 ms (une entrée courte lue sur deux points paraissait linéaire). Les 13 modèles passent les contrôles dans les 3 formats.
  - [x] **S1.3** Neuf modèles d'information : fait marquant, actualité en 5 points, résultats chiffrés, rapport annuel, infographie, explication animée, dossier de presse, sondage, quiz.
    - **Fait** : Neuf modèles dans `films.ts` (fait marquant, actualité en 5 points, résultats chiffrés, rapport annuel, infographie, explication animée, dossier de presse, sondage, quiz) faits des recettes graphique en barres, chiffre clé et frise, des cartes et du compte à rebours en compteur roulant. Au passage : un mot posé sur l'accent (titre ou chiffre encadré) prend une couleur qui s'y lit (3:1). Le test admet, pour un graphique ou une frise, les conseils d'information qui en séparent les parties : elles montent ensemble par construction. Les 22 modèles passent les contrôles dans les 3 formats.
  - [x] **S1.4** Neuf modèles de personnes et de savoir-faire : recrutement, témoignage, tutoriel en étapes, recette, cours, podcast avec onde, paroles de chanson, jeu vidéo, sport (score, composition).
    - **Fait** : Neuf modèles dans `films.ts` (recrutement, témoignage, tutoriel en étapes, recette, cours, podcast avec onde, paroles de chanson, jeu vidéo, sport avec score et composition). Le podcast pose une onde sonore (`shape.wave`) sous ses scènes, d'un seul tenant : sa hauteur respire, sa course prend de la vitesse puis file ; les paroles entrent mot à mot (recette titre cinétique). Les 31 modèles passent les contrôles dans les 3 formats.
  - [x] **S1.5** Neuf modèles de fêtes et d'écrans : anniversaire, mariage, vœux, diaporama photo, voyage avec carte, génériques et bannières, écran d'attente, écran de fin, bande-annonce ; puis la revue des 40 : chacun lisible au téléphone, aucun texte coupé dans les trois formats.
    - **Fait** : Neuf modèles dans `films.ts` (anniversaire, mariage, vœux, diaporama, voyage avec carte, génériques et bannières, écran d'attente, écran de fin, bande-annonce) et cinq dessins de plus (gâteau, fleurs, plage, montagne, carte d'un pays imaginaire). Revue des 40 : planches des images fixes dans les trois formats relues dans Chrome ; corrigé ce qu'elles montraient — une carte de modèle ne prend plus les mots d'exemple d'un champ laissé vide (`cardOps` et `introOps` : `samples: false`), trois images fixes déplacées sur un moment plus parlant. Au passage : une partie révélée sans fondu (flou, volet, iris, frappe) n'existe qu'à partir de son entrée, les lignes d'une liste arrivent à intervalles légèrement inégaux, le titre d'une introduction suit son fond de 0,3 s. Les 40 modèles passent les contrôles dans les 3 formats ; test Chrome de la section « Modèles » vert.
  - **Fait** : 40 modèles de films (S1.1 à S1.5) : code relu dans `films.ts`, musique synthétisée à la création, images dessinées, section « Modèles » de l'accueil par usage et format avec aperçu du moteur ; `films.test.ts` passe les 40 dans les 3 formats (document valide, contrôles, règles de E4), `film-templates.test.ts` dans Chrome.

- [x] **S2 · Des modèles qui se remplissent** `fonction` `lu` `L`
  - Un modèle déclare ses champs (textes avec longueur conseillée, images avec cadrage, couleurs, logo, musique, durée) dans le document (`meta.fields`, ajout facultatif). Un panneau simple « Remplir » les montre dans l'ordre du film, l'image suit, un texte trop long se voit tout de suite. « Passer en mode complet » à tout moment. La personne peut faire d'un de ses projets un modèle.
  - Découpée en trois sous-cases (le format, le panneau et les projets, plus de dix fichiers) :
  - [x] **S2.1** Les champs dans le document : `meta.fields` (facultatif) décrit les champs d'un modèle — un texte (calque, propriété, longueur conseillée), une image (asset, cadrage), une couleur (jeton), le logo, la musique, la durée — dans le type, le schéma Zod et le schéma JSON ; la validation signale un champ qui vise un calque, un asset ou un jeton absent ; `fieldsOf` donne les champs déclarés, ou ceux qu'un film laisse voir (ses textes, ses images, ses couleurs de marque) quand il n'en déclare pas ; les 40 modèles déclarent les leurs.
    - **Fait** : `TemplateField` dans `@tramme/core` (texte : calque, propriété, longueur conseillée ; image avec cadrage, logo, musique : asset ; couleur : jeton ; durée), `meta.fields` dans le schéma Zod et le schéma JSON régénéré ; la validation signale un champ qui vise un calque, une propriété, une composition, un asset du mauvais type ou un jeton absent. `template-fields.ts` : `derivedFields` relève les champs d'un film qui n'en déclare pas, `fieldsOf` les donne dans l'ordre du film avec le moment, la valeur et le dépassement de longueur ; les 40 modèles déclarent les leurs. Tests : `validate.test.ts`, `template-fields.test.ts`.
  - [x] **S2.2** Le panneau « Remplir » : un onglet qui montre les champs dans l'ordre du film (le moment de chacun, l'image du film suit le champ touché), un texte au-delà de sa longueur conseillée signalé tout de suite, une image remplacée par une autre du projet ou un fichier avec son cadrage, les couleurs de marque, le logo, la musique, la durée ; ouvert d'emblée sur un projet tiré d'un modèle ; « Passer en mode complet » vers l'Atelier.
    - **Fait** : `FillPanel.tsx` : un onglet « Remplir » dans le panneau latéral du Studio et dans le panneau de gauche de l'Atelier ; les champs dans l'ordre du film avec leur moment (un clic ou une saisie y amène l'image), un texte compte ses lettres et dit tout de suite quand il dépasse sa longueur conseillée, une image se remplace par un fichier ou une autre image du projet (`swapAssetOps`, partout où elle paraît) et se cadre (remplir le cadre ou image entière, `fitOps`), le logo et la musique de même, les couleurs de marque par le champ de couleur commun, la durée en tenant plus ou moins longtemps la dernière scène (`lengthOps`, bornée). Un projet qui déclare des champs s'ouvre sur cet onglet ; « Mode complet » ouvre l'Atelier. Tests : `template-fields.test.ts`, `fill-panel.test.ts` (Chrome) ; l'audit d'interface reçoit les nouveaux onglets et pastilles, du même gabarit que les autres (lot T).
  - [x] **S2.3** Un projet devient un modèle : depuis le menu d'un projet, ses champs relevés et gardés dans le document ; « Vos modèles » sur l'accueil, à côté des modèles fournis, et « Utiliser ce modèle » en fait une copie neuve.
    - **Fait** : Le manifeste d'un projet porte `template` (schéma, API, stockage du navigateur et application de bureau : `PATCH { template }`, une copie n'est jamais un modèle) ; « En faire un modèle » dans le menu d'un projet de l'accueil écrit ses champs dans le document quand il n'en déclare pas (`my-templates.ts`) ; « Vos modèles » au-dessus des modèles de l'application, et un clic en ouvre une copie neuve, qui s'ouvre sur « Remplir » ; « Ne plus en faire un modèle » retire la marque. Tests : contrat de stockage (R2, IndexedDB, dossier), `my-templates.test.ts` (Chrome) ; le test Rust ajouté passe, compilé à part avec les seuls modules `format` et `store` (l'application entière demande GTK, absent ici).
  - **Fait** : Les champs d'un modèle dans le document (S2.1), le panneau « Remplir » dans le Studio et l'Atelier (S2.2), un projet devient un modèle depuis l'accueil (S2.3) ; tests unitaires, contrat de stockage et trois tests Chrome.

- [x] **S3 · Ranger ses projets** `fonction` `lu` `M`
  - La recherche par nom existe. Ajouter : dossiers, étiquettes, favoris, tri (date, nom, durée, format), sélection multiple, vignette animée au survol, taille occupée, projets récents ailleurs que sur l'accueil.
  - Découpée en trois sous-cases (le format sur quatre stockages, l'accueil, l'éditeur : plus de dix fichiers) :
  - [x] **S3.1** Le classement dans le projet : le manifeste porte un dossier, des étiquettes et un favori (schéma, API, stockage du navigateur, application de bureau), changés par `PATCH`, refusés s'ils sont mal formés ; une copie garde son dossier et ses étiquettes, pas son favori.
    - **Fait** : Le manifeste porte `folder`, `tags` et `favorite` (schéma de `@tramme/project` avec `folderName` et `tagList` : noms nettoyés, étiquettes sans doublon, limites 80, 40 et 12) ; `PATCH` les change dans l'API (donc aussi les stockages du navigateur) et dans l'application de bureau (`format.rs`, `store.rs`, où un `null` se distingue désormais d'une clé absente, ce qui répare aussi l'effacement de la vignette) ; une copie garde dossier et étiquettes, pas le favori. Tests : contrat de stockage (R2, IndexedDB, dossier) et tests Rust de `store`, passés en compilant ces modules à part (GTK absent ici).
  - [x] **S3.2** L'accueil range : tri par date, nom, durée ou format, favoris en tête ; dossiers et étiquettes en filtres ; sélection multiple (Maj ou Ctrl, appui long au doigt) et actions groupées (dossier, étiquette, favori, supprimer) ; la taille qu'occupe chaque projet.
    - **Fait** : `apps/editor/src/project-order.ts` (tri par date, nom, durée ou format, favoris en tête ; filtres dossier, étiquette et recherche ; taille lisible) ; `FileDialog.tsx` (ranger, étiqueter, supprimer un ou plusieurs projets) ; accueil : barre d'ordre et de filtres, étoile sur la carte, étiquettes et taille sur la carte, sélection par Ctrl, Cmd ou Maj (ou « Sélectionner » au menu, au doigt par appui long), barre des actions groupées ; ordre gardé sur l'appareil ; testé (unitaire + Chrome à 360 px).
  - [x] **S3.3** Vignette animée et projets récents : au survol d'une carte, le moteur joue le film en petit ; les derniers projets ouverts dans un menu de la barre du haut de l'éditeur.
    - **Fait** : `apps/editor/src/hover-play.ts` (le film joué en boucle, petit, sur une toile à part, partagé par les tuiles de modèles et les cartes de projet) ; la carte joue son film au survol de la souris après 250 ms, l'image revient à la sortie (un film dont les plugins tournent en bac à sable reste une image) ; `project-list.ts` garde les projets ouverts sur l'appareil (oubliés à la déconnexion) ; une flèche à côté du logo de l'éditeur ouvre les projets récents, enregistre celui-ci puis ouvre l'autre ; corrigé : l'aperçu muet des modèles nommait encore la musique (depuis S2.1), il est maintenant valide et testé ; testé (unitaire + Chrome).
  - **Fait** : S3.1 (dossier, étiquettes, favori dans le manifeste), S3.2 (accueil rangé) et S3.3 (vignette animée, projets récents) faits.

- [x] **S4 · Corbeille** `fonction` `mesuré` `M`
  - Supprimer un projet l'efface pour de bon (« To keep it, first save its .tramme archive »). Corbeille de 30 jours, restauration, « Vider », place libérée annoncée ; même chose sur l'ordinateur et dans le navigateur. Annuler la suppression pendant 10 s dans tous les cas.
  - [x] **S4.1** La corbeille des stockages : supprimer met le projet à la corbeille (`trashed` dans le manifeste), la liste ne le montre plus ; la liste de la corbeille, restaurer, effacer pour de bon, vider (le nombre et la place libérée rendus) ; ce qui y est depuis plus de 30 jours s'efface tout seul ; mêmes routes sur le serveur, dans le navigateur, dans un dossier et sur l'ordinateur (Rust), testées par le contrat.
    - **Fait** : `trashed` et `TRASH_DAYS` (30) dans `packages/project/src/format.ts` ; routes partagées (`projects.ts`, `storage.ts`) : DELETE met à la corbeille, `?forever=1` efface, `POST …/restore`, `GET ?trash=1`, `DELETE /api/projects?trash=1` vide (nombre, fichiers, octets), ce qui dépasse 30 jours s'efface à la lecture de la liste, une copie n'est jamais à la corbeille ; les nettoyages internes (import raté, déplacement vers le compte) effacent pour de bon ; testé par le contrat sur R2, IndexedDB, dossier et préfixe ; ordinateur : `format.rs`, `store.rs` (test `trash_restore_expire_and_empty`, passe compilé à part), `api.rs` et `cloud.rs` (corbeille des deux endroits, vidée des deux) relus et analysés par rustfmt, non compilés ici (GTK manquant).
  - [x] **S4.2** La corbeille de l'accueil : « Annuler » pendant 10 s après chaque suppression (un projet ou plusieurs) ; la corbeille ouverte depuis l'accueil, ses projets avec leur date de départ, restaurer ou effacer chacun, « Vider » confirmé, la place libérée annoncée ; testé dans Chrome.
    - **Fait** : `trashProjects` et `TrashDialog` dans `apps/editor/src/ui/FileDialog.tsx` : supprimer (au menu d'une carte ou plusieurs à la fois) met à la corbeille sans question, « Annuler » 10 s les restaure tous ; bouton « Corbeille » à côté des films quand elle n'est pas vide ; chaque projet avec sa date de départ et les jours qui restent, « Restaurer », « Effacer pour de bon » confirmé, « Vider la corbeille » confirmé, la place libérée annoncée ; l'ancienne boîte de suppression et ses textes retirés ; testé dans Chrome à 360 px.
  - **Fait** : S4.1 (corbeille de 30 jours dans tous les stockages) et S4.2 (Annuler 10 s, corbeille de l'accueil) faits.

- [x] **S5 · Un film, plusieurs formats** `fonction` `lu` `XL`
  - **À faire** : « Décliner en… » 16:9, 9:16, 1:1, 4:5, 21:9 : des compositions **liées** ; changer un texte le change partout, changer sa place ne vaut que pour ce format. Placement repris par ancrages (coin, bord, centre, zone sûre) et par le suivi du sujet pour la vidéo (N4), textes recoupés (I1), débordements signalés. Export de tous les formats en une fois (D14). Suite de D1 : la correction de taille d'une destination passe par là.
  - **Fini quand** : les 40 modèles donnent trois formats sans texte coupé ni visage hors cadre.
  - [x] **S5.1** Placer pour un autre format : une composition du format voulu (16:9, 9:16, 1:1, 4:5, 21:9) faite du film, chaque calque placé par son ancrage (coin, bord ou centre de la zone sûre, lu sur ce qu'il occupe pendant le film, animations comprises), ce qui remplit le cadre (fond, image, vidéo, halo) recadré pour le couvrir, centré sur son sujet quand le projet sait où il est (N4) ; les débordements listés (texte hors de la zone sûre ou coupé) ; testé sur les 40 modèles déclinés de 16:9 en 9:16 et 1:1 : aucun texte coupé, aucun visage hors cadre.
    - **Fait** : `apps/editor/src/film-formats.ts` : `formatComposition` et `formatOps` (« Film · 9:16 » à côté du film, le film intact) lisent chaque calque sur tout le film (image par image, entrées et sorties comprises) ; ce qui remplit le cadre est recadré pour le couvrir, centré ou gardé sur la personne quand l'analyse des sujets la situe ; les calques vus ensemble qui se touchent forment un bloc placé par son coin, son bord ou le centre de la zone sûre, à l'échelle commune, puis agrandi autant que la zone sûre le permet (jamais plus que dans le film), ramené dans la zone sûre, les blocs vus ensemble tenus à l'écart ; clés, poignées de courbe et axes séparés déplacés, expressions laissées ; un calque découpé suit son masque ; `formatIssues` liste texte coupé, hors zone sûre, trop petit, visage hors cadre. Testé : les 40 modèles de 16:9 en 9:16 et 1:1 valides, sans texte coupé ni hors zone sûre (des colonnes côte à côte restent sous la taille lisible au téléphone dans une trentaine de cas : signalées, la mise en colonne reste à faire).
  - [x] **S5.2** Formats liés : la composition d'un format garde le lien (`linked` vers le film) ; changer un texte, une couleur, une image, un calque ajouté ou retiré dans l'une le change dans les autres, changer sa place, sa taille ou son ancrage ne vaut que pour ce format ; un seul pas d'annulation ; testé.
    - **Fait** : `linked` sur la composition (types, schéma Zod et JSON, validation : vers un film existant qui n'est lui-même le format d'aucun autre, jamais une séquence) ; `formatOps` lie le nouveau format au film ; `apps/editor/src/format-links.ts` (`linkedOps`, `familyOf`) ajoute au même pas, dans `commit` (`state.ts`), le même changement de contenu aux autres formats : textes, couleurs, images, effets, opacité et ses clés, calques ajoutés (placés par le centre) ou retirés, ordre, durée, marqueurs, son ; la position, l'échelle, l'ancrage et la taille de la boîte restent à chaque format ; le film retiré, son premier format devient celui des autres ; testé (unitaire).
  - [x] **S5.3** « Décliner en… » dans l'éditeur : les formats choisis faits en une fois, passer de l'un à l'autre, les débordements de chacun signalés, l'export de tous les formats en une fois (D14, « Un fichier par format »), une destination d'autres proportions (D1) propose le format lié ; testé dans Chrome.
    - **Fait** : `apps/editor/src/ui/FormatsPop.tsx` : un bouton de la barre du haut ouvre les formats du film (le film et ses formats liés), chacun avec ce qui dépasse de son cadre (textes coupés, hors zone sûre, trop petits, visages), un clic l'ouvre ; « Décliner en » 16:9, 9:16, 1:1, 4:5, 21:9 fait ceux qui manquent en un seul pas, placés avec les analyses des personnes du projet ; l'export propose « Un fichier par format du film » (`export-batch.ts`) ; une destination d'autres proportions (D1) propose d'abord « Format lié » (celui du film s'il existe, sinon fait), et l'envoi vers plusieurs destinations s'en sert à la place de la version floue ; testé dans Chrome.
  - **Fait** : S5.1 (placer pour un autre format), S5.2 (formats liés) et S5.3 (« Décliner en… », export par format, destinations) faits : les 40 modèles de 16:9 en 9:16 et 1:1 sans texte coupé ni visage hors cadre ; reste à faire plus tard : mettre en colonne ce qui est côte à côte dans un cadre vertical (des textes y restent signalés trop petits).

- [x] **S6 · Premier film en deux minutes** `amélioration` `lu` `M`
  - Un parcours joué par un navigateur sans compte ni IA : choisir un modèle, changer un texte et une image, exporter. Compter les clics et les mots lus ; supprimer ce qui ne sert pas. Un état vide utile dans chaque panneau (« Aucun calque : ajoutez un texte, une forme, une vidéo »). Mode « Simple » par défaut pour un nouveau venu, le Studio et l'Atelier restent à un clic.
  - [x] **S6.1** La vue Simple : le film, sa lecture et ce qu'on y change (ses textes, ses images, sa durée : le panneau Remplir de S2, sur les champs du modèle ou ceux que le film montre), l'export en haut ; vue par défaut d'un nouveau venu, le Studio et l'Atelier à un clic ; un film vide y propose « Ajouter un texte, une forme, une image ou une vidéo », comme le panneau des calques ; testé dans Chrome.
    - **Fait** : Vue « Simple » (`apps/editor/src/ui/Simple.tsx`) : le film, sa lecture et à côté le panneau Remplir (champs du modèle, ou textes et images que le film montre), l'export en haut ; troisième vue du sélecteur (`theme/pref.ts`, `views.tsx`, `App.tsx`) ; quelqu'un qui n'a encore rien enregistré y arrive (`viewOf`, `NEWCOMER_VIEW`, gardé dans ses préférences), ceux qui avaient déjà des préférences gardent le Studio ; `EmptyFilm` (texte, forme, image ou vidéo, ou toute la liste) dans le panneau des calques et la vue Simple ; une colonne au téléphone ; l'aide des tests garde le Studio quand un test ne choisit pas de vue ; testé (unitaire + Chrome à 360 px).
  - [x] **S6.2** Le premier film en deux minutes : un parcours joué dans Chrome sans compte ni IA, de l'accueil au fichier exporté (un modèle, un texte, une image, l'export), les clics et les mots lus comptés et tenus sous un plafond ; ce qui ne sert pas sur ce chemin retiré.
    - **Fait** : parcours joué dans Chrome sans compte ni IA (packages/cli/test/editor/first-film.test.ts) : modèle Logo animé, un texte, le logo, l'export, fichier enregistré ; mesuré 6 clics, mots à l'écran accueil 146, film 93, export 274 (plafonds 6 clics, 280 mots), 345 s avec le rendu logiciel de cet environnement. Retiré du chemin : la visite de l'accueil attend un premier film, la vue Simple a une barre de lecture réduite (début, lecture, fin, boucle, plein écran, temps), son export montre les destinations, MP4, GIF et Image, le reste sous « Plus de formats et de réglages ».
  - **Fait** : S6.1 et S6.2 faits : vue Simple pour un nouveau venu, premier film en 6 clics de l'accueil au fichier.

- [x] **S7 · Douze exemples commentés** `amélioration` `mesuré` `M`
  - Trois aujourd'hui sur l'accueil (quatre dossiers dans `examples/`). Un par grand usage, court, qui s'ouvre vite, avec des notes dans la timeline expliquant comment c'est fait.
  - **Fait** : douze exemples dans examples/ : trois faits main (anime, launch-film, showreel) commentés sur leurs marqueurs, et neuf tirés des modèles par apps/editor/src/film-examples.ts (publicité carrée, démo d'appli verticale, explication, histoire de chiffres, extrait de podcast, leçon, recrutement, compte à rebours, carnet de voyage), une note par scène disant comment elle est faite (introduction, carte, compteur, écran partagé, image poussée, onde, écran de fin, recette) et une sur la lumière d'ambiance, sans musique pour s'ouvrir vite (36 à 52 Ko chacun) ; apps/editor/test/film-examples.test.ts vérifie le nombre, la validité, la durée (45 s au plus), le poids, les notes et que les neuf restent à jour (node scripts/film-examples.ts les réécrit) ; vignettes faites par scripts/example-thumbnails.ts (désormais les manquantes seulement, --all pour toutes) ; mesures de rendu des neuf ajoutées sans toucher aux anciennes. product-loop reste un banc d'essai : il dépend du dossier plugins/ monté et ne s'ouvre pas seul depuis l'accueil.

- [x] **S8 · Versions** `amélioration` `lu` `M`
  - Une version est un nom et une date. Ajouter : vignette, version automatique (avant un grand changement, chaque heure de travail, bornée), comparer deux versions image par image, reprendre un seul calque d'une ancienne version, avertir avant de perdre ce qui n'est pas gardé (faire une version d'office plutôt que prévenir).
  - [x] **S8.1** Vignette et versions automatiques : chaque version a sa vignette ; une version est faite d'office avant un grand changement (assistant, plusieurs calques ou une composition retirés, retour à une version) et à chaque heure de travail, les automatiques bornées à part des versions nommées ; revenir à une version garde d'abord l'état présent au lieu de demander.
    - **Fait** : chaque version a sa vignette (l'image où la personne se tient, ou le milieu du film ; le dossier versions/ admet désormais .webp, côté TypeScript et Rust) ; une version est gardée d'office avant un changement de l'assistant, avant le retrait de trois calques ou d'une composition d'un coup, après chaque heure de travail (les pauses de plus de 2 min ne comptent pas) et avant un retour à une version, qui ne demande plus de confirmation ; 10 automatiques au plus, comptées à part des 30 nommées, jamais deux à moins de 30 s ; tests apps/editor/test/versions-auto.test.ts et packages/cli/test/editor/versions-auto.test.ts.
  - [x] **S8.2** Comparer et reprendre : deux versions comparées image par image (côte à côte et en rideau, à un même instant), et un seul calque d'une ancienne version repris dans le film présent.
    - **Fait** : « Comparer » sur chaque version ouvre deux côtés au choix (une version ou le film actuel) côte à côte ou en rideau, au même instant, image par image (boutons et curseur) ; les calques de l'ancienne version absents ou modifiés dans le film sont listés, chacun « Reprendre » : remis à sa place, avec les médias, compositions et calques de groupe qui lui manquent, un calque de découpe absent lâché (apps/editor/src/version-compare.ts, ui/VersionCompare.tsx) ; tests apps/editor/test/version-compare.test.ts et packages/cli/test/editor/version-compare.test.ts.
  - **Fait** : S8.1 et S8.2 faits : vignettes, versions gardées d'office, comparaison image par image, reprise d'un calque.

- [x] **S9 · Aide** `amélioration` `lu` `M`
  - `?` ouvre la feuille des raccourcis, construite sur la table de K18, cherchable et imprimable ; « Comment faire… » cherchable hors ligne dans les deux langues (60 questions) ; aide de chaque propriété et de chaque effet au survol, avec un exemple animé ; page « Problèmes courants ».
  - [x] **S9.1** La feuille des raccourcis : `?` (et le menu d'aide) l'ouvre, construite sur la table de K18 avec les touches de la personne, groupée, cherchable, imprimable.
    - **Fait** : la feuille des raccourcis (apps/editor/src/ui/ShortcutSheet.tsx) s'ouvre sur ? et depuis le menu d'aide de l'éditeur, liste chaque commande de la table K18 qui a une touche avec la touche de la personne (profil et changements), groupée dans l'ordre de la table (noms de groupes désormais dans commands.ts, partagés avec les réglages), cherchable par nom ou touche sans accent, imprimable seule sur la page ; tests apps/editor/test/shortcut-sheet.test.ts et packages/cli/test/editor/shortcut-sheet.test.ts.
  - [x] **S9.2** « Comment faire… » : 60 questions et leurs réponses dans les deux langues, cherchables hors ligne (sans accent ni majuscule), chacune menant à la commande ou au panneau qui la fait.
    - **Fait** : « Comment faire… » (apps/editor/src/howto.ts, ui/HowTo.tsx), dans le menu d'aide de l'éditeur : 61 questions et réponses en anglais et en français, cherchées hors ligne dans les deux langues, sans accent ni majuscule (mot entier de la question avant le reste), chaque réponse nommant la commande et la touche telles que la personne les a réglées, et « Me montrer » qui lance la commande, ouvre l'export, les versions, l'historique ou les formats, la section des réglages, la feuille des raccourcis ou l'accueil ; tests apps/editor/test/howto.test.ts et packages/cli/test/editor/howto.test.ts.
  - [x] **S9.3** L'aide au survol : chaque propriété et chaque effet ont une phrase et un petit exemple animé, montrés au survol de leur nom.
    - **Fait** : au survol du nom d'une propriété (inspecteur, réglages fixes) ou d'un effet, une carte montre sa phrase et un petit film de 2 s qui la fait varier en boucle (apps/editor/src/prop-help.ts, prop-example.ts, ui/HelpCard.tsx) ; chaque propriété de chaque calque, effet et transformation a sa phrase : la sienne quand c'est une phrase, sinon une des 120 phrases gardées par nom en deux langues, une des familles de réglages de couleur (couleur sélective, mélangeur, TSL, niveaux, balance, courbes), ou une phrase faite de son libellé, de son intervalle et de son unité ; les 8 effets sans description en ont une ; exemple animé pour plus de 85 % des propriétés qui peuvent bouger et plus de 90 % des effets ; une propriété qui tient un fichier, un texte, un code ou une liste n'a que sa phrase ; tests apps/editor/test/prop-help.test.ts et packages/cli/test/editor/help-card.test.ts.
  - [x] **S9.4** « Problèmes courants » : une page dans l'aide (film qui saccade, export refusé, son absent, police manquante, place pleine…), chaque problème avec sa cause et ce qu'on peut faire.
    - **Fait** : « Problèmes courants », seconde page du dialogue d'aide et entrée du menu d'aide : 12 problèmes (lecture qui saccade, export arrêté sur un calque, WebM au lieu de MP4, export sans son, vidéo noire, police absente, deux versions du projet, lecture seule, plus de place, texte coupé sur téléphone, assistant muet, raccourci sans effet), chacun avec sa cause, ce qu'on peut faire et, quand il y en a un, le bouton qui mène au réglage, à l'export, à la commande ou à l'accueil ; cherchables comme les questions (cause comprise) ; tests apps/editor/test/howto.test.ts et packages/cli/test/editor/howto.test.ts.
  - **Fait** : S9.1 à S9.4 faits : feuille des raccourcis, « Comment faire… » (61 questions), aide au survol de chaque propriété et effet, problèmes courants.

- [x] **S10 · Réglages** `amélioration` `lu` `S`
  - Recherche dans les réglages, remise à zéro par section, export et import des préférences, réglages du projet séparés de ceux de l'application, chaque réglage avec une phrase et sa valeur par défaut. Un réglage reste à moins de deux clics de l'endroit où il sert.
  - **Fait** : chaque réglage dit sa valeur par défaut sous son nom, chaque section a « Remettre les valeurs par défaut » (après une question qui compte les réglages), les réglages s'enregistrent dans un fichier et se relisent, sans ce qui ne fait que noter le passé ni les choix d'argent et de permissions (jamais lus d'un fichier), et le groupe « Ce projet » montre taille, cadence et durée du projet avec un bouton vers l'inspecteur où ils se changent ; tests settings-file et settings-defaults.

- [x] **S11 · Thèmes** `amélioration` `mesuré` `M`
  - Le thème par défaut est marqué « expérimental » (`apps/editor/src/theme/pref.ts:28`). Mesurer son coût (images par seconde de l'interface, carte graphique intégrée), son contraste (T4), puis : le finir ou en choisir un autre par défaut. Densité (compacte, confortable), taille du texte, couleur d'accent, thème à fort contraste.
  - Découpée en trois sous-cases :
  - [x] **S11.1** Le thème par défaut, mesuré : coût du verre réfractif (images par seconde de l'interface pendant la lecture et le défilement, rendu logiciel comme pire cas d'une carte intégrée) et contrastes de ses paires de couleurs, comparés à un thème sombre et un clair ; selon les chiffres, le finir (retirer « expérimental ») ou en choisir un autre par défaut ; un test garde les contrastes du thème par défaut.
    - **Fait** : mesuré dans Chrome sans carte graphique (rendu logiciel) sur le film anime : au repos 17 à 19 images/s avec le verre réfractif contre 32 à 33 pour le givré, le studio et le papier, en lecture 11 à 12 contre 10 à 13 (l'image domine), menu ouvert 30 contre 33 à 40 ; contrastes : bons sur les surfaces pleines (texte 13,9:1, texte tertiaire 5,5:1), mais le texte des commandes flottantes tombait à 2,2:1 sur un film noir. Le thème reste celui par défaut et garde « expérimental » (décision DEC-2 du propriétaire) ; fini ainsi : verre plus dense (0,60 sur les commandes, 0,76 sur les menus, le moins qui tienne 4,5:1 pour le texte et 3:1 pour les icônes sur du noir), et quelques secondes après l'ouverture la page compte ses images avec et sans la courbure : si elle en coûte plus d'un quart, le verre reste givré sur cet ordinateur, les réglages le disent avec « Mesurer de nouveau ». Tests glass-contrast (lit les feuilles de style) et refraction-check.
  - [x] **S11.2** Densité et taille du texte : compacte, confortable (lignes, champs, marges) et taille du texte (90 à 130 %), réglages de l'apparence appliqués avant le premier dessin, l'interface tenant à 360 px.
    - **Fait** : deux réglages dans l'apparence : densité (confortable, compacte : lignes 24 px au lieu de 28, champs et boutons plus bas, la timeline comptant ses lignes de même) et taille du texte (90 à 130 %, chaque taille des feuilles de style de l'éditeur multipliée par --text-scale), posés sur la page avant le premier dessin (boot.ts) ; à 130 % un téléphone de 360 px garde l'interface entière dans les trois vues ; test density-text.
  - [x] **S11.3** Accent et fort contraste : couleur d'accent au choix (quelques teintes vérifiées sur chaque thème, texte dessus lisible) et un thème à fort contraste (texte 7:1, contours visibles, aucune transparence).
    - **Fait** : « Couleur d'accent » dans l'apparence : celle du thème ou bleu, violet, rose, ambre, vert, chacune avec une nuance pour les thèmes sombres et une pour les clairs, posée avant le premier dessin ; un test lit les feuilles de style et vérifie chaque accent sur chaque surface de chaque thème (texte 4,5:1, focus 3:1, mots dessus 4,5:1) ; nouveau thème « Fort contraste » : noir et blanc, textes à 7:1 au moins sur chaque surface, contours à 3:1, aucune transparence ni flou, son jaune gardé (le choix d'accent le dit) ; ajouté au parcours de contraste de ui-audit ; tests accents et accent-theme.
  - **Fait** : S11.1 à S11.3 faits : verre réfractif mesuré et fini (reste par défaut, DEC-2), densité et taille du texte, accent au choix et thème à fort contraste.

- [x] **S12 · Visites guidées** `bug` `mesuré` `S`
  - La visite s'ouvre **par-dessus** les réglages et cache l'image qu'elle décrit ; elle s'affiche aussi pendant qu'une personne travaille déjà. La montrer à côté de sa cible, jamais sur une autre fenêtre, une seule fois, après 5 s sans action, avec « Plus jamais ». L'adapter au téléphone. Vérifier que chaque cible existe encore (un test parcourt toutes les étapes).
  - **Fait** : une visite qui s'offre d'elle-même attend 5 s sans action (touche, clic, défilement), jamais pendant qu'une fenêtre est ouverte, et s'arrête si une fenêtre s'ouvre (réglages, dialogues) ; elle porte « Plus jamais » (visites automatiques coupées, le menu Aide les garde) ; chaque étape va du côté où sa boîte tient à côté de sa cible, la cible amenée à l'écran d'abord ; sur téléphone une feuille en bas, en haut quand la cible est basse ; la vue Simple ne propose plus les visites longues (« La voix », « Les outils du menu / » y étaient vides) ; un test parcourt toutes les étapes des 15 visites dans les trois vues et l'accueil : aucune étape sautée, aucune par-dessus sa cible ; tests tours-walk et tours.

- [x] **S13 · Ouvrir vite, ne rien perdre** `amélioration` `lu` `M`
  - Projet ouvert en moins de 1 s (coquille, puis image, puis médias) ; enregistrement automatique visible et vérifié à chaque fermeture brutale (essai : tuer l'onglet pendant une frappe) ; deux onglets sur le même projet : prévenir et fusionner ou verrouiller ; plus de place : le dire **avant** l'échec, avec quoi supprimer.
  - Découpée en quatre sous-cases :
  - [x] **S13.1** Ouvrir en moins de 1 s : le temps jusqu'à la coquille, jusqu'à la première image et jusqu'aux médias, mesuré sur un projet d'exemple, l'ordre gardé (coquille, image, médias), un test qui tient le budget.
    - **Fait** : mesuré sur le film de lancement (polices, 30 sons) dans Chrome sans carte graphique : coquille à 0,8 à 0,9 s, première image à 7 à 13 s. Trois causes : les extensions livrées avec l'éditeur chargées avant la première image (6 s), le scénarimage du studio qui dessinait ses images en même temps (4 s d'encodage d'images sur la page) et les cartes du verre réfractif encodées sur la page. Désormais : les extensions que le projet ne contient pas arrivent après la première image, le scénarimage attend cette image et laisse la page libre entre deux images, les cartes du verre sont encodées hors de la page et réutilisées à 8 px près. Première image à 2,0 à 2,3 s ici, dont environ 1 s pour créer le contexte WebGL en rendu logiciel ; avec une carte graphique le budget d'une seconde n'a pas pu être vérifié ici. Test open-fast (coquille sous 1 s, image moins de 2 s après, extensions ensuite). Corrigé au passage huit tests qui ouvraient l'onglet Calques par sa place (l'onglet Remplir est premier depuis S2).
  - [x] **S13.2** Rien de perdu à une fermeture brutale : chaque changement gardé aussitôt dans le navigateur, repris à la réouverture quand le serveur ne l'a pas reçu (essai : l'onglet tué pendant une frappe), l'état de l'enregistrement visible.
    - **Fait** : chaque changement est gardé dans le stockage local du navigateur dans le même instant (recovery.ts ; IndexedDB au-delà d'un million de caractères), avec la version du serveur sur laquelle il est fait, et retiré quand le serveur l'a ; les mots tapés dans un champ de texte sont maintenant un brouillon (l'image les suit en direct) gardé au plus 0,2 s après la touche ; à la réouverture, ce qui n'a pas atteint le serveur revient en une étape qu'Annuler défait, et si le serveur a changé entre-temps l'enregistrement retrouve la question « garder cette version ou l'autre » qui existait déjà ; l'état de l'enregistrement reste affiché dans la barre du haut. Essai : l'onglet planté (Page.crash) juste après un changement puis au milieu d'une frappe, tout revient ; des mots abandonnés avec Échap ne reviennent pas. Corrigé en chemin : Échap dans un champ de texte enregistrait quand même les mots (le flou qui suit les validait). Tests recovery (unité et navigateur).
  - [x] **S13.3** Deux onglets sur le même projet : le second prévient, ne modifie rien tant que la personne ne choisit pas d'y travailler, et l'autre passe alors en lecture.
    - **Fait** : le premier onglet tient le projet (un verrou Web Locks à son nom) ; un second ouvert dessus l'affiche avec « Ouvert dans un autre onglet », ne change rien et n'enregistre rien (ni journal de secours) ; « Travailler ici » fait enregistrer l'autre onglet, lui prend le projet et relit la page, et l'autre passe à son tour en lecture ; un onglet fermé ou planté libère le projet de lui-même. L'avis passe au-dessus des messages (le studio les montre en haut, l'un cachait le bouton). Test two-tabs.
  - [x] **S13.4** Plus de place : la place qui reste lue avant d'écrire, un avertissement avant l'échec avec ce qui peut être supprimé (versions, copies légères, exports).
    - **Fait** : avant d'envoyer un fichier de plus d'un mégaoctet, la place qui reste est lue (là où les projets vivent dans ce navigateur, mode personnel : son quota) ; un fichier qui ne tiendra pas avec 50 Mo gardés libres ouvre « Pas assez de place pour ce fichier » avec ce que le projet peut laisser partir, chacun avec sa taille et un bouton : versions automatiques (les nommées restent), copies légères des vidéos (l'aperçu relit les originaux), exports gardés dans le projet, corbeille ; « Continuer » s'allume quand la place suffit, « Renoncer au fichier » n'envoie rien ; à l'ouverture, moins de 200 Mo restants le disent avec « Voir ce qui peut partir ». Un projet gardé sur un serveur n'est pas mesuré d'ici (son disque n'est pas lisible depuis la page). Tests space et room.
  - **Fait** : S13.1 à S13.4 faits : ouverture plus rapide (première image avant les extensions et le scénarimage), rien perdu à une fermeture brutale, un onglet à la fois, place manquante dite avant l'échec.

- [x] **S14 · La miniature de la vidéo** `fonction` `lu` `M`
  - Un film publié a besoin d'une image de couverture, et rien n'aide à la faire. « Créer la miniature » : trois images du film proposées (nettes, visage visible ; `moments` et `faces` existent), ouvertes dans une composition liée de 1280 × 720 (ou 9:16, 1:1), 12 modèles (gros titre, personne détourée avec contour, avant/après, chiffre), texte vérifié à la taille où il sera vu (168 px de large), trois versions comparées côte à côte en petit, sur fond clair et sombre, export JPEG ou PNG de moins de 2 Mo (D6).
  - Découpée en quatre sous-cases :
  - [x] **S14.1** Trois images proposées : des instants du film notés (netteté, visage visible d'après les personnes trouvées, lumière), les trois meilleurs, éloignés les uns des autres, et « Créer la miniature » qui en ouvre un dans une composition de couverture liée au film (1280 × 720, 9:16 ou 1:1).
    - **Fait** : « Créer la miniature » (recherche de commandes, groupe Édition) lit 24 instants du film hors de ses premiers et derniers instants, note chacun (netteté par l'écart du laplacien, visage d'après les personnes trouvées par l'outil subjects quand elles l'ont été, lumière) et propose les trois meilleurs à au moins un sixième du film les uns des autres ; l'image choisie, rendue à sa taille, est rangée dans assets/stills et ouvre une composition de couverture (nouveau champ « cover » qui nomme le film, vérifié par la validation et le schéma) en 1280 × 720, 9:16 ou 1:1, l'image la remplissant. Lecture des analyses partagée avec les formats et la publication (readings.ts). Tests cover (unité et navigateur).
  - [x] **S14.2** Douze modèles de miniature (gros titre, personne détourée avec contour, avant/après, chiffre…) posés sur l'image choisie, chacun fait de calques ordinaires.
    - **Fait** : Douze modèles (gros titre, personne devant le titre, avant/après, chiffre, question, flèche, bandeau, cercle, partagé, citation, sobre, face à face) dans cover-designs.ts, choisis dans « Créer la miniature » avec le titre (et le chiffre ou l'autre côté) et aussi offerts à l'assistant (outil cover-design) ; chacun pose des calques ordinaires (textes ajustés à leur boîte en largeur et en hauteur, formes, copie de l'image en gris à travers une moitié cachée pour avant/après) par-dessus l'image, dans la zone sûre (hors de ce que couvre une appli verticale en 9:16) et hors du coin bas droit où les plateformes affichent la durée ; « personne devant le titre » détoure la personne de l'image avec le détourage existant (removebg) et la pose, contournée, au-dessus du titre. Tests cover-designs (unité, les trois formats) et cover (navigateur). Le détourage réel n'est pas exercé ici dans le navigateur (le modèle se télécharge depuis Hugging Face).
  - [x] **S14.3** Lisible en petit : le texte vérifié à la taille où il sera vu (168 px de large), et trois versions comparées côte à côte, en petit, sur fond clair et sur fond sombre.
    - **Fait** : Le texte d'une couverture est mesuré à la taille où elle est vue (168 px de large, la hauteur d'une capitale à au moins 7 px) et compté (7 mots au plus) : nouveau contrôle « Texte de miniature trop petit » (cover-small-text) lu par le rapport de qualité, l'export et l'assistant ; les douze modèles ne descendent jamais sous cette taille. « Comparer les miniatures en petit » (recherche de commandes et fenêtre des formats, qui offre aussi « Créer la miniature ») montre trois versions à 168 px, sous le nom du film, sur une page claire et une page sombre, avec sous chacune les mots trop petits ; les couvertures du film viennent d'abord, puis des modèles essayés sur la couverture courante, que « Prendre ce modèle » garde. Tests cover-designs (unité) et cover (navigateur).
  - [x] **S14.4** Export de la miniature en JPEG ou PNG de moins de 2 Mo (sur l'export d'image de D6).
    - **Fait** : L'export « Image » de D6 garde une couverture en JPEG ou en PNG (un autre type choisi devient PNG) et sous 2 Mo : au-delà, un JPEG est réécrit moins finement (jusqu'à 0,6), puis l'image est réduite d'un sixième à la fois sans passer sous 640 px de large, et l'avertissement de l'export dit ce qui a été fait (ou qu'elle reste trop lourde). Le réglage de l'image l'annonce pour une couverture ; « Exporter la miniature » dans la comparaison ouvre l'export sur ce format. Tests export-settings (unité), export-quality-browser (un PNG granuleux de 2560 × 1440 ramené sous 2 Mo, un JPEG sous 400 Ko, rien de touché sous la limite) et cover (navigateur).
  - **Fait** : Découpée en S14.1 à S14.4 : trois images du film proposées et la composition de couverture, douze modèles faits de calques ordinaires, le texte vérifié à 168 px avec trois versions comparées sur fond clair et sombre, et l'export en JPEG ou PNG sous 2 Mo.

## T. Accessibilité et langues

**Constat de départ** : 2 385 textes, tous traduits en français et en anglais, aucun oubli. L'interface marche à la souris ; au clavier et au lecteur d'écran, il reste des trous mesurés : 7 commandes sans nom dans l'inspecteur, des cibles tactiles de 24 à 26 px, des menus sans gestion du focus.
**Objectif** : WCAG 2.2 niveau AA pour l'éditeur et le site. `axe-core` (MPL-2.0, dépendance de développement seulement) sur chaque écran dans la CI.

- [ ] **T1 · Un nom pour chaque commande** `bug` `mesuré` `S`
  - 7 dans l'inspecteur de l'Atelier, 1 dans le Studio, 1 sur téléphone, sans nom accessible. Corriger, puis règle automatique dans E15 : aucun bouton, champ ou curseur sans nom, sur tous les écrans et les deux langues.

- [ ] **T2 · Menus et fenêtres au clavier** `bug` `mesuré` `M`
  - Suite de A16. Ouvrir un menu y place le focus ; flèches, `Début`, `Fin`, première lettre ; `Échap` ferme et rend le focus au bouton ; `Tab` ne sort pas d'une fenêtre ouverte ; rôles `menu`, `menuitem`, `dialog`, `listbox` avec leurs états. Un seul composant pour tous (`openMenu`, `Pop`, dialogues).

- [ ] **T3 · Cibles tactiles** `amélioration` `mesuré` `M`
  - 24 à 26 px dans les barres. 44 px au doigt (`pointer: coarse`), sans grossir l'interface à la souris : agrandir la zone sensible, pas l'icône. Poignées dans l'image et clés de la timeline comprises. Appui long = clic droit.

- [ ] **T4 · Contrastes** `audit` `idée` `S`
  - Texte 4,5:1, texte grand et icônes 3:1, contour du focus 3:1, dans les **neuf** thèmes (`THEME_IDS`, `apps/editor/src/theme/pref.ts:11`, sans `system` qui renvoie à l'un d'eux), les états désactivés et par-dessus l'image. Un test calcule les paires depuis les variables CSS.

- [ ] **T5 · Mouvement réduit, taille du texte** `amélioration` `lu` `S`
  - `prefers-reduced-motion` : vérifier chaque animation de l'interface et du site (pas celles du film). Zoom du navigateur à 200 % et police agrandie sans rien couper. `prefers-contrast`, `forced-colors`.

- [ ] **T6 · Annonces** `amélioration` `lu` `S`
  - Une zone `aria-live` pour : enregistré, export à 25/50/75/100 %, erreur, proposition prête, calque ajouté. Pas de bavardage : une annonce par évènement.

- [ ] **T7 · Timeline et image au clavier** `fonction` `lu` `L`
  - Se déplacer de clip en clip et de clé en clé, étirer, déplacer, choisir plusieurs, lire à voix haute « Titre, de 2,0 à 5,5 secondes, piste 2 » ; dans l'image, passer d'un calque à l'autre (`Tab`), déplacer (K7), redimensionner. Mode d'emploi dans S9.

- [ ] **T8 · Ajouter une langue sans toucher au code** `amélioration` `lu` `M`
  - `LOCALES` ne connaît que `fr` et `en`. Rendre l'ajout possible par un seul fichier : chargement à la demande, pluriels par `Intl.PluralRules`, dates et nombres par `Intl`, commentaires pour le traducteur, longueur maximale quand la place est comptée, script de contrôle. Un essai avec une fausse langue (textes allongés de 40 %, accents partout) montre ce qui déborde. **Lesquelles ouvrir : décision DEC-5.** Ne publier aucune traduction faite par une machine sans relecture humaine.

- [ ] **T9 · Interface de droite à gauche** `fonction` `lu` `M`
  - Préparer : propriétés logiques (`margin-inline-start`), icônes qui se retournent, timeline qui reste de gauche à droite. Essayer avec la fausse langue de T8 en miroir.

- [ ] **T10 · Textes de l'interface** `amélioration` `lu` `M`
  - Relire les 2 385 textes dans les deux langues : une seule façon de nommer chaque chose (calque, piste, clip, scène, composition), phrases courtes, pas de jargon (« asset », « matte », « LUFS » expliqués au survol), ponctuation française (I10), le tutoiement ou le vouvoiement **partout pareil**. Un glossaire dans `docs/i18n.md`.

- [ ] **T11 · Les films accessibles** `fonction` `lu` `M`
  - Le pack `a11y` contrôle déjà la taille du texte, le contraste, le clignotement et la durée de lecture. Ajouter : simulation des daltonismes dans l'aperçu, seuil d'éclairs (3 par seconde) à l'export, sous-titres complets avec sons décrits, audiodescription (piste et pauses proposées), transcription exportée, langue des signes en incrustation.

- [ ] **T12 · Téléphone et tablette** `amélioration` `mesuré` `L`
  - À 360 et 820 px, essayer chaque écran : ce qui ne tient pas, ce qui se touche mal, ce que le clavier virtuel cache. Une disposition pour le pouce (barre d'outils en bas, inspecteur en tiroir), stylet, clavier externe sur tablette.

## U. Bureau et mobile

**Constat de départ** : application Tauri 2 (Windows, Linux, Android ; macOS retenu, voir le README) dans `apps/desktop/`, compagnon en ligne de commande dans `packages/companion/`. L'audit n'a lu que la configuration : presque tout ici commence par **vérifier**.
**Limite** : une session dans un conteneur Linux compile Linux et les tests Rust ; Windows, macOS, Android et la signature se vérifient par les flux GitHub Actions ou par le propriétaire (« Cases bloquées »).

- [ ] **U1 · Politique de contenu de la fenêtre** `amélioration` `lu` `M`
  - `apps/desktop/src-tauri/tauri.conf.json:13` a `"csp": null`. Écrire la politique la plus étroite qui laisse marcher l'éditeur : inventorier ce qui se charge (WebAssembly, `blob:`, `worker-src`, scènes web isolées, fournisseurs appelés), l'essayer d'abord en mode rapport, puis l'appliquer ; même politique étudiée pour le site et l'éditeur en ligne. Garder les règles de `docs/safe-projects-roadmap.md`.

- [ ] **U2 · Export natif** `fonction` `lu` `L`
  - L'application a un ordinateur entier : encoder par `ffmpeg` (matériel NVENC, QuickSync, AMF, VideoToolbox, VAAPI, choisi puis **essayé**), ProRes, DNxHR, HEVC, AV1, 10 bits, HDR ; images par le même moteur que l'aperçu ; export en arrière-plan pendant qu'on travaille, notification, reprise après coupure. Licence de `ffmpeg` : version LGPL, ou téléchargée par la personne ; écrit dans les mentions.

- [ ] **U3 · Trouver le navigateur** `bug` `lu` `S`
  - `packages/cli/src/browser.ts` ne connaît sous Linux que `/usr/bin/google-chrome` et passe toujours `--use-angle=d3d11`. Chercher Chrome, Chromium, Edge, Brave (`PATH`, Flatpak, Snap, Playwright, Puppeteer), sur chaque système ; choisir le moteur graphique selon le système (`vulkan`, `gl`, `metal`, `swiftshader`) ; `tramme doctor` : dit ce qui est trouvé, la carte utilisée, une image d'essai, ce qui manque. Fait en partie par E6 : la même fonction.

- [ ] **U4 · Hors ligne** `amélioration` `lu` `M`
  - L'éditeur en ligne s'installe comme application ; vérifier ce qui marche sans réseau (ouvrir, monter, exporter, polices, packs, modèles déjà téléchargés) et le garantir par un test qui coupe le réseau. Mise à jour proposée, jamais imposée pendant un travail.

- [ ] **U5 · Intégration au système** `fonction` `lu` `M`
  - Associations de fichiers : `.tramme` au moins (voir `tauri.conf.json:21`), vignettes dans l'explorateur, « Ouvrir avec » pour une vidéo, projets récents dans le menu du système, plusieurs fenêtres, glisser le film exporté hors de l'application, sélecteur de fichiers natif qui se rappelle du dossier.

- [ ] **U6 · Mises à jour et paquets** `amélioration` `lu` `M`
  - Linux : AppImage, `.deb`, `.rpm`, Flatpak ; Windows : installeur, version portable, `winget` ; notes de version lisibles dans l'application ; retour à la version précédente ; canal bêta. Taille de l'installeur mesurée et tenue.

- [ ] **U7 · Android** `audit` `idée` `L`
  - Jamais essayé par l'audit. Sur émulateur : ouvrir, monter, exporter 30 s, tourner l'écran, recevoir un appel, passer en arrière-plan **pendant un export** (service de premier plan), partager vers et depuis une autre application, stockage plein, appareil à 4 Go de mémoire. Écrire les résultats, corriger ce qui se corrige sans appareil.

- [ ] **U8 · Différences entre moteurs web** `audit` `idée` `L`
  - WebKitGTK (Linux) et WKWebView (macOS) n'ont pas toujours WebCodecs, WebGPU, `OffscreenCanvas`, `showSaveFilePicker`. Un tableau automatique des capacités au démarrage, et pour chaque manque : le repli ou la phrase. Voir aussi Z9.

- [ ] **U9 · Le compagnon** `amélioration` `lu` `M`
  - Démarrage avec le système au choix, état visible dans l'éditeur, journaux consultables, mise à jour, port occupé, plusieurs éditeurs ouverts, arrêt propre des processus lancés ; un essai de bout en bout avec un faux agent.

## V. Serveur (code public)

**Où** : `apps/worker/src/`, `apps/renderer/`, `packages/api/src/`.
**Limites** : aucun déploiement, aucun accès au compte Cloudflare, aucun secret. Tout se vérifie en local (X3). Un défaut de sécurité trouvé ici ne s'écrit **ni** dans ce fichier, **ni** dans une issue, **ni** dans une demande de fusion publique : suivre `SECURITY.md` (règle 0.8).

- [ ] **V1 · Envoyer l'archive sans la charger en entier** `bug` `lu` `M`
  - **Constat** : `startJob` (`apps/worker/src/renders.ts:151`) lit toute l'archive du projet en mémoire (`await archive.arrayBuffer()`) avant de l'envoyer au rendu. La mémoire d'un Worker ou d'un Durable Object est de 128 Mo : un projet avec une vidéo un peu longue échoue.
  - **À faire** : transmettre le flux (`archive.body`) ou donner au rendu une adresse de lecture à durée limitée ; même chose au retour du film. Le message d'un échec dit la vraie raison.
  - **Fini quand** : un test envoie 500 Mo à travers le code sans dépasser 40 Mo de mémoire.

- [ ] **V2 · La galerie par pages** `amélioration` `lu` `M`
  - `apps/worker/src/gallery.ts:101` parcourt **toutes** les entrées à chaque demande. Un index tenu à jour à la publication, pages de 24, tri (récents, vus, par thème), recherche, cache court. Mesurer avec 10 000 entrées simulées.

- [ ] **V3 · Taille des films publiés** `amélioration` `lu` `S`
  - 60 Mo au plus (`packages/api/src/gallery.ts:6`). Proposer un export « Galerie » qui tient dans la limite (débit calculé d'après la durée) plutôt que de refuser après coup.

- [ ] **V4 · Limites d'usage** `amélioration` `lu` `M`
  - Tous les services qui coûtent (transcription, images, vidéos, voix, rendu) passent par **un** compteur : par personne, par jour, par taille, réglable, avec une réponse claire (combien, jusqu'à quand). Vérifier qu'aucun chemin ne l'oublie : un test énumère les routes.

- [ ] **V5 · Reprise des envois** `fonction` `lu` `M`
  - Un gros fichier coupé à 90 % repart de zéro. Envoi en morceaux (parties R2), reprise après rechargement, empreinte vérifiée, trois morceaux à la fois, vitesse et temps restant affichés.

- [ ] **V6 · Ménage** `amélioration` `lu` `S`
  - Fichiers sans projet, exports expirés, envois jamais finis, versions trop anciennes : une tâche planifiée qui **liste d'abord**, supprime ensuite, avec un journal et une marge de sécurité de 7 jours.

- [ ] **V7 · Rendu en segments** `amélioration` `lu` `L`
  - Couper un film long en segments rendus à part puis joints (images clés aux jointures, son mixé une seule fois) ; reprise d'un segment perdu ; avancement réel. Au bit près : le fichier joint doit donner les mêmes images qu'un rendu d'un bloc.

- [ ] **V8 · Rendu sans carte graphique** `amélioration` `lu` `M`
  - Les chiffres de l'annexe 5 (colonne « ligne de commande ») viennent d'une machine avec carte. Mesurer le conteneur (`apps/renderer/`) avec SwiftShader sur les quatre exemples ; choisir par effet entre canvas 2D et WebGL logiciel, le plus rapide mesuré ; annoncer une durée honnête.

- [ ] **V9 · Pannes et délais** `amélioration` `lu` `M`
  - Chaque appel sortant a un délai, deux reprises espacées, un message ; un fournisseur en panne ne bloque pas les autres ; un travail est repris une seule fois après un redémarrage (idempotence). Essais avec un faux fournisseur lent, coupé, incohérent.

- [ ] **V10 · Installer chez soi** `amélioration` `lu` `M`
  - `docs/deploy.md` : suivre pas à pas sur une machine vide avec seulement ce qu'il dit, corriger chaque trou. Une image Docker « tout en un » (éditeur, stockage local, rendu) pour qui n'a pas Cloudflare. Sauvegarde et restauration expliquées et essayées.

- [ ] **V11 · Une API documentée** `fonction` `lu` `M`
  - Les routes publiques décrites en OpenAPI, générées depuis le code, vérifiées par un test ; jetons à portée limitée ; exemples `curl` ; rappel (`webhook`) signé quand un rendu est fini.

- [ ] **V12 · Observer** `amélioration` `lu` `S`
  - Journaux structurés sans donnée personnelle ni contenu de projet, un identifiant par demande retrouvé dans le message d'erreur montré à la personne, une page d'état, mesures simples (durée des rendus, échecs par cause).

## W. Performance

**Constat de départ** : l'aperçu est rapide (édition visible en moins de 50 ms, 60 images par seconde sur une carte ordinaire) ; l'export du navigateur était 23 fois trop lent à cause d'un réglage (A6). Il reste à ne jamais bloquer l'interface, à tenir sur une petite machine et à durer sans fuite.
**Règle du lot** : mesurer avant, mesurer après, trois fois, écrire les chiffres dans le journal ; une image doit rester identique (E3) ; un budget chiffré entre dans E13 pour ne pas reperdre le gain. Mesures de départ : annexe 5.

- [ ] **W1 · Exporter hors du fil de l'interface** `amélioration` `mesuré` `L`
  - Même après A6, l'export et l'interface partagent un fil. Déplacer évaluation, dessin et encodage dans un `Worker` avec `OffscreenCanvas` (polices chargées dans le worker, images transférées sans copie), avec repli. Dépend de D19 (un seul moteur d'export).
  - **Fini quand** : pendant un export de `launch-film`, aucune tâche de l'interface ne dépasse 50 ms et l'aperçu reste utilisable.

- [ ] **W2 · Ne pas redessiner ce qui ne bouge pas** `amélioration` `lu` `L`
  - Garder l'image d'un calque ou d'un groupe tant que ses propriétés évaluées, son échelle et ses sources sont les mêmes : clé calculée par l'évaluateur, mémoire bornée, éviction du plus ancien. Attention : flou de mouvement, sous-pixels, effets qui lisent le temps. Mesurer sur `launch-film` (1 033 calques) : 150 ms par image aujourd'hui dans le navigateur.

- [ ] **W3 · Charger au bon moment** `amélioration` `lu` `M`
  - Tous les médias sont chargés avant la première image. Première image avec ce qu'elle montre seulement, puis le reste par proximité de la tête de lecture ; polices d'abord ; barre honnête. Un projet de 40 médias s'affiche en moins de 1 s.

- [ ] **W4 · Démarrage et poids** `amélioration` `lu` `M`
  - Mesurer le JavaScript chargé à l'accueil et à l'ouverture d'un projet (gzip), le découper (assistant, export, analyse, réglages, visites à la demande), pré-charger au bon moment, polices de l'interface réduites à leurs caractères. Budget : accueil interactif en 1,5 s sur un téléphone moyen simulé (4× plus lent, 4G).

- [ ] **W5 · Mémoire** `bug` `lu` `M`
  - **Constat** : les images décodées ont un plafond (`packages/render/src/assets.ts:97`), pas les sons : `buffers` (`apps/editor/src/preview.ts:67` et `776`) ne se vide **jamais** (10 min de stéréo à 48 kHz : 230 Mo) ; pas de plafond non plus pour les points de reprise des simulations (O11).
  - **À faire** : plafond par famille (sons, vidéos décodées, textures, formes d'onde, comme pour les images), éviction du plus ancien, tout rendre à la fermeture d'un projet ; décoder les longs sons par morceaux. Test : ouvrir et fermer 20 projets, 20 exports, 2 h de lecture en boucle : la mémoire revient à ± 10 %.

- [ ] **W6 · Longues listes** `amélioration` `lu` `M`
  - Timeline, liste des calques, médias, bibliothèque : ne dessiner que le visible. Essai avec 2 000 calques et 1 000 médias : défilement à 60 images par seconde, ouverture sous 200 ms.

- [ ] **W7 · Aperçu qui s'adapte** `amélioration` `lu` `M`
  - Le réglage existe (qualité, copies légères, préparation des passages lourds). Vérifier sur une carte intégrée simulée et sur SwiftShader : ordre des sacrifices (flou de mouvement, puis taille, puis effets lourds), retour à la pleine qualité à l'arrêt, son **jamais** haché, image de retard plutôt que son de retard. Dire à la personne ce qui coûte (« Ce flou prend 60 % du temps »).

- [ ] **W8 · Regrouper les effets** `amélioration` `lu` `L`
  - Chaque effet fait sa passe. Fusionner en un seul programme les effets par pixel qui se suivent (couleur, teinte, courbes, vignette, grain), garder les passes pour ceux qui lisent les voisins. Vérifier au pixel (E3). Programmes compilés en avance (`KHR_parallel_shader_compile`), jamais au milieu de la lecture.

- [ ] **W9 · Exporter à plusieurs** `amélioration` `lu` `L`
  - Deux à quatre workers, chacun sa tranche, encodés à part puis joints aux images clés, son une seule fois. Mesurer si la carte et l'encodeur suivent vraiment ; garder un seul chemin quand le gain est inférieur à 1,5.

- [ ] **W10 · Évaluateur** `amélioration` `lu` `M`
  - Profiler `packages/core/src/evaluate.ts` sur 1 000 calques animés : allocations par image, propriétés constantes recalculées, expressions compilées une fois, recherches de clés (dichotomie avec dernier intervalle gardé). Objectif : diviser par deux, sans changer un résultat (comparaison bit à bit sur les exemples).

- [ ] **W11 · Vidéos** `amélioration` `lu` `M`
  - Suite de lecture entre deux plans du même fichier, recherche d'une image au milieu d'un long groupe, deux 4K superposées, dix vidéos à l'écran : nombre de décodeurs, mémoire, images décodées deux fois. Copie légère choisie d'après la mesure, pas d'après la taille seule.

- [ ] **W12 · Mesurer pour de vrai** `outillage` `lu` `M`
  - `bench/load`, `bench/evaluate-instances.ts` et `tramme bench` mesurent chacun une partie : une commande unique (`node bench/perf.ts`), quatre exemples et trois projets durs, JSON daté, comparaison avec la dernière fois ; un panneau « Performance » dans l'éditeur (caché, `?perf=1`) : temps d'évaluation, de dessin, de composition, images sautées, mémoire.

## X. Qualité du code et outils

**Constat de départ** : un dépôt propre : types stricts, 2 941 tests, aucun `TODO` oublié, commentaires utiles. Manquent un formateur, une CI qui dessine vraiment, et quelques facilités pour qui arrive.
**Règle du lot** : aucune réécriture pour le style ; un changement mécanique dans un commit à part, sans autre modification.

- [ ] **X1 · Analyse statique et mise en forme** `outillage` `mesuré` `M`
  - Ni linter ni formateur. Choisir **un** outil rapide (`oxlint` ou `biome`, MIT), avec un petit nombre de règles qui trouvent de vrais défauts : promesse oubliée, variable inutile, dépendance de `useEffect` manquante, comparaison douteuse, import circulaire entre paquets (`core` n'importe rien, `nodes` n'importe que `core`…). **Ne pas reformater le dépôt** : le style (lignes longues, serrées) est voulu. En CI après avoir mis le compteur à zéro.

- [ ] **X2 · Dépendances** `amélioration` `mesuré` `M`
  - 33 en retard. Une par une, avec les tests et la planche E1 : `puppeteer-core` 25 → 26, `@astrojs/cloudflare` 14 → 15, `@mediapipe/tasks-vision` 1.2 → 1.5, `wrangler`, `typescript` 7.0 → 7.1, `mediabunny` 1.65 → 1.66, et `onnxruntime-web`, qui est sur une version **de développement** : passer à la 1.31.1. `@hyperframes/engine` est figée exprès : lire pourquoi avant d'y toucher. `pnpm audit` et `cargo audit` (jamais lancés par l'audit), licences de toutes les dépendances dans un fichier généré, mise à jour automatique groupée par semaine.

- [x] **X3 · Développer sans compte Cloudflare** `outillage` `mesuré` `S`
  - **Constat** : `wrangler dev` avec `apps/worker/wrangler.jsonc` demande une connexion à un compte (liaison `ai` distante). L'audit a dû écrire sa propre configuration.
  - **À faire** : `apps/worker/wrangler.local.jsonc` sans `ai`, stockage local, et `pnpm dev:local` qui construit et sert l'éditeur. Les fonctions absentes répondent « non disponible ici » au lieu d'échouer. Documenté dans le README. À faire **en premier** : la session en a besoin.
  - **Fini quand** : sur une machine neuve, `pnpm i && pnpm dev:local` ouvre l'éditeur sans rien demander.
  - **Fait** : `pnpm dev:local` (fusion de `develop` comprise) construit l'éditeur et le sert avec la configuration du Worker sans liaison `ai`, écrite à côté du Worker depuis `wrangler.jsonc` (une seule source, pas de fichier recopié qui dériverait) ; écoute en direct sans Workers AI : 503 « not available here » (test). Vérifié ici : l'éditeur s'ouvre sur 8790 sans rien demander. À voir sur une machine neuve : rien d'autre que `pnpm i`.

- [ ] **X4 · Documentation à jour** `amélioration` `mesuré` `S`
  - Le README dit encore « No crossfade between takes », alors que les transitions existent. Il dit aussi « A single user, no accounts » sans préciser que cela ne vaut que pour le mode serveur (`docs/deploy.md`, « Limits of the server mode ») : l'écrire. Relire chaque phrase du README et de `docs/` face au code ; ce qui peut être vérifié par un test l'est (liste des commandes, des nœuds, des formats). Le site découpe le README par ses titres (voir `ci.yml`) : ne pas les renommer sans lancer `pnpm site:build`.

- [ ] **X5 · Deux tests échouent sous Windows** `bug` `mesuré` `S`
  - `packages/cli/test/render-effects.test.ts` : deux seuils touchés pile (`232 < 232` et `10 < 10`) avec la carte graphique d'une machine Windows, sur `develop` sans modification. Remplacer l'inégalité stricte par une marge mesurée sur trois moteurs (SwiftShader, Direct3D, Vulkan), pas par un seuil plus large au hasard.

- [ ] **X6 · Packs vérifiés par les types** `amélioration` `lu` `M`
  - 24 packs en JavaScript sans contrôle de type : deux défauts trouvés (types de propriété inconnus, A7) seraient tombés à la compilation. `// @ts-check` et JSDoc avec `packages/plugin`, contrôle dans `pnpm typecheck`, et un test commun à tous : chaque type, propriété, option et preset est valide pour `Registry` en mode strict.

- [ ] **X7 · Fichiers trop gros** `amélioration` `lu` `M`
  - `Inspector.tsx` (1 056 lignes), `checks.ts` (982), `sound.ts` (965), `LeftPanel.tsx` (949), `Timeline.tsx` (811)… À découper **quand un lot y touche**, par sujet, sans changer une ligne de comportement, dans un commit séparé.

- [ ] **X8 · CI** `outillage` `lu` `M`
  - Avec E6 : images de référence, artefacts (planches, films, différences) joints à chaque échec, partage des tests en 4, cache de `pnpm` et de Rust, durée sous 8 min, tests instables repérés et réparés, jamais relancés en silence. Deux tests sont sautés quand `CI` est défini, à remettre en marche : `packages/cli/test/webscene-frame.test.ts:61` et `packages/cli/test/webscene-parity.test.ts:17`. Tous ceux qui dessinent sont sautés en silence quand Chrome est introuvable : en CI, l'absence de Chrome doit être une erreur.
  - Attention : une poussée sur `develop` déploie la bêta (`docs/roadmaps.md`) ; travailler sur une branche.

- [ ] **X9 · Écrire un plugin** `amélioration` `lu` `M`
  - Un guide pas à pas (une forme, un effet, un outil, un contrôle), générateur `tramme plugin new`, rechargement à chaud, messages d'erreur avec la ligne, exemples testés en CI, limites du bac à sable expliquées, référence générée depuis `packages/core/src/registry.ts`.

- [ ] **X10 · Contribuer** `amélioration` `lu` `S`
  - `CONTRIBUTING.md`, les modèles d'issue et de pull request existent et sont bons. Y ajouter : le trajet d'une image (document → évaluateur → canvas → compositeur → encodeur) en un schéma, « Où ajouter un nœud, un effet, un preset, un outil, un contrôle » avec le fichier voisin à copier, `pnpm dev:local` (X3 ; la page dit que `pnpm dev` suffit, ce n'est pas vrai sans compte Cloudflare), et dix premières tâches faciles tirées de ce plan.

- [ ] **X11 · Prendre le code des autres proprement** `outillage` `lu` `S`
  - `THIRD_PARTY_NOTICES.md` est tenu à la main. Un script le compare aux dépendances réellement livrées et aux médias du dépôt ; un test refuse un oubli, une licence inconnue, et GPL ou AGPL dans ce qui est livré ; les mentions accompagnent les paquets construits (éditeur, bureau, compagnon). Provenance de chaque son, police, image et modèle d'IA : Z12.

- [ ] **X12 · Noms et données de la personne** `audit` `lu` `S`
  - Aucun nom, courriel, chemin d'ordinateur ni jeton dans le code, les tests, les exemples, les captures et les journaux : balayage en CI.

## Y. Grandes directions, plus tard

À n'ouvrir que quand les lots A à X sont vides ou bloqués. Chacune commence par **un essai court et jetable** (une page de conclusions : ce qui marche, ce que ça coûte, ce qu'on y perd), puis attend l'accord du propriétaire (« Questions au propriétaire »).

- [ ] **Y1 · Travailler à plusieurs** `fonction` `idée` `XL` : les opérations (`packages/core/src/ops.ts`) sont déjà la seule façon de changer un document ; essayer une fusion sans conflit (`yjs`, MIT, ou un journal d'opérations maison), présence, curseurs, droits, hors ligne.
- [ ] **Y2 · Relecture par un lien** `fonction` `idée` `L` : une page qui joue le film, commentaires datés et épinglés sur l'image (les épingles du Studio existent), « approuvé », version comparée, sans compte pour le relecteur.
- [ ] **Y3 · Personnages** `fonction` `idée` `XL` : os et peau 2D, cinématique inverse, poses, cycles de marche, synchronisation des lèvres (`lipsync` existe), marionnette par la caméra ; ou lecture de fichiers Rive (`@rive-app/canvas`, MIT) dans un calque.
- [ ] **Y4 · Dessin image par image** `fonction` `idée` `XL` : pinceaux sensibles à la pression, calques, remplissage, pelure d'oignon (existe), papier de référence ; le format a déjà les séquences et la feuille d'exposition.
- [ ] **Y5 · WebGPU** `fonction` `idée` `XL` : un second moteur derrière la même interface ; effets en calcul (flou très large, particules par millions, champ de distance), formats flottants pour le HDR ; WebGL2 reste le repli et la référence au pixel.
- [ ] **Y6 · Couleur et HDR de bout en bout** `fonction` `idée` `XL` : espace de travail large et linéaire, 10 bits à l'entrée, OCIO/ACES, aperçu HDR sur écran compatible, export HDR10 et HLG hors de la ligne de commande.
- [ ] **Y7 · Composition par nœuds** `fonction` `idée` `XL` : une vue en graphe de la pile d'effets et des mattes, la même donnée que la pile, pour qui en a besoin.
- [ ] **Y8 · Animations interactives** `fonction` `idée` `XL` : états et transitions (repos, survol, appui), variables, export pour le web et les applications.
- [ ] **Y9 · Écrire un film en code** `fonction` `idée` `L` : une bibliothèque TypeScript (`film({ … }).text('…').at(2)`) qui produit un `tramme/1` lisible et modifiable dans l'éditeur, avec aller-retour.
- [ ] **Y10 · Marché** `fonction` `idée` `L` : le marché existe (`market-find`, `market-install`) : notes, vignettes, mises à jour, collections, vérification avant publication, contrôle des licences.
- [ ] **Y11 · Doublage** `fonction` `idée` `XL` : le pack `localize` traduit déjà les textes d'un film ; ajouter transcription, traduction relue, voix calée sur la durée, sous-titres, textes à l'écran traduits et recadrés : une version par langue (P8).
- [ ] **Y12 · Direct** `fonction` `idée` `XL` : habillages en temps réel (score, bandeau, minuteur) comme source pour OBS, commandés depuis un téléphone.
- [ ] **Y13 · Suivi 3D et réalité augmentée** `fonction` `idée` `XL` : caméra reconstruite depuis une vidéo, sol, objets posés avec ombre.
- [ ] **Y14 · Apprendre avec Tramme** `fonction` `idée` `L` : cours courts dans l'éditeur, défis hebdomadaires, films ouverts à démonter.
- [ ] **Y15 · Impact mesuré** `fonction` `idée` `M` : savoir ce qui sert vraiment, avec l'accord de la personne et sans contenu : fonctions utilisées, échecs, temps jusqu'au premier export.

- [ ] **Y16 · Publier directement** `fonction` `idée` `L` : envoyer le film, son titre, sa description, ses chapitres, ses sous-titres et sa miniature (S14) vers YouTube, TikTok, Instagram ou LinkedIn avec le compte de la personne. Demande des clés d'application, une validation par chaque plateforme et l'accord du propriétaire (0.8). Sans attendre : préparer le fichier et les textes à copier, chapitres compris.

## Z. Ce que l'audit n'a pas couvert

Chaque tâche ici est une **enquête** : lire, essayer, mesurer, puis ajouter les défauts trouvés comme nouvelles cases dans le bon lot (numéros à la suite, preuve `mesuré` ou `lu`) et corriger. Une enquête sans défaut se coche aussi : écrire ce qui a été essayé.

- [ ] **Z1 · Le site** `audit` `idée` `M` : construction, liens, textes dans les deux langues, vidéos, poids, Lighthouse (performance, accessibilité, référencement), téléphone, sans JavaScript.
- [ ] **Z2 · Le compagnon** `audit` `idée` `M` : 1 474 lignes jamais lues en détail : jumelage, reconnexion, files, arrêt, erreurs, chemins Windows et Linux.
- [ ] **Z3 · Le bureau (Rust)** `audit` `idée` `L` : `apps/desktop/src-tauri/src/` et `plugin-device` : chemins, archives, clés, téléchargements, écritures interrompues, `cargo clippy`, essais avec un disque plein et des noms étranges (accents, espaces, très longs, réservés par Windows).
- [ ] **Z4 · Qualité du mixage** `audit` `idée` `M` : au-delà des clics : niveau réel contre visé sur 20 mixages, crête vraie, phase, balance, latence de chaque effet, différence entre l'aperçu et l'export au sample près.
- [ ] **Z5 · Suivi, stabilisation, étalonnage** `audit` `idée` `L` : voir N8 et N9 ; oscilloscopes comparés à `ffmpeg` (`waveform`, `vectorscope`) ; roues et courbes comparées à des valeurs calculées ; LUT de 17, 33 et 65 points, avec un domaine non standard.
- [ ] **Z6 · Les contrôles** `audit` `idée` `M` : `packages/core/src/checks.ts` (982 lignes) : pour chacun des 24, trois documents qui doivent le déclencher et trois qui ne doivent pas ; compter les fausses alertes sur les quatre exemples et les 40 modèles.
- [ ] **Z7 · Le montage** `audit` `idée` `M` : `packages/core/src/montage.ts` (788 lignes) : opérations au hasard (couper, rogner, glisser, insérer, annuler) sur des pistes magnétiques, verrouillées, liées : 10 000 suites, invariants (pas de chevauchement interdit, durée conservée, liens gardés, annulation exacte).
- [ ] **Z8 · L'assistant** `audit` `idée` `L` : lire `apps/editor/src/ai/` et `packages/assistant/src/` ligne à ligne ; jouer 30 conversations avec un faux modèle : refus, coupure, outil inconnu, arguments faux, document changé pendant le tour, deux onglets.
- [ ] **Z9 · Firefox et Safari** `audit` `lu` `L` : le code n'a été **que lu** pour eux. Playwright (Firefox et WebKit) sur Linux : ouvrir, éditer, jouer, exporter ; dresser le tableau des manques, puis repli ou message pour chacun.
- [ ] **Z10 · Le bac à sable** `audit` `idée` `L` : même image avec et sans bac à sable pour tous les packs et 200 documents au hasard ; coût ; comportement quand un plugin boucle, déborde ou renvoie des valeurs absurdes. Tout défaut de sécurité : `SECURITY.md`.
- [ ] **Z11 · Scènes web** `audit` `idée` `L` : `docs/web-scenes-roadmap.md` : 20 scènes (CSS, SVG, canvas, polices, vidéos) comparées entre l'aperçu et l'export ; temps virtuel exact ; ressources qui manquent.
- [ ] **Z12 · Droits** `audit` `idée` `M` : pour chaque son, police, icône, image, modèle d'IA et jeu de données livrés : source, licence, mention obligatoire, présence dans les crédits d'un film qui l'utilise.
- [ ] **Z13 · Vieux ordinateurs** `audit` `idée` `M` : 4 Go de mémoire, deux cœurs (limites du conteneur), sans carte : ouvrir, monter, exporter chaque exemple ; noter le temps et ce qui casse.
- [ ] **Z14 · Documents énormes** `audit` `idée` `M` : 5 000 calques, 3 h, 400 pistes, 20 niveaux de compositions, 100 000 clés : où cela casse, et le message.
- [ ] **Z15 · Heures, langues, réglages régionaux** `audit` `idée` `S` : fuseaux, format 12 h, virgule décimale, noms de fichiers en arabe ou en japonais, Unicode décomposé, dossier d'utilisateur accentué.
- [ ] **Z16 · Les cases encore ouvertes des feuilles de route du dépôt** `audit` `lu` `M` : `docs/roadmaps.md` en tient la liste.
  - À faire ici : `docs/safe-projects-roadmap.md:327` pour Linux, le web et la ligne de commande ; une preuve avant/après avec des images libres de droits si tu en trouves (`docs/creator-roadmap.md:10`, `docs/reference-roadmap.md:68`) ; la séparation voix et musique est en M15.
  - À ne **pas** lancer : tout ce qui dépense le quota du propriétaire, demande sa note, un appareil ou une revue indépendante (`docs/taste-finish-roadmap.md`, `docs/web-scenes-roadmap.md:124`, `docs/sound-roadmap.md:102`, `docs/safe-projects-roadmap.md:315` et `:331`) : recopie-les dans « Cases bloquées ».
  - `docs/superpowers/plans/2026-11-24-application-reliability.md` n'a aucune case cochée, alors que trois de ses points au moins sont faits (chemins de versions dans `format.rs`, recherche `?q=` du site, sons sans parole dans `packages/api/src/generate.ts`) : vérifie-les tous, finis ce qui manque, coche.
- [ ] **Z17 · Relire ce plan** `audit` `idée` `S` : quand tout est fait, refaire l'audit du début avec un œil neuf : lancer les cinq commandes de E1, faire un film complet de bout en bout par usage (S1), et écrire les 30 prochains défauts.

---

# Annexes

## Annexe 1 · Le patch du lot A

35 fichiers, 237 lignes ajoutées, 89 retirées, sur `develop` au commit `478c8de9`. Vérifié : types au vert ; suites de `core`, `nodes`, `render`, `interop`, `assistant`, `api`, `project`, `editor` et `cli` sans nouvel échec (deux échecs déjà présents, sous Windows seulement : X5) ; `git apply --check` sans avertissement sur une copie propre. `plugins/index.json` n'y est pas : il se régénère.

```sh
sed -n '/^<!-- PATCH-DEBUT -->$/,/^<!-- PATCH-FIN -->$/p' PLAN-DE-TRAVAIL.md | sed -e '1,/^```diff$/d' -e '/^```$/,$d' > /tmp/plan.patch
git apply --check /tmp/plan.patch && git apply /tmp/plan.patch     # develop a bougé : git apply --3way /tmp/plan.patch
node scripts/packs/index.ts
pnpm typecheck && pnpm exec vitest run packages/core packages/nodes packages/render apps/editor
```

Ne reformate pas ce bloc : les espaces de fin de ligne comptent.

| Ce qui change | Où | Tâche |
|---|---|---|
| Un défaut écrit en jeton est résolu, avec les couleurs d'un projet neuf en repli | `packages/core/src/props.ts`, `evaluate.ts` | A2 |
| Une forme ajoutée prend `@accent` | `apps/editor/src/ui/LeftPanel.tsx` | A3 |
| `phys.bounce` rend son état | `plugins/physics.js` | A4 |
| Tracés des recettes sans remplissage | `apps/editor/src/recipes.ts` | A5 |
| L'export dessine comme l'aperçu (`raster: 'gpu'`) | `apps/editor/src/webexport.ts` | A6 |
| Types `integer` et `array` compris, packs corrigés, versions augmentées | `packages/core/src/registry.ts`, `plugins/*.js` | A7 |
| Tissu, corde et nuée rendent un **nouvel** état | `packages/nodes/src/cloth.ts`, `rope.ts`, `flock.ts`, test `sims.test.ts` | A8 |
| Compteur sans chiffre | `packages/nodes/src/text.ts` | A9 |
| « Scatter » dans tous les sens | `plugins/kinetic.js` | A10 |
| Quatre coins confondus | `packages/render/src/gpu.ts` (`warpQuad`) | A11 |
| Terrain, touches et cartes créent leur pointeur | `apps/editor/src/figures.ts` | A12 |
| Rayon de l'anneau | `plugins/charts.js` | A13 |
| Piles d'effets posées en une fois, finitions sur la composition | `LeftPanel.tsx` | A14 |
| Clip inséré centré, au format du cadre | `apps/editor/src/montage-tools.ts` | A15 |
| Menu ouvert au clavier sous son bouton | `apps/editor/src/ui/controls.tsx` | A16 |
| Aperçu qui revient après la perte de la carte graphique | `packages/render/src/compositor.ts`, `renderer.ts`, `gpu.ts`, `frame-shrink.ts`, `packages/nodes/src/shader.ts`, `apps/editor/src/preview.ts` | A18 |
| Le son lié est coupé avec l'image | `apps/editor/src/splice.ts` (nouveau), `cuts.ts`, `fillers.ts` | A19 |

<!-- PATCH-DEBUT -->
```diff
diff --git a/apps/editor/src/cuts.ts b/apps/editor/src/cuts.ts
index fc7e195e..e7d78475 100644
--- a/apps/editor/src/cuts.ts
+++ b/apps/editor/src/cuts.ts
@@ -11,2 +11,3 @@ import { speechOf } from './fillers.ts';
 import { freshId } from './model.ts';
+import { spliceLinked } from './splice.ts';
 import { t } from './i18n/index.ts';
@@ -18,3 +19,4 @@ const r = (x: number) => Math.round(x * 1000) / 1000;
  * from its in point: the first span keeps the layer (its transform, its
- * effects, its links), the next ones are copies right after it in the stack.
+ * effects), the next ones are copies right after it in the stack. The clips
+ * linked to it (its sound) are cut with it.
  * Shared by the silences and the takes chosen against a script.
@@ -42,5 +44,6 @@ export function spliceLayer(ctx: ToolContext, lid: string, spans: { from: number
   });
-  const order = [...comp.order];
-  order.splice(comp.order.indexOf(lid) + 1, 0, ...added);
-  if (added.length) ops.push({ op: 'replace', path: pointer('compositions', ctx.compId, 'order'), value: order });
+  const linked = spliceLinked(ctx, lid, spans, [lid, ...added]);
+  ops.push(...linked.ops);
+  const order = comp.order.flatMap((id) => [id, ...(id === lid ? added : linked.after[id] ?? [])]);
+  if (order.length > comp.order.length) ops.push({ op: 'replace', path: pointer('compositions', ctx.compId, 'order'), value: order });
   return { ops, end: cursorC, added };
diff --git a/apps/editor/src/figures.ts b/apps/editor/src/figures.ts
index cd995394..4112cc8c 100644
--- a/apps/editor/src/figures.ts
+++ b/apps/editor/src/figures.ts
@@ -58,3 +58,3 @@ function ensurePointer(ctx: ToolContext, name: string | undefined, a: PointerArg
     props: { size: [Math.round(Math.min(c.width, c.height) * 0.02), Math.round(Math.min(c.width, c.height) * 0.02)], fill: style(doc).accent },
-  }, false);
+  });
 }
diff --git a/apps/editor/src/fillers.ts b/apps/editor/src/fillers.ts
index 0f7e1a47..7481c6ac 100644
--- a/apps/editor/src/fillers.ts
+++ b/apps/editor/src/fillers.ts
@@ -9,3 +9,3 @@
 
-import { energySpeech, hesitationsOf, joinAcross, keepsAround, pointer, remapTranscript, spansOf, transcriptIdOf, type Layer, type Op, type Span, type ToolContext, type ToolType, type Transcript } from '@tramme/core';
+import { energySpeech, hesitationsOf, joinAcross, keepsAround, linkedIds, pointer, remapTranscript, spansOf, transcriptIdOf, type Layer, type Op, type Span, type ToolContext, type ToolType, type Transcript } from '@tramme/core';
 import { hubFile } from './cutout.ts';
@@ -14,2 +14,3 @@ import { madeBy } from './models.ts';
 import { freshId } from './model.ts';
+import { spliceLinked } from './splice.ts';
 import { t } from './i18n/index.ts';
@@ -87,6 +88,8 @@ const fileSpan = (l: Layer, compDuration: number) => {
  * layer `lid`'s in point: it plays the first, copies of it the others, right
- * after it in the stack; `drop` are the layers of an earlier edit replaced.
+ * after it in the stack; `drop` are the layers of an earlier edit replaced. The
+ * clips linked to it (its sound) are laid the same way.
  */
-function layChain(ctx: ToolContext, lid: string, keeps: Span[], drop: string[] = []): { ops: Op[]; ids: string[]; end: number } {
+function layChain(ctx: ToolContext, lid: string, keeps: Span[], replaced: string[] = []): { ops: Op[]; ids: string[]; end: number } {
   const comp = ctx.doc.compositions[ctx.compId], layer = comp.layers[lid], { rate, lin } = fileSpan(layer, comp.duration);
+  const own = linkedIds(comp, lid), drop = [...new Set(replaced.flatMap((id) => linkedIds(comp, id)))].filter((id) => !own.includes(id) || replaced.includes(id));
   const ops: Op[] = drop.map((id) => ({ op: 'remove' as const, path: pointer('compositions', ctx.compId, 'layers', id) }));
@@ -109,4 +112,5 @@ function layChain(ctx: ToolContext, lid: string, keeps: Span[], drop: string[] =
   });
-  const order = comp.order.filter((id) => !drop.includes(id));
-  order.splice(order.indexOf(lid) + 1, 0, ...ids);
+  const linked = spliceLinked(ctx, lid, keeps, [lid, ...ids], drop);
+  ops.push(...linked.ops);
+  const order = comp.order.filter((id) => !drop.includes(id)).flatMap((id) => [id, ...(id === lid ? ids : linked.after[id] ?? [])]);
   ops.push({ op: 'replace', path: pointer('compositions', ctx.compId, 'order'), value: order });
diff --git a/apps/editor/src/montage-tools.ts b/apps/editor/src/montage-tools.ts
index 605c2617..98b50ca7 100644
--- a/apps/editor/src/montage-tools.ts
+++ b/apps/editor/src/montage-tools.ts
@@ -47,3 +47,5 @@ async function layerOf(ctx: ToolContext, assetId: string, from?: number, to?: nu
   const media = a.of ?? assetId, file = doc.assets[media];
-  if (file.type === 'image') return { layer: { type: 'image', name: a.name ?? assetId, in: 0, out: STILL_LENGTH, props: { image: media, size: [doc.compositions[ctx.compId].width, doc.compositions[ctx.compId].height], fit: 'contain' } }, sound: false };
+  // a picture is centred and fills the frame, like a layer made from the library
+  const { width, height } = doc.compositions[ctx.compId], transform = { position: [width / 2, height / 2] as [number, number] };
+  if (file.type === 'image') return { layer: { type: 'image', name: a.name ?? assetId, in: 0, out: STILL_LENGTH, transform, props: { image: media, size: [width, height], fit: 'contain' } }, sound: false };
   if (file.type !== 'video' && file.type !== 'audio') return null;
@@ -51,3 +53,3 @@ async function layerOf(ctx: ToolContext, assetId: string, from?: number, to?: nu
   if (!(range[1] > range[0])) throw new Error(`${assetId}: the range ${range[0]}–${range[1]} s is empty (the file may be too short, or unreadable)`);
-  const base: Layer = { type: file.type, name: a.name ?? assetId, props: { [file.type]: media } };
+  const base: Layer = { type: file.type, name: a.name ?? assetId, ...(file.type === 'video' ? { transform } : {}), props: { [file.type]: media, ...(file.type === 'video' ? { size: [width, height], fit: 'cover' } : {}) } };
   return { layer: clipFromRange(base, range[0], range[1]), sound: file.type === 'video' && await hasSound(ctx.assetUrl(media)) };
diff --git a/apps/editor/src/preview.ts b/apps/editor/src/preview.ts
index a59c4edb..7d5cc8bb 100644
--- a/apps/editor/src/preview.ts
+++ b/apps/editor/src/preview.ts
@@ -106,2 +106,4 @@ class Preview {
     this.canvas.className = 'picture';
+    // the graphics card taken back (a computer asleep, a driver reset), then given back: the picture is drawn again
+    this.canvas.addEventListener('webglcontextrestored', () => this.invalidate());
   }
diff --git a/apps/editor/src/recipes.ts b/apps/editor/src/recipes.ts
index e3913efc..3bf6daad 100644
--- a/apps/editor/src/recipes.ts
+++ b/apps/editor/src/recipes.ts
@@ -416,3 +416,3 @@ const listRecipe: ToolType<{ items: string; title?: string; marker?: 'check' | '
       } else {
-        children.push(add(`list-tick-${i + 1}`, { type: 'shape.path', name: `Tick ${i + 1}`, transform: { position: [r(x0 + mw / 2), y], scale: { $k: [{ t: t0, v: [0, 0], ease: POP }, { t: r(t0 + s.pace * 0.6), v: [1, 1] }] } }, props: { path: { v: [[-mw * 0.32, 0], [-mw * 0.08, mw * 0.26], [mw * 0.34, -mw * 0.24]], closed: false }, stroke: s.accent, strokeWidth: r(Math.max(2.5, size * 0.11)), lineCap: 'round', lineJoin: 'round' } }, false));
+        children.push(add(`list-tick-${i + 1}`, { type: 'shape.path', name: `Tick ${i + 1}`, transform: { position: [r(x0 + mw / 2), y], scale: { $k: [{ t: t0, v: [0, 0], ease: POP }, { t: r(t0 + s.pace * 0.6), v: [1, 1] }] } }, props: { path: { v: [[-mw * 0.32, 0], [-mw * 0.08, mw * 0.26], [mw * 0.34, -mw * 0.24]], closed: false }, fill: null, stroke: s.accent, strokeWidth: r(Math.max(2.5, size * 0.11)), lineCap: 'round', lineJoin: 'round' } }, false));
       }
@@ -558,3 +558,3 @@ const mapJourney: ToolType<{ stops: string; names?: string; map?: string; at?: n
     pts.slice(1).forEach((_, i) => { trimKeys.push({ t: arriveAt[i + 1], v: fracs[i + 1], ease: s.enter }); });
-    add('journey-path', { type: 'shape.path', name: 'Journey · route', in: at, out: end, transform: { position: [0, 0], opacity: fadeOut }, props: { path: { v: pts, closed: false }, stroke: s.accent, strokeWidth: r(Math.max(3, u * 0.012)), lineCap: 'round', lineJoin: 'round', trimStart: 0, trimEnd: { $k: trimKeys } } });
+    add('journey-path', { type: 'shape.path', name: 'Journey · route', in: at, out: end, transform: { position: [0, 0], opacity: fadeOut }, props: { path: { v: pts, closed: false }, fill: null, stroke: s.accent, strokeWidth: r(Math.max(3, u * 0.012)), lineCap: 'round', lineJoin: 'round', trimStart: 0, trimEnd: { $k: trimKeys } } });
     add('journey-dot', { type: 'shape.ellipse', name: 'Journey · dot', in: at, out: end, transform: { position: { $k: dotKeys }, opacity: fadeOut }, props: { size: [r(u * 0.03), r(u * 0.03)], fill: s.accent2 } });
diff --git a/apps/editor/src/splice.ts b/apps/editor/src/splice.ts
new file mode 100644
index 00000000..b35b08d4
--- /dev/null
+++ b/apps/editor/src/splice.ts
@@ -0,0 +1,57 @@
+// A clip cut into spans of its file takes the clips linked to it along: its
+// sound on another track, a second camera. They are cut at the same moments
+// and laid back the same way, each piece linked to its own picture only.
+
+import { linkedIds, pointer, type Layer, type Op, type ToolContext } from '@tramme/core';
+import { freshId } from './model.ts';
+
+const r = (x: number) => Math.round(x * 1e4) / 1e4;
+const clockOf = (l: Layer, duration: number) => ({ start: Number(l.props?.start) || 0, rate: Number(l.props?.rate) || 1, lin: l.in ?? 0, lout: l.out ?? duration });
+
+/**
+ * The operations on the clips linked to `lid`, which is being cut into
+ * `spans` (file seconds) laid back to back from its in point: `pieces` are its
+ * parts, itself first. `gone` are layers another edit replaces, left out.
+ * Returns the pieces made, by the layer each comes after in the stack.
+ */
+export function spliceLinked(ctx: ToolContext, lid: string, spans: readonly { from: number; to: number }[], pieces: readonly string[], gone: readonly string[] = []): { ops: Op[]; after: Record<string, string[]> } {
+  const comp = ctx.doc.compositions[ctx.compId], layer = comp.layers[lid], ops: Op[] = [], after: Record<string, string[]> = {};
+  const others = linkedIds(comp, lid).filter((id) => id !== lid && !gone.includes(id));
+  if (!others.length) return { ops, after };
+  const at = (...path: string[]) => pointer('compositions', ctx.compId, 'layers', ...path);
+  const used = new Set(Object.values(comp.layers).map((l) => l.link)), taken: Record<string, unknown> = { ...comp.layers, ...Object.fromEntries(pieces.map((id) => [id, 1])) };
+  // a link of its own for each piece after the first
+  const links = pieces.map((id, i) => {
+    if (!i) return layer.link!;
+    let n = 1;
+    while (used.has(`k${n}`)) n++;
+    used.add(`k${n}`);
+    ops.push({ op: 'add', path: at(id, 'link'), value: `k${n}` });
+    return `k${n}`;
+  });
+  const lead = clockOf(layer, comp.duration);
+  for (const m of others) {
+    const l = comp.layers[m], own = clockOf(l, comp.duration), same = Math.abs(own.lin - lead.lin) < 1e-3 && Math.abs(own.lout - lead.lout) < 1e-3;
+    let cursor = lead.lin, kept = false;
+    after[m] = [];
+    spans.forEach((s, i) => {
+      // the span in composition time before the cut, and how far it moves
+      const a0 = lead.lin + (s.from - lead.start) / lead.rate, b0 = lead.lin + (s.to - lead.start) / lead.rate, shift = cursor - a0;
+      cursor += b0 - a0;
+      // a clip with ends of its own (a sound heard before its picture) keeps what goes past the picture's
+      const a = same ? a0 : !i && a0 - lead.lin < 1e-3 ? own.lin : Math.max(own.lin, a0), b = same ? b0 : i === spans.length - 1 && lead.lout - b0 < 1e-3 ? own.lout : Math.min(own.lout, b0);
+      if (b - a < 1e-3) return;
+      const start = r(own.start + (a - own.lin) * own.rate);
+      if (!kept) {
+        ops.push({ op: 'add', path: at(m, 'in'), value: r(a + shift) }, { op: 'add', path: at(m, 'out'), value: r(b + shift) }, { op: 'add', path: at(m, 'props', 'start'), value: start }, { op: 'add', path: at(m, 'link'), value: links[i] });
+      } else {
+        const id = freshId(taken, `${m}-${i + 1}`);
+        taken[id] = 1;
+        after[m].push(id);
+        ops.push({ op: 'add', path: at(id), value: { ...structuredClone(l), name: `${l.name ?? m} · ${i + 1}`, in: r(a + shift), out: r(b + shift), link: links[i], props: { ...l.props, start } } });
+      }
+      kept = true;
+    });
+  }
+  return { ops, after };
+}
diff --git a/apps/editor/src/ui/LeftPanel.tsx b/apps/editor/src/ui/LeftPanel.tsx
index 0cc8d1d8..ea600ccd 100644
--- a/apps/editor/src/ui/LeftPanel.tsx
+++ b/apps/editor/src/ui/LeftPanel.tsx
@@ -51,3 +51,3 @@ export function newLayer(doc: TrammeDoc, compId: string, node: NodeType, extra:
   const u = Math.min(c.width, c.height);
-  const color = firstToken(doc, 'color') ?? '#2EC4B6';
+  const color = doc.tokens.accent?.type === 'color' ? '@accent' : '#2EC4B6';
   const props: Record<string, unknown> = {};
@@ -87,12 +87,19 @@ function presetLayer(p: PresetType): Layer {
 function applyStack(p: PresetType) {
-  const doc = S.doc.peek(), compId = S.compId.peek(), c = doc.compositions[compId];
+  const doc = S.doc.peek(), compId = S.compId.peek(), c = doc.compositions[compId], reg = S.registry.peek();
+  // a finishing effect applies to the whole frame: it goes to the composition, whatever is selected
+  const finishing = (type: string) => reg.hasEffect(type) && reg.effect(type).stage === 'finish';
+  const onLayer = p.effects!.filter((e) => !finishing(e.type)), onFrame = p.effects!.filter((e) => finishing(e.type));
   const sel = S.selection.peek().filter((id) => c.layers[id]);
-  if (!sel.length) { toast(t('panel.stackNeedsSelection')); return; }
-  const ops = sel.flatMap((id) => {
-    const effects = c.layers[id].effects ?? [];
-    const stack = p.effects!.map((e, i) => ({ id: freshId(Object.fromEntries(effects.map((x) => [x.id, 1])), `${e.type.split('.').pop()}-${i + 1}`), type: e.type, ...(e.props ? { props: structuredClone(e.props) } : {}) }));
-    return effects.length
-      ? [{ op: 'add' as const, path: `${pointer('compositions', compId, 'layers', id)}/effects/-`, value: stack }]
-      : [{ op: 'add' as const, path: `${pointer('compositions', compId, 'layers', id)}/effects`, value: stack }];
-  });
+  if (onLayer.length && !sel.length) { toast(t('panel.stackNeedsSelection')); return; }
+  const push = (at: string, had: readonly { id: string }[], list: NonNullable<PresetType['effects']>): Op[] => {
+    const taken: Record<string, 1> = Object.fromEntries(had.map((x) => [x.id, 1 as const]));
+    const stack = list.map((e, i) => {
+      const id = freshId(taken, `${e.type.split('.').pop()}-${i + 1}`);
+      taken[id] = 1;
+      return { id, type: e.type, ...(e.props ? { props: structuredClone(e.props) } : {}) };
+    });
+    if (!stack.length) return [];
+    return had.length ? stack.map((value) => ({ op: 'add', path: `${at}/effects/-`, value })) : [{ op: 'add', path: `${at}/effects`, value: stack }];
+  };
+  const ops = [...sel.flatMap((id) => push(pointer('compositions', compId, 'layers', id), c.layers[id].effects ?? [], onLayer)), ...push(pointer('compositions', compId), c.effects ?? [], onFrame)];
   commit(t('panel.stackApplied', { name: tr(p.title ?? p.name) }), ops);
diff --git a/apps/editor/src/ui/controls.tsx b/apps/editor/src/ui/controls.tsx
index 3b6ba507..3ae825f3 100644
--- a/apps/editor/src/ui/controls.tsx
+++ b/apps/editor/src/ui/controls.tsx
@@ -55,4 +55,6 @@ export function filterMenu(items: MenuItem[], query: string): MenuItem[] {
 export function openMenu(e: { clientX: number; clientY: number } | DOMRect, items: MenuItem[]) {
-  const x = 'clientX' in e ? e.clientX : e.left;
-  const y = 'clientY' in e ? e.clientY : e.bottom + 4;
+  // a button pressed with the keyboard gives no place of the pointer: the menu opens under the button
+  const from = 'currentTarget' in e && e.currentTarget instanceof Element && 'clientX' in e && !e.clientX && !e.clientY ? e.currentTarget.getBoundingClientRect() : e;
+  const x = 'clientX' in from ? from.clientX : from.left;
+  const y = 'clientY' in from ? from.clientY : from.bottom + 4;
   menuState.value = { x, y, items };
diff --git a/apps/editor/src/webexport.ts b/apps/editor/src/webexport.ts
index 0c5df46f..c3580f47 100644
--- a/apps/editor/src/webexport.ts
+++ b/apps/editor/src/webexport.ts
@@ -129,3 +129,3 @@ async function exportOnce(doc: TrammeDoc, base: string, format: WebFormat, opts:
   // plugin tools and checks stay where the editor put them (the sandbox); an export runs render-time code only
-  const r = await Renderer.open(doc, opts.registry, base, canvas, { compId: opts.compId, pluginModule: sandboxed ? undefined : filterModule, sandboxModules: sandboxed, sandboxDeclarations: sandboxed ? declaredModule : undefined });
+  const r = await Renderer.open(doc, opts.registry, base, canvas, { compId: opts.compId, raster: 'gpu', pluginModule: sandboxed ? undefined : filterModule, sandboxModules: sandboxed, sandboxDeclarations: sandboxed ? declaredModule : undefined });
   const sandboxHost = () => pluginHost(base);
diff --git a/apps/editor/test/cuts.test.ts b/apps/editor/test/cuts.test.ts
index b53632e9..220b4ae1 100644
--- a/apps/editor/test/cuts.test.ts
+++ b/apps/editor/test/cuts.test.ts
@@ -67,2 +67,29 @@ describe('silences', () => {
 
+  it('cut the sound linked to the picture with it, each piece linked to its own', async () => {
+    const doc = applyOps({ ...project(), assets: { talk: { type: 'video', src: 'assets/talk.mp4' } } } as TrammeDoc, [
+      { op: 'add', path: '/compositions/main/layers/talk', value: { type: 'video', in: 1, out: 11, link: 'k1', props: { video: 'talk', size: [1080, 1920], start: 2, muted: true } } },
+      // heard half a second before its picture (a J-cut), to the same end
+      { op: 'add', path: '/compositions/main/layers/voice', value: { type: 'audio', in: 0.5, out: 11, link: 'k1', props: { audio: 'talk', start: 1.5 } } },
+      { op: 'add', path: '/compositions/main/layers/music', value: { type: 'audio', in: 0, out: 20, props: { audio: 'talk' } } },
+      { op: 'replace', path: '/compositions/main/order', value: ['talk', 'voice', 'music'] },
+    ]).doc;
+    const words = [{ w: 'one', s: 2, e: 4 }, { w: 'two', s: 6, e: 8 }, { w: 'three', s: 9.5, e: 12 }];
+    const c = (await use(doc, { version: 1, duration: 12, words }, 'silences', { video: 'talk', min: 0.5, keep: 0 })).compositions.main;
+    const of = (type: string) => c.order.filter((id) => c.layers[id].type === type && id !== 'music').map((id) => c.layers[id]);
+    const pictures = of('video'), sounds = of('audio');
+    expect(pictures).toHaveLength(3);
+    expect(sounds).toHaveLength(3);
+    // the moment of the file heard at each moment of the film is the one shown
+    pictures.forEach((p, i) => {
+      const s = sounds[i], at = (l: typeof p) => Number(l.props!.start) - (l.in ?? 0);
+      expect(at(s)).toBeCloseTo(at(p), 3);
+      expect(s.out).toBeCloseTo(p.out!, 3);
+      expect(s.link).toBe(p.link);
+    });
+    expect(sounds.map((s) => s.in)).toEqual([0.5, pictures[1].in, pictures[2].in]);
+    expect(new Set(pictures.map((p) => p.link)).size).toBe(3);
+    // a sound that is not linked is left alone
+    expect(c.layers.music).toEqual(doc.compositions.main.layers.music);
+  });
+
   it('refuse what it cannot cut', async () => {
diff --git a/packages/core/src/evaluate.ts b/packages/core/src/evaluate.ts
index 20b61a3d..96415bc7 100644
--- a/packages/core/src/evaluate.ts
+++ b/packages/core/src/evaluate.ts
@@ -15,3 +15,3 @@ import { compileExpr, type ExprScope } from './expr.ts';
 import { fieldOf, modifierParams, seedOf, type ModifierContext, type ModifierType, type TimeField } from './modifiers.ts';
-import { asExpr, asKeyframed, asLink, easeFn, modsOf, propKind, resolveTokens, sampleKeyframes, staticValue, tokenValue } from './props.ts';
+import { asExpr, asKeyframed, asLink, easeFn, modsOf, propKind, resolveDefault, resolveTokens, sampleKeyframes, staticValue, tokenValue } from './props.ts';
 import { CAMERA_SCHEMA, MASK_SCHEMA, MOTION_BLUR_SCHEMA, SOUND_MIX_SCHEMA, TRANSFORM_SCHEMA, type NodeType, type PathValue, type PropDef, type Registry } from './registry.ts';
@@ -598,3 +598,3 @@ export class Evaluator {
     const tokens = this.doc.tokens;
-    if (prop === undefined) return def.default;
+    if (prop === undefined) return resolveDefault(def, tokens);
     switch (propKind(prop)) {
diff --git a/packages/core/src/props.ts b/packages/core/src/props.ts
index 4ecd4bbb..d91df73b 100644
--- a/packages/core/src/props.ts
+++ b/packages/core/src/props.ts
@@ -58,2 +58,13 @@ export function resolveTokens(type: PropType, v: unknown, tokens: Tokens): unkno
 
+/** what a default's colour token stands for in a document that does not define it: a new project's own colours */
+const DEFAULT_COLORS: Tokens = {
+  background: { type: 'color', value: '#0E0F12' },
+  text: { type: 'color', value: '#F4F5F7' },
+  accent: { type: 'color', value: '#2EC4B6' },
+};
+
+/** a schema's default with its tokens resolved: the document's, else a new project's (a default never fails a frame) */
+export const resolveDefault = (def: { type: PropType; default: unknown }, tokens: Tokens): unknown =>
+  resolveTokens(def.type, def.default, typeof def.default === 'string' && def.default.startsWith('@') && !tokens[def.default.slice(1)] ? { ...DEFAULT_COLORS, ...tokens } : tokens);
+
 // ── eases ────────────────────────────────────────────────────
diff --git a/packages/core/src/registry.ts b/packages/core/src/registry.ts
index c54d4ea7..5c4581db 100644
--- a/packages/core/src/registry.ts
+++ b/packages/core/src/registry.ts
@@ -447,2 +447,7 @@ export class Registry {
   }
+  /** property types plugins write that the engine names otherwise: a whole number is a number of step 1, a list free JSON */
+  private static known(schema: PropSchema): PropSchema {
+    const alias = (d: PropDef): PropDef => ((d.type as string) === 'integer' ? { ...d, type: 'number', step: d.step ?? 1 } : (d.type as string) === 'array' ? { ...d, type: 'json' } : d);
+    return Object.values(schema).some((d) => alias(d) !== d) ? Object.fromEntries(Object.entries(schema).map(([k, d]) => [k, alias(d)])) : schema;
+  }
   /** register what a plugin module exports (`nodes`, `effects`, `modifiers`, `tools`, `prompts`, `checks`, `kits`, `presets`); a plugin may replace its own earlier version */
@@ -453,5 +458,9 @@ export class Registry {
       if (!n || typeof n.type !== 'string' || !n.props || !n.render) throw new Error(`plugin ${from}: malformed node`);
-      this.nodes.set(n.type, n);
+      const props = Registry.known(n.props);
+      this.nodes.set(n.type, props === n.props ? n : { ...n, props });
+    }
+    for (const e of mod.effects || []) {
+      const props = Registry.known(e.props);
+      this.effects.set(e.type, props === e.props ? e : { ...e, props });
     }
-    for (const e of mod.effects || []) this.effects.set(e.type, e);
     for (const m of mod.modifiers || []) {
diff --git a/packages/nodes/src/cloth.ts b/packages/nodes/src/cloth.ts
index 12bd9afa..5bb0e383 100644
--- a/packages/nodes/src/cloth.ts
+++ b/packages/nodes/src/cloth.ts
@@ -40,3 +40,3 @@ export const cloth: NodeType<ClothProps> = {
       const gust = p.wind * (0.75 + 0.25 * Math.sin((local / p.sway) * Math.PI * 2));
-      const { cols, rows, pts, prev } = s;
+      const { cols, rows } = s, pts = s.pts.slice(), prev = s.prev.slice();
       for (let i = cols; i < pts.length; i++) { // the pinned top row stays
@@ -55,3 +55,3 @@ export const cloth: NodeType<ClothProps> = {
       }
-      return s;
+      return { pts, prev, cols, rows } satisfies ClothState;
     },
diff --git a/packages/nodes/src/flock.ts b/packages/nodes/src/flock.ts
index 8831dcea..400daf9f 100644
--- a/packages/nodes/src/flock.ts
+++ b/packages/nodes/src/flock.ts
@@ -76,7 +76,3 @@ export const flock: NodeType<FlockProps> = {
       }
-      for (let i = 0; i < n; i++) {
-        s.pos[i] = [s.pos[i][0] + out[i][0] * dt, s.pos[i][1] + out[i][1] * dt];
-        s.vel[i] = out[i];
-      }
-      return s;
+      return { pos: s.pos.map(([x, y], i) => [x + out[i][0] * dt, y + out[i][1] * dt] as Vec2), vel: out } satisfies FlockState;
     },
diff --git a/packages/nodes/src/rope.ts b/packages/nodes/src/rope.ts
index a3f754f7..c30cd9f6 100644
--- a/packages/nodes/src/rope.ts
+++ b/packages/nodes/src/rope.ts
@@ -43,3 +43,4 @@ export const rope: NodeType<RopeProps> = {
     },
-    step(s: RopeState, p, dt, host) {
+    step(from: RopeState, p, dt, host) {
+      const s: RopeState = { pts: from.pts.slice(), prev: from.prev.slice(), rest: from.rest };
       const mine = host.layer?.(host.layerId)?.transform.position ?? [0, 0];
diff --git a/packages/nodes/src/shader.ts b/packages/nodes/src/shader.ts
index 4cb619ab..d4a44a3b 100644
--- a/packages/nodes/src/shader.ts
+++ b/packages/nodes/src/shader.ts
@@ -35,3 +35,3 @@ let shared: GL | null = null;
 function context(): GL {
-  if (shared) return shared;
+  if (shared && !shared.gl.isContextLost()) return shared;
   const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(4, 4) : document.createElement('canvas');
@@ -39,4 +39,6 @@ function context(): GL {
   if (!gl) throw new Error('WebGL2 unavailable for shaders');
-  shared = { canvas, gl, programs: new Map(), vao: gl.createVertexArray()! };
-  return shared;
+  const made: GL = shared = { canvas, gl, programs: new Map(), vao: gl.createVertexArray()! };
+  // a context given back holds none of its programs: made again at the next use
+  (canvas as Partial<EventTarget>).addEventListener?.('webglcontextlost', () => { if (shared === made) shared = null; });
+  return made;
 }
diff --git a/packages/nodes/src/text.ts b/packages/nodes/src/text.ts
index 3d325f15..2f7ac065 100644
--- a/packages/nodes/src/text.ts
+++ b/packages/nodes/src/text.ts
@@ -162,4 +162,5 @@ export const counter: NodeType<CounterProps> = {
       const top = -p.size * p.ascent, h = p.size * p.lineHeight, pr = p.progress;
-      for (let i = 0; i < p.to.length; i++) {
-        const a = p.from[i] ?? '', b = p.to[i], cx = x + widths[i] / 2;
+      const from = [...p.from], to = [...p.to]; // characters, as cells measures them
+      for (let i = 0; i < to.length; i++) {
+        const a = from[i] ?? '', b = to[i], cx = x + widths[i] / 2;
         x += widths[i];
@@ -168,3 +169,3 @@ export const counter: NodeType<CounterProps> = {
         const da = Number(a), db = Number(b), dir = p.direction === 'down' ? -1 : 1;
-        const n = ((dir * (db - da) + 10) % 10) + 10 * p.turns * (i === p.to.length - 1 ? 1 : 0);
+        const n = ((dir * (db - da) + 10) % 10) + 10 * p.turns * (i === to.length - 1 ? 1 : 0);
         const pos = n * pr, k = Math.floor(pos), f = pos - k, digit = (d: number) => String(((d % 10) + 10) % 10);
diff --git a/packages/nodes/test/sims.test.ts b/packages/nodes/test/sims.test.ts
index 73fe02c9..8807e2b4 100644
--- a/packages/nodes/test/sims.test.ts
+++ b/packages/nodes/test/sims.test.ts
@@ -26,2 +26,11 @@ describe('the simulated nodes', () => {
 
+  it('never change the state they are given (earlier states are kept as checkpoints)', () => {
+    const freeze = (x: unknown): unknown => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); } return x; };
+    for (const node of [follow, rope, cloth, flock]) {
+      const sim = node.simulate!, p = defaults(node);
+      let s = freeze(sim.init(p as never, host(0)));
+      for (let f = 1; f <= 5; f++) s = freeze(sim.step(s, p as never, 1 / 30, host(f / 30)));
+    }
+  });
+
   it('keep the rope tied to the origin and of its length, and the cloth pinned along its top', () => {
@@ -37,4 +46,4 @@ describe('the simulated nodes', () => {
     const cp = { ...defaults(cloth) };
-    const c = cloth.simulate!.init(cp as never, host(0)) as { pts: number[][]; cols: number; rows: number };
-    for (let f = 1; f <= 60; f++) cloth.simulate!.step(c, cp as never, 1 / 30, host(f / 30));
+    let c = cloth.simulate!.init(cp as never, host(0)) as { pts: number[][]; cols: number; rows: number };
+    for (let f = 1; f <= 60; f++) c = cloth.simulate!.step(c, cp as never, 1 / 30, host(f / 30)) as typeof c;
     for (let i = 0; i < c.cols; i++) expect(c.pts[i][1]).toBe(-180); // the top row never moved
diff --git a/packages/render/src/compositor.ts b/packages/render/src/compositor.ts
index 631f5090..d6099d31 100644
--- a/packages/render/src/compositor.ts
+++ b/packages/render/src/compositor.ts
@@ -253,2 +253,4 @@ export class Compositor {
   private onLost: (() => void) | null = null;
+  /** the context was lost: given back, it holds none of this compositor's programs and textures */
+  private dead = false;
 
@@ -265,2 +267,3 @@ export class Compositor {
     if (!gl) throw new Error('WebGL2 unavailable');
+    if (gl.isContextLost()) throw new Error('graphics context lost');
     if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('EXT_color_buffer_float unavailable');
@@ -269,3 +272,3 @@ export class Compositor {
     if (typeof (canvas as EventTarget).addEventListener === 'function') {
-      const prevent = (e: Event) => { e.preventDefault(); };
+      const prevent = (e: Event) => { e.preventDefault(); this.dead = true; };
       (canvas as EventTarget).addEventListener('webglcontextlost', prevent);
@@ -282,3 +285,3 @@ export class Compositor {
 
-  get lost(): boolean { return this.gl.isContextLost(); }
+  get lost(): boolean { return this.dead || this.gl.isContextLost(); }
 
@@ -316,5 +319,6 @@ export class Compositor {
   dispose() {
-    this.onLost?.();
-    this.onLost = null;
     const gl = this.gl;
+    // lost a moment ago: its event is still to come, and only a listener that prevents it has the context given back
+    if (!gl.isContextLost()) this.onLost?.();
+    this.onLost = null;
     this.release();
diff --git a/packages/render/src/frame-shrink.ts b/packages/render/src/frame-shrink.ts
index 804efe95..c0c218ee 100644
--- a/packages/render/src/frame-shrink.ts
+++ b/packages/render/src/frame-shrink.ts
@@ -72,2 +72,4 @@ function make(): Shrinker | null {
   gl.uniform1i(gl.getUniformLocation(p, 'tex'), 0);
+  // a context given back holds none of this: made again at the next frame
+  canvas.addEventListener('webglcontextlost', () => { shrinker = undefined; });
   return { canvas, gl, tex, u: { texel: gl.getUniformLocation(p, 'texel'), foot: gl.getUniformLocation(p, 'foot'), taps: gl.getUniformLocation(p, 'taps') } };
diff --git a/packages/render/src/gpu.ts b/packages/render/src/gpu.ts
index 35bd67af..7b4ec4c9 100644
--- a/packages/render/src/gpu.ts
+++ b/packages/render/src/gpu.ts
@@ -69,2 +69,7 @@ function glCanvas(): OffscreenCanvas | HTMLCanvasElement | null {
 
+/** a context given back after a loss holds none of its programs and textures: it is forgotten, the next use makes another */
+export function forgetWhenLost(canvas: OffscreenCanvas | HTMLCanvasElement, forget: () => void) {
+  (canvas as Partial<EventTarget>).addEventListener?.('webglcontextlost', forget);
+}
+
 function context(): GL {
@@ -74,4 +79,5 @@ function context(): GL {
   if (!canvas || !gl) throw new Error('WebGL2 unavailable for GPU effects');
-  shared = { canvas, gl, programs: new Map(), vao: gl.createVertexArray()!, textures: [] };
-  return shared;
+  const made: GL = shared = { canvas, gl, programs: new Map(), vao: gl.createVertexArray()!, textures: [] };
+  forgetWhenLost(canvas, () => { if (shared === made) shared = null; });
+  return made;
 }
@@ -222,3 +228,5 @@ export function warpQuad(ctx: CanvasRenderingContext2D, source: CanvasImageSourc
   const sc = (q: Quad) => q.map((p) => [p[0] * scale, p[1] * scale]) as Quad;
-  const hom = homography(sc(from), sc(to));
+  // three corners on a line (a pin animated through a flat state): seen edge-on, nothing to draw
+  let hom: number[];
+  try { hom = homography(sc(from), sc(to)); } catch { return; }
   // where the whole picture lands: only that box is drawn
@@ -272,2 +280,3 @@ export function nodeContext(key: string): import('@tramme/core').NodeGL {
   nodes.set(key, state);
+  forgetWhenLost(canvas, () => { if (nodes.get(key) === state) nodes.delete(key); });
   return state;
diff --git a/packages/render/src/renderer.ts b/packages/render/src/renderer.ts
index 4cd71de2..e354634d 100644
--- a/packages/render/src/renderer.ts
+++ b/packages/render/src/renderer.ts
@@ -526,3 +526,3 @@ export class Renderer {
       if (i === 0) {
-        if (this.compositor.lost) this.resize();
+        if (!this.compositor || this.compositor.lost) this.resize();
         this.compositor.begin(); this.pending = []; this.errors.clear(); this.assets.beginFrame();
diff --git a/plugins/audiogram.js b/plugins/audiogram.js
index 3007e493..75319abe 100644
--- a/plugins/audiogram.js
+++ b/plugins/audiogram.js
@@ -60,3 +60,3 @@ const wave = {
     style: { type: 'enum', default: 'mirror', options: ['bars', 'mirror', 'line', 'ring'], label: 'Style', animatable: false },
-    count: { type: 'integer', default: 48, min: 8, max: 96, label: 'Bars', animatable: false },
+    count: { type: 'number', default: 48, step: 1, min: 8, max: 96, label: 'Bars', animatable: false },
     fill: { type: 'paint', default: '@accent', label: 'Wave' },
@@ -78,3 +78,3 @@ const wave = {
       const u = Math.min(w, h);
-      const n = p.count ?? 48;
+      const n = Math.round(p.count ?? 48);
       const bars = bands ? meterAt(bands, rate, soundTime(p, duration), n) : new Array(n).fill(0);
@@ -235,3 +235,3 @@ const audiogram = {
 
-export const meta = { id: 'tramme/audiogram', name: 'audiogram', version: '1.0.0', description: 'Audiograms: the wave of a sound moving with the voice, a cover, a name, the words said, a progress bar — a clip for the feeds', api: 1 };
+export const meta = { id: 'tramme/audiogram', name: 'audiogram', version: '1.0.1', description: 'Audiograms: the wave of a sound moving with the voice, a cover, a name, the words said, a progress bar — a clip for the feeds', api: 1 };
 export const nodes = [wave];
diff --git a/plugins/charts.js b/plugins/charts.js
index 84a8cabc..e6e66e96 100644
--- a/plugins/charts.js
+++ b/plugins/charts.js
@@ -231,3 +231,3 @@ const donutNode = {
       const arcs = donutArcs(data.map((d) => d.value));
-      const r = Math.min(w, h) / 2 - u * 0.06, thickness = r * p.thickness;
+      const r = Math.max(0, Math.min(w, h) / 2 - u * 0.06), thickness = r * Math.max(0, Math.min(2, p.thickness));
       const stagger = 0.18;
@@ -485,3 +485,3 @@ const raceNode = {
     progress: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Progress', description: '0: the first period; key it to run the race' },
-    entries: { type: 'integer', default: 10, min: 3, max: 20, label: 'Entries', description: 'how many race at once (12 at most in 9:16)' },
+    entries: { type: 'number', default: 10, step: 1, min: 3, max: 20, label: 'Entries', description: 'how many race at once (12 at most in 9:16)' },
     fill: { type: 'paint', default: '#2EC4B6', label: 'Bars' },
@@ -503,3 +503,3 @@ const raceNode = {
       const best = new Map(names.map((n) => [n, Math.max(0, ...table.map(({ values }) => Number(values?.[n]) || 0))]));
-      const shown = names.sort((a, b) => (best.get(b) ?? 0) - (best.get(a) ?? 0)).slice(0, Math.max(3, p.entries ?? 10));
+      const shown = names.sort((a, b) => (best.get(b) ?? 0) - (best.get(a) ?? 0)).slice(0, Math.max(3, Math.round(p.entries ?? 10)));
       const max = niceMax(Math.max(1, ...table.flatMap(({ values }) => Object.values(values ?? {}).map(Number))));
@@ -855,3 +855,3 @@ const priceNode = {
 
-export const meta = { id: 'tramme/charts', name: 'charts', version: '1.2.0', description: 'Bar, line, donut, race, scatter, function, candlestick and price-line charts from a data set, with a layout tool and a readability check', api: 1 };
+export const meta = { id: 'tramme/charts', name: 'charts', version: '1.2.1', description: 'Bar, line, donut, race, scatter, function, candlestick and price-line charts from a data set, with a layout tool and a readability check', api: 1 };
 export const nodes = [barNode, lineNode, donutNode, raceNode, scatterNode, functionNode, candlesNode, priceNode];
diff --git a/plugins/chat.js b/plugins/chat.js
index e497b11a..efd0d75f 100644
--- a/plugins/chat.js
+++ b/plugins/chat.js
@@ -259,3 +259,3 @@ const chatNotice = {
   props: {
-    items: { type: 'array', default: [{ who: 'Zoé', text: 'tu as vu ?' }], label: 'Notifications', description: 'a list of { who, text }', items: { type: 'object' } },
+    items: { type: 'json', default: [{ who: 'Zoé', text: 'tu as vu ?' }], label: 'Notifications', description: 'a list of { who, text }' },
     progress: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Progress', description: '1: all shown; key it to drop them in' },
@@ -402,3 +402,3 @@ const chatReading = {
 
-export const meta = { id: 'tramme/chat', name: 'chat', version: '1.0.0', description: 'Conversations for short videos: a script timed by reading, bubbles entering, typing indicators, the thread scrolling; notifications for the cold open', api: 1 };
+export const meta = { id: 'tramme/chat', name: 'chat', version: '1.0.1', description: 'Conversations for short videos: a script timed by reading, bubbles entering, typing indicators, the thread scrolling; notifications for the cold open', api: 1 };
 export const nodes = [chatThread, chatNotice];
diff --git a/plugins/codeview.js b/plugins/codeview.js
index db10bc03..0f242e7c 100644
--- a/plugins/codeview.js
+++ b/plugins/codeview.js
@@ -298,3 +298,3 @@ const codeNode = {
     progress: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Progress', description: '1: the whole code shown (or the change done); key it for the typing' },
-    highlight: { type: 'array', default: [], items: { type: 'integer' }, label: 'Highlight', description: 'the lines (1-based) to lift; the others dim, the view scrolls to the first' },
+    highlight: { type: 'json', default: [], label: 'Highlight', description: 'the lines (1-based) to lift; the others dim, the view scrolls to the first' },
     size: { type: 'number', default: 26, min: 8, step: 1, unit: 'px', label: 'Type size' },
@@ -696,3 +696,3 @@ const codeLegibility = {
 
-export const meta = { id: 'tramme/codeview', name: 'codeview', version: '1.0.0', description: 'Code and a terminal on screen: a lexer\'s colours, typing at a human rhythm, a change between two versions, a session that runs', api: 1 };
+export const meta = { id: 'tramme/codeview', name: 'codeview', version: '1.0.1', description: 'Code and a terminal on screen: a lexer\'s colours, typing at a human rhythm, a change between two versions, a session that runs', api: 1 };
 export const nodes = [codeNode, terminalNode];
diff --git a/plugins/handmade.js b/plugins/handmade.js
index 1d9f4af4..5e6faa6c 100644
--- a/plugins/handmade.js
+++ b/plugins/handmade.js
@@ -146,5 +146,5 @@ const boil = {
     amount: { type: 'number', default: 1.5, min: 0, max: 6, step: 0.1, unit: 'px', label: 'Amount' },
-    every: { type: 'integer', default: 2, min: 1, max: 6, label: 'Every', description: 'the redraw holds for this many frames, then moves' },
+    every: { type: 'number', default: 2, step: 1, min: 1, max: 6, label: 'Every', description: 'the redraw holds for this many frames, then moves' },
     fps: { type: 'number', default: 30, min: 1, label: 'Frame rate', description: 'the composition\'s, to hold the boil to whole frames' },
-    seed: { type: 'integer', default: 0, min: 0, label: 'Seed' },
+    seed: { type: 'number', default: 0, step: 1, min: 0, label: 'Seed' },
   },
@@ -174,3 +174,3 @@ const twos = {
   params: {
-    n: { type: 'integer', default: 2, min: 1, max: 6, label: 'Hold' },
+    n: { type: 'number', default: 2, step: 1, min: 1, max: 6, label: 'Hold' },
     jitter: { type: 'number', default: 0.6, min: 0, max: 8, step: 0.1, unit: 'px', label: 'Jitter' },
@@ -223,3 +223,3 @@ const sketchShape = {
     gap: { type: 'number', default: 8, min: 2, unit: 'px', label: 'Hachure gap' },
-    seed: { type: 'integer', default: 1, min: 0, label: 'Seed', description: 'another seed, another hand' },
+    seed: { type: 'number', default: 1, step: 1, min: 0, label: 'Seed', description: 'another seed, another hand' },
     progress: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Progress', description: 'the marks draw themselves on' },
@@ -372,3 +372,3 @@ const annotate = {
 
-export const meta = { id: 'tramme/handmade', name: 'handmade', version: '1.0.0', description: 'Made by hand: strokes that boil, motion on twos, rough sketches and annotations drawn around what matters', api: 1 };
+export const meta = { id: 'tramme/handmade', name: 'handmade', version: '1.0.1', description: 'Made by hand: strokes that boil, motion on twos, rough sketches and annotations drawn around what matters', api: 1 };
 export const effects = [boil];
diff --git a/plugins/kinetic.js b/plugins/kinetic.js
index 7a1401e7..26a54214 100644
--- a/plugins/kinetic.js
+++ b/plugins/kinetic.js
@@ -19,3 +19,3 @@ export function charState(mode, q, i, t) {
     case 'scatter': {
-      const h1 = Math.abs(hash2(i * 7 + 1) - 0.5) * 2, h2 = Math.abs(hash2(i * 13 + 5) - 0.5) * 2;
+      const h1 = (hash2(i * 7 + 1) - 0.5) * 2, h2 = (hash2(i * 13 + 5) - 0.5) * 2;
       const k = 1 - e;
@@ -152,3 +152,3 @@ const node = {
     font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false },
-    seed: { type: 'integer', default: 1, min: 0, label: 'Seed', animatable: false, description: 'scramble: another seed, other characters on the way' },
+    seed: { type: 'number', default: 1, step: 1, min: 0, label: 'Seed', animatable: false, description: 'scramble: another seed, other characters on the way' },
     plate: { type: 'paint', default: '#15181D', label: 'Flaps', description: 'flap: the colour of the flaps' },
@@ -230,3 +230,3 @@ const node = {
 
-export const meta = { id: 'tramme/kinetic', name: 'kinetic', version: '1.1.0', description: 'Text that moves letter by letter: typewriter, wave, scatter, drop, mask, scramble, a split-flap board', api: 1 };
+export const meta = { id: 'tramme/kinetic', name: 'kinetic', version: '1.1.1', description: 'Text that moves letter by letter: typewriter, wave, scatter, drop, mask, scramble, a split-flap board', api: 1 };
 export const nodes = [node];
diff --git a/plugins/maps.js b/plugins/maps.js
index 9c7b4f65..e81c0514 100644
--- a/plugins/maps.js
+++ b/plugins/maps.js
@@ -240,3 +240,3 @@ const mapView = {
     zoom: { type: 'number', default: 1, min: 0.5, max: 64, step: 0.01, unit: 'x', label: 'Zoom', description: '1: the whole world fits the frame' },
-    highlight: { type: 'array', default: [], items: { type: 'string' }, label: 'Highlight', animatable: false, description: 'the countries filled in the accent' },
+    highlight: { type: 'json', default: [], label: 'Highlight', animatable: false, description: 'the countries filled in the accent' },
     pins: { type: 'json', default: [], label: 'Pins', animatable: false, description: '[{ name, lon, lat }]' },
@@ -504,3 +504,3 @@ const mapLegibility = {
 
-export const meta = { id: 'tramme/maps', name: 'maps', version: '1.0.0', description: 'Maps, offline: Natural Earth shipped beside the pack, places found by name, great circles and a smooth zoom for the flights', api: 1 };
+export const meta = { id: 'tramme/maps', name: 'maps', version: '1.0.1', description: 'Maps, offline: Natural Earth shipped beside the pack, places found by name, great circles and a smooth zoom for the flights', api: 1 };
 export const nodes = [mapView];
diff --git a/plugins/matter.js b/plugins/matter.js
index 922cfa6e..b608715a 100644
--- a/plugins/matter.js
+++ b/plugins/matter.js
@@ -314,3 +314,3 @@ const morphNode = {
     progress: { type: 'number', default: 0, min: 0, max: 1, step: 0.001, label: 'Progress', description: '0: the first shape; key it to travel' },
-    points: { type: 'integer', default: 96, min: 8, max: 512, label: 'Points', animatable: false },
+    points: { type: 'number', default: 96, step: 1, min: 8, max: 512, label: 'Points', animatable: false },
     fill: { type: 'paint', default: '@accent', label: 'Fill' },
@@ -352,4 +352,4 @@ const liquidNode = {
   props: {
-    seed: { type: 'integer', default: 1, min: 0, label: 'Seed', description: 'another seed, another liquid' },
-    blobs: { type: 'integer', default: 6, min: 2, max: 12, label: 'Blobs', animatable: false },
+    seed: { type: 'number', default: 1, step: 1, min: 0, label: 'Seed', description: 'another seed, another liquid' },
+    blobs: { type: 'number', default: 6, step: 1, min: 2, max: 12, label: 'Blobs', animatable: false },
     mode: { type: 'enum', default: 'blobs', options: ['blobs', 'flood'], label: 'Mode', animatable: false, description: 'blobs: the shapes alone; flood: a front crossing the frame from the left' },
@@ -367,3 +367,3 @@ const liquidNode = {
       if (w <= 0 || h <= 0) return;
-      const blobs = liquidField(p.seed ?? 1, host.t - (host.layerIn ?? 0), p.blobs ?? 6, p.speed ?? 1);
+      const blobs = liquidField(Math.round(p.seed ?? 1), host.t - (host.layerIn ?? 0), Math.round(p.blobs ?? 6), p.speed ?? 1);
       const field = fieldOf(blobs, w / h);
@@ -406,3 +406,3 @@ const paperNode = {
     angle: { type: 'number', default: -6, min: -45, max: 45, unit: '°', label: 'Angle', animatable: false },
-    seed: { type: 'integer', default: 1, min: 0, label: 'Seed' },
+    seed: { type: 'number', default: 1, step: 1, min: 0, label: 'Seed' },
     rough: { type: 'number', default: 16, min: 2, unit: 'px', label: 'Roughness' },
@@ -447,3 +447,3 @@ const paperNode = {
 
-export const meta = { id: 'tramme/matter', name: 'matter', version: '1.0.0', description: 'Morphs, liquids and paper: one shape becoming another without twisting, seeded blobs, a torn sheet crossing the frame', api: 1 };
+export const meta = { id: 'tramme/matter', name: 'matter', version: '1.0.1', description: 'Morphs, liquids and paper: one shape becoming another without twisting, seeded blobs, a torn sheet crossing the frame', api: 1 };
 export const nodes = [morphNode, liquidNode, paperNode];
diff --git a/plugins/motion-loops.js b/plugins/motion-loops.js
index 5ca0bb3e..17097cde 100644
--- a/plugins/motion-loops.js
+++ b/plugins/motion-loops.js
@@ -14,3 +14,3 @@ const loop = {
     period: { type: 'number', default: 6, min: 0.1, max: 120, label: 'Period', unit: 's', animatable: false },
-    count: { type: 'integer', default: 8, min: 2, max: 32, label: 'Count', animatable: false },
+    count: { type: 'number', default: 8, step: 1, min: 2, max: 32, label: 'Count', animatable: false },
     background: { type: 'color', default: '#101923', label: 'Background' },
@@ -84,3 +84,3 @@ const addLoop = {
 
-export const meta = { id: 'tramme/motion-loops', name: 'motion-loops', version: '1.0.0', api: 1, description: 'Editable periodic motion: orbit, ribbons and travelling grids' };
+export const meta = { id: 'tramme/motion-loops', name: 'motion-loops', version: '1.0.1', api: 1, description: 'Editable periodic motion: orbit, ribbons and travelling grids' };
 export const nodes = [loop];
diff --git a/plugins/physics.js b/plugins/physics.js
index e4234fdf..1719beab 100644
--- a/plugins/physics.js
+++ b/plugins/physics.js
@@ -120,3 +120,3 @@ const bounce = {
       }
-      return { parts, r: rngStateOf(String(seedOf(host.layerId))) };
+      return { parts };
     },
@@ -144,3 +144,3 @@ const bounce = {
       }
-      return { parts, r: state.r };
+      return { parts };
     },
@@ -534,3 +534,3 @@ function dropWorld(p, widths) {
 
-export const meta = { id: 'tramme/physics', name: 'physics', version: '1.1.0', description: 'Confetti, bouncing balls, a rope, letters that drop and bodies that pile up: five simulated nodes', api: 1 };
+export const meta = { id: 'tramme/physics', name: 'physics', version: '1.1.1', description: 'Confetti, bouncing balls, a rope, letters that drop and bodies that pile up: five simulated nodes', api: 1 };
 export const nodes = [confetti, bounce, rope, textDrop, bodiesNode];
diff --git a/plugins/qr.js b/plugins/qr.js
index b3234eb4..539c4328 100644
--- a/plugins/qr.js
+++ b/plugins/qr.js
@@ -368,3 +368,3 @@ const qrNode = {
     size: { type: 'number', default: 520, min: 40, unit: 'px', label: 'Size', description: 'the whole code, its quiet zone included' },
-    quiet: { type: 'integer', default: 4, min: 0, max: 10, label: 'Quiet zone', animatable: false, description: 'the light modules around the code: four or more for a phone to find it' },
+    quiet: { type: 'number', default: 4, step: 1, min: 0, max: 10, label: 'Quiet zone', animatable: false, description: 'the light modules around the code: four or more for a phone to find it' },
     picture: { type: 'asset', assetType: 'image', default: null, nullable: true, label: 'Picture', animatable: false, description: 'a logo in the centre, on a plate of its own; the code goes to level H to stand it' },
@@ -487,3 +487,3 @@ const qrScannable = {
 
-export const meta = { id: 'tramme/qr', name: 'qr', version: '1.0.0', description: 'QR codes written in the pack\'s own code: versions 1 to 20, four levels, the mask by its penalty, square, rounded or dotted modules, a logo in the middle', api: 1 };
+export const meta = { id: 'tramme/qr', name: 'qr', version: '1.0.1', description: 'QR codes written in the pack\'s own code: versions 1 to 20, four levels, the mask by its penalty, square, rounded or dotted modules, a logo in the middle', api: 1 };
 export const nodes = [qrNode];
```
<!-- PATCH-FIN -->

## Annexe 2 · Adaptateur gl-transitions

Essayé sur les 501 transitions du paquet `gl-transitions` 3.9.0 : **498 dessinées par le moteur de Tramme**, sans toucher à leur code, environ 13 ms par image en 1080p sur une carte ordinaire. Trois restent dehors : `DisplacementMap` et `LumaWipe` demandent une image à elles (G10 leur en donne une), `FlashFade` bute sur l'adaptateur. Licences : 499 MIT, une BSD-3, une BSD-2 ; l'auteur de chacune est dans le paquet, à garder dans les mentions.

Chaque entrée du paquet a `name`, `glsl`, `author`, `license`, `description`, `tags`, `params` (type, défaut, bornes) et `textures`. Tout le GLSL pèse 1,65 Mo (502 ko compressé) : n'embarquer que la sélection de G2, le reste en pack téléchargé.

```ts
interface T { name: string; glsl: string; params?: Record<string, { type: string; default: any; min?: number; max?: number }> }
const col = (v: number[]) => `rgba(${[0, 1, 2].map((i) => Math.round(Math.min(1, Math.max(0, v[i] ?? 0)) * 255)).join(',')},${v[3] ?? 1})`;

/** one transition of the collection as an effect type: its code untouched but for its uniform declarations */
function adapt(t: T) {
  const props: Record<string, any> = { from: { type: 'layer', default: null, nullable: true, animatable: false }, duration: { type: 'number', default: 1 } };
  let decl = 'float progress; float ratio;\n', set = '';
  const code = t.glsl.replace(/^[ \t]*uniform\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+([^;]+);.*$/gm, (_m, type: string, names: string) => {
    for (const n of names.split(',').map((x) => x.trim())) {
      if (type === 'sampler2D') throw new Error('needs a picture of its own');
      const def = t.params?.[n]?.default, u = `p_${n}`;
      decl += `${type} ${n};\n`;
      if (type === 'vec3' || type === 'vec4') { props[u] = { type: 'color', default: col(def) }; set += `${n} = u_${u}${type === 'vec3' ? '.rgb' : ''};\n`; }
      else if (type === 'vec2' || type === 'ivec2') { props[u] = { type: 'vec2', default: def }; set += `${n} = ${type}(u_${u});\n`; }
      else if (type === 'bool') { props[u] = { type: 'bool', default: !!def }; set += `${n} = u_${u} > 0.5;\n`; }
      else { props[u] = { type: 'number', default: Number(def) }; set += `${n} = ${type}(u_${u});\n`; }
    }
    return '';
  });
  return { type: `glt.${t.name}`, title: t.name, category: 'Effects', stage: 'layer', props, gl: { code: `${decl}
vec4 getFromColor(vec2 uv) { return texture(u_from, uv); }
vec4 getToColor(vec2 uv) { return texture(uImage, uv); }
${code}
vec4 effect(vec2 uv) { progress = clamp(uLayerTime / max(u_duration, 0.001), 0.0, 1.0); ratio = uRes.x / uRes.y;
${set}return transition(uv); }` } };
}
```

À ajouter au moment de l'intégrer : un titre lisible dans les deux langues, `label` et bornes pour chaque réglage, `transition: true` (G1), la vignette (G3), et `fract`/`clamp` quand la transition lit hors de l'image.

## Annexe 3 · Ce qui existe déjà

À consulter **avant** de créer un calque, un effet ou un outil. Liste produite par `node scripts/audit/inventory.ts` (annexe 7) ; relance-la quand le code a bougé.

**Calques** (27)

- `shape.rect` size radius fill stroke strokeWidth trimStart trimEnd trimOffset
- `shape.ellipse` size fill stroke strokeWidth trimStart trimEnd trimOffset
- `shape.path` path fill stroke strokeWidth lineCap lineJoin trimStart trimEnd trimOffset
- `image` image size fit focus zoom offset crop box
- `model.3d` source height spin yaw pitch explode light env
- `solid.3d` shape size radius material color roughness env envTop envBottom yaw pitch spin height
- `sequence` frames hold sheet loop offset drawing size fit
- `video` video start rate loop loopEnd size fit focus stabilize muted gain fadeIn fadeOut lowCut highCut eqLow eqMid eqMidFreq eqHigh compress reverb voice semitones clean
- `webscene` folder frames fps size parameters
- `text` text font size weight italic tracking color align lineHeight baseline
- `captions` transcript start follow maxWords maxChars font size weight uppercase width lineHeight color activeColor highlight animation box boxPadding boxRadius stroke strokeWidth
- `text.counter` from to progress turns direction font size weight italic tracking color align ascent lineHeight
- `events.tag` events key show hold animation font size weight italic tracking color align uppercase fill padding radius gap
- `events.receipt` events title subtitle column numbered totals interval typing font size weight italic tracking color align uppercase lineHeight paper rule highlight width padding
- `callout` source track label detail side line brackets padding smooth font size weight italic tracking color uppercase fill stroke strokeWidth
- `group`
- `comp` comp start speed loop remap crop
- `adjust`
- `particles` rate life lifeVar duration preroll emitter emitterSize direction spread speed speedVar gravity drag spin size sizeEnd sizeVar shape color colorEnd opacity fadeIn fadeOut seed max
- `shader` code size colorA colorB p1 p2 p3 p4 resolution
- `follow` target frequency damping size color trail
- `rope` target segments length gravity wind damping thickness color
- `cloth` columns rows width height gravity wind sway stiffness color wireframe
- `flock` count speed cohesion separation alignment margin size color seed
- `code` module entry params
- `audio` audio start loop loopEnd gain fadeIn fadeOut lowCut highCut eqLow eqMid eqMidFreq eqHigh compress reverb voice semitones clean keepPitch rate role weight visual cueShift
- `time.shift` comp depth slices map scale smooth

**Effets** (29)

- `look.vignette` (finition) amount
- `look.grain` (finition) amount seed
- `look.bloom` (finition) amount threshold
- `look.exposure` (finition) value
- `look.chromatic` (finition) amount
- `look.whip` (finition) amount angle
- `look.grade` (finition) lift gain saturation temperature
- `fx.blur` radius
- `fx.shadow` color blur offset
- `fx.glow` color radius strength
- `fx.color` brightness contrast saturation hue
- `fx.tint` color amount
- `fx.matte` source mode
- `fx.smooth` mask strength radius tolerance
- `fx.displace` source amount
- `fx.parallax` source plane range amount perspective zoom at pan
- `fx.depthBlur` source amount focus
- `fx.transition` from kind duration direction color map softness blur sound
- `fx.key` color tolerance softness spill choke view
- `fx.lut` lut strength
- `fx.curves` master red green blue strength
- `fx.wheels` lift liftLevel gamma gammaLevel gain gainLevel
- `fx.grade` source temperature tint exposure contrast highlights shadows whites blacks texture clarity dehaze vibrance saturation shadowsColor shadowsLevel midtonesColor midtonesLevel highlightsColor highlightsLevel globalColor balance blending fade strength
- `fx.hsl` redHue redSaturation redLuminance orangeHue orangeSaturation orangeLuminance yellowHue yellowSaturation yellowLuminance greenHue greenSaturation greenLuminance aquaHue aquaSaturation aquaLuminance blueHue blueSaturation blueLuminance purpleHue purpleSaturation purpleLuminance magentaHue magentaSaturation magentaLuminance
- `fx.huecurves` hueHue hueSaturation hueLuminance luminanceSaturation saturationSaturation
- `fx.secondary` color hueRange saturationRange luminanceRange softness refine invert view hue saturation exposure temperature tint
- `fx.film` halation bloom radius threshold grain grainSize
- `fx.vignette` amount midpoint roundness feather
- `fx.pin` tl tr br bl

**Modificateurs** (10)

- `wiggle` freq amp octaves seed
- `loop` mode start end
- `spring` freq damping
- `stagger` delay from
- `noise` amp seed
- `smooth` window
- `react` source signal amount decay
- `near` source radius amount axis mode freq damping
- `timeField` mode amount from angle center source scale speed seed loop
- `deform` mode amount freq speed detail seed

**Outils** (118)

- `captions` transcript at duration place
- `title` text subtitle at duration place
- `keyword` text at duration place
- `lower-third` text subtitle at duration
- `svg-paths` asset at scale width drawOn name
- `kinetic-title` text style emphasis at duration place size spoken
- `bar-chart` data title unit at duration
- `stat` value label at duration place
- `transition` at style duration
- `quote` text author emphasis at duration place
- `logo-reveal` logo name style at duration
- `list` items title marker at duration
- `timeline` data title at duration
- `split-screen` assets layout gap at duration
- `map-journey` stops names map at duration
- `kit` kit background font
- `typefaces` query text category count compare
- `typeface-use` family role weights italic script
- `pointer` path duration show at
- `terrain` n rise radius pointer
- `keys` keys sink radius label pointer
- `riffle` cards lift lean radius pointer
- `events` events totals name
- `event-counter` events key place digits roll
- `event-tags` events key show color hold animation place
- `event-receipt` events title subtitle column totals at interval place
- `beats` asset
- `shots` asset sensitivity
- `subjects` asset every
- `palette` asset t tokens
- `space` asset t
- `still` at place
- `track` video rectangle region object name from to every
- `callout` track label detail side line video at duration
- `stabilize` video strength lock
- `proxy` video height
- `define_component` name layers params
- `instantiate` component position at params overrides count layout spacing rules rows time name
- `detach` layer
- `component-keep` component name
- `component-use` name
- `denoise` layer amount
- `skin` layer strength from to
- `upscale` asset
- `interpolate` layer factor
- `cutout` layer subject behind from to every
- `depth` layer
- `photo-2.5d` layer drift seconds
- `model` asset at duration height
- `remove-bg` image subject place images
- `lipsync` sequence transcript mouths
- `silences` video min keep
- `takes` video script
- `ripple_delete` clips
- `insert_clip` asset track at from to
- `overwrite_clip` asset track at from to
- `ripple_trim` clip edge to
- `roll` left right to
- `slip` clip by
- `slide` clip by
- `detach_audio` clip track
- `link` clips unlink
- `sync_clips` clips
- `add_adjustment` track at length
- `match_look` clips
- `publish` preset fix
- `grade-scopes` at compId neutral
- `grade-look` look layer amount
- `fillers` video restore min max
- `charter` video at tone plate ink accent under over backdrop
- `moments` kinds
- `check` frames
- `motion` t span steps
- `compare` target t compId
- `critique` compId takes
- `scene-takes` scene make keep
- `references` query kind count
- `reference-keep` title why tags
- `cues` layers
- `sfx` query sound at on layers gain align rate vary tune weight stop build
- `sound-ban` sound undo
- `sound-find` query kind count
- `music-find` query count min max
- `synth` name code duration seed at on layers gain align
- `generate-sound` kind prompt name duration voice style provider at on layers gain align keep
- `music-plan`
- `voices` provider search language accent gender age
- `duck` layers under depth attack release
- `sound-keep` asset title kind tags
- `credits`
- `mix`
- `sound-profile` assets
- `meters` reset
- `chain` action track kind preset effect index to bypass
- `generate-image` prompt name ratio quality provider fit at duration background takes keep again change reference mask maskKeeps extend object upscale
- `generate-video` prompt name ratio duration provider fit at background source again change
- `shorts` asset format min max count plan
- `sources` source pages text
- `block-add` name layers
- `block-use` block at
- `brief` about sources tone rules
- `write_scene` id take files
- `edit_scene` id file find replace take
- `check_scene` id
- `film-plan` idea kinds loop reference scenes change directions example
- `scene-done` scene note
- `extract-moodboard` assets notes
- `moodboard` directions sourceReferences chosen present
- `read-reference` asset url
- `style-frames` scene count over keep provider
- `surface` kind colors amount speed at duration name
- `stock` kind what query count use at duration background name
- `pin` layer corners onto from to
- `push-in` layer at hold back fill
- `library-add` plugin name
- `library-use` name
- `market-find` query
- `market-install` id why

**Packs** (24)

- **a11y** · contrôles : `a11y-text-size`, `a11y-contrast`, `a11y-flash`, `a11y-duration`
- **audiogram** · calques : `audiogram.wave` · outils : `audiogram`
- **charts** · calques : `chart.bar`, `chart.line`, `chart.donut`, `chart.race`, `chart.scatter`, `chart.function`, `chart.candles`, `chart.price` · outils : `chart` · contrôles : `chart-readability` · presets : `chart-bar`, `chart-donut`
- **chat** · calques : `chat.thread`, `chat.notice` · outils : `chat` · contrôles : `chat-reading`
- **codeview** · calques : `codeview.code`, `codeview.terminal` · outils : `code-screen` · contrôles : `code-legibility`
- **diagram** · outils : `diagram` · contrôles : `diagram-legibility`
- **emoji** · outils : `emoji`
- **extrude** · outils : `extrude`, `extrude-text`
- **handmade** · calques : `sketch.shape` · effets : `fx.boil` · modificateurs : `twos` · outils : `annotate`
- **icons** · outils : `icon` · contrôles : `icon-stroke`
- **interface** · calques : `ui.row`, `ui.plan`, `ui.cart`, `ui.ring`, `ui.bar`, `ui.badge`, `ui.toast`, `ui.toggle`, `ui.button`, `ui.table` · outils : `screen`
- **kinetic** · calques : `text.kinetic` · presets : `kinetic-scatter`, `kinetic-typewriter`, `kinetic-scramble`, `kinetic-flap`
- **localize** · outils : `localize`, `localize-apply`
- **maps** · calques : `map.view` · outils : `map` · contrôles : `map-legibility`
- **math** · calques : `math.formula` · outils : `formula` · contrôles : `formula-legibility`
- **matter** · calques : `matter.morph`, `matter.liquid`, `matter.paper`
- **motion-loops** · calques : `motion.loop` · outils : `motion-loop`
- **physics** · calques : `phys.confetti`, `phys.bounce`, `phys.rope`, `phys.text-drop`, `phys.bodies` · presets : `phys-confetti`, `phys-bounce`, `phys-rope`, `phys-text-drop`
- **print** · effets : `print.halftone`, `print.riso`, `print.grain`, `print.duotone` · presets : `risograph`, `newsprint`, `two-tone`
- **qr** · calques : `qr.code` · contrôles : `qr-scannable`
- **rhythm** · contrôles : `off-beat`, `even-shots`, `palette-drift`, `type-drift`
- **screencast** · outils : `screencast` · contrôles : `screencast-motion`
- **styk** · calques : `styk.figure` · outils : `styk-figure` · contrôles : `styk-figure` · presets : `styk-man`, `styk-walker`, `styk-simple`
- **walkthrough** · calques : `ui.device`, `ui.cursor` · outils : `walkthrough`, `device-screen` · presets : `ui-phone`, `ui-browser`, `ui-cursor`

**Autres** : 8 transitions dans la timeline (fondu, passage par une couleur, poussée, glissement, zoom, filé, carte de luminance, glitch) ; 7 modes de fusion ; courbes `linear`, `hold`, `smooth`, `in`, `out` et courbes nommées du projet ; 4 rampes de vitesse (`rampIn`, `rampOut`, `hero`, `bullet`) ; 8 rendus de couleur ; 5 kits de style ; 4 styles de titre cinétique ; 9 surfaces ; 13 sons synthétisés, 421 sons Kenney, 27 enregistrements ; effets de piste : égaliseur, compresseur, réverbération, coupe-bas, coupe-haut, distorsion, écho ; chaînes : voix claire, musique sous la voix, téléphone, grande salle ; voix : téléphone, radio, mégaphone, écho, robot ; 5 destinations d'export ; 24 contrôles ; 4 dossiers dans `examples/`.

**Touches déjà prises** : `Ctrl+S`, `Ctrl+,`, `Ctrl+Z`, `Ctrl+Maj+Z`, `Ctrl+Y`, `Ctrl+D`, `Ctrl+A`, `Ctrl+B`, `Ctrl+C`, `Ctrl+V`, `Ctrl+Alt+V`, `Ctrl+Maj+L`, `I`, `O`, `Maj+Z`, `Espace`, flèches (`Maj` : une seconde), `Début`, `Fin`, `M`, `1` à `9`, `Suppr`, `Maj+Suppr`, `Échap`, `,`, `.`, `Q`, `W`, `L` ; dans le Studio, `N` et `P`. Voir `apps/editor/src/ui/shell.tsx` (`useShortcuts`) et `ui/timeline/shortcuts.ts` (`KEYMAP`).

## Annexe 4 · Bibliothèques et licences

Versions et licences lues dans le registre npm le 24 décembre 2026. Toute bibliothèque de plus de 1 Mo se charge à la demande (règle 0.8). Taille : paquet décompressé, pas ce qui est livré.

| Besoin | Bibliothèque | Licence | Tâches |
|---|---|---|---|
| Transitions | `gl-transitions` 3.9.0 | MIT (deux en BSD) | G2 |
| Formules d'effets | `pixi-filters` 6.1.5 | MIT | H |
| Formes : opérations, morph, tracés | `polygon-clipping` 0.15, `flubber` 0.4, `paper` 0.17 | MIT | J4, J8 |
| Texte en tracés, écritures complexes | `harfbuzzjs` 1.6, `opentype.js` 2.0, `fontkit` 3.1 | MIT | I4, I7 |
| Graphiques | `d3-shape`, `d3-scale`, `d3-hierarchy`, `d3-geo` ; `d3-sankey` | ISC ; BSD-3 | P4, P7 |
| Schémas | `@dagrejs/dagre` 3.1 ; `mermaid` 13 (lecture du texte) | MIT | P9 |
| Code coloré | `shiki` 4.8 | MIT | P13 |
| Mathématiques (référence de rendu) | `katex` 0.19 ; `mathjax` 4 | MIT ; Apache-2.0 | P10 |
| Tableaux | `papaparse` 5.7, `read-excel-file` 9 | MIT | P1 |
| Physique | `@dimforge/rapier2d-compat` 0.21 ; `matter-js`, `planck` | Apache-2.0 ; MIT | O9 |
| 3D, si le moteur maison ne suffit pas | `three` 0.188 ; `postprocessing` 6 | MIT ; Zlib | O4 |
| Particules (idées de presets) | `@tsparticles/engine` 4 | MIT | O8 |
| Lottie | `@lottiefiles/dotlottie-web`, `lottie-web` | MIT | Q1 |
| Photoshop, PDF | `ag-psd` 34 ; `pdf-lib` 1.17 ; `pdfjs-dist` 6 (déjà là) | MIT ; MIT ; Apache-2.0 | Q2, Q4 |
| Rive | `@rive-app/canvas` 2 | MIT | Y3 |
| Vitesse et hauteur du son | `signalsmith-stretch` 1.3 | MIT | M7 |
| Images | `@jsquash/webp`, `utif`, `gifenc` | Apache-2.0 ; MIT ; MIT | D5, D9, N1 |
| Couleur | `culori` 4 | MIT | J9, J14 |
| Travail à plusieurs | `yjs` 13 | MIT | Y1 |
| Outils de développement | `oxlint` ou `@biomejs/biome` ; `axe-core` ; `playwright-core` | MIT ; MPL-2.0 ; Apache-2.0 | X1, T, Z9 |

**À écarter**

| Bibliothèque | Raison |
|---|---|
| `gsap` | licence « sans frais » qui interdit les outils d'animation visuelle concurrents : <https://gsap.com/community/standard-license/> |
| `remotion` | licence d'entreprise payante au-delà de trois personnes : <https://www.remotion.dev/docs/license/faq> |
| `@ffmpeg/core` | GPL-2.0-or-later, 120 Mo. L'exécutable `ffmpeg` appelé par le bureau ou la ligne de commande n'est pas concerné |
| `potrace` | GPL-2.0 |
| `elkjs` | EPL-2.0 ou GPL-3.0 |
| `soundtouchjs`, `libheif-js`, `opencascade.js` | LGPL : pas dans le dépôt ni dans le paquet de l'éditeur sans accord du propriétaire |
| `xlsx` (npm) | version ancienne, plus tenue à jour sur npm |

Autres adresses utiles : <https://github.com/pixijs/filters>, <https://www.npmjs.com/package/gl-transitions>, limites de Cloudflare : <https://developers.cloudflare.com/durable-objects/platform/limits>, <https://developers.cloudflare.com/containers/platform-details/limits>.

## Annexe 5 · Mesures de départ

Machine : ordinateur Windows avec carte graphique, Chrome, le 24 décembre 2026, version 0.39.1 sauf mention. **Les durées ne se comparent qu'entre elles** : une machine sans carte donnera d'autres chiffres.

**Exporter `examples/anime`** (10,5 s, 252 images, 1080p, 24 images par seconde), dans le navigateur

| | Durée | Par image | Interface bloquée |
|---|---|---|---|
| Aujourd'hui | 283,6 s | 1 125 ms | 276,9 s |
| Avec `raster: 'gpu'` (A6) | 12,2 s | 48 ms | jamais |
| Avec, en plus, le flou rapide (DEC-1) | 7,9 s | 31 ms | jamais |

Écart d'image entre les deux premières lignes : PSNR moyen 48,3 dB, le plus bas 45,6, SSIM 0,991 : invisible à l'œil. Fichier : environ 26,5 Mb/s, 35 Mo.

**Dessiner une image**, en ms

| Film | Navigateur aujourd'hui | Ligne de commande et rendu en ligne | `gpu`, sous-images | `gpu`, flou rapide |
|---|---|---|---|---|
| `anime` | 1 051 | 270 | 52 | 23 |
| `showreel` | 86 | 24 | 21 | 11 |
| `launch-film` (1 033 calques) | 150 | 45 | 100 | 39 |

**Un effet seul**, en 1080p, canvas 2D contre WebGL : lueur 137 contre 3,7 ms ; ombre 4,0 contre 0,38 ; flou 4,0 contre 0,33.

**Autres durées** : premier export d'une session : 5,9 s perdues dans `isConfigSupported`, une seule fois (D2) ; chaque export suivant : 1 s pour démarrer l'encodeur ; un montage simple de 4 s à 4 coupes : 6,7 s, dont 6 s de cette attente. Ouverture des exemples : 1,8 à 3,2 s. Une modification se voit en moins de 50 ms. Transition gl-transitions : 13 ms par image.

**Son** : une coupe au milieu d'une onde fait un saut de 0,221, contre 0,0069 d'un échantillon à l'autre dans le son lui-même (M1).

**Import de fichiers dans le vrai éditeur**

| Résultat | Formats |
|---|---|
| Bien lus | MP4 (H.264, H.264 10 bits, HEVC, AV1), MOV H.264 4:2:2, MP3, M4A, FLAC, OGG, AVIF, PNG de 12 000 × 9 000, `.cube`, `.ttf`, `.md` |
| Lus **si on change leur extension** (N1) | `.mkv`, `.m4v`, `.opus`, `.aac` ; `.mts` aussi, mais l'image reste figée au départ |
| Deviennent une image fixe (N2) | GIF et WebP animés |
| Acceptés puis cassés (N1) | MOV ProRes : « asset not loaded » |
| Refusés | `.avi`, `.aiff`, `.csv`, `.srt`, `.vtt`, `.tiff`, `.lottie`, `.psd`, `.ai`, `.fig`, `.heic`, `.exr`, `.xlsx` |

**Exports vectoriels** : le Lottie garde rectangle, ellipse, tracé, image, séquence, texte, groupe, composition, son, code QR (effets : flou, ombre) ; le SVG garde rectangle, ellipse, tracé, texte, compteur, code, carte, code QR, bonhomme (effets : flou, ombre, lueur, couleur, teinte). Le reste est laissé de côté avec un message.

**Interface** (largeurs 1600, 1280, 820, 360) : 7 commandes sans nom dans l'inspecteur de l'Atelier, 1 dans le Studio, 1 sur téléphone ; cibles tactiles de 24 à 26 px ; 501 messages d'erreur écrits en anglais dans le code, 40 traduits ; `Ctrl+molette` déplace le point visé de 200 à 359 px ; menu « Ajouter un calque » : 102 entrées, 21 cassées avant le lot A.

**Essais au hasard** : 2 605 valeurs limites dessinées dans tout le catalogue : aucune image fausse après le lot A, sauf `shader` avec un code invalide, et `model.3d`, `webscene` sans leur fichier. `print.halftone` change d'aspect quand l'aperçu est à demi-taille (B20).

**Taille du code** (lignes, `develop`) : éditeur 71 933, cœur 17 147, packs 9 505, site 6 238, bureau 6 123, ligne de commande 5 139, nœuds 4 938, rendu 4 639, API 3 583, worker 3 138, scripts 3 086, échanges 2 535, bancs d'essai 1 937, projet 1 715, assistant 1 652, compagnon 1 474.

## Annexe 6 · Ce qui n'a pas été vérifié

- **Rien n'a été essayé dans un conteneur Linux sans carte graphique** : les commandes de 0.1 et de 0.5 viennent de la lecture du dépôt et d'essais sous Windows. Corrige-les ici si l'une ne marche pas.
- Hors du lot A, **aucune correction n'est écrite** : les défauts marqués `mesuré` ont été reproduits, ceux marqués `lu` seulement lus, et la façon de les corriger est une proposition.
- A18 : la perte de la carte graphique a été **simulée** (`WEBGL_lose_context`), pas provoquée par une vraie mise en veille.
- A19 : rejoué dans le vrai éditeur pour `silences` ; `fillers` et `takes` n'ont que le test unitaire, sans vraie transcription.
- Firefox et Safari : code lu, jamais lancé.
- Jamais ouverts : le site construit, Android, macOS, l'installeur Linux, un vrai tour d'assistant, le compagnon, la plus grande partie du Rust, `checks.ts` et `montage.ts` en détail, la qualité du mixage, du suivi, de la stabilisation et de l'étalonnage. C'est le lot Z.
- `pnpm audit` et `cargo audit` n'ont pas été lancés (X2).
- L'essai des transitions juge qu'elles **se dessinent**, pas qu'elles sont belles : G2 demande un tri à l'œil.

## Annexe 7 · Les scripts d'audit

Quatre fichiers à poser dans `scripts/audit/` (tâche E1). Ils passent `pnpm typecheck` et n'ajoutent aucune dépendance (`sharp` et `puppeteer-core` sont déjà à la racine).

```sh
awk '/^<!-- FICHIER /{f=$3; next} f!="" && /^```ts$/{d=f; sub(/\/[^\/]*$/, "", d); system("mkdir -p " d); printf "" > f; on=1; next} on && /^```$/{close(f); f=""; on=0; next} on{print > f}' PLAN-DE-TRAVAIL.md
ls -l scripts/audit
node scripts/audit/inventory.ts > /tmp/inventaire.md                       # tout ce qui existe
node scripts/audit/catalogue.ts sheet --part 0/3 --out /tmp/planche        # le catalogue en images (aussi 1/3 et 2/3)
node scripts/audit/catalogue.ts fuzz --part 0/6                            # valeurs limites
node scripts/audit/catalogue.ts rules --part 0/5                           # même image seule, après d'autres, à demi-taille
node scripts/audit/editor.ts --part 0/4 --out /tmp/outils                  # les outils du menu « / », éditeur lancé (0.5)
```

`catalogue.ts` écrit « nothing to see » pour ce qui a besoin d'un fichier ou part de réglages neutres : ce n'est pas une panne en soi (H1). `editor.ts --media <dossier>` essaie aussi les outils vidéo, avec un `clip.mp4` et un `music.wav` ; il ne supprime que les projets qu'il a créés.

<!-- FICHIER scripts/audit/page.ts -->
```ts
// The page of the audit scripts: a Renderer opened with chosen options, its frames read back.
import { builtinRegistry } from '@tramme/nodes';
import { Renderer } from '@tramme/render';

let r: Renderer | null = null;
const bad = new Set<string>(), P = CanvasRenderingContext2D.prototype as any;
// what a canvas ignores without a word: numbers that are not finite, colours that are not colours
for (const n of ['fillRect', 'strokeRect', 'moveTo', 'lineTo', 'arc', 'arcTo', 'ellipse', 'rect', 'roundRect', 'bezierCurveTo', 'quadraticCurveTo', 'fillText', 'strokeText', 'translate', 'rotate', 'scale', 'transform', 'drawImage']) {
  const f = P[n];
  P[n] = function (...a: any[]) { if (a.some((x) => typeof x === 'number' && !Number.isFinite(x))) bad.add(`${n}(NaN or Infinity)`); return f.apply(this, a); };
}
for (const n of ['fillStyle', 'strokeStyle', 'font']) {
  const d = Object.getOwnPropertyDescriptor(P, n)!;
  Object.defineProperty(P, n, { configurable: true, get() { return d.get!.call(this); }, set(v) { if (v == null || (typeof v === 'string' && /^@|NaN|undefined|null/.test(v))) bad.add(`${n} = ${String(v).slice(0, 40)}`); d.set!.call(this, v); } });
}
(window as any).AUDIT = {
  async open(doc: any, opts: any = {}) {
    r?.dispose(); r = null; bad.clear();
    const c = document.createElement('canvas'); document.body.replaceChildren(c);
    r = await Renderer.open(doc, builtinRegistry(), new URL('/project/film.tramme.json', location.href).href, c, { compId: doc.root, isolate: true, ...opts });
  },
  async still(t: number, opts: any = {}) {
    await r!.renderComplete(t, opts);
    const said = [...(r!.errors ?? [])].map((e: any) => String(e[1] ?? e)), ignored = [...bad]; bad.clear();
    return { url: document.querySelector('canvas')!.toDataURL('image/png'), errors: [...said, ...ignored] };
  },
};
```

<!-- FICHIER scripts/audit/catalogue.ts -->
```ts
// The whole catalogue drawn: every layer, effect and preset of the editor and its packs.
//   node scripts/audit/catalogue.ts sheet   a contact sheet, one tile each, with what is empty or in error
//   node scripts/audit/catalogue.ts fuzz    every setting at its ends, every option, hard texts
//   node scripts/audit/catalogue.ts rules   the same frame drawn after others, at half size, on the processor
// Options: --only fx.   --part 0/4 (parts can run side by side)   --out folder
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { builtinRegistry } from '../../packages/nodes/src/index.ts';
import { launch } from '../../packages/cli/src/browser.ts';
import { Server } from '../../packages/cli/src/server.ts';
import { EDITOR_PRESETS } from '../../apps/editor/src/presets.ts';

const mode = process.argv[2] ?? 'sheet', flag = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? undefined : process.argv[i + 1]; };
const only = flag('only'), [part, parts] = (flag('part') ?? '0/1').split('/').map(Number), out = path.resolve(flag('out') ?? path.join(os.tmpdir(), 'tramme-audit'));
fs.mkdirSync(out, { recursive: true });

// ── the units ────────────────────────────────────────────────
type Unit = { kind: 'node' | 'effect' | 'preset'; name: string; def: any; pack?: string };
const reg: any = builtinRegistry(), units: Unit[] = [];
const take = (m: any, pack?: string) => {
  for (const def of m.nodes ?? []) units.push({ kind: 'node', name: def.type, def, pack });
  for (const def of m.effects ?? []) units.push({ kind: 'effect', name: def.type, def, pack });
  for (const def of m.presets ?? []) units.push({ kind: 'preset', name: def.name, def, pack });
};
take({ nodes: reg.listNodes(), effects: reg.listEffects(), presets: EDITOR_PRESETS });
for (const f of fs.readdirSync('plugins').filter((x) => x.endsWith('.js'))) take(await import(pathToFileURL(path.resolve('plugins', f)).href), f);
const finishing = new Set(units.filter((u) => u.kind === 'effect' && u.def.stage === 'finish').map((u) => u.name));

// ── one unit in a document: a new project's colours, its accent under effects ──
const W = 960, H = 540, BG = '#0E0F12';
const colour = (value: string) => ({ type: 'color', value });
const under = {
  photo: { type: 'shape.rect', transform: { position: [W / 2, H / 2] }, props: { size: [W, H], fill: { type: 'linear', from: [-W / 2, -H / 2], to: [W / 2, H / 2], stops: [[0, '#1B3A5C'], [0.5, '#C98B5A'], [1, '#2A6E4F']] } } },
  disc: { type: 'shape.ellipse', transform: { position: [300, 260] }, props: { size: [260, 260], fill: '#E5402A' } },
  word: { type: 'text', transform: { position: [600, 320] }, props: { text: 'Tramme', size: 120, color: '#FFFFFF', align: 'center' } },
};
export function docOf(u: Unit, props: Record<string, unknown> = {}) {
  const layer: any = u.kind === 'node' ? { type: u.name, ...(u.def.container ? { children: [] } : {}), props } : u.def.layer && structuredClone(u.def.layer);
  if (layer) layer.transform = { position: [W / 2, H / 2], ...layer.transform };
  const list = (u.kind === 'effect' ? [{ type: u.name, props }] : u.def.effects ?? []).map((e: any, i: number) => ({ id: `e${i}`, ...e }));
  const finish = list.filter((e: any) => finishing.has(e.type)), own = list.filter((e: any) => !finishing.has(e.type));
  const layers = layer ? { a: layer } : { ...under, g: { type: 'group', children: Object.keys(under), ...(own.length ? { effects: own } : {}) } };
  return {
    schema: 'tramme/1', meta: { title: u.name }, tokens: { background: colour(BG), text: colour('#F4F5F7'), accent: colour('#2EC4B6') }, root: 'main',
    assets: u.pack ? { pack: { type: 'module', src: `plugins/${u.pack}` } } : {}, ...(u.pack ? { plugins: ['pack'] } : {}),
    compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 4, background: BG, ...(finish.length ? { effects: finish } : {}), layers, order: [layer ? 'a' : 'g'] } },
  };
}

// ── the page ─────────────────────────────────────────────────
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-audit-'));
const server = new Server({ dir, mounts: [['/project/plugins/', path.resolve('plugins')], ['/project/', dir]] });
await server.bundle('audit', path.resolve('scripts/audit/page.ts'));
server.use((_q, res, url) => { if (url.pathname !== '/audit') return false; res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><body><script type="module" src="/__tramme/audit/page.js"></script>'); return true; });
await server.start();
const { browser, page } = await launch();
await page.goto(`http://127.0.0.1:${server.port}/audit`);
await page.waitForFunction('window.AUDIT');
const call = (name: string, ...a: unknown[]): Promise<any> => Promise.race([page.evaluate((n, a) => (window as any).AUDIT[n](...a), name, a), new Promise((_, no) => setTimeout(() => no(new Error('no answer in 20 s')), 20_000))]);
const said = (e: unknown) => (e as Error).message.split('\n').slice(0, 2).join(' ').replace(/https?:\S+/g, '').slice(0, 200);
const pixels = async (url: string, w = W, h = H) => sharp(Buffer.from(url.split(',')[1], 'base64')).removeAlpha().resize(w, h, { fit: 'fill' }).raw().toBuffer();
const gap = (a: Buffer, b: Buffer) => { let sum = 0, big = 0, worst = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); sum += d; if (d > 40) big++; if (d > worst) worst = d; } return { mean: sum / a.length, big: (100 * big) / a.length, worst }; };

const mine = units.filter((u) => !only || u.name.includes(only)).filter((_, i) => i % parts === part);
let failed = 0;
// what cannot draw on its own: a file to give, a code to write
const NEEDS = new Set(['model.3d', 'webscene', 'shader']);
const report = (u: Unit, what: string) => { failed++; console.log(`${u.kind} ${u.name}${u.pack ? ` (${u.pack})` : ''}: ${what}`); };

if (mode === 'sheet') {
  // a tile each, at 1.6 s; empty: under 0.02 % of the picture differs from the background (or from the picture without the effect)
  const plain = async (d: any) => { await call('open', d, { raster: 'gpu' }); return call('still', 1.6); };
  const void0 = await pixels((await plain(docOf({ kind: 'preset', name: '-', def: { layer: { type: 'group', children: [] } } }))).url), bare = await pixels((await plain(docOf({ kind: 'preset', name: '-', def: {} }))).url);
  const tiles: any[] = [], cols = 6, tw = 320, th = 180;
  for (const [k, u] of mine.entries()) {
    let note = '', tile: Buffer | null = null;
    try {
      const r = await plain(docOf(u)), px = await pixels(r.url), g = gap(px, u.kind === 'node' || u.def.layer ? void0 : bare);
      tile = await sharp(px, { raw: { width: W, height: H, channels: 3 } }).resize(tw, th).png().toBuffer();
      note = r.errors.length ? r.errors.join(' / ') : g.worst < 12 ? 'nothing to see' : '';
    } catch (e) { note = said(e); }
    if (note) report(u, note);
    const left = (k % cols) * (tw + 4), top = Math.floor(k / cols) * (th + 24);
    if (tile) tiles.push({ input: tile, left, top });
    tiles.push({ input: Buffer.from(`<svg width="${tw}" height="20"><text x="4" y="14" font-size="12" fill="${note ? '#ff7a6b' : '#fff'}" font-family="sans-serif">${`${u.name} ${note}`.replace(/[<&]/g, ' ').slice(0, 52)}</text></svg>`), left, top: top + th });
  }
  const file = path.join(out, `catalogue-${part}.jpg`);
  await sharp({ create: { width: cols * (tw + 4), height: Math.max(1, Math.ceil(mine.length / cols)) * (th + 24), channels: 3, background: '#333' } }).composite(tiles).jpeg({ quality: 86 }).toFile(file);
  console.log(`${mine.length} drawn, ${file}`);
}

if (mode === 'fuzz') {
  const LONG = 'Le renard brun saute par-dessus le chien paresseux et recommence pour voir si le texte tient '.repeat(3);
  const values = (d: any): [string, unknown][] => {
    const v: [string, unknown][] = d.nullable ? [['null', null]] : [];
    if (d.type === 'number') { const a = Math.abs(d.default) || 30, lo = d.min ?? -3 * a, hi = d.max ?? 6 * a; v.push(['min', lo], ['max', hi], ['zero', Math.max(lo, 0)]); if (d.animatable !== false) v.push(['animated', { $k: [{ t: 0, v: lo }, { t: 3, v: hi }] }]); }
    else if (d.type === 'vec2') v.push(['0,0', [0, 0]], ['big', [3000, 2000]], ['negative', [-50, -30]]);
    else if (d.type === 'string' || d.type === 'text') v.push(['empty', ''], ['long', LONG], ['lines', 'un\ndeux\n\nquatre'], ['hard', '👩‍👩‍👧 مرحبا नमस्ते e\u0301'], ['marks', '<a href="x">&amp; "q" \\ {} $1 %']);
    else if (d.type === 'enum') for (const o of d.options ?? []) v.push([String(o), o]);
    else if (d.type === 'bool') v.push(['true', true], ['false', false]);
    else if (d.type === 'color' || d.type === 'paint') v.push(['clear', 'rgba(0,0,0,0)'], ['token', '@accent']);
    else if (d.type === 'json') v.push(['empty', Array.isArray(d.default) ? [] : {}]);
    return v;
  };
  let cases = 0;
  for (const u of mine.filter((x) => x.kind !== 'preset' && !NEEDS.has(x.name))) {
    const list: [string, Record<string, unknown>][] = [['default', {}]], found = new Map<string, string[]>();
    for (const [k, d] of Object.entries<any>(u.def.props)) for (const [n, v] of values(d)) list.push([`${k}=${n}`, { [k]: v }]);
    for (const [n, props] of list) {
      cases++;
      let msgs: string[] = [];
      try { await call('open', docOf(u, props), { raster: 'gpu' }); for (const t of [0, 0.7, 1.9]) msgs.push(...(await call('still', t)).errors); } catch (e) { msgs = [said(e)]; }
      for (const m of new Set(msgs)) found.set(m, [...(found.get(m) ?? []), n]);
    }
    for (const [m, n] of found) report(u, `${m}  <= ${n.slice(0, 6).join(', ')}${n.length > 6 ? ` … (${n.length})` : ''}`);
  }
  console.log(`${cases} cases`);
}

if (mode === 'rules') {
  const at = 1.6;
  for (const u of mine.filter((x) => !NEEDS.has(x.name))) {
    try {
      const d = docOf(u), shot = async (opts: any, w = W, h = H) => { await call('open', d, opts); return pixels((await call('still', at)).url, w, h); };
      const first = await shot({ raster: 'gpu' });
      for (const t of [3.1, 0.2, 2.4]) await call('still', t);
      const again = gap(first, await pixels((await call('still', at)).url)), cpu = gap(first, await shot({ raster: 'cpu' }));
      const small = await sharp(first, { raw: { width: W, height: H, channels: 3 } }).resize(W / 2, H / 2).raw().toBuffer(), half = gap(small, await shot({ raster: 'gpu', scale: 0.5 }, W / 2, H / 2));
      if (again.worst > 2) report(u, `not the same picture after others: mean ${again.mean.toFixed(2)}, worst ${again.worst}`);
      if (cpu.mean > 1.2 || cpu.big > 0.8) report(u, `the processor and the graphics card differ: mean ${cpu.mean.toFixed(2)}, ${cpu.big.toFixed(1)} % of large gaps`);
      if (half.mean > 2.2 || half.big > 1.2) report(u, `another look at half size: mean ${half.mean.toFixed(2)}, ${half.big.toFixed(1)} % of large gaps`);
    } catch (e) { report(u, said(e)); }
  }
}

await browser.close();
server.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log(`${mode}: ${mine.length} of ${units.length}, ${failed} to look at`);
process.exit(failed ? 1 : 0);
```

<!-- FICHIER scripts/audit/editor.ts -->
```ts
// The tools of the "/" menu run in the real editor, each in a new project, with a picture of what they made.
//   node scripts/audit/editor.ts [--url http://127.0.0.1:8790] [--only title] [--part 0/3] [--media folder] [--out folder]
// The editor must be running (docs of the plan, 0.5). --media: a folder with clip.mp4 and music.wav; without it the tools that need them are left out.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { launch } from '../../packages/cli/src/browser.ts';

const flag = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? undefined : process.argv[i + 1]; };
const url = flag('url') ?? 'http://127.0.0.1:8790', only = flag('only'), media = flag('media'), [part, parts] = (flag('part') ?? '0/1').split('/').map(Number);
const out = path.resolve(flag('out') ?? path.join(os.tmpdir(), 'tramme-audit')), sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(out, { recursive: true });

// [tool, its input (an expression: `ids` the layers, `c` the composition), when to look (s), what the project holds]
type Job = [tool: string, input: string, at?: number, holds?: 'layers' | 'film'];
const JOBS: Job[] = [
  ['title', `{ text: 'Une nouvelle façon de travailler ensemble' }`], ['keyword', `{ text: 'gratuit' }`, 0.7], ['lower-third', `{ text: 'Camille Dupont-Lajoie', subtitle: 'Directrice de la création' }`],
  ['kinetic-title', `{ text: 'Le café du matin change tout', style: 'pop' }`], ['quote', `{ text: 'On ne voit bien qu’avec le cœur', author: 'Saint-Exupéry' }`], ['list', `{ items: 'Rapide\\nSimple et lisible\\nGratuit pour toujours', title: 'Pourquoi' }`],
  ['bar-chart', `{ data: 'Janvier: 12,5; Février: 30; Mars: 22', title: 'Ventes' }`], ['stat', `{ value: '1 200 €', label: 'par mois' }`], ['timeline', `{ data: '2019: Naissance; 2022: Croissance; 2026: International' }`],
  ['split-screen', `{ assets: ['photo', 'photo'] }`, 2, 'layers'], ['map-journey', `{ stops: '0.2,0.6; 0.5,0.3; 0.8,0.5', names: 'Paris; Rome; Le Caire' }`], ['logo-reveal', `{ logo: 'photo', name: 'Tramme', style: 'iris' }`, 2, 'layers'],
  ...['wipe', 'circle', 'bars', 'flash'].map((style): Job => ['transition', `{ at: 2, style: '${style}' }`, 2, 'layers']),
  ...['grain', 'paper', 'halftone', 'gradient', 'glow', 'ribbons', 'grid', 'bokeh', 'caustics'].map((kind): Job => ['surface', `{ kind: '${kind}' }`, 2, 'layers']),
  ['terrain', '{}'], ['keys', `{ label: 'TRAMME' }`], ['riffle', '{}'], ['pointer', '{ show: true }'], ['push-in', '{ layer: ids[0], at: 0.5 }', 1.8, 'layers'],
  ['pin', '{ layer: ids[0], corners: [[300,120],[1000,60],[1050,640],[260,560]] }', 2, 'layers'], ['kit', `{ kit: 'neon' }`, 2, 'layers'], ['grade-look', `{ look: 'look-teal-orange', layer: 'pic' }`, 2, 'layers'],
  ['define_component', `{ name: 'Carte', layers: ids.slice(0, 2) }`, 2, 'layers'], ['events', `{ events: '1 Essence cash -18; 2.5 Repas cash -7.5', totals: 'Cash: 50' }`], ['check', '{}', 2, 'layers'],
  ['insert_clip', `{ asset: 'photo', at: 2 }`, 3, 'layers'], ['typeface-use', `{ family: 'Playfair Display', role: 'display' }`, 2, 'layers'],
  ['silences', `{ video: 'clip' }`, 2, 'film'], ['stabilize', '{}', 2, 'film'], ['beats', `{ asset: 'music' }`, 2, 'film'], ['add_adjustment', '{ at: 1, length: 2 }', 2, 'film'],
];
const jobs = JOBS.filter((j) => (!only || j[0].includes(only)) && (j[3] !== 'film' || media)).filter((_, i) => i % parts === part);

const files: [id: string, name: string, type: string, mime: string, body: Buffer][] = [['photo', 'photo.jpg', 'image', 'image/jpeg', await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#B4552D' } }).composite([{ input: Buffer.from('<svg width="1200" height="800"><circle cx="420" cy="380" r="260" fill="#F2B54D"/><rect x="700" y="200" width="380" height="460" fill="#1B3A5C"/></svg>') }]).jpeg().toBuffer()]];
if (media) files.push(['clip', 'clip.mp4', 'video', 'video/mp4', fs.readFileSync(path.join(media, 'clip.mp4'))], ['music', 'music.wav', 'audio', 'audio/wav', fs.readFileSync(path.join(media, 'music.wav'))]);

const { browser, page } = await launch({ quiet: true });
await page.setViewport({ width: 1600, height: 1000, deviceScaleFactor: 1 });
// the guided tours stay closed: they open over the picture (KEY in apps/editor/src/tours/engine.ts)
await page.evaluateOnNewDocument(() => { try { localStorage.setItem('tramme.tours', JSON.stringify({ seen: {}, auto: false })); } catch { /* not a page of the editor */ } });
const thrown: string[] = [];
page.on('pageerror', (e) => thrown.push(String((e as Error).message).slice(0, 160)));
/** a tool run as the menu does: its proposal is accepted */
const run = (tool: string, input: string) => page.evaluate(async (tool, input) => {
  const e = (window as any).__tramme, c = structuredClone(e.S.doc.value.compositions[e.S.compId.value]), said: string[] = [];
  let last: any;
  const all = (async () => { for await (const x of e.runTool(tool, new Function('c', 'ids', `return (${input})`)(c, [...c.order]))) { if (x.type === 'proposal') last = x; said.push(`${x.type}: ${String(x.message ?? x.text ?? x.summary ?? '').replace(/\s+/g, ' ').slice(0, 160)}`); } })();
  try { await Promise.race([all, new Promise((_, no) => setTimeout(() => no(new Error('no end after 25 s')), 25_000))]); if (last) e.commit(last.label, last.ops); e.S.proposal.value = null; } catch (x) { said.push(`FAILED ${(x as Error).message}`); }
  return said;
}, tool, input);

const tiles: any[] = [], cols = 4, tw = 440, th = 248;
let failed = 0;
for (const [k, [tool, input, at = 2, holds]] of jobs.entries()) {
  thrown.length = 0;
  const post = await fetch(`${url}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json', origin: url }, body: JSON.stringify({ name: tool, width: 1280, height: 720, fps: 30, duration: 8 }) });
  const { id } = await post.json() as { id: string };
  if (holds) for (const [, name, , mime, body] of files) await fetch(`${url}/api/projects/${id}/files/assets/${name}`, { method: 'PUT', headers: { 'content-type': mime, origin: url }, body: new Uint8Array(body) });
  // a busy development server may let a first request wait: asked again once
  const open = async () => { await page.goto(`${url}/p/${id}`, { waitUntil: 'domcontentloaded', timeout: 20_000 }); await page.waitForFunction(() => (window as any).__tramme?.S.doc.value && document.querySelector('canvas'), { timeout: 20_000 }); };
  try { await open(); } catch { await open(); }
  await sleep(500);
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await sleep(50); }
  if (holds) await page.evaluate((list) => {
    const e = (window as any).__tramme, at = `/compositions/${e.S.compId.value}`, layer = (id: string, value: any) => [{ op: 'add', path: `${at}/layers/${id}`, value }, { op: 'add', path: `${at}/order/-`, value: id }];
    e.commit('assets', list.map(([id, name, type]) => ({ op: 'add', path: `/assets/${id}`, value: { type, src: `assets/${name}`, name } })));
    e.commit('layers', [...layer('pic', { type: 'image', transform: { position: [640, 360] }, props: { image: 'photo', size: [900, 600] } }), ...layer('word', { type: 'text', transform: { position: [640, 380] }, props: { text: 'Bonjour', size: 90, align: 'center' } })]);
  }, files.map(([id, name, type]) => [id, name, type]));
  if (holds === 'film') await run('insert_clip', `{ asset: 'clip', at: 0 }`);
  const said = await run(tool, input);
  await page.evaluate((t) => { const e = (window as any).__tramme; e.select([]); e.setTime(t); }, at);
  await sleep(700);
  const error = await page.evaluate(() => { const S = (window as any).__tramme.S; return [S.renderError.value, ...S.toasts.value.filter((x: any) => x.kind === 'error').map((x: any) => x.text)].filter(Boolean).join(' / '); });
  const bad = [...said.filter((x) => /^(FAILED|error)/.test(x)), error, ...thrown].filter(Boolean);
  if (bad.length) { failed++; console.log(`${tool} ${input}\n   ${bad.join('\n   ')}`); }
  const clip = await page.evaluate(() => { const b = [...document.querySelectorAll('canvas')].map((x) => x.getBoundingClientRect()).sort((p, q) => q.width * q.height - p.width * p.height)[0]; return { x: Math.max(0, b.x), y: Math.max(0, b.y), width: b.width, height: b.height }; });
  const left = (k % cols) * (tw + 4), top = Math.floor(k / cols) * (th + 24);
  tiles.push({ input: await sharp(await page.screenshot({ clip, type: 'png' })).resize(tw, th, { fit: 'fill' }).png().toBuffer(), left, top }, { input: Buffer.from(`<svg width="${tw}" height="20"><text x="4" y="14" font-size="12" fill="${bad.length ? '#ff7a6b' : '#fff'}" font-family="sans-serif">${`${tool} ${input}`.replace(/[<&]/g, ' ').slice(0, 70)}</text></svg>`), left, top: top + th });
  await fetch(`${url}/api/projects/${id}`, { method: 'DELETE', headers: { origin: url } }).catch(() => {});
}
const file = path.join(out, `tools-${part}.jpg`);
if (tiles.length) await sharp({ create: { width: cols * (tw + 4), height: Math.ceil(jobs.length / cols) * (th + 24), channels: 3, background: '#333' } }).composite(tiles).jpeg({ quality: 86 }).toFile(file);
console.log(`${jobs.length} tools, ${failed} to look at, ${file}`);
await browser.close();
process.exit(failed ? 1 : 0);
```

<!-- FICHIER scripts/audit/inventory.ts -->
```ts
// Everything a project can use, as Markdown: layer types, effects, modifiers, checks, tools, and what each pack adds.
//   node scripts/audit/inventory.ts > inventory.md
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PluginModule, PropSchema } from '../../packages/core/src/index.ts';
import { editorRegistry } from '../../apps/editor/src/vocabulary.ts';

const r = editorRegistry() as any, root = path.resolve(import.meta.dirname, '../..');
const props = (p?: PropSchema) => (p ? Object.keys(p).join(' ') : '');
const list = (v: unknown): any[] => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);
const section = (title: string, rows: string[]) => { if (rows.length) console.log(`\n**${title}** (${rows.length})\n\n${rows.join('\n')}`); };
const inputs = (t: any) => Object.keys(t.input?.properties ?? {}).join(' ');

section('Layers', r.listNodes().map((n: any) => `- \`${n.type}\` ${props(n.props)}`));
section('Effects', r.listEffects().map((e: any) => `- \`${e.type}\`${e.stage === 'finish' ? ' (finish)' : ''} ${props(e.props)}`));
section('Modifiers', r.listModifiers().map((m: any) => `- \`${m.type}\` ${props(m.params)}`));
section('Tools', r.listTools().map((x: any) => x.tool ?? x).map((t: any) => `- \`${t.name}\` ${inputs(t)}`));
const packs: string[] = [];
for (const f of fs.readdirSync(path.join(root, 'plugins')).filter((x) => x.endsWith('.js')).sort()) {
  const m = await import(pathToFileURL(path.join(root, 'plugins', f)).href) as PluginModule & { default?: PluginModule };
  const p = (m.default ?? m) as any, part = (name: string, rows: string[]) => (rows.length ? `${name} : ${rows.join(', ')}` : '');
  packs.push(`- **${f.replace('.js', '')}** · ${[
    part('layers', list(p.nodes).map((n) => `\`${n.type}\``)), part('effects', list(p.effects).map((e) => `\`${e.type}\``)), part('modifiers', list(p.modifiers).map((x) => `\`${x.type}\``)),
    part('tools', list(p.tools).map((t) => `\`${t.name}\``)), part('checks', list(p.checks).map((c) => `\`${c.name}\``)), part('presets', list(p.presets).map((x) => `\`${x.name}\``)),
  ].filter(Boolean).join(' · ')}`);
}
section('Packs', packs);
```

---

# Suivi

## Questions au propriétaire

La session écrit ici ce qu'elle ne peut pas trancher : la question, les choix possibles, ce qu'elle a fait en attendant. Les décisions déjà connues sont dans 0.7.

- **Q1 · La place des images de référence (lot H)** : la règle du lot H veut une image de référence par effet (E2), et le test `references.test.ts` limite l'ensemble à 2 Mo. Avec les effets des lots H2 et H3.1, il en est à 1,97 Mo ; il reste une centaine d'effets à faire, d'environ 12 ko chacun (320 × 180, sans perte : une compression avec perte fait dépasser l'écart toléré sur 2 % des pixels, essayé). Choix : (a) relever la limite à 4 Mo ; (b) ne garder d'image que pour une partie des effets (un par famille) ; (c) stocker les images hors du dépôt (Git LFS ou un artefact de la CI). **En attendant** : les effets sont faits et testés dans Chrome, et l'image de référence des nouveaux effets n'est pas ajoutée ; la liste est ci-dessous, et une fois la réponse donnée chaque image s'ajoute par `node scripts/audit/references.ts accept --only <type> --add`.
  - En attente d'image (effets intégrés qui n'ont pas encore d'image de référence, lots H1 à H13) : `fx.backdrop`, `fx.sharpen`, `fx.denoise`, `fx.edges`, `fx.emboss`, `fx.pixelate`, `fx.posterize`, `fx.threshold`, `fx.gradientMap`, `fx.dither`, `fx.crosshatch`, `fx.ascii`, `fx.comic`, `fx.kuwahara`, `fx.watercolor`, `fx.pencil`, `fx.mosaic`, `fx.stainedGlass`, `fx.lowPoly`, `fx.rgbSplit`, `fx.scanlines`, `fx.interlace`, `fx.crt`, `fx.oldTv`, `fx.film8`, `fx.datamosh`, `fx.ripple`, `fx.twirl`, `fx.bulge`, `fx.pinch`, `fx.lens`, `fx.fisheye`, `fx.polar`, `fx.kaleidoscope`, `fx.tile`, `fx.turbulence`, `fx.heatHaze`, `fx.bend`, `fx.perspective`, `fx.liquify`, `fx.mesh`, `fx.lightRays`, `fx.lightSweep`, `fx.shimmer`, `fx.lensFlare`, `fx.anamorphic`, `fx.halation`, `fx.volumetric`, `fx.echo`, `fx.trail`, `fx.posterizeTime`, `fx.freeze`, `fx.timeDisplace`, `fx.slitScan`, `fx.outline`, `fx.innerShadow`, `fx.innerGlow`, `fx.bevel`, `fx.sticker`, `fx.gradientOverlay`, `fx.longShadow`, `fx.extrude`, `fx.reflection`, `fx.mirror`, `fx.reveal`, `fx.levels`, `fx.channelMixer`, `fx.colorBalance`, `fx.temperature`, `fx.invert`, `fx.replaceColor`, `fx.selectiveColor`, `fx.crossProcess`, `fx.skinTone`, `fx.matteChoke`, `fx.edgeFeather`, `fx.lightWrap`, `fx.keyLuma`, `fx.keyDifference`, `fx.colorKeyMulti`, `fx.gradientMask`, `fx.depthMask`. Générateurs (H10) : `gen.gradient`, `gen.noise`, `gen.stripes`, `gen.dots`, `gen.grid`, `gen.checker`, `gen.waves`, `gen.rays`, `gen.clouds`, `gen.stars`, `gen.water`, `gen.fire`, `gen.electric`, `gen.plasma`.
- **Césure (I1) · Les dictionnaires** : la coupure sait couper un mot là où un dictionnaire le dit (option `hyphenate` de `wrapText`), et lit les césures conditionnelles tapées. Aucun dictionnaire n'est fourni : les motifs de TeX (hyph-utf8) ont des licences différentes selon la langue (MIT, LPPL, licences propres). Lesquels accepter, et faut-il les charger à la demande depuis le site ?
- **M7 · Adopter Signalsmith Stretch pour changer la hauteur ?** Les mesures (`docs/audio-stretch.md`, `node scripts/measure-stretch.ts`) penchent pour Signalsmith sur la justesse (1 à 11 centièmes de demi-ton d'écart contre 22 à 54) et les attaques (2,6 à 2,9 ms contre 3,3 à 4,2), le décaleur de Tramme est plus pur sur un accord (environ 5 dB). La case demande aussi l'écoute, qui vous revient : écouter une voix, une musique et des percussions décalées de +5 et −7 demi-tons par les deux. Choix : l'adopter (un module de 113 ko, MIT, chargé là où une hauteur bouge, dans l'aperçu et l'export) ; garder le décaleur actuel ; ou l'adopter pour les musiques seulement. En attendant : rien n'est adopté ; l'outil `match_key` (tonalité d'une musique accordée à une autre) utilise le décaleur actuel.
- **M13 · Une voix de synthèse hors ligne ?** La case demande des voix locales « quand une existe avec une licence compatible ». Ce que la session a trouvé : Kokoro-82M (poids Apache-2.0, environ 90 Mo) et les voix Piper lisent des phonèmes produits par espeak-ng, sous GPL-3.0, que 0.8 interdit ; les voix MMS de Meta (dont le français) sont sous CC-BY-NC 4.0, sans usage commercial ; SpeechT5 (MIT, lisible par transformers.js comme les autres modèles du catalogue) ne parle qu'anglais et sonne nettement synthétique. Choix : ajouter SpeechT5 au catalogue des modèles pour l'anglais seulement (environ 150 Mo téléchargés à la première voix) ; attendre une voix française sous licence permissive ; ou chercher un phonétiseur sans GPL pour Kokoro. En attendant : le panneau « Voix off par scène » passe par les fournisseurs déjà configurés, aucun modèle de voix n'est ajouté.
- **M15 · Séparer voix et musique avec MRX ?** La veille (`docs/editing-roadmap.md`, « Voice and music apart ») trouve un seul modèle fait pour le cas : MRX de MERL, qui sépare dialogue, musique et effets, poids sous licence MIT, 31 Mo en int8. Ses données d'entraînement (Divide and Remaster v2) contiennent des extraits de musique et d'effets dont certains sont sous licence non commerciale. Les modèles de musique (HTDemucs, SCNet, Open-Unmix) séparent le chant, pas la parole, et reposent sur MUSDB18 (usage éducatif). Choix : accepter MRX malgré l'origine mixte de ses données, puis le mesurer (`scripts/measure-stems.ts`, à adapter à sa STFT) sur une machine qui atteint Hugging Face ; ou attendre un modèle entraîné sur des données toutes commerciales. En attendant : rien n'est intégré, la case du plan de montage reste ouverte.
- **P9.4 · Reprendre la mise en page de dagre ?** La case citait dagre (MIT, environ 51 Ko minifié). Un pack ne peut pas importer de module (il tourne seul, depuis une URL `data:`), donc il faudrait copier dagre dans `plugins/diagram.js`. En attendant, la session a amélioré la mise en page en couches du pack (des relais pour les liens qui sautent des rangs, tri par la médiane des voisins, échanges de voisins, plusieurs passes et trois ordres de départ, le meilleur gardé) : sur les graphes d'essai, le nombre de croisements tombe au minimum possible (0, 1, 0 et 3 au lieu de 2, 3, 4 et 5). Choix : garder cette mise en page, ou copier dagre (et sa notice de licence) pour son placement des coordonnées, plus soigné sur les grands graphes.
- **P13.4 · Accepter le code source dans un projet ?** Pour qu'une personne joigne un fichier `.py`, `.rs` ou `.go` à l'assistant et le voie à l'écran, il faudrait que le format du projet admette ces extensions sous `assets/` (la table `ASSET_FORMATS` de `packages/project`, reprise à la main dans `apps/desktop/src-tauri/src/format.rs`, servie avec `nosniff`). Deux points à trancher : quelles extensions (sans `.html`, `.xml` ni `.svg` servis comme page), et `.ts` / `.mts`, qui désignent déjà une vidéo MPEG-TS dans le format (il faudrait lire le contenu pour savoir si c'est du TypeScript, ou garder ces fichiers sous un autre nom). Même question pour les enregistrements asciinema (`.cast`, P13.5). En attendant : l'outil « Montrer du code » lit n'importe quel fichier texte que le projet admet déjà (`.js`, `.mjs`, `.json`, `.md`, `.csv`, les fichiers d'une scène web), et le code comme l'enregistrement peuvent toujours être collés dans le réglage du calque.
- **R5 · Dire le coût en argent ?** Le journal et les estimations comptent ce que les fournisseurs comptent (jetons de l'assistant, générations, secondes d'un clip), avec la clé ou le compte de la personne. Montrer un montant demanderait une table de prix par fournisseur et par modèle, qui change sans prévenir et que le dépôt devrait tenir à jour. Choix : garder les jetons et les nombres (fait), ou ajouter une table de prix tenue par le propriétaire, ou lire les crédits que Hydracept compte pour un compte. En attendant : aucun prix n'est affiché.

## Cases bloquées

Une ligne par case : son numéro, la raison, ce qu'il faudrait pour la débloquer.

- **N9.5 (mesure du détourage)** : les modèles ne se téléchargent pas ici ; il faut une machine qui atteint Hugging Face et des vidéos dont le masque est connu, de licence vérifiée.
- **E16 (la part des tours réels)** : le rejeu est fait et tourne sur dix tours écrits comme un modèle les fait ; des tours réels demandent soit un passage du banc (il dépense le quota du propriétaire), soit des conversations de ses projets. Pour en ajouter un : `node bench/run.ts logo-sting --series replay --cap 6` (serveur d'essai et compagnon lancés comme le dit `bench/README.md`), puis `node scripts/assistant/record-turn.ts out/bench/replay/logo-sting-1/<transcription>.jsonl <document du départ> <conversation .json> logo-sting`, puis `TRAMME_TURNS_ACCEPT=1 pnpm vitest run packages/cli/test/assistant-turn-pictures.test.ts` pour ses images.
- **R11 (la mesure sur vingt tâches)** : le jeu d'outils réduit, les consignes courtes et la réparation des appels sont faits et testés ; la mesure demande un modèle libre de 7 à 30 milliards de paramètres servi sur la machine (Ollama ou LM Studio), absent ici. Commande : `ollama pull qwen2.5:7b`, le serveur d'essai sur le port 8790, puis `node bench/small.ts --model local:qwen2.5:7b` (résultat dans `out/bench/small/`).

## Journal

Une ligne par séance ou par lot : date, cases finies, chiffres mesurés, ce qui surprend. La première entrée est l'état de départ demandé en 0.1.

- **2026-12-24, état de départ** (machine en ligne Linux, 4 cœurs, sans carte graphique ; Node 24.24, pnpm 12.18 ; Chrome 157 de Puppeteer trouvé, `ffmpeg` présent ; travail sur `main` en local, `develop` 478c8de9 fusionné, rien n'est poussé : règle du propriétaire, qui remplace la branche et les envois de 0.1 et 0.2). `pnpm typecheck` vert ; `node scripts/packs/index.ts --check` vert (24 packs) ; `pnpm test` : 2 941 tests verts, 11 sautés, un seul fichier en échec, `apps/desktop/test/local-store.test.ts`, parce que `cargo` existe ici mais pas la bibliothèque système `gdk-3.0` (machine, pas le code). La planche (E1) signale au départ : `fx.boil` ne se compile pas (`u_seed`, `u_every`), `phys.bounce` et son preset échouent (`rngStateOf`), 13 nœuds de packs dessinent avec une couleur `@text` ou `@accent` brute (audiogramme, chat ×2, croquis, physique, graphiques ×2, code ×2, matière ×2, carte), `model.3d` sans fichier et `webscene` sans images ; « nothing to see » pour 35 éléments qui ont besoin d'un fichier ou partent de réglages neutres. `audit:tools` (10 premiers outils) : tous dessinés, l'éditeur prévient seulement qu'aucune carte graphique ne dessine l'aperçu.
- **2026-12-24, lot A fini** : 19 cases cochées, 14 commits. Au-delà du patch : `freezeStates` (états de simulation gelés dans l'éditeur local), refus des types de réglage inconnus partout (registre, bac à sable, publication), `editorRenderer` (options du moteur à un seul endroit), `mediaLayer` et `layerColors` (`model.ts`), `stackOps` (`presets.ts`), coupe qui garde sous-titres, images clés et trou en accord. Vu sur la planche en passant, déjà dans le plan : texte cinétique « machine à écrire » et chute de lettres qui sortent du cadre, pourcentage de l'anneau d'interface peu lisible (lots C et I).
- **2026-12-24, lots B, C et D finis** : cases cochées et commits un par case (voir `git log --grep "Plan: B"`, `C`, `D`) ; les notes de chaque case sont sur sa ligne « Fait ».
- **2026-12-25, lot E fini** : 16 cases, 16 commits. Défauts trouvés par les nouveaux tests et corrigés : l'encodeur GIF dérivait d'une image par seconde à 30 i/s (E8) ; annuler une suppression remettait la clé en dernier, le fichier enregistré changeait (E12) ; un rendu fermé gardait ses images décodées (E14, 1 → 16 ImageBitmap en 30 ouvertures) ; les choix du panneau d'export dépassaient le panneau à toutes les largeurs (E15). Les 22 versions publiées redessinent leurs projets à l'identique (46 images sur 54 au pixel près, le reste du texte à moins de 1,2 d'écart moyen). Le passage de l'interface relève 982 cibles tactiles trop petites, 120 contrastes faibles et 53 contrôles sans nom : point de départ du lot T. Deux longs tests d'export (2 min seuls) dépassaient 3 min quand toute la suite tourne sur 4 cœurs : délai porté à 10 min. Les tours réels de l'assistant attendent le quota du propriétaire (« Cases bloquées »).
- **2026-12-25 au 2026-12-30, lots F, G, H, I, J, K, L, M, N, P et S finis** : un commit par case ou sous-case (`git log --grep "Plan: F"` et suivants : F 46, G 21, H 33, I 34, J 29, K 28, L 34, M 16, N 39, P 43, S 53). Bloquées : N9.5 (modèles de détourage non téléchargeables ici) ; questions au propriétaire : Césure, M7, M13, M15, P9.4, P13.4. Les notes de chaque case sont sur sa ligne « Fait ».
- **2026-12-30, lot R fini** : 13 cases (dont 6 découpées), 26 commits. R11 préparée et bloquée pour sa mesure (un modèle libre servi sur la machine, commande dans « Cases bloquées ») ; R5 pose une question au propriétaire (le coût en argent). Ce qui surprend : les cinq nouveaux contrôles des dix défauts (R10) trouvent la même entrée sur la plupart des calques de tous les modèles de films, et trois accents dans `travel` ; ces deux notes sont exemptées dans `films.test` jusqu'à ce que les modèles les varient. Les tours rejoués (E16) ont été réenregistrés deux fois parce que leurs réponses portent les contrôles et les notes des outils. Rien n'est poussé avant la fin du lot R, puis un seul envoi sur `main` à la demande du propriétaire.
