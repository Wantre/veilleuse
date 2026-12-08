# Veilleuse

**Un cauchemar jouable.** Jeu d'horreur 3D à la première personne, dans le navigateur, sur PC et sur téléphone.

▶ **Jouer : https://wantre.github.io/veilleuse/**

Tu es dans une maison. L'après-midi est doré, puis le jour baisse. Dans les pièces sombres, il y a quelque chose :
on le devine plus qu'on ne le voit. Si tu restes trop longtemps dans le noir, ça fonce sur toi. Puis plus rien.
Pour tenir jusqu'à 6 h, garde la lumière allumée, cours d'une pièce éclairée à l'autre, relève les leviers du
tableau électrique à la cave, et lis les notes laissées par Hélène et sa fille Lucie.

> Contient du sang, une violence suggérée, des apparitions soudaines, des cris et des lumières qui clignotent
> (une option réduit les flashs). Casque conseillé.

| PC | Téléphone |
| --- | --- |
| ![Écran titre](docs/captures/pc-titre.jpg) | ![Jeu au téléphone, avec joystick et boutons](docs/captures/mobile-jeu.jpg) |
| ![La torche fait reculer l'ombre](docs/captures/torche.jpg) | ![Tableau électrique au doigt](docs/captures/mobile-tableau.jpg) |
| ![Sous le lit, des pieds nus](docs/captures/sous-le-lit.jpg) | ![Une note, refermée d'une touche](docs/captures/mobile-note.jpg) |

Bande-annonce (35 s, avec son) : [docs/trailer-v3.webm](docs/trailer-v3.webm)

## Commandes sur PC

| Action | Touche |
| --- | --- |
| Se déplacer | Z Q S D, W A S D ou flèches |
| Regarder | souris (clic dans la fenêtre pour la capturer) |
| Courir | Maj (endurance limitée) |
| Retenir son souffle | Espace maintenu |
| Interagir (interrupteur, objet, note, cachette, porte) | E ou clic |
| Lampe torche | F |
| Bougie ou allumette | G |
| Carnet (plan, notes, poches) | Tab ou C |
| Tableau électrique | 1 à 4 (leviers), 5 (fusible) |
| Pause | Échap |
| Compteur de performance | F3 |

## Commandes au téléphone

Le mode tactile s'active tout seul sur téléphone et tablette ; Réglages → Commandes permet de forcer
« Tactile » ou « Clavier et souris ». Joue à l'horizontale : le jeu passe en plein écran et le demande
si le téléphone est tenu à la verticale.

| Action | Geste |
| --- | --- |
| Se déplacer | joystick sous le pouce gauche |
| Courir | pousser le joystick au-delà du bord, ou bouton Courir |
| Regarder | glisser sur la moitié droite de l'écran (sensibilité réglable) |
| Interagir, fermer une note | bouton Agir (il s'allume quand quelque chose est à portée), ou toucher la note |
| Lampe torche, bougie | boutons Torche et Bougie |
| Retenir son souffle | bouton Souffle maintenu |
| Carnet, pause | boutons en haut à droite |
| Tableau électrique | toucher les leviers et le fusible |

Le son démarre au premier toucher, le téléphone vibre à la prémonition et à l'attaque, et la qualité
graphique automatique part d'un palier plus bas pour rester fluide.

## Lancer ou modifier le jeu

- Sans rien installer : ouvre `jeu/index.html` dans Chrome, Edge ou Firefox. Rien n'est chargé depuis Internet.
- Reconstruire depuis les sources : `npm install` puis `npm run build` (three.js est empaqueté par esbuild dans `jeu/game.js`).
- Le dossier `jeu/` est publié tel quel sur GitHub Pages par `.github/workflows/pages.yml`.
- Paramètres de test : `jeu/index.html?debug=1&speed=10` (nuit accélérée), `&invincible=1`, `&quality=low|medium|high`,
  `&diff=leger|cauchemar|terreur`, `&seed=42`, `&input=touch|pc`.

Plus de détails sur les mécaniques (lumière, prémonition, cachettes, entités, fins) : [jeu/LISEZMOI.md](jeu/LISEZMOI.md).

## Journal des versions

### v3.1 (8 décembre 2026)

- Escalier principal : passage dégagé de 1,25 m, rambarde seulement côté vide, marches remplacées par une rampe lisse (clavier et joystick).
- Escalier de la cave refait : toute la cave était inaccessible, elle l'est maintenant.
- Carte entièrement accessible : les 129 pièces, objets, interrupteurs et cachettes sont atteignables (117 avant), vérifié par un parcours automatique sur PC et sur Pixel 7 en paysage.
- Murs : plus aucune vue à travers (1 257 vues sur 5 952 avant, 0 sur 5 904 après).
- Son sur téléphone : démarrage au premier toucher sur Android et iPhone, invite « Touchez pour activer le son » si le navigateur le bloque.
- Interface mobile : bande noire à gauche supprimée, boutons Souffle et Bougie mieux espacés.

### v3.0

Première publication : jeu 3D, mode téléphone, GitHub Pages.

## Licences

| Élément | Licence |
| --- | --- |
| Moteur 3D [three.js](https://threejs.org/) (inclus dans `jeu/game.js`) | MIT, voir `jeu/licences/three.js-MIT.txt` |
| Polices IM Fell French Canon et Crimson Pro (`jeu/fonts/`) | SIL Open Font License 1.1, voir `jeu/fonts/OFL-*.txt`. Les polices peuvent être réutilisées, modifiées et redistribuées avec leur licence, mais pas vendues seules ; une version modifiée ne doit pas garder leur nom réservé. |
| Voix chuchotées (`src/voices.gen.js`) | Générées avec le synthétiseur [espeak-ng](https://github.com/espeak-ng/espeak-ng) (GPL v3) puis traitées. espeak-ng lui-même n'est ni inclus ni redistribué ici : seuls les sons produits le sont. La GPL v3 couvre le programme espeak-ng, pas les sons qu'il produit ; si tu redistribues espeak-ng pour régénérer les voix, ce sera sous GPL v3, avec son code source. |
| « Au clair de la lune » | Air traditionnel, domaine public |
| Code, musique, bruitages, textures et modèles du jeu | Faits pour ce jeu (synthèse et génération par le code, sans image ni son générés par IA). © Wantre, tous droits réservés. |
