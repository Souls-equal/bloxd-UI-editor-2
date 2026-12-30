"use strict";
// File access for the MCP tools. Every path is relative to the repository and must stay inside it
// (the .git folder is never touched). Projects are the editor's own JSON files, so they open in the editor.

const fs = require("fs");
const path = require("path");
const { REPO } = require("./engine");

function resolveInRepo(rel, { mustExist = false } = {}) {
  if (typeof rel !== "string" || !rel.trim()) throw new Error("A path is required.");
  const abs = path.resolve(REPO, rel);
  const inside = abs === REPO || abs.startsWith(REPO + path.sep);
  if (!inside) throw new Error("Path outside the repository refused: " + rel);
  const parts = path.relative(REPO, abs).split(path.sep);
  if (parts[0] === ".git") throw new Error("The .git folder is not accessible.");
  if (mustExist && !fs.existsSync(abs)) throw new Error("File not found: " + rel);
  return abs;
}

function relOf(abs) {
  return path.relative(REPO, abs).split(path.sep).join("/");
}

function requireJson(rel) {
  if (!/\.json$/i.test(rel)) throw new Error("A project file must end with .json: " + rel);
  return resolveInRepo(rel);
}

// Reads a project file and returns the normalized project (same rules as the editor's "Open").
function readProject(E, rel) {
  const abs = requireJson(rel);
  if (!fs.existsSync(abs)) throw new Error("Project not found: " + rel + " (create it with project_create).");
  let raw;
  try { raw = JSON.parse(fs.readFileSync(abs, "utf8")); } catch (e) { throw new Error("Invalid JSON in " + rel + ": " + e.message); }
  return E.P.normalize(raw);
}

function writeFileSafe(rel, text) {
  const abs = resolveInRepo(rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, text, "utf8");
  return relOf(abs);
}

function writeProject(rel, project) {
  return writeFileSafe(requireJson(rel), JSON.stringify(project, null, 2) + "\n");
}

module.exports = { resolveInRepo, relOf, readProject, writeProject, writeFileSafe, requireJson };
