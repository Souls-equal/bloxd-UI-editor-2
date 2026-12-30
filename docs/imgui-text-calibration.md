# Calibrage temporaire du texte dans `lib/imgui.js`

Statut : **une correction est active** : `TEXT_Y_MUL = 0,8232` dans `lib/imgui.js` (voir « Résultat » ci-dessous). Ce fichier garde l'historique, pour la future version corrigée de _Xenon_.

## Résultat

Les variantes du coefficient sur l'ancre Y du texte (`t.y`, dans `splitTexts`) ont été testées en jeu avec `docs/calibration-texte.js` : 1 (aucune), 0,90, 0,8232 et 0,75. La variante **0,8232** est la meilleure (ordre des lignes correct, espacement régulier, alignement avec les bords). Elle est appliquée dans `lib/imgui.js` (constante `TEXT_Y_MUL`). Reste à vérifier : sur cette variante, la ligne « Ligne 9 » de la fenêtre du haut n'apparaît pas sur la capture (probablement coupée par la hauteur de la fenêtre).

Les fichiers de variantes ont été retirés du dépôt (ils restent dans l'historique git).

## Problème observé (Bloxd, 27-28 décembre 2026)

- Les boîtes (`Child`, fenêtres, barres) sont rendues à la bonne position.
- Les textes sont étirés verticalement d'environ ×1,31 autour du centre de l'écran.
  - Mesures sur trois captures : titre « Mon interface » décalé d'environ 60 px vers le haut, texte de la première ligne d'environ 50 px, « Test\nTest » d'environ 20 px, « Made in… » quasi aligné.
- Le script de référence fourni par l'utilisateur (même bibliothèque) montre les mêmes défauts : titre « Hello, world! » hors de sa fenêtre, texte décalé.
- Ce n'est donc pas un défaut du générateur, mais de la mise en page des textes dans `imgui.js`.

## Essais et résultats

1. Ancre verticale du texte (`area.top * ratio - 2.1`) × 0,76 : effet négligeable (ancre déplacée d'environ 0,08 unité).
2. Lignes de texte : distance texte → boîte × 0,76 (`TEXT_ROW_SCALE`) : pire. Sur la dernière capture, « Mon interface » est monté d'environ 125 px au-dessus de sa place attendue (contre 60 px sans correction) et « Bloxd UI website » d'environ 126 px. Seuls « Made in… » et la ligne du bas se rapprochent.
3. Conclusion : le décalage n'est pas uniforme (haut et bas ne suivent pas le même facteur). Une simple mise à l'échelle ne le corrige pas. Il faut comprendre le calcul des lignes (`tryAddPart`, `splitDrop`, `LINE_GAP`) avant de réessayer.

4. Facteur appliqué à la coordonnée Y du texte avant le regroupement (`splitTexts`, `TEXT_Y_GAIN = 146,4/193,6`) : les ancres des étiquettes ne bougent presque pas et une étiquette en double apparaît. Non retenu, non envoyé.
5. Mesure sur la dernière capture (`image-15`, même vue que `image-13`) : texte rendu ≈ 346 − 193,6·y, boîtes ≈ 346 − 146,4·y (y = coordonnée lib, px écran). La position finale du texte ne dépend pas linéairement de la coordonnée passée ; la correction doit se faire dans la mise en page interne du texte, à mesurer.

Pour mesurer précisément : `docs/calibration-texte.js` (script de test : deux fenêtres avec 10 lignes numérotées chacune). Une capture de ce script permet de déterminer la vraie loi de rendu.

## Mesure 2 : `docs/calibration-texte.js` (image-17)

20 lignes de texte, deux fenêtres (pos y = +0,9 et −0,9), mesurées sur la capture :

- Boîtes : `px = 442,2 − 190,6·y` (bords des fenêtres).
- Texte : `px = 441,7 − 231,5·cy` (résidu maximal 0,9 px sur 20 lignes).
- Gain texte / boîtes = 1,215 autour du centre de l'écran.

Hypothèse : chaque ligne est placée à partir de son ancre de bande, avec un nombre de lignes vides (`drop` dans `tryAddPart`). Sur Bloxd, ces lignes sont plus courtes que prévu : le texte remonte. Le facteur `TEXT_ROW_SCALE = 231,5 / 190,6` (≈ 1,215) multiplie donc `drop`. Essai non validé en jeu (il change le nombre d'étiquettes de 7 à 6 dans la simulation).

Le premier essai (facteur 0,76 sur `drop`) allait dans le mauvais sens : il réduisait les lignes et faisait remonter le texte davantage.

## Essai 3 : facteur 1,215 sur `drop` (image-18) : échec

Le texte est remonté correctement en théorie, mais les lignes se sont mélangées (« Ligne 4 » avant « Ligne 6 », « Ligne 2 » avant « Ligne 4 ») et l'espacement est devenu irrégulier. Multiplier `drop` casse le regroupement des lignes (`splitDrop`, `tryAddPart`). Retiré.

Conclusion : le calibrage ne peut pas se faire par un simple facteur sur le nombre de lignes. Il faut une correction de la position finale (ancre ou décalage par étiquette), ou la version corrigée de _Xenon_.

## Ce qui avait été changé (retiré)

Un seul paramètre, `TEXT_ROW_SCALE = 0.76` (≈ 1 / 1,315), dans `lib/imgui.js` :

1. Constante déclarée juste après `WORLD_SCALE`, marquée `TEMPORARY CALIBRATION`.
2. Appliquée dans `tryAddPart` : la distance verticale texte → boîte, convertie en lignes vides, est multipliée par ce facteur (ligne marquée `// TEMPORARY CALIBRATION`).

Le facteur est une moyenne mesurée sur les captures, il dépend de la résolution et du FOV de Bloxd. Il n'a pas été validé en jeu au moment de la rédaction.

## Ce qui a été essayé et n'a pas marché

- Multiplier l'ancre verticale du texte (`area.top * ratio - 2.1`) par 0,76 : l'ancre ne bouge que d'environ 0,08 unité, l'effet visible est négligeable.

## Quand _Xenon_ publie une version corrigée

1. Remplacer `lib/imgui.js` par sa version.
2. Relancer `node --test tests/*.test.js`.
3. Vérifier en jeu avec `mon-interface-bloxd` et le script de référence.
4. Mettre à jour ou supprimer ce fichier.
