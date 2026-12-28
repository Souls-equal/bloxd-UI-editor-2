# Variantes de calibrage du texte

Chaque fichier est une copie de `lib/imgui.js` avec un seul changement : l'ancre verticale du texte (`t.y`, dans `splitTexts`) est multipliée par un coefficient.

| Fichier | Coefficient | Idée |
|---|---|---|
| `imgui-A-base.js` | aucun | version actuelle (référence) |
| `imgui-B-0.90.js` | 0,90 | correction légère |
| `imgui-C-0.82.js` | 0,8232 | valeur de la régression sur image-17 |
| `imgui-D-0.75.js` | 0,75 | correction forte |

## Test
1. Copiez la variante voulue sous le nom `imgui.js` (à côté de `calibration-texte.js`).
2. Collez `docs/calibration-texte.js` dans Bloxd, tapez `/ui`.
3. Envoyez une capture. Comparez l'ordre des lignes (doit être 0 à 9 dans chaque fenêtre) et l'alignement avec les bords des fenêtres.

## Résultat

Test en jeu : la variante **C (0,8232)** est la meilleure (ordre des lignes correct, espacement régulier, alignement avec les bords). Elle est appliquée dans `lib/imgui.js` (constante `TEXT_Y_MUL`).

Reste à vérifier : sur la variante C, la ligne « Ligne 9 » de la fenêtre du haut n'apparaît pas dans la capture (probablement coupée par la hauteur de la fenêtre).
