# RankGuess

Regarde un clip de gameplay de 5 secondes à 1 minute, devine le rang du joueur, grimpe dans les classements.
Jeux : League of Legends, Valorant, Rocket League et Counter-Strike 2.
Site web, application mobile, API et administration, en TypeScript de bout en bout.

| Dossier | Rôle | Technologies | Adresse locale |
|---|---|---|---|
| `apps/api` | API | NestJS 12 · Prisma 7 · PostgreSQL · Redis · Socket.IO | http://localhost:4000 |
| `apps/web` | Site joueur | Next.js 16 · React 19 · Tailwind CSS 4 | http://localhost:3000 |
| `apps/admin` | Administration | Next.js 16 · Tailwind CSS 4 | http://localhost:3001 |
| `apps/mobile` | Application iOS et Android | Expo SDK 57 · React Native 0.86 | Expo Go |
| `packages/shared` | Types, validation, barème | Zod | — |

## Démarrage

Prérequis : **Node.js 22 ou plus** et **Docker Desktop** lancé. Facultatif : **ffmpeg** pour compresser les vidéos
en local (`winget install ffmpeg` sous Windows, `brew install ffmpeg` sur Mac) ; sans lui, les vidéos sont gardées telles quelles.

```bash
npm install
npm run dev
```

`npm run dev` crée `.env` s'il n'existe pas (ou le complète avec les nouvelles variables), démarre PostgreSQL et Redis
dans Docker, applique les migrations, charge les jeux et les rangs, puis lance l'API, le site et l'administration.

Application mobile (dans un second terminal, téléphone sur le même Wi-Fi que l'ordinateur) :

```bash
npm run mobile
```

Scanne le QR code avec **Expo Go** (Android) ou l'appareil photo (iPhone). L'adresse de l'API est détectée automatiquement.
Dans Expo Go, tout fonctionne sauf les notifications push : depuis le SDK 53, Expo Go ne les prend plus en charge.
Elles fonctionnent dans une version installable de l'application (`npm run build:preview -w @ranksight/mobile`, compte Expo requis).

`npm run mobile` vérifie d'abord les dépendances natives (une seule version de Reanimated et de Worklets, celle d'Expo Go)
et vide le cache de Metro quand elles ont changé. Après avoir copié une nouvelle version du projet par-dessus l'ancienne,
si le lancement signale une installation incohérente (ou l'erreur « Mismatch between JavaScript code version and Worklets
Babel plugin version ») : `npm run reinstall` (supprime tous les dossiers `node_modules` puis réinstalle), puis
`npm run mobile`.

### Accès administrateur

