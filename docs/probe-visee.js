// ============================================================
//  Sonde : curseur et visée (test, hors application)
//  À coller dans World Code avec ui.js à côté (comme le script généré).
//  Tape /visee en jeu : un menu s'ouvre et affiche la direction de la caméra
//  (api.getPlayerFacingInfo) et la position de la caméra. Bouge la souris
//  dans le menu, puis retape /visee : la valeur doit suivre la souris si le
//  curseur de visée est lu. Envoie une capture de ce menu.
// ============================================================

import { uiLib } from "./ui.js";

uiLib.setup({ quality: 3 });

const fmt = (v) => (Array.isArray(v) ? v.map((n) => Number(n).toFixed(3)).join(", ") : String(v));

uiLib.page("visee", (ui, playerId) => {
  const info = api.getPlayerFacingInfo(playerId) || {};
  const dir = info.dir ? fmt(info.dir) : "indisponible";
  const cam = info.camPos ? fmt(info.camPos) : "indisponible";
  ui.box({ x: 300, y: 300, width: 1000, height: 330, color: "#0f1731" });
  ui.text("Sonde de visee", { x: 330, y: 340, size: 26, color: "#e6eefc" });
  ui.text("dir : " + dir, { x: 330, y: 420, size: 22, color: "#e6eefc" });
  ui.text("camPos : " + cam, { x: 330, y: 480, size: 22, color: "#e6eefc" });
  ui.text("Bouge la souris puis retape /visee", { x: 330, y: 560, size: 20, color: "#8b94a7" });
});

playerCommand = (playerId, command) => {
  if (command.trim() !== "visee") return;
  if (uiLib.isOpen(playerId)) uiLib.close(playerId);
  else uiLib.open(playerId, "visee");
  return true;
};

tick = () => {
  uiLib.tick();
};

onPlayerJoin = (playerId) => {
  uiLib.onPlayerJoin(playerId);
};

onPlayerLeave = (playerId) => {
  uiLib.onPlayerLeave(playerId);
};

onPlayerClick = (playerId, wasAltClick) => {
  uiLib.onPlayerClick(playerId, wasAltClick);
};

onPlayerClickUp = (playerId) => {
  uiLib.onPlayerClickUp(playerId);
};
