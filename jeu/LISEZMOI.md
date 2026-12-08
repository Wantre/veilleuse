# Veilleuse (v3)

Jeu d'horreur à la première personne, joué dans le navigateur, tiré d'un vrai cauchemar.
Tu es dans une maison. L'après-midi est doré, puis le jour baisse. Dans les pièces sombres, il y a
quelque chose. On le devine plus qu'on ne le voit. Si tu restes trop longtemps dans le noir, ça fonce sur toi.
Puis plus rien. Pour tenir jusqu'à 6 h, garde la lumière allumée et cours d'une pièce éclairée à l'autre.

Une mère, Hélène, et sa fille, Lucie, vivaient ici. Les notes qu'elles ont laissées racontent ce qui s'est passé,
et ouvrent d'autres façons de finir la nuit.

## Lancer

- En ligne : https://wantre.github.io/veilleuse/ (PC et téléphone).
- Hors ligne : ouvre `index.html` dans Chrome, Edge ou Firefox (double-clic). Rien n'est chargé depuis Internet.
- Ou en local : `npx serve .` puis ouvre l'adresse affichée.
- Casque conseillé : tout le son est spatialisé (HRTF), avec réverbération par pièce et sons étouffés derrière les murs.

## Commandes

| Action | Touche |
| --- | --- |
| Se déplacer | Z Q S D, W A S D ou flèches |
| Regarder | souris (clic dans la fenêtre pour la capturer ; après une pause, un clic la reprend) |
| Courir | Maj (endurance limitée, essoufflement) |
| Retenir son souffle | Espace maintenu (7 s d'air) |
| Interagir : interrupteur, objet, note, cachette, téléphone, porte | E ou clic |
| Lampe torche | F |
| Bougie (poser et allumer) ou allumette | G |
| Carnet (plan, notes, poches, objectifs) | Tab ou C |
| Tableau électrique | 1 à 4 (leviers), 5 (fusible) |
| Pause (ferme d'abord une note ou le carnet) | Échap |
| Compteur de performance | F3 |

## Au téléphone

Le mode tactile s'active tout seul sur un téléphone ou une tablette (Réglages → Commandes pour forcer
« Tactile » ou « Clavier et souris »). Joue à l'horizontale : le jeu passe en plein écran et le demande si le
téléphone est tenu à la verticale.

| Action | Geste |
| --- | --- |
| Se déplacer | joystick sous le pouce gauche (il apparaît là où le pouce se pose) |
| Courir | pousser le joystick au-delà du bord, ou bouton Courir |
| Regarder | glisser le doigt sur la moitié droite (sensibilité dans les Réglages) |
| Interagir / fermer une note | bouton Agir (il s'allume quand quelque chose est à portée), ou toucher la note |
| Lampe torche, bougie | boutons Torche et Bougie |
| Retenir son souffle | bouton Souffle maintenu |
| Carnet, Pause | boutons en haut à droite |
| Tableau électrique | toucher les leviers et le fusible |

Le son démarre au premier toucher. Le téléphone vibre à la prémonition et à l'attaque. La qualité automatique
part d'un palier plus bas et la définition est plafonnée pour garder le jeu fluide.

## Mécaniques

- **Lumière et noir.** Chaque pièce a son interrupteur. Les ampoules chantent avant de griller, le courant saute.
  Plus la nuit avance, plus le noir tue vite. Le seuil d'une pièce éclairée protège un peu.
- **L'attaque.** Quand ça fonce sur toi, ce n'est plus une image plate : une chose en volume (crâne, mâchoire qui se
  décroche, bras et mains qui saisissent le visage), éclairée par en dessous, jaillit dans la pièce. La caméra est
  saisie et secouée, le son monte (souffle aspiré, craquement, cri déformé) puis le noir, le sang, et plus rien.
- **Prémonition.** Avant la charge, 0,45 s : le son est aspiré, la lumière est tirée vers l'entité, le regard est attiré,
  le champ de vision se resserre. Allumer à ce moment-là sauve encore.
- **Lampe torche** (à trouver) : piles faibles qui s'usent, piles de rechange cachées. Elle fait reculer les ombres
  et projette leur silhouette sur les murs, mais ne compte pas comme une lumière : elle ne protège pas du noir.
- **Bougies et allumettes.** Une bougie posée éclaire un petit cercle et tient environ 75 s ; les courants d'air
  l'éteignent, on la rallume avec une allumette. Une allumette seule éclaire 9 s.
- **Tableau électrique à la cave.** Quand le courant saute, il faut relever le bon levier puis le général, parfois
  remplacer un fusible fondu, pendant que des pas descendent l'escalier. Mauvais levier : étincelles et temps perdu.
- **Retenir son souffle.** Ralentit les entités qui approchent et la peur ; l'air manque, puis on halète (et ça s'entend).
- **Cachettes** : armoire de la chambre, sous le grand lit, sous le lit de Lucie, sous le drap de la cave.
  Vue par la fente, temps limité (grattements, voix) ; retenir son souffle fait tenir plus longtemps. Sous un lit,
  l'œil s'habitue au noir : la lumière de la porte s'étale sur le plancher et des pieds nus entrent, s'arrêtent, repartent.
- **Notes et objectifs.** Sept notes (dessin de Lucie, calendrier, journal d'Hélène, mot de la cave, coupure de journal,
  mot sous l'oreiller). L'une dit où Hélène a caché la clé de la porte d'entrée (lieu tiré au sort).
- **Lucidité et hallucinations.** Dans le noir et devant l'inexplicable, la lucidité baisse : fausse lumière dans
  la pièce voisine, interrupteur en trop, couloir du bas qui mène à celui du haut, porte qui mène ailleurs,
  quelqu'un derrière soi dans le miroir de l'entrée, murs qui respirent.
- **Événements uniques** (un par nuit chacun) : le téléphone qui sonne et chuchote le nom de la pièce où tu es,
  la télévision qui te montre de dos avec quelqu'un qui approche, des coups à la porte d'entrée puis une voix,
  la boîte à musique qui s'emballe, des pas au plafond qui te suivent, la baignoire qui coule, une balle qui
  dévale l'escalier, un rire d'enfant.
- **Entités** : la rôdeuse (se dissout quand on la fixe ou dans la lumière), la suiveuse (« un, deux, trois, soleil » :
  elle n'avance que quand tu ne la regardes pas), l'imitatrice (imite les voix, les pas, les interrupteurs),
  l'éteigneuse (tend le bras vers l'interrupteur et éteint la pièce), et tard dans la nuit, la mère (grande,
  il faut une vraie lampe pour la chasser).
- **La maison se dégrade** : papier peint qui se décolle, taches d'eau, moisissure, sang qui apparaît hors du regard,
  gouttes qui tombent de plus en plus vite puis s'arrêtent net, poupée qui change de place, cheval à bascule qui bouge.
- **Rejouabilité** : objets, notes, clé et événements tirés au sort à chaque nuit ; trois difficultés
  (Rêve léger, Cauchemar, Terreur nocturne) ; quatre fins : l'aube, la fuite, la mort, et une fin secrète.

## Réglages

Sensibilité, volume général, musique, effets, voix, luminosité, qualité (Automatique par défaut, basse pour
Chromebook, moyenne, haute), « Réduire les flashs et les clignotements ».

- **Luminosité calibrée.** Au premier lancement, une mire « Régler le noir » : règle jusqu'à voir à peine le dernier
  croissant. Elle reste accessible par le bouton « Luminosité » de l'écran titre et dans les réglages. La courbe garde
  un plancher de noir : les passages sombres restent lisibles sur un écran clair sans perdre la peur.
- **Qualité automatique.** Le jeu mesure les images par seconde et descend ou remonte par paliers
  (définition, halo lumineux, rais de lumière). F3 affiche fps, temps CPU, appels de dessin, triangles, définition et palier.
- Seules les pièces visibles à travers les portes sont dessinées (le miroir et la télé compris).

## Paramètres de test (URL)

`index.html?debug=1&speed=10` accélère la nuit. Ajouter `&invincible=1`, `&quality=low|medium|high`,
`&diff=leger|cauchemar|terreur`, `&seed=42` (nuit reproductible).

## Musique, sons et voix : sources et licences

| Élément | Source | Licence |
| --- | --- | --- |
| Berceuse « Veilleuse » (ré mineur, 3 temps), nappes, drones, cordes graves en cluster, pulsation, montée de la charge | Composée et synthétisée en direct pour ce jeu (Web Audio) | Œuvre originale du projet |
| « Au clair de la lune » (écran de mort, boîte à musique) | Air traditionnel français | Domaine public |
| Bruitages (pas par sol, craquements d'os, chair, gouttes, ampoules, tuyaux, portes, téléphone, rire, etc.) | Synthèse procédurale en direct | Œuvre originale du projet |
| Voix chuchotées en français (28 répliques) | Générées avec le synthétiseur espeak-ng, puis traitées (souffle, filtres) | espeak-ng est sous GPL v3 ; les fichiers audio produits sont des données du projet, sans enregistrement de voix réelle |
| Moteur 3D three.js | `licences/three.js-MIT.txt` | MIT |
| Polices IM Fell French Canon, Crimson Pro | `fonts/OFL-*.txt` | SIL Open Font License 1.1 |

Aucune texture ni image n'est générée par IA : maison, textures, sang et entités sont dessinés par le code.
