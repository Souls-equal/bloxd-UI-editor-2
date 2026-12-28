// ============================================================
//  Calibrage du texte ImGui (script de test, à coller dans Bloxd)
//  Bibliothèque requise : imgui.js dans le workspace (même dossier).
//  Tape /ui en jeu. Envoie une capture : elle sert à mesurer
//  où Bloxd place réellement chaque ligne de texte.
// ============================================================

for (const eId of api.getEntitiesInRect([-1e4, -1e4, -1e4], [1e4, 1e4, 1e4])) {
  if (api.getEntityType(eId) === "Mesh") api.deleteMeshEntity(eId)
}

const ImGui = require("./imgui.js")

const guis = {}

function getGui(playerId) {
  if (!guis[playerId]) {
    guis[playerId] = new ImGui(playerId, {
      style: { fontMode: "sans", textScale: 1.2, borderSize: 1 },
      canvasDist: 3.4,
      fov: 80,
      hideHud: true,
      maxBoxes: 160,
      cursorOriginMode: "camera",
    })
  }
  return guis[playerId]
}

// Nombre de lignes par fenêtre. 9 par défaut : à 10, la dernière ligne
// de la fenêtre du haut tombe sur le titre de la fenêtre du bas.
const LINES_PER_WINDOW = 9

// Two windows, one above and one below the centre, each with numbered lines.
function renderCalib(ui) {
  for (const [id, y] of [["top", 0.9], ["bottom", -0.9]]) {
    const win = ui.beginWindow("Calib " + id, {
      id: "calib_" + id,
      pos: [0, y],
      size: [2.4, 2.2],
      closable: false,
      draggable: false,
      resizable: false,
      collapsible: false,
    })
    if (win.visible) {
      for (let i = 0; i < LINES_PER_WINDOW; i++) ui.text("l" + i, "Ligne " + i)
    }
  }
}

playerCommand = (playerId, command) => {
  if (command.trim() === "ui") {
    getGui(playerId).toggle()
    return true
  }
}

onPlayerClick = (playerId, wasAltClick, x, y, z, block, targetEId) => {
  guis[playerId]?.handleClick(targetEId, wasAltClick)
}

onPlayerClickUp = (playerId) => {
  guis[playerId]?.handleClickUp()
}

tick = () => {
  for (const playerId of api.getPlayerIds()) {
    const ui = guis[playerId]
    if (!ui || !ui.isOpen) continue
    ui.pinPlayer()
    ui.beginFrame()
    renderCalib(ui)
    ui.endFrame()
  }
}

onPlayerLeave = (playerId) => {
  guis[playerId]?.destroy()
  delete guis[playerId]
}
