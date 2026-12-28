# Calibrage temporaire du texte dans `lib/imgui.js`

Statut : **correction locale, non upstream**. À retirer dès que le créateur de `imgui.js` (_Xenon_) publie une version corrigée.

## Problème observé (Bloxd, 27-28 décembre 2026)

- Les boîtes (`Child`, fenêtres, barres) sont rendues à la bonne position.
- Les textes sont étirés verticalement d'environ ×1,31 autour du centre de l'écran.
  - Mesures sur trois captures : titre « Mon interface » décalé d'environ 60 px vers le haut, texte de la première ligne d'environ 50 px, « Test\nTest » d'environ 20 px, « Made in… » quasi aligné.
- Le script de référence fourni par l'utilisateur (même bibliothèque) montre les mêmes défauts : titre « Hello, world! » hors de sa fenêtre, texte décalé.
- Ce n'est donc pas un défaut du générateur, mais de la mise en page des textes dans `imgui.js`.

## Ce qui a été changé

Un seul paramètre, `TEXT_ROW_SCALE = 0.76` (≈ 1 / 1,315), dans `lib/imgui.js` :

1. Constante déclarée juste après `WORLD_SCALE`, marquée `TEMPORARY CALIBRATION`.
2. Appliquée dans `tryAddPart` : la distance verticale texte → boîte, convertie en lignes vides, est multipliée par ce facteur (ligne marquée `// TEMPORARY CALIBRATION`).

Le facteur est une moyenne mesurée sur les captures, il dépend de la résolution et du FOV de Bloxd. Il n'a pas été validé en jeu au moment de la rédaction.

## Ce qui a été essayé et n'a pas marché

- Multiplier l'ancre verticale du texte (`area.top * ratio - 2.1`) par 0,76 : l'ancre ne bouge que d'environ 0,08 unité, l'effet visible est négligeable.

## Pour retirer la correction

Quand _Xenon_ publie une version corrigée de `imgui.js` :

1. Remplacer `lib/imgui.js` par la version upstream (ou supprimer les deux blocs marqués `TEMPORARY CALIBRATION` / `TEXT_ROW_SCALE`).
2. Relancer `node --test tests/*.test.js`.
3. Vérifier en jeu avec `mon-interface-bloxd` et le script de référence.
4. Supprimer ce fichier.