1. Crée ton compte sur le site (http://localhost:3000/signup).
2. `npm run admin:promote -- ton_pseudo`
3. Ouvre http://localhost:3001 et connecte-toi avec le même email et le même mot de passe.

`npm run admin:promote -- pseudo MODERATOR` donne le rôle de modérateur, `REVIEWER` celui de trieur de clips, `USER`
retire les droits. Les rôles se changent aussi depuis l'administration, page « Utilisateurs ».

**Fondateur** (propriétaire du site, un seul compte) : `npm run admin:promote -- ton_pseudo OWNER`. Ce grade ne se donne
que par cette commande, sur le serveur ; `--transfer` le transmet à un autre compte (l'ancien fondateur devient
administrateur). En production : `docker compose --env-file .env.production -f docker-compose.prod.yml exec api npx tsx
prisma/promote.ts ton_pseudo OWNER` (depuis `deploy/`).

Un compte créé avant l'arrivée des mots de passe (connexion par simple pseudo) se récupère avec
`npm run account:password -- ton_pseudo ton@email.fr` : le mot de passe est demandé dans le terminal.

### Connexion

Trois façons de se connecter, sur le site, l'application et l'administration :

- **Email et mot de passe** : inscription avec pseudo, email, mot de passe et confirmation. Pseudo et email uniques,
  mot de passe haché avec scrypt (jamais stocké en clair). « Mot de passe oublié » envoie un lien valable 1 heure.
- **Google** et **Discord** (OAuth, entièrement géré par l'API : aucun secret dans le site ni dans l'application).

**Confirmation de l'adresse email** : après une inscription par email, le compte est **bloqué** tant que l'adresse n'est
pas confirmée (lien envoyé à l'inscription, valable 48 heures). Le site et l'application affichent alors un écran
« Confirme ton adresse email » avec « J'ai confirmé », « Renvoyer l'email » et « Mauvaise adresse ? » (correction de
l'adresse avec le mot de passe, nouveau lien aussitôt). L'API refuse toute autre action (`403 EMAIL_NOT_VERIFIED`) ;
restent possibles : profil, CGU, suppression du compte, déconnexion et pages publiques. Les comptes Google ou Discord et
les membres de l'équipe ne sont jamais bloqués. `EMAIL_VERIFICATION_REQUIRED=false` rend la confirmation facultative
(le compte n'est plus bloqué ; le chat et l'envoi de clips la demandent toujours).

Sans serveur SMTP (`SMTP_HOST` vide), les liens (confirmation, mot de passe oublié) sont écrits dans le terminal de l'API.
Pour les envoyer réellement, renseigne les variables `SMTP_*` et `MAIL_FROM` dans `.env` (voir « Emails avec Brevo »).

### Paiement (boutique VIP)

1. Crée un compte sur dashboard.stripe.com et reste en **mode Test** (gratuit, aucun vrai paiement).
2. Développeurs → Clés API : copie la clé secrète `sk_test_…` dans `STRIPE_SECRET_KEY` du `.env`, puis relance `npm run dev`.
3. Achète un pass avec la carte de test `4242 4242 4242 4242` (date future, CVC au choix).

En local, l'achat est validé au retour sur la boutique. En production, ajoute aussi un webhook Stripe (voir « Activer
le paiement en production ») : l'achat est alors crédité même si le joueur ferme la page avant le retour, un
remboursement total fait depuis le tableau de bord retire les jours de VIP, et un paiement abandonné passe en échec.

**Moyens de paiement** : la page de paiement Stripe (en français) propose les moyens activés dans le tableau de bord
Stripe (Paramètres → Moyens de paiement) : carte bancaire, Apple Pay et Google Pay (automatiques avec la carte), PayPal,
etc. Rien à changer dans le code pour en ajouter un.

Dans l'application Android, le VIP s'achète avec **Google Play Billing** (voir « Publier sur Google Play »). Le VIP est
lié au compte : acheté sur le site ou dans l'application, il vaut partout.

### Connexion Google et Discord

Renseigne les identifiants dans `.env` et déclare ces adresses de retour chez chaque fournisseur :

| Fournisseur | Où créer l'application | Adresse de retour |
|---|---|---|
| Google | console.cloud.google.com → Identifiants → ID client OAuth (application Web) | `http://localhost:4000/v1/auth/oauth/google/callback` |
| Discord | discord.com/developers/applications → OAuth2 | `http://localhost:4000/v1/auth/oauth/discord/callback` |

Aucune adresse n'est écrite dans le code : l'adresse de retour est toujours `<API_PUBLIC_URL>/v1/auth/oauth/<fournisseur>/callback`.
En production, déclare `https://api.ton-domaine.fr/v1/auth/oauth/google/callback` (et l'équivalent Discord) chez chaque
fournisseur, et mets `API_PUBLIC_URL`, `WEB_URL`, `ADMIN_URL` et `CORS_ORIGINS` à jour dans `.env`. Tant que les identifiants
d'un fournisseur ne sont pas renseignés, son bouton affiche « Ce mode de connexion n'est pas disponible pour le moment. ».

**Activer Google en production** (une seule fois, environ 10 minutes) :

1. console.cloud.google.com → crée un projet (ex. « RankGuess »).
2. « API et services » → « Écran de consentement OAuth » : type **Externe**, nom de l'application, adresse de contact,
   domaine autorisé `ton-domaine.fr`, liens vers les pages légales du site (`/legal/confidentialite`, `/legal/cgu`).
   Portées : `openid`, `email`, `profile` (aucune vérification Google n'est demandée pour celles-ci). Puis **Publier
   l'application** (sinon seuls les comptes « testeurs » peuvent se connecter).
3. « Identifiants » → « Créer des identifiants » → « ID client OAuth » → type **Application Web** → URI de redirection
   autorisée : `https://api.ton-domaine.fr/v1/auth/oauth/google/callback`.
4. Copie l'ID client et le code secret dans `deploy/.env.production` (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`), puis
   redémarre l'API : `docker compose --env-file .env.production -f docker-compose.prod.yml up -d api`. Le bouton
   « Continuer avec Google » fonctionne alors sur le site et dans l'application (rien à reconstruire).

Sur téléphone, l'API est jointe par l'adresse IP de l'ordinateur. Discord accepte cette adresse comme retour, Google non :
pour tester Google sur téléphone, expose l'API avec une adresse publique (tunnel HTTPS) et mets-la dans `API_PUBLIC_URL`.

## Fonctionnement

- **Défis du jour** : chaque jour, **3 clips par jeu** (12 défis pour les 4 jeux), les mêmes pour tout le monde. Le joueur
  choisit le jeu puis le défi (n° 1 à 3) ; chaque défi a son score et une seule tentative, et « Défi suivant » enchaîne
  sur le prochain défi non joué. Sans planification, des clips acceptés du jeu sont tirés au sort (jamais deux fois le
  même clip le même jour). Un jeu qui n'a pas assez de clips propose moins de défis ce jour-là. « Grand chelem » et
  « Sans faute » se mesurent sur tous les défis proposés dans la journée.
- **Infini** : clips à la suite, 3 vies, difficulté croissante. Un joueur ne tombe jamais sur ses propres clips.
- **Duels en direct** (onglet « Duels ») : 5 clips, les mêmes pour les deux joueurs, **au même moment**, contre un joueur
  au hasard ou un ami. Compte à rebours de 5 s, puis 30 s par manche pour répondre ; la manche se termine dès que les deux
  ont répondu (ou à la fin du chrono : pas de réponse = 0 point). Les deux réponses et le rang réel sont alors dévoilés,
  et la manche suivante démarre 6 s plus tard. Le meilleur total gagne (égalité possible) ; abandon = victoire de l'autre.
  « Trouver un adversaire » rejoint un joueur en attente ou ouvre une recherche ; une invitation d'ami s'affiche en direct
  chez lui (bandeau « Rejoindre » sur toutes les pages, notification push sur mobile). La recherche et l'invitation restent
  ouvertes tant que leur auteur reste sur la page. Un seul duel en cours à la fois. Le serveur pilote le chrono (horloge
  des joueurs recalée sur la sienne) et refuse toute réponse hors délai. Bilan victoires / égalités / défaites sur le
  profil ; succès « Duelliste ». Les duels rapportent de l'XP mais ne comptent pas dans les classements. Pendant une manche,
  l'API enregistre la réponse sans renvoyer le rang réel ni le score : tout est dévoilé à la fin de la manche.
- **Plus haut / Plus bas** (`/play/higher-lower`, lien depuis le mode Infini) — **mode VIP** : un clip est affiché avec son rang, le
  joueur dit si le rang du clip suivant est plus haut ou plus bas. Bonne réponse : ce clip devient la référence ; une
  erreur termine la série. Deux clips du même rang ne sont jamais comparés, aucun clip n'est montré deux fois dans une
  série, jamais un clip proposé par le joueur. Le serveur garde l'état de la série : le rang du clip à comparer n'est
  envoyé qu'après la réponse, et chaque question n'accepte qu'une réponse. **Réservé aux joueurs VIP**, sans limite de
  séries : le droit est relu en base à chaque lancement (une requête envoyée directement à l'API sans VIP reçoit 402).
  Une série déjà lancée peut être terminée même si le VIP prend fin entre-temps ; aucune nouvelle série sans VIP. Les joueurs gratuits voient le mode, ses règles et un lien vers l'offre VIP. Pas d'XP ni de classement
  public : seul le record personnel compte, le VIP ne donne donc aucun avantage de classement.
- **Salons** (onglet « Salons » sur le site et l'application, séparé de l'onglet « Duels » qui ne contient que les duels
  1 contre 1) : jusqu'à **8 joueurs**, hôte compris, voient le même clip au même moment. Parties personnalisées, **jamais
  classées** : elles rapportent de l'XP mais ne modifient pas la cote compétitive.
  - **Créer un salon est réservé aux VIP**, public comme privé, quel que soit le mode (chacun pour soi, équipes, Intrus,
    mort subite, nombre de manches, temps de réponse) : droit relu en base à la création (`POST /rooms`, et « Jouer
    maintenant » avec création), jamais d'après la requête. Sans VIP, l'écran explique l'avantage et renvoie vers l'offre.
  - **Participer est gratuit** : rejoindre un salon public, un salon privé (code ou invitation), jouer, voir les résultats,
    devenir hôte. Aucun autre contrôle VIP ensuite (lancement, transfert d'hôte, mort subite), et une partie lancée va
    toujours à son terme.
  - **Public** : visible dans la liste des salons publics (`GET /rooms/public`, filtres jeu, mode et places disponibles ;
    ni code ni liste des joueurs), rejoignable sans invitation tant qu'il reste de la place (`POST /rooms/:id/join`).
  - **Privé** : absent des listes ; on n'y entre qu'avec le code ou une invitation (un accès direct par identifiant répond
    « salon introuvable »).
  - **Salons gratuits par défaut** : le serveur garde **2 salles d'attente publiques par mode** (emplacements `CLASSIC:1`,
    `CLASSIC:2`, `TEAMS_2:1`… dans `rooms.system_slot`), sans créateur, aux réglages par défaut, sur un jeu tournant (le
    jeu suivant de la liste qui a assez de clips). Le premier joueur qui entre devient hôte, VIP ou non. Quand un salon par
    défaut est lancé, son emplacement reçoit aussitôt une nouvelle salle d'attente ; un salon plein reste affiché
    « Complet » sans en créer d'autre ; vidé, il reste ouvert sans hôte (pas de création en boucle) et ne peut pas être
    fermé. Un **index unique partiel** de la base (une seule salle d'attente par emplacement) empêche les doublons, même
    avec des demandes simultanées ou plusieurs instances. Vérification toutes les 5 s par la boucle des salons.
  - **Hôte** : s'il quitte le salon, ou reste **déconnecté plus de 30 s** en salle d'attente (connexion temps réel du site
    ou de l'application, suivie dans Redis, donc fiable après un redémarrage de l'API), le rôle passe au joueur présent
    arrivé le plus tôt, connecté de préférence, **sans condition de VIP**, sous verrou du salon (un seul hôte). Un joueur
    déconnecté plus de 2 min est retiré de la salle d'attente (sa place se libère).
  - **Fin de partie** : le salon est **retiré** (plus listé, code et identifiant ne mènent plus nulle part, invitations et
    état temporaire effacés) ; ses résultats (places, scores, réponses) restent consultables par ses joueurs et dans
    l'**historique** (`GET /rooms/history`). Une salle d'attente **jamais lancée** est **supprimée de la base** quand le
    dernier joueur part, quand l'hôte la ferme (`POST /rooms/:id/close`) ou après une heure sans lancement. Pas de revanche :
    on rejoue dans un nouveau salon.
  - **« Jouer maintenant »** (`POST /rooms/quick-play`, écran Salons) : rejoint le salon public compatible (même jeu, même
    mode) le plus rempli, salons gratuits par défaut compris ; sans place libre, « Patienter » (nouvelle recherche toutes
    les 5 s pendant 2 minutes) ou, pour un VIP, « Créer un salon public ». Les demandes pour un même jeu et un même mode
    passent l'une après l'autre (verrou PostgreSQL de transaction) : la dernière place n'est attribuée qu'une fois. Jamais
    de salon privé, jamais un autre jeu ou mode. Ne pas confondre avec le **duel au hasard**, seul mode qui compte pour le
    classement.
  - Modes : chacun pour soi, équipes 2 contre 2, équipes 3 contre 3, Intrus (`RoomMode`, déduit des réglages).
  - Création : jeu (LoL, Valorant, Rocket League, CS2), 3 / 5 / 7 / 10 manches, 20 / 30 / 45 / 60 s par manche (plus pour un
    clip long). Code d'invitation de 8 caractères sans caractères ambigus (environ 40 bits d'aléa), bouton de copie du code
    et du lien `/rooms/join/CODE` ; invitation d'un ami (bandeau sur le site, notification push sur mobile).
  - Salle d'attente : joueurs, places libres, l'hôte peut retirer un joueur (confirmation demandée ; le joueur ne peut plus
    revenir, ni par le code ni par « Jouer maintenant ») et lance la partie à 2 joueurs ou plus. La place est attribuée
    sous verrou de la ligne du salon : jamais plus de joueurs que de places, jamais deux inscriptions du même joueur. Les clips sont tirés au lancement, jamais parmi ceux proposés par un joueur du salon. Un joueur
    n'est que dans un salon à la fois.
  - Partie : même barème que les autres modes ; la manche se termine quand tous les joueurs restants ont répondu ou à la fin
    du chrono. Un joueur qui quitte garde ses points mais ne répond plus ; si l'hôte part, le joueur présent arrivé le plus
    tôt devient hôte (l'hôte ne peut ni modifier les réponses ni les scores). Totaux recalculés par le serveur, places partagées
    en cas d'égalité, joueurs partis classés après les autres. Les salons rapportent de l'XP mais ne comptent dans aucun
    classement ; les réponses apparaissent dans l'historique du joueur (administration).
  - **Mort subite** (option choisie par le créateur VIP, décochée par défaut ; les autres joueurs n'ont pas besoin d'être
    VIP, même règle en public et en privé) : en cas d'égalité en tête à la fin des manches prévues, les ex aequo disputent
    une manche décisive sur un nouveau clip (les autres regardent). **3 joueurs au maximum** : s'ils sont plus nombreux à
    égalité, passent d'abord ceux qui ont le plus de rangs exacts, puis le temps de réponse moyen le plus court, puis
    l'arrivée la plus ancienne dans le salon (`pickFinalists`, règle déterministe) ; les autres ex aequo sont classés juste
    derrière les finalistes. Le meilleur score de la manche
    l'emporte ; ses points ne s'ajoutent pas au total. Toujours à égalité : nouvelle manche, 3 au maximum, puis la
    réponse la plus rapide (temps mesuré par le serveur) parmi les meilleurs. Le résultat indique comment la victoire a
    été obtenue (aux points, en mort subite, à la rapidité, ou partagée sans l'option). Règles dans
    `packages/shared/src/room-rules.ts`, testées dans `room-rules.test.ts`.
  - **Duels par équipes** (format choisi à la création : 2 contre 2 ou 3 contre 3) : deux équipes de même taille, chacun
    répond seul au même clip. Un nouveau joueur va dans l'équipe la moins remplie ; il peut en changer tant qu'il y a de
    la place, l'hôte peut placer les joueurs. Lancement quand les deux équipes sont complètes. Score d'équipe = somme
    des points de ses joueurs (un joueur parti garde ses points). Égalité : mort subite entre les deux équipes si
    l'option est active (somme des points de la manche décisive, puis temps de réponse moyen), sinon match nul. Une
    équipe dont tous les joueurs sont partis perd aussitôt par abandon. Seul l'hôte est VIP : les joueurs des deux
    équipes jouent gratuitement.
  - **Intrus** (format choisi à la création, 4 à 8 joueurs, chacun pour soi) : à chaque manche, un joueur
    tiré au sort reçoit un autre clip du même jeu (rang éloigné d'au moins 2 crans, difficulté proche si possible), sans
    le savoir. Personne n'est intrus deux fois tant que d'autres ne l'ont pas été. Chacun répond comme d'habitude
    (points sur son propre clip), puis vote 25 s pour l'intrus d'après les rangs proposés par chacun (pas de texte
    libre, donc rien à modérer ; pas de vote pour soi, un seul vote). Intrus démasqué (strictement le plus de votes) :
    +100 à chaque bon votant ; sinon +200 pour l'intrus. Points du vote enregistrés une seule fois (`room_bonuses`,
    clé joueur + manche). L'intrus, son clip et les votes ne sont dévoilés qu'à la fin du vote ; pendant une manche,
    les scores affichés n'incluent pas encore la manche en cours (sinon on pourrait en déduire le rang réel).
  - **Jetons virtuels et mode Confiance : supprimés.** Plus de route `/tokens`, plus de mises ni de solde. La migration
    `20261031000000_ranked_seasons_public_rooms` déplace les données (soldes, journal, mises, salons joués en mode
    Confiance) dans le schéma PostgreSQL `archive`, hors de l'application, sans rien effacer ; le VIP, la boutique et
    les achats Stripe et Google Play n'en dépendaient pas et ne changent pas.
  - Limites : 20 salons créés par heure, 15 codes faux par joueur et par heure (puis blocage d'une heure), 30
    « Jouer maintenant » et 20 expulsions par minute, réponses en double refusées (jeton à usage unique et contrainte
    d'unicité en base).
- **Classement compétitif** (`/ranked`, depuis Duels et Classements) : cote globale et par jeu, distincte du rang réel
  dans les jeux, calculée uniquement par l'API. **Seuls les duels « au hasard » officiels comptent** : jamais les duels
  entre amis, les salons publics ou privés (équipes comprises), les tournois, ni les duels annulés, expirés ou non
  terminés. L'admissibilité est décidée par le serveur d'après le duel enregistré, jamais d'après un champ envoyé par
  l'application. Un duel sur un jeu compte pour ce jeu et pour le global ; « Tous les jeux » pour le global seulement.
  - **Cote de départ 500** (plancher 100) ; méthode Elo : battre un joueur mieux classé rapporte plus, perdre contre un
    joueur moins bien classé coûte plus. Coefficient 32 pendant les 20 premiers duels admissibles de la carrière, 20 à
    partir du 21e. L'interface montre seulement les points gagnés ou perdus, la cote, le rang et la progression vers le
    rang suivant.
  - **Rangs** : une seule échelle, `RATING_TIERS` dans `packages/shared/src/ratings.ts` (API, site et application) :
    Bronze 100, Argent 350, Or 500, Platine 650, Diamant 800, Maître 1000. C'est l'échelle d'origine (mêmes écarts),
    alignée sur la cote de départ ; la migration a décalé les cotes existantes de 500 points (plancher 100), chacun garde
    donc son rang. Une cote exactement au seuil appartient au rang du seuil.
  - **Abandon** : défaite pour celui qui abandonne. Avant la fin de la première manche, le gagnant n'est pas crédité
    (`EARLY_FORFEIT`, contre les victoires arrangées). Une déconnexion n'est jamais un abandon : le duel continue au
    chrono et le joueur peut revenir.
  - Anti-arrangement : contre un même adversaire, seuls 3 duels par 24 heures glissantes font bouger la cote (les
    suivants sont inscrits à l'historique, sans effet, `PAIR_LIMIT`). Lignes verrouillées dans un ordre fixe : la limite
    tient avec des duels traités en même temps. Le VIP n'intervient pas dans le calcul.
  - Chaque duel n'est compté qu'une fois par joueur et par classement (`rating_changes`, clé joueur + classement +
    duel ; contrôles « avant + variation = après » et raison obligatoire d'un duel non compté). Calcul à la fin du duel ;
    rattrapage chaque minute des duels terminés sans cote (une seule instance de l'API, verrou Redis).
  - Classement public : **5 duels admissibles dans la saison** (les duels non comptés ne comptent pas), joueurs bannis
    ou supprimés exclus, places partagées à cote égale.
  - **Saisons** (dates gérées dans l'administration, les mêmes que les classements des défis) : à la fin d'une saison,
    l'API archive le classement final (`competitive_season_results` : cote, meilleure cote, rang, place, statistiques)
    puis chaque cote repart **au seuil minimal du rang atteint** (Diamant à 870 → 800 ; Maître à 1450 → 1000 ; 799, juste
    sous le Diamant → 650). Joueur non classé (moins de 5 duels dans la saison) : même règle, sans jamais dépasser 500.
    Les compteurs de la saison repartent à zéro, les duels de carrière sont conservés. Archivage et réinitialisation se
    font dans une seule transaction, une seule fois : saison verrouillée et date `seasons.competitive_reset_at` (une
    seconde exécution, simultanée ou après un redémarrage, ne fait rien). Un duel terminé après la fin d'une saison mais
    avant sa clôture (au plus une minute) compte pour la saison suivante. Archives : `/ranked/seasons`
    (`GET /ratings/seasons`, `GET /ratings/seasons/:key?scope=`).
- **Tournois privés** (`/tournaments`, depuis l'écran Salons) : tableau à élimination directe de 4, 8 ou 16 places.
  **Seul l'organisateur doit être VIP** (relu en base à la création et au lancement) ; s'inscrire avec le code ou le lien
  `/tournaments/join/CODE`, jouer et gagner est gratuit, et un tournoi lancé va à son terme même si le VIP du créateur se
  termine. Réglages : jeu, places, 3 ou 5 manches par match, temps de réponse.
  - Lancement par l'hôte (VIP relu en base au lancement) à partir de 3 inscrits ; têtes de série tirées au sort (aléa
    cryptographique), tableau à la puissance de 2 suffisante, meilleures têtes de série qualifiées d'office s'il manque des joueurs (1 et 2 ne peuvent
    se rencontrer qu'en finale).
  - Match : dès que les deux adversaires sont connus, ils ont 5 minutes pour cliquer sur « Je suis prêt » ; le salon du
    match (2 joueurs, mort subite, clips jamais proposés par l'un d'eux) est alors créé et lancé, et les deux joueurs y
    sont envoyés. Un seul joueur prêt à l'heure limite : il gagne par forfait ; aucun : la meilleure tête de série passe.
    Égalité parfaite après la mort subite : meilleure tête de série. Quitter le tournoi = forfait. La mort subite n'y
    sert qu'à départager les deux joueurs : elle fait partie des règles du tournoi (organisé par un VIP) et ne demande
    pas le VIP aux participants.
  - Le gagnant passe au tour suivant dès la fin de son match ; places finales : 1er, 2e, puis places partagées par tour
    (3e pour les demi-finalistes, 5e pour les quarts, 9e pour les huitièmes). Statistiques : victoires (hors
    qualifications d'office) et points marqués en match. Suivi des matchs et des heures limites par une boucle d'une
    seconde (une seule instance de l'API, verrou Redis) ; notifications en direct et push quand un match est prêt.
  - Organisateur qui quitte avant le lancement : l'organisation passe au plus ancien inscrit VIP, jamais à un joueur
    gratuit (qui ne pourrait pas lancer). Sans inscrit VIP, le tournoi reste en attente sans organisateur ; un inscrit VIP
    peut reprendre l'organisation (`POST /tournaments/:id/claim-host`, VIP relu en base, une seule reprise aboutit en cas
    de demandes simultanées). Départs, reprises et lancement passent sous verrou du tournoi.
  - Inscriptions non lancées fermées au bout de deux heures (ou au départ du dernier inscrit) ; 10 tournois créés par heure au plus.
- **Images des rangs** : chaque rang s'affiche avec un emblème (choix du rang, résultat). Par défaut, emblème RankGuess aux
  couleurs du rang ; l'administration peut envoyer sa propre image par rang (page « Rangs » : PNG, JPEG ou WebP, 512 Ko
  maximum, stockée en base). Utiliser uniquement des images dont vous détenez les droits.
- **Profils publics** : un clic sur un joueur (classements, chat global, amis, duels) ouvre son profil : niveau,
  statistiques, bilan des duels et succès, avec les boutons « Ajouter en ami », « Accepter », « Défier en duel » et
  « Envoyer un message » selon votre relation.
- **Son des clips** : sur mobile le son est activé par défaut, avec un bouton pour le couper ou le rétablir. Sur le site,
  la vidéo démarre sans le son (règle des navigateurs pour la lecture automatique) : l'icône du lecteur l'active.
- **Clips proposés** : chaque joueur peut envoyer un clip (« Proposer un clip ») : jeu, vidéo, **pseudo en jeu** (obligatoire),
  rang réel, plateforme et région (facultatives). Le pseudo en jeu est distinct du pseudo RankGuess et n'est montré aux joueurs
  qu'après leur réponse. L'équipe accepte le clip, le refuse avec une raison, ou le supprime. Statut dans « Mes clips ».
  Durée : **de 5 secondes à 1 minute**, 150 Mo au maximum (mêmes limites pour les clips ajoutés par l'équipe). En duel,
  une manche dure au moins le temps du clip plus 10 secondes.
- **Classements** : Global et Amis, par jour, semaine, saison, depuis toujours et record Infini, mis à jour en direct ;
  tous jeux confondus ou par jeu.
- **Classement des contributeurs** (onglet « Contributeurs » des classements, site et application) : nombre de clips
  proposés par chaque joueur et acceptés par l'équipe, par saison (date d'acceptation) ou depuis le lancement. Les clips
  de l'équipe, refusés ou supprimés ne comptent pas ; à égalité, le premier à atteindre ce nombre passe devant. À la
  clôture de chaque saison, le premier reçoit le titre **« Contributeur saison N »**.
- **Saisons** (administration → « Saisons ») : chaque saison a un nom, un numéro facultatif (sans numéro : saison bêta
  ou événement), des dates de début et de fin libres (heure UTC, comme les défis du jour) et ses récompenses de fin de
  saison (noms et couleurs des titres Champion et Podium, du badge Top 10 et du titre du meilleur contributeur), qu'on
  peut aussi désactiver. Les administrateurs créent une saison, modifient une saison à venir (tout), en cours (tout sauf
  la date de début) ou clôturée (le nom seulement), et suppriment une saison qui n'a pas commencé. Deux saisons ne se
  chevauchent jamais ; entre deux saisons, seuls les classements jour, semaine et total avancent et l'onglet Saison
  annonce la prochaine. Une saison terminée est clôturée automatiquement dans l'heure : classement archivé (consultable
  dans l'onglet Saison) et, si elle a des récompenses, succès et titres attribués. Au premier démarrage de cette
  version, le mois en cours devient la **Saison bêta** (sans récompense, scores conservés) et le mois suivant la
  **Saison 1**. Où les voir : onglet « Saison » des classements, encart de « Défis du jour », page « Saisons » de
  l'administration (statut, récompenses, joueurs classés, top 10). Toutes les modifications sont journalisées.
- **Succès** : page « Mes succès » (menu du compte, profil, application mobile) avec les succès obtenus et leur date,
  l'avancement des autres, leur rareté et le bonus d'XP. Séries de victoires (rangs exacts d'affilée, tous modes) :
  5, 10, 25, 50 et 100 ; séries de jours ; « Grand chelem » et « Sans faute » sur tous les défis du jour ; experts par jeu ;
  amis et clips acceptés ; duels gagnés (1, 10, 50) ; « Champion de la saison 1 », « Champion de saison », « Podium » et « Top 10 ».
- **Chat global** : salon public pour tous les joueurs connectés, en temps réel. Chacun peut supprimer ses messages,
  l'équipe peut supprimer n'importe quel message (page « Chat global » de l'administration). Anti-spam : 3 s minimum entre
  deux messages, 8 messages par minute au maximum, messages identiques, caractères répétés, liens multiples et texte
  tout en majuscules refusés.
- **Amis** : recherche par pseudo, demandes, acceptation, refus, suppression.
- **Suggestions** (onglet « Suggestions » du site, menu du compte, profil de l'application) : le joueur propose une idée
  (catégorie et texte, 5 par 24 heures au maximum), suit son statut (« En attente », « Retenue », « Réalisée »,
  « Non retenue ») et lit la réponse de l'équipe ; il peut retirer une suggestion pas encore traitée. L'équipe
  (modération et administration) les traite dans la page « Suggestions » de l'administration (web et application) :
  statut, réponse facultative, suppression des messages hors sujet. L'auteur reçoit une notification sur son téléphone.
- **Boutique VIP** (menu du compte, profil, application) : passes VIP 1 mois (4,99 €), 3 mois (12,99 €) et 12 mois (39,99 €),
  paiement unique par carte via Stripe Checkout, sans abonnement. Avantages : +50 % d'XP sur chaque réponse, badge VIP
  (classements, chat, profil), Plus haut / Plus bas, création de salons (publics ou privés, tous modes et réglages) et
  de tournois (voir « Salons »). Restent gratuits : deviner le rang (défis du jour, Infini), duels classés et classement
  compétitif, « Jouer maintenant », salons gratuits par défaut, participation à tous les salons et aux tournois sur
  invitation. Le VIP n'apporte aucun point au classement compétitif. Un pass acheté pendant un VIP en cours s'ajoute à sa date de fin. Sans `STRIPE_SECRET_KEY`,
  la boutique s'affiche mais l'achat est indisponible. L'administration peut offrir ou retirer le VIP (page Utilisateurs).
- **Promo du moment** : réutilisable à chaque événement (lancement, Noël, anniversaire du site…). Nom affiché aux joueurs,
  prix promo par pass, fin automatique facultative (date et heure). Par défaut : « Offre de lancement » à moitié prix
  (2,49 €, 6,49 €, 19,99 €). Le site affiche le nom de la promo, le prix promo et le prix normal appliqué ensuite (pas de
  faux prix barré) ; les CGV suivent. Les réglages enregistrés avant (offre de lancement) sont repris automatiquement.
- **Boutique modifiable** (administration → « Boutique », site ou application, fondateur) : promo du moment et, pour
  chaque pass, nom, durée, prix normal, prix promo, étiquette (« −13 % »…) et mise en vente.
  Appliqué tout de suite au site et aux conditions générales de vente (prix lus en direct), journalisé pass par pass.
  Les identifiants des passes (`vip_1m`, `vip_3m`, `vip_12m`) restent fixes : ce sont ceux de Google Play, dont les prix se
  changent dans la Play Console au même moment.
- **VIP à offrir** (site uniquement) : bouton « Offrir » sous chaque pass → à un ami de sa liste (VIP activé dès le paiement,
  notification et email) ou sous forme de **code cadeau** `RG-XXXX-XXXX-XXXX` à transmettre (affiché après le paiement, envoyé
  par email, visible dans « Mes achats » avec un lien `/shop?code=…`). Les codes sont stockés hachés pour la recherche et
  chiffrés pour être réaffichés. Utilisation : boutique du site, « Tu as un code cadeau ? » (compte vérifié, une fois par
  joueur ; 10 codes faux par heure et par compte au maximum).
- **Codes de l'équipe** (administration → Boutique) : création par lots (jusqu'à 100), durée du VIP, nombre d'utilisations,
  date limite et note interne ; liste avec compteur et désactivation.
- **Clips de l'administration** : filtres « En attente », « Acceptés », « Refusés », et pour les défis du jour
  « Défi du jour » (les clips des défis d'aujourd'hui, avec le nombre de réponses), « Planifiés » (jours suivants) et « Disponibles »
  (acceptés, jamais passés en défi : ceux tirés au sort pour les prochains défis), filtre par jeu, et badges de passage
  en défi sur chaque clip. Un clip du défi du jour peut être supprimé même si des joueurs y ont déjà répondu : un autre
  clip le remplace aussitôt et ceux qui avaient répondu gardent leur résultat. Page « Défis du jour » : planifier un clip
  sur un défi précis (n° 1 à 3) ou sur la première place libre du jour ; un clip déjà planifié disparaît de la liste des
  clips à choisir. Retirer un clip du planning ou supprimer le clip directement depuis le calendrier.
- **Remise à zéro d'un joueur** (administration, page Utilisateurs, « Réinitialiser les stats ») : en cas de faille
  exploitée ou de triche, XP et niveau, scores et places dans tous les classements (saisons archivées comprises),
  pourcentage de réussite, séries, record Infini, statistiques par jeu, succès et bilan des duels repartent de zéro.
  Ses anciennes réponses ne comptent plus, mais les défis du jour déjà joués ne peuvent pas être rejoués. Il faut retaper
  le pseudo pour confirmer ; l'action est inscrite au journal d'audit.
- **Suppression** : un joueur peut supprimer son compte (profil, en retapant son pseudo) et n'importe lequel de ses clips ;
  l'administration peut supprimer un compte, supprimer un clip depuis la liste ou annuler l'acceptation d'un clip.
  Toutes les confirmations passent par une fenêtre de l'application (plus aucune fenêtre du navigateur).
- **Messagerie privée** : discussion entre amis, en temps réel, avec historique, messages non lus et notification push sur mobile.

### Barème

| Écart avec le rang réel | Rang exact | 1 rang | 2 rangs | 3 rangs ou plus |
|---|---|---|---|---|
| Points | 100 | 20 | 5 | 0 |

L'écart se calcule sur la position des rangs dans l'échelle de chaque jeu, jamais sur leur nom. Exemple, clip Gold :
Gold 100 · Silver ou Platinum 20 · Bronze ou Emerald 5 · Diamond et au-dessus 0. La règle est codée une seule fois dans
`packages/shared/src/scoring.ts`, utilisée par l'API pour le score officiel et par les écrans pour l'affichage.

## Commandes

```bash
npm run dev            # API + site + administration
npm run mobile         # application mobile (Expo), après vérification des dépendances
npm run reinstall      # réinstallation propre (supprime tous les node_modules)
npm run lint           # ESLint sur tout le projet
npm run typecheck      # vérification TypeScript
npm test               # tests unitaires des règles partagées (barème, Elo, rangs, saisons, salons…)
npm run build          # build de production (API, site, administration)
npm run db:down        # arrête PostgreSQL et Redis
npm run admin:promote -- <pseudo> [OWNER|ADMIN|MODERATOR|REVIEWER|USER] [--transfer]
npm run account:password -- <pseudo> <email>   # email + mot de passe pour un compte existant
```

Remise à zéro complète : `docker compose down -v`, supprimer `apps/api/storage`, puis `npm run dev`.

### Tests d'intégration de l'API

`apps/api/test/integration/` : salons (création VIP, participation gratuite, transfert d'hôte au départ et à la
déconnexion, salon retiré en fin de partie, salle d'attente vide supprimée, mort subite à 3 finalistes, salons par
défaut sans doublon, sans expulsion ni placement d'équipe par l'hôte, jeux tournants qui ont assez de clips),
transfert d'hôte (coupure de moins de 30 s sans effet, message au retour après une absence), « Jouer maintenant »
(demandes simultanées, dernière place), en-tête `X-App-Version`, objets SQL hors Prisma après migration,
classement (exclusions, limite par adversaire avec duels simultanés, abandon, éligibilité, coefficient, VIP), fin de
saison (archive, seuils, double exécution), suppression des jetons et VIP. Ils parlent à une API démarrée et lisent la
base ; ils refusent de tourner ailleurs qu'en CI ou sur une base locale dédiée dont le nom finit par `_test` (le test
des saisons réinitialise toutes les cotes de cette base). Ils sont lancés automatiquement par la CI. En local :

```bash
createdb -h localhost -U ranksight ranksight_test        # base dédiée (une seule fois)
DATABASE_URL=postgresql://ranksight:ranksight@localhost:5432/ranksight_test npx prisma migrate deploy   # dans apps/api
DATABASE_URL=postgresql://ranksight:ranksight@localhost:5432/ranksight_test npx tsx --env-file=../../.env prisma/seed.ts
DATABASE_URL=postgresql://ranksight:ranksight@localhost:5432/ranksight_test node --env-file=../../.env dist/main.js   # API de test
DATABASE_URL=postgresql://ranksight:ranksight@localhost:5432/ranksight_test npm run test:integration -w @ranksight/api
```

### Tests d'interface (Playwright)

`apps/web/e2e/` : parcours du site dans Chromium — Duels et Salons séparés (ordinateur et téléphone), joueur gratuit
(pas de création, salon gratuit rejoint, devenu hôte, aucun bouton « Retirer » et expulsion refusée par l'API), VIP
(création, lien d'invitation copié, joueur gratuit qui rejoint par le lien, expulsion dans son salon), fin de partie
(classement, salon fermé), transfert d'hôte (coupure de moins de 30 s sans message ; absence plus longue : rôle
transféré et message « Tu n'es plus l'hôte » au retour de la connexion). Les données sont préparées dans la base de
test (même garde-fou que les tests d'intégration) ; aucune attente arbitraire, sauf la durée de coupure simulée.
La CI les lance dans le travail `e2e-web`. En local, avec l'API de test démarrée (voir ci-dessus) :

```bash
npm run build -w @ranksight/web && (cd apps/web && npx next start --port 3000) &   # site sur la même API
cd apps/web && npx playwright install chromium                                   # une seule fois
DATABASE_URL=postgresql://ranksight:ranksight@localhost:5432/ranksight_test npm run test:e2e
```

Rapport en cas d'échec : `apps/web/playwright-report` (CI : artefact `playwright-report`).

### Migrations sûres

Les migrations sont des fichiers SQL versionnés (`apps/api/prisma/migrations`), appliqués **uniquement** par
`prisma migrate deploy` (au démarrage de l'API, en CI et sur le serveur). Certaines contiennent des objets que
`schema.prisma` ne sait pas décrire : contraintes `CHECK`, contrainte d'exclusion `seasons_no_overlap` (saisons qui ne se
chevauchent pas), index unique partiel `rooms_system_slot_lobby_key` (un seul salon par défaut en attente par
emplacement), déclencheur `audit_logs_append_only` (journal d'audit en ajout seul) et schéma `archive` (jetons archivés).

Pourquoi `prisma migrate dev` est dangereux ici : pour générer une migration, Prisma compare la base obtenue par les
migrations au fichier `schema.prisma`. L'index partiel n'y étant pas déclaré, Prisma peut le considérer comme superflu
et écrire `DROP INDEX "rooms_system_slot_lobby_key"` dans la nouvelle migration ; appliquée telle quelle, elle
autoriserait des salons par défaut en double (comportement non reproduit ici faute du moteur de migration natif : à
vérifier à la première migration générée). S'il détecte un écart (base modifiée à la main, migration éditée), `migrate dev` propose
aussi de **réinitialiser la base** (toutes les données effacées). Les contraintes `CHECK` et le déclencheur sont ignorés
par Prisma : ni supprimés, ni recréés si on les perd.

Procédure :

1. Modifier `schema.prisma`, puis générer la migration **sans l'appliquer**, sur la base de développement locale
   seulement : `npm run prisma:migrate:create -w @ranksight/api -- --name <nom>`. Ne jamais lancer `migrate dev`,
   `migrate reset` ou `db push` sur une base qui contient des données à garder (serveur, copie de production).
2. Relire le SQL généré : supprimer toute ligne qui retire un objet de la liste ci-dessus (en particulier
   `DROP INDEX "rooms_system_slot_lobby_key"`), vérifier qu'aucune colonne remplie n'est supprimée ou rendue obligatoire
   sans valeur par défaut, et ajouter à la main le SQL que Prisma ne sait pas écrire (`CHECK`, index partiel…).
3. Appliquer avec `npx prisma migrate deploy` (dans `apps/api`), puis `npx prisma generate` pour le client. La
   génération du client ne touche jamais la base.
4. Lancer les tests d'intégration : `schema-objects.test.mjs` échoue si un objet de la liste a disparu ou si un nouvel
   objet SQL n'y est pas inscrit (ajouter alors son nom dans `apps/api/prisma/sql-only-objects.txt`, liste partagée
   avec `deploy/restore.sh`).
5. Avant la mise en production, répéter la migration sur une copie de la sauvegarde (voir `deploy/README.md`). Une
   migration déjà appliquée ne se modifie plus : corriger par une nouvelle migration.

## Arborescence

```
ranksight/
├── apps/
│   ├── api/
│   │   ├── prisma/          schema.prisma · migrations/ · seed.ts · promote.ts · set-password.ts
│   │   └── src/
│   │       ├── common/      guards (JWT, rôles, Premium), décorateurs, validation, journal d'audit
│   │       ├── redis/       connexion Redis + adaptateur Socket.IO multi-instances
│   │       └── modules/     auth · users · games · clips (jeu + propositions) · guesses · leaderboards
│   │                        friends · chat (privé + global) · mail · shop (VIP, Stripe) · achievements · versus (duels) · reports · admin · storage
│   │                        notifications · moderation (blocages, signalements) · contact · maintenance (conservation des données)
│   ├── web/                 app/ (accueil, login, signup, forgot-password, reset-password, play/daily/[game],
│   │                        play/infinite, versus, versus/[id], players/[id], leaderboard, achievements, shop, chat, friends, submit, my-clips, profile,
│   │                        verify-email, how-to-play, faq, contact, legal/{mentions,cgu,cgv,confidentialite,cookies})
│   ├── admin/               app/ (vue d'ensemble, clips, ajout, défis du jour, saisons, rangs, signalements clips et joueurs,
│   │                        chat global, utilisateurs, stockage, sécurité du compte)
│   └── mobile/              app/ (onglets dont Défis, Duels et Chat, login, signup, forgot-password, daily/[game], achievements,
│                            shop, chat/[id], player/[id], versus/[id], submit, my-clips)
├── packages/shared/         scoring.ts · schemas.ts
├── scripts/                 préparation de npm run dev et npm run mobile
├── deploy/                  mise en production : docker-compose.prod.yml, Caddyfile, sauvegardes, .env.production.example
└── docker-compose.yml       PostgreSQL + Redis (développement)
```

## Sécurité

- **Comptes** : mots de passe hachés (scrypt), verrouillage 15 minutes après 10 mots de passe incorrects, alerte par email
  quand le mot de passe change, « Se déconnecter de tous les appareils » (profil), confirmation de l'adresse email
  (nécessaire pour écrire et proposer des clips), acceptation des CGU et déclaration d'avoir 15 ans ou plus.
- **Administration** : double authentification (application d'authentification, codes de secours), facultative par
  défaut (`ADMIN_REQUIRE_2FA=false` : chaque membre l'active ou la désactive sur son compte) ; `true` la rend obligatoire
  pour la modération et l'administration. Quand elle est active, un code est demandé une fois par session et par 12 heures. Secret chiffré en base
  (AES-256-GCM). Un administrateur peut la retirer à un membre qui a perdu son téléphone. Actions journalisées avec l'adresse IP.
- **Démarrage refusé en production** si les secrets JWT sont faibles, si une adresse n'est pas en HTTPS, si CORS contient
  localhost ou si la base utilise le mot de passe de développement.
- **En-têtes** : politique de sécurité du contenu (CSP) stricte sur le site, l'administration et l'API, HSTS, pas
  d'intégration dans un cadre, polices hébergées avec le site (aucune requête vers Google).
- **Vidéos** : chaque fichier envoyé est analysé (ffprobe) ; un fichier qui n'est pas une vidéo est refusé automatiquement.
- **Suivi des erreurs** (facultatif) : `SENTRY_DSN` (API) et `NEXT_PUBLIC_SENTRY_DSN` (site), sans données personnelles.
- `/health` (état de l'API, de PostgreSQL et de Redis), `/.well-known/security.txt`, mises à jour de sécurité Dependabot.

## Administration dans l'application

Profil → « Administration » (équipe uniquement ; « Tri des clips » pour les trieurs). Mêmes droits et même double
authentification que l'administration web :

- **Accueil** : chiffres du jour, annonce du site et de l'application (texte, type, durée), accès aux outils.
- **Tri des clips** : vidéo, rang annoncé, preuve, pseudo en jeu ; valider ou refuser avec un motif.
- **Clips à valider** (modération) : clips pré-triés ou sans avis, confirmation des avis en lot, fiche du clip avec
  rang corrigé, difficulté, acceptation ou refus motivé.
- **Signalements** : joueurs (message signalé, suppression du message, coupure du chat, bannissement pour les
  administrateurs) et clips (voir, retirer, classer sans suite).
- **Suggestions** (modération) : idées des joueurs par statut, réponse à l'auteur, suppression.
- **Joueurs** : recherche, rôle, chat, VIP, email, photo, double authentification, statistiques, bannissement, suppression.
- **Boutique** (fondateur) : promo du moment, passes, codes cadeaux (création, partage, désactivation).
- **Sécurité du compte** : activation (ou désactivation, quand elle n'est pas obligatoire) de la double authentification
  depuis le téléphone (clé ouverte directement dans l'application d'authentification, codes de secours à enregistrer).

Le planning des défis du jour, les saisons, les rangs, les récompenses et le stockage restent sur l'administration web
(lien en bas de l'accueil), plus pratique sur un grand écran.

Clavier : les écrans de saisie utilisent `react-native-keyboard-controller` (inclus dans Expo Go), qui gère l'affichage
bord à bord d'Android : le champ actif reste toujours visible au-dessus du clavier. Les vidéos et photos sont envoyées
directement depuis le fichier du téléphone (`expo-file-system`), sans être copiées en mémoire.

## Modération

- Chaque joueur peut **signaler** un message (chat global, message privé reçu) ou un profil, et **bloquer** un joueur
  (plus d'amitié, de messages privés, de demandes d'ami ni de duels ; ses messages du chat global sont masqués).
- Administration, page « Signalements joueurs » : message signalé (copie conservée même s'il est supprimé), nombre de
  signalements sur le joueur, sanction (message supprimé, chat coupé 1 h à 30 jours, bannissement par un administrateur)
  ou classement sans suite. Page « Utilisateurs » : couper ou rétablir le chat d'un joueur.
- **Directement depuis le chat** (site et application) pour les modérateurs et administrateurs : supprimer un message,
  couper le chat d'un joueur (1 h, 24 h, 7 jours), effacer tous ses messages des dernières 24 heures, régler le **mode lent**
  (visible en direct par les joueurs, l'équipe n'est pas concernée). Sur le site, menu « Modérer » de chaque message ; dans
  l'application, appui long. Si la double authentification est active, le code est demandé une fois par session.
- **Mots interdits** (administration, page « Chat global ») : message refusé dans le chat global et les messages privés,
  y compris écrit avec des chiffres (« n00b »), des lettres répétées ou séparées (« c.o.n »).
- **Masquage automatique** : un message signalé par plusieurs joueurs différents (3 par défaut, réglable) est masqué en
  attendant la décision ; il réapparaît si le signalement est classé sans suite. Jamais pour un message de l'équipe.
- **Photo de profil** : signalable (« Photo de profil inappropriée ») et retirable par la modération.
- **Email non reçu** : un administrateur peut confirmer l'adresse d'un joueur depuis la page « Utilisateurs » (journalisé).

## Historique des joueurs (enquête)

Administration → « Utilisateurs » → nom du joueur ou bouton « Historique » (modération et administration) :

- **Parties** : chaque réponse avec date et heure, jeu et mode, partie (défi n° et date, partie Infini, duel et son
  issue), clip et rang réel, rang proposé, écart et résultat (exact, proche, manqué), score, XP, temps de réponse
  **mesuré par le serveur** (de la remise du clip à la réponse, enregistré depuis cette version : « — » pour les
  réponses plus anciennes) et temps de visionnage déclaré par l'application, identifiant de la réponse. 50 par page
  (pagination côté serveur), filtres par jeu, mode, résultat et période. Les réponses antérieures à une remise à zéro
  restent visibles, marquées « ne compte plus ».
- **Records et statistiques** : réponses, rangs exacts et taux de réussite, score total, moyen et meilleur score
  d'une partie, record Infini, séries, niveau ; parties jouées et terminées (défis du jour, Infini, duels) ;
  statistiques par mode et par jeu ; meilleures places de fin de saison ; évolution par semaine.
- **Journal** : actions de l'équipe et du système sur le compte, ses résultats et ses clips (rôle, statut, remise à
  zéro, VIP, chat, récompenses, signalements, nouveaux records Infini…), avec l'auteur (membre de l'équipe, joueur ou
  système), les valeurs avant et après et le **motif** saisi à la confirmation (bannissement, changement de rôle,
  remise à zéro). L'adresse IP n'est montrée qu'au fondateur.
- **Indicateurs** : contrôles recalculés à chaque ouverture, chacun avec sa règle et son résultat chiffré, et un lien
  vers les réponses en cause : scores hors barème, écarts incohérents, XP impossible, parties Infini incohérentes,
  compteurs du compte (réponses, rangs exacts, XP, niveau, statistiques par jeu, classement général) différents des
  réponses enregistrées, records non justifiés par une partie, réponses en double, taux de rangs exacts très supérieur
  à la moyenne, rangs exacts très rapides, rafales d'activité. Seuils dans `packages/shared/src/history.ts`.
  **Aucune sanction automatique** : bannir ou remettre à zéro reste une décision de l'équipe.

Le **journal d'audit** est en ajout seulement : un déclencheur PostgreSQL refuse toute modification et toute
suppression d'une entrée de moins d'un an (la purge automatique au-delà d'un an reste possible). Les événements qui
n'étaient pas enregistrés avant cette version (anciens records, anciens temps de réponse) ne sont pas reconstitués.

## Nouveaux joueurs : essai sans compte et parrainage

- **Essai sans compte** (`/essai`, `/essai/<jeu>`) : un visiteur joue les défis du jour d'hier d'un jeu (le dernier jour
  passé qui en a), sans inscription. Jamais un clip prévu en défi aujourd'hui ou plus tard (sa réponse fuirait) ; rien
  n'est enregistré (ni réponse, ni score, ni classement). Proposé sur l'accueil et à la place du simple « Connexion
  requise » des pages de jeu. API publique : `GET /v1/try/:jeu`, `POST /v1/try/answer`.
- **Parrainage** : chaque joueur a un lien `/r/<pseudo>` (profil, bouton « Partager »). Le visiteur qui ouvre ce lien voit
  qui l'invite ; le lien est gardé dans son navigateur et relié à son compte dès qu'il est connecté (email, Google ou
  Discord), dans les 7 jours qui suivent l'inscription, une seule fois, jamais soi-même. Quand le filleul a confirmé son
  adresse email et donné 10 réponses (dans les 60 jours), il reçoit `REFERRAL_FRIEND_VIP_DAYS` jours de VIP (3) et son
  parrain `REFERRAL_VIP_DAYS` (7), le parrain au plus `REFERRAL_MAX_PER_MONTH` fois (5) par période de 30 jours. Vérifié
  toutes les 10 minutes ; une ligne « VIP de parrainage » à 0 € dans « Mes achats », une entrée du journal d'audit et une
  notification sur le téléphone. Règles dans les CGU (article 5) et la FAQ.

## Rôles et tri des clips

| Rôle | Accès |
| --- | --- |
| Joueur | Le jeu |
| Trieur de clips | Le jeu, et dans l'administration seulement « Tri des clips » |
| Modérateur | Administration : clips, signalements, chat, joueurs (sans changer les rôles ni supprimer de compte) |
| Administrateur | Tout, sauf ce qui est réservé au fondateur (quand un fondateur existe) |
| Fondateur | Tout ; son compte est intouchable |

**Réservé au fondateur** (dès qu'un fondateur est nommé ; avant, les administrateurs y ont accès pour que le site ne
soit jamais bloqué) : nommer, rétrograder ou sanctionner un administrateur (les administrateurs ne peuvent pas se retirer
le grade entre eux), la boutique (prix, promo du moment, codes cadeaux), le VIP offert ou retiré, l'annonce du site et de
l'application, le stockage (place occupée, nettoyage), le journal d'audit, la suppression définitive d'un compte et le
retrait de la double authentification d'un membre. Les administrateurs gardent la modération (bannir, couper le chat,
remettre des statistiques à zéro, clips, signalements, récompenses, saisons, défis du jour).

- **Fondateur** : compte du propriétaire du site, unique. Personne d'autre ne peut changer son rôle, le bannir, le
  supprimer, remettre ses statistiques à zéro, retirer sa double authentification, sa photo, son VIP ou ses récompenses.
  Dès qu'un fondateur existe, lui seul peut nommer, rétrograder ou sanctionner un administrateur : un administrateur ne
  peut pas en écarter un autre. Sans fondateur, les administrateurs gardent les mêmes droits qu'avant.

- **Trieur de clips** : il regarde les clips proposés par les joueurs et donne un avis (valider, ou refuser avec un motif).
  Le clip reste en attente : rien n'est publié ni refusé sans la modération. Raccourcis clavier : V valider, R refuser,
  1 à 7 motifs, Entrée confirmer, P passer. Il peut annuler son dernier avis. Il ne trie jamais ses propres clips et ne
  voit pas qui a envoyé le clip. Dans le chat et le jeu, c'est un joueur comme les autres.
- **Confirmation** : dans « Clips » → « Pré-triés », la modération voit l'avis et son motif, confirme en lot
  (« Tout sélectionner » → « Confirmer les avis ») ou tranche autrement depuis la fiche du clip (le motif du trieur est
  proposé). La page « Tri des clips » montre aussi le bilan de chaque trieur (avis confirmés ou contredits).
- Le joueur reçoit une notification sur son téléphone quand son clip est accepté ou refusé (avec le motif).

## Annonce, pseudos, partage

- **Annonce** (administration, « Vue d'ensemble ») : un message en haut du site et de l'application (information,
  événement, maintenance), avec un lien et une date de fin facultatifs. Le joueur peut la fermer ; une nouvelle annonce
  réapparaît.
- **Pseudos** : 3 à 20 caractères, lettres accentuées comprises (« Élodie », « Zoé_42 »), chiffres, `_`, `-` et `.`.
  L'unicité ignore les accents et la casse : « elodie » est refusé si « Élodie » existe ; la recherche d'amis trouve
  « Élodie » en tapant « elodie ».
- **Pseudos réservés** : refusés à l'inscription et au changement de pseudo (« Admin », « Modo », « RankGuess_Officiel »,
  « Staff… »), ainsi que ceux qui contiennent un mot interdit du chat. Un nom Google ou Discord refusé devient « JoueurXXXX ».
- **Partage et installation** : icône du site, aperçu des liens partagés (Discord, X, WhatsApp), site installable sur
  l'écran d'accueil, pages « introuvable » et « erreur » aux couleurs du jeu.

## Titres, badges et cadres

- Trois types de récompenses : **titre** (sous le pseudo), **badge** (icône à côté du pseudo), **cadre** (anneau
  autour de la photo). Le joueur choisit ce qu'il équipe dans « Titres, badges et cadres » (menu du profil) ; c'est
  affiché dans le chat, les classements, les duels, la liste d'amis et le profil public.
- Obtention : **paliers de niveau** (Recrue au niveau 5, cadre Bronze au 10, Argent au 20, Or au 30, Néon au 50…),
  **succès** (« Œil de lynx », « Machine »…), **fin de saison** (titres « Champion saison N » et « Podium saison N »,
  badge « Top 10 saison N », titre « Contributeur saison N » pour le joueur qui a fait accepter le plus de clips,
  créés automatiquement à la clôture) ou **attribution par l'équipe** (Youtubeur, Streamer,
  Partenaire, Bêta-testeur…).
- **Comment l'obtenir** : chaque titre, badge et cadre indique sa provenance (« Succès « X » », « Atteindre le niveau N »,
  « 1re place du classement de la saison N », « Attribué par l'équipe : <description> » ; « Succès secret » pour un succès
  caché). Affiché dans « Titres, badges et cadres » (« Obtenu : … », « Pour l'obtenir : … »), sur le profil public, en
  info-bulle sur les badges et titres du site, et d'un appui sur un badge dans l'application.
- Administration, page « Récompenses » : créer et modifier (nom, couleur, icône, dégradé du cadre, condition de
  déblocage), désactiver, voir les joueurs qui l'ont, attribuer par pseudo avec une raison interne, retirer. Une
  récompense automatique créée après coup est donnée tout de suite aux joueurs qui remplissent déjà la condition.
  Depuis la fiche d'un joueur (« Utilisateurs » → « Récompenses ») : ses récompenses, attribution et retrait.
- La remise à zéro des statistiques retire les récompenses gagnées en jouant ; celles données par l'équipe restent.

## Photo de profil

Envoyée depuis le profil (site ou application) : JPEG, PNG ou WebP jusqu'à 5 Mo. Le serveur la recadre en carré
256 × 256, la convertit en WebP et supprime les métadonnées (dont la position GPS des photos de téléphone). L'ancienne
photo est supprimée à chaque changement. Il faut avoir confirmé son adresse email. L'adresse enregistrée ne contient pas de domaine
(`/v1/avatars/<fichier>.webp`) : le site, l'administration et l'application la complètent avec l'adresse de l'API qu'ils
utilisent, ce qui permet de voir les photos depuis un téléphone. Une photo introuvable laisse place à l'initiale du pseudo.

## Clips à lien (YouTube, Medal) et recherche de clips

- **Clips à lien** : la vidéo reste chez YouTube ou Medal et se lit avec leur lecteur intégré (passage choisi pour
  YouTube) ; rien n'est téléchargé. Joués dans les parties avec `LINK_CLIPS_IN_GAMES=true`.
- **Ajout direct par l'équipe** (administration → « Ajouter un clip » → « Lien YouTube ou Medal ») : vidéo publique, rang
  vérifié par l'équipe, publiée aussitôt. L'auteur de la vidéo est crédité aux joueurs après leur réponse (lu chez
  YouTube ou Medal si non indiqué). Refusé si la vidéo n'est plus en ligne ou si son titre (affiché par le lecteur) donne le
  rang. Jamais repris sur les réseaux sociaux (seul l'auteur peut donner cet accord). Un créateur peut demander le retrait
  depuis « Contact » (FAQ).
- **Vérification des liens** chaque nuit (5 h 20 UTC, `LINK_CHECK_DAILY=true`) et à la demande : une vidéo supprimée,
  privée ou dont l'intégration est désactivée n'est plus tirée dans les parties (le défi du jour qui l'utilisait est
  remplacé), apparaît en rouge dans « Clips » et dans le filtre « Indisponibles », et une alerte s'affiche sur la vue
  d'ensemble. « Supprimer les indisponibles » (administrateurs) les supprime d'un coup, pour Medal, YouTube ou les deux.
- **Filtre « Source »** de la page « Clips » : fichier, YouTube, Medal, indisponibles (avec le nombre de clips de chaque).
- **Recherche de clips** (administrateurs, « Recherche de clips ») : API officielles uniquement.
  - YouTube (`YOUTUBE_API_KEY`, clé « YouTube Data API v3 », quota gratuit suffisant) : vidéos publiques et intégrables,
    rang jamais cité dans le titre (le lecteur l'affiche) :
    - vidéos courtes où le joueur demande de deviner son rang (« guess my rank », « devine mon rang », « adivina mi
      rango »…) ;
    - vidéos courtes dont la description ou les mots-clés citent un seul rang (rang proposé, à vérifier) ;
    - épisodes d'émissions « guess the rank » / « guess the elo » (jusqu'à 2 h, publiés depuis
      `SCOUTING_YOUTUBE_EPISODE_DAYS` jours, 730 par défaut) : « Découper l'épisode » ajoute chaque clip de l'épisode
      comme un passage arrêté avant la révélation du rang, un par un (le début du suivant est proposé).
    « Ajouter directement » : rang vérifié dans la vidéo, passage choisi avant la révélation, aperçu, publication.
    Environ 35 recherches par jour pour 4 jeux (3 500 unités sur les 10 000 du quota gratuit).
  - Twitch et Reddit : clips dont le titre donne le rang ; demande d'accord à l'auteur avec un lien d'invitation.

## Streamers partenaires (accord global par message privé Twitch)

- La recherche de clips repère des clips Twitch dont le titre donne le rang. Les streamers qui en ont au moins
  `SCOUTING_PARTNER_MIN_CLIPS` (2 par défaut) reçoivent **un seul** message privé Twitch (français pour une chaîne
  francophone, anglais sinon, 500 caractères au plus), envoyé depuis le compte Twitch de l'équipe, avec un lien
  `/partenaire/<code>`. Sans réponse, rien n'est utilisé et le streamer n'est jamais relancé.
- Sur la page du lien, le streamer se connecte avec Twitch (droit `channel:manage:clips`, pour prouver que la chaîne est
  la sienne), choisit ses clips et accepte les conditions (utilisation dans le jeu, gratuite et non exclusive, nom de la
  chaîne affiché après chaque réponse, retrait sur demande, jamais sur les réseaux sociaux sans nouvel accord). Les clips
  choisis sont téléchargés par l'API officielle de Twitch (« Get Clips Download »), compressés, et arrivent dans « Clips »
  en attente, avec le rang cité dans le titre (à vérifier). Son jeton Twitch n'est gardé que 30 minutes (chiffré) puis
  révoqué. Il peut aussi refuser (« Non merci »).
- Administration → Recherche de clips → « Streamers partenaires » : connecter le compte Twitch d'envoi (droit
  `user:manage:whispers` ; ce compte doit avoir un **numéro de téléphone vérifié**), envoyer maintenant, suivre les réponses.
  Envoi automatique chaque jour à 14 h (`SCOUTING_PARTNER_DAILY`), `SCOUTING_PARTNER_PER_DAY` messages au plus (Twitch
  limite à 40 nouveaux destinataires par jour). Un streamer qui refuse les messages privés des inconnus est noté « refusé
  par Twitch » et n'est pas recontacté.
- À déclarer une fois dans l'application Twitch (dev.twitch.tv → Applications → OAuth Redirect URLs) :
  `https://api.<domaine>/v1/partners/twitch/callback` (même adresse pour les deux connexions).

## Stockage des vidéos

- Compression automatique à l'envoi : 720p, H.264 + AAC, démarrage rapide, image d'aperçu (ffmpeg, installé dans
  l'image Docker ; facultatif en local).
- Nettoyage chaque nuit (3 h 30 UTC) : vidéos des clips supprimés, des clips refusés depuis 14 jours, envois abandonnés.
- Administration, page « Stockage » : espace utilisé, gain de la compression, dernier nettoyage, bouton « Nettoyer maintenant ».
- Durées de conservation des données appliquées chaque nuit (sessions, liens, journaux), comme indiqué dans la
  politique de confidentialité.

## Référencement

- Titre, description et adresse canonique propres à chaque page indexée (l'accueil n'est plus la page canonique de
  toutes les pages) ; pages « Devine le rang <jeu> » (`/jeux/lol`, `/jeux/valorant`, `/jeux/rocket-league`,
  `/jeux/cs2`) générées à la construction ; plan du site avec ces pages.
- Données structurées schema.org : site, éditeur et jeu (accueil), FAQ (FAQ et pages de jeu), fil d'Ariane.
- `/llms.txt` : présentation du site pour les assistants (ChatGPT, Claude, Perplexity).
- Construction de l'image web : `GOOGLE_SITE_VERIFICATION` et `BING_SITE_VERIFICATION` (balises de vérification de
  Google Search Console et Bing Webmaster Tools), `SITE_SOCIAL_LINKS` (comptes officiels, séparés par des virgules).
- Le texte partagé après une réponse contient le lien du site.
- IndexNow (Bing, et donc la recherche de ChatGPT et Copilot) : après chaque déploiement,
  `npm run indexnow -w @ranksight/web -- https://ranksight.fr` signale toutes les pages du plan du site (clé publique :
  `apps/web/public/<clé>.txt`, aucun compte nécessaire).

## Version anglaise du site (/en)

- Le site anglais est le même code construit une seconde fois avec `SITE_LOCALE=en` : servi sous `/en` (Next.js
  `basePath`), dans son propre conteneur (`web-en`), Caddy y envoie `/en` et `/en/…`. Même API, mêmes comptes, même
  session (cookies du même domaine).
- Les textes restent écrits en français dans le code, entourés de `t("…")` (`apps/web/lib/i18n.ts`) ; leur traduction est
  dans `apps/web/i18n/en.json` (texte français → texte anglais, repères `{0}`, `{1}` pour les valeurs). Le site français
  charge un dictionnaire vide. Les textes renvoyés par l'API (messages d'erreur, succès, récompenses, libellés) sont
  traduits sur le site anglais quand ils figurent mot pour mot dans le dictionnaire.
- Nouveau texte dans le site : l'entourer de `t("…")`, l'ajouter à `en.json`, puis vérifier avec
  `npm run i18n:check -w @ranksight/web` (liste les textes sans traduction).
- Référencement : chaque page déclare sa version dans l'autre langue (balises hreflang, aussi dans le plan du site) ; un
  bandeau propose l'autre langue aux visiteurs dont le navigateur est dans l'autre langue (jamais de redirection
  automatique), et le pied de page a un lien « English version » / « Version française ».
- Pages légales anglaises : traduction pour information, seule la version française fait foi (mention en haut de page).
- Restent en français : les emails envoyés par l'API, l'administration et l'application mobile.

## Pages légales et d'information

Mentions légales, CGU, CGV (avec la renonciation au droit de rétractation cochée avant le paiement et l'email de
confirmation de commande), politique de confidentialité, cookies, « Comment jouer », FAQ et formulaire de contact.
Les informations de l'éditeur viennent des variables `LEGAL_*` du `.env` : tant qu'elles sont vides, les pages
affichent « Non renseigné ». La page « Supprimer son compte » (`/legal/suppression-compte`) est l'adresse à donner à
Google Play pour la suppression des données.

## Production

Tout est prêt dans `deploy/` pour un serveur (VPS) avec Docker :

```bash
cd deploy
cp .env.production.example .env.production   # puis compléter (domaines, secrets, R2, SMTP, Stripe, LEGAL_*)
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
```

- **Caddy** sert le site, l'administration et l'API en HTTPS (certificats Let's Encrypt automatiques).
- **PostgreSQL** et **Redis** (avec mot de passe) ne sont pas exposés sur Internet.
- **Sauvegarde** de la base chaque nuit dans `deploy/backups` (14 jours, avec empreinte SHA-256) ; restauration dans une
  nouvelle base, sans toucher à la base en service : `sh restore.sh backups/<fichier>.dump`. Procédures (restauration
  et retour arrière, audit et répétition de la conversion des cotes, déploiement groupé, application Android,
  protection de `main`) : [`deploy/README.md`](deploy/README.md).
- L'API applique les migrations et charge les jeux, rangs et succès à chaque démarrage.
- **Construction de l'image de l'API** : `prisma generate` exige `DATABASE_URL`. Le `Dockerfile` en fournit une
  factice (`postgresql://rankguess:build-only@localhost:5432/rankguess`) à l'étape de construction seulement : elle
  n'est ni utilisée pour se connecter ni copiée dans l'image finale, qui reçoit la vraie adresse de `docker-compose`.
- **Stockage R2** : les vidéos et photos partent directement du navigateur vers R2 (URL signées). Il faut donc 1) la
  règle CORS du bucket (origines du site, de `www.` et de l'administration ; méthodes GET, HEAD, PUT ; en-têtes `*` ;
  en-tête exposé `ETag`), 2) `S3_ENDPOINT` dans `.env.production` : il est ajouté automatiquement à la CSP du site et de
  l'administration au moment de leur construction (`build admin web` après un changement). Le bucket reste privé.
- Application mobile : `eas.json` (profils preview et production), icônes dans `apps/mobile/assets`.

### Emails avec Brevo (confirmation d'inscription, mot de passe oublié)

1. Crée un compte gratuit sur brevo.com (300 emails par jour).
2. Expéditeurs, domaines et IP dédiées → **Domaines** → ajoute `ranksight.fr`. Brevo affiche des enregistrements DNS
   (code Brevo, DKIM, DMARC) : ajoute-les dans Cloudflare (DNS → Enregistrements, en « DNS uniquement », nuage gris),
   puis clique sur « Vérifier » dans Brevo. Sans cette étape, les emails arrivent en courrier indésirable.
3. **SMTP & API** → onglet SMTP : note le serveur (`smtp-relay.brevo.com`, port 587), l'identifiant et génère une
   **clé SMTP**.
4. Dans `deploy/.env.production` :
   ```
   SMTP_HOST=smtp-relay.brevo.com
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=<identifiant SMTP Brevo>
   SMTP_PASSWORD=<clé SMTP Brevo>
   MAIL_FROM="RankGuess <no-reply@ranksight.fr>"
   EMAIL_VERIFICATION_REQUIRED=true
   ```
5. `docker compose --env-file .env.production -f docker-compose.prod.yml up -d api`, puis crée un compte test : l'email
   doit arriver en quelques secondes. Tant que `SMTP_HOST` est vide, l'API écrit un avertissement au démarrage et les
   liens apparaissent seulement dans ses journaux.

### Activer le paiement en production (Stripe)

1. dashboard.stripe.com → **Activer le compte** : identité, statut (particulier ou micro-entreprise), IBAN pour les
   virements. Tant que le compte n'est pas activé, seules les clés de test fonctionnent.
2. Paramètres → **Moyens de paiement** : active ceux à proposer (carte bancaire activée d'office ; Apple Pay, Google Pay,
   PayPal…). Paramètres → Image de marque : nom, logo et couleur affichés sur la page de paiement.
3. Développeurs → **Clés API** (mode production) : copie la clé secrète `sk_live_…` dans `STRIPE_SECRET_KEY`.
4. Développeurs → **Webhooks** → Ajouter une destination : adresse `https://api.ranksight.fr/v1/shop/webhook`,
   événements `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `checkout.session.expired` et `charge.refunded`. Copie le **secret de
   signature** `whsec_…` dans `STRIPE_WEBHOOK_SECRET`.
5. `docker compose --env-file .env.production -f docker-compose.prod.yml up -d api`. La boutique affiche alors le
   paiement ; fais un premier achat réel de 1 mois puis rembourse-le depuis Stripe pour vérifier que le VIP est retiré.
6. Les CGV (`/legal/cgv`) et les mentions légales doivent indiquer le vendeur (`LEGAL_*` dans `.env.production`).

## Publier sur Google Play

### Paiement dans l'application

- Les pass VIP sont des **produits ponctuels** Google Play (`vip_1m`, `vip_3m`, `vip_12m`), achetés avec Google Play
  Billing (bibliothèque `expo-iap`). Stripe reste le moyen de paiement du site.
- À chaque achat, l'application envoie le jeton d'achat à l'API (`POST /v1/shop/google-play`). L'API le vérifie auprès de
  Google (API Google Play Developer), refuse un achat fait depuis un autre compte, crédite le VIP une seule fois puis
  consomme l'achat (le pass peut être racheté).
- Paiements en attente (espèces, virement) : le VIP est activé dès que Google confirme le paiement, à la réouverture de l'écran.
- Remboursements : toutes les heures, l'API lit les achats remboursés ou annulés chez Google et retire les jours de VIP
  correspondants.
- Sur iPhone, l'écran « Mon VIP » affiche le statut et les avantages (pas d'achat dans l'application).
- L'achat fonctionne uniquement dans une version installée depuis Google Play (piste de test ou production), pas dans Expo Go.

### Identifiant de l'application

`com.rankguess.app` par défaut (`apps/mobile/app.json`). Il est **définitif** dès la première publication. Pour en
choisir un autre, définis `ANDROID_PACKAGE` dans les variables EAS (et la même valeur dans `GOOGLE_PLAY_PACKAGE_NAME`
côté API).

### Étapes

1. **Compte développeur** Google Play (play.google.com/console, frais unique de 25 $), avec vérification d'identité.
2. **Projet EAS** : `cd apps/mobile && npx eas-cli login && npx eas-cli init`, puis copie l'identifiant du projet dans
   `extra.eas.projectId` de `app.json` (ou dans la variable `EAS_PROJECT_ID`). Variables EAS de l'environnement
   `production` : `EXPO_PUBLIC_API_URL=https://api.<domaine>/v1`, `EXPO_PUBLIC_WEB_URL=https://<domaine>` et
   `EXPO_PUBLIC_ADMIN_URL=https://admin.<domaine>` (lien vers l'administration web complète, en bas de l'administration de l'application).
3. **Premier build** : `npm run build:android -w @ranksight/mobile` (fichier `.aab`, numéro de version incrémenté
   automatiquement). Crée l'application dans la Play Console et envoie ce fichier sur la piste **Test interne**
   (Google n'autorise la création des produits qu'après un premier envoi contenant la bibliothèque de paiement).
4. **Produits** : Play Console → Monétiser → Produits → Produits intégrés → créer `vip_1m`, `vip_3m` et `vip_12m`
   (mêmes identifiants, prix promo 2,49 €, 6,49 €, 19,99 € pendant la promo ; ensuite 4,99 €, 12,99 €, 39,99 €), puis les
   activer. À chaque promo, changer aussi les prix dans la Play Console (Google ne lit pas les prix de RankGuess).
5. **Compte de service** : console.cloud.google.com → nouveau projet → activer « Google Play Android Developer API » →
   IAM → Comptes de service → créer → Clés → Ajouter une clé JSON. Dans la Play Console → Utilisateurs et
   autorisations → inviter l'adresse du compte de service avec les droits « Afficher les données financières » et
   « Gérer les commandes et les abonnements ». Côté serveur : `GOOGLE_PLAY_PACKAGE_NAME` et
   `GOOGLE_PLAY_SERVICE_ACCOUNT` (contenu du JSON en base64), puis redémarrer l'API. La boutique de l'application
   s'ouvre alors automatiquement.
6. **Testeurs de licence** : Play Console → Paramètres → Test des licences → ajouter les comptes Gmail des testeurs.
   Leurs achats sont gratuits (enregistrés à 0 €).
7. **Test fermé** (comptes personnels créés après novembre 2023) : au moins 12 testeurs pendant 14 jours avant de
   pouvoir demander l'accès à la production.
8. **Fiche et formulaires** : description, captures d'écran, icône 512 × 512, bannière 1024 × 500 ; politique de
   confidentialité `https://<domaine>/legal/confidentialite` ; suppression de compte
   `https://<domaine>/legal/suppression-compte` ; classification du contenu (questionnaire IARC) ; public cible
   (15 ans et plus) ; « Sécurité des données » (voir la feuille de route).
9. **Envoi automatique** des builds suivants : `npm run submit:android -w @ranksight/mobile` (piste Test interne, en
   brouillon). La clé JSON d'un compte de service ayant le droit de publier est demandée la première fois et gardée par EAS.
