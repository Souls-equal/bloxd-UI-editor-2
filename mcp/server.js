#!/usr/bin/env node
"use strict";
// Bloxd UI Editor — MCP server (Model Context Protocol, stdio transport, no dependencies).
//
//   node mcp/server.js              start the server (a client launches it, see mcp/README.md)
//   node mcp/server.js --list-tools print the tool names and exit
//
// stdout carries the protocol only: every log goes to stderr.

const readline = require("readline");
const path = require("path");
const { listTools, callTool } = require("./lib/tools");
const { listResources, readResource, PROMPTS, getPrompt } = require("./lib/resources");

const pkg = require(path.join(__dirname, "..", "package.json"));
const SUPPORTED = ["2025-06-18", "2025-03-26", "2024-11-05"];
const LATEST = SUPPORTED[0];

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}
function result(id, value) { send({ jsonrpc: "2.0", id, result: value }); }
function error(id, code, message, data) {
  const err = { code, message };
  if (data !== undefined) err.data = data;
  send({ jsonrpc: "2.0", id, error: err });
}

function toolResult(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  const out = { content: [{ type: "text", text }], isError: false };
  if (value && typeof value === "object" && !Array.isArray(value)) out.structuredContent = value;
  else out.structuredContent = { result: value };
  return out;
}

function handle(req) {
  const { id, method, params = {} } = req;
  switch (method) {
    case "initialize": {
      const wanted = params.protocolVersion;
      return {
        protocolVersion: SUPPORTED.includes(wanted) ? wanted : LATEST,
        capabilities: { tools: { listChanged: false }, resources: { subscribe: false, listChanged: false }, prompts: { listChanged: false } },
        serverInfo: { name: "bloxd-ui-editor", title: "Bloxd UI Editor", version: pkg.version },
        instructions: "Tools to build Bloxd UI interfaces in project files of this repository (JSON, the editor's format). Start with project_create or project_list, read element_describe before adding elements, validate with project_validate, and generate the script with code_generate. Reference documents are available as resources.",
      };
    }
    case "ping": return {};
    case "tools/list": return { tools: listTools() };
    case "tools/call": {
      const out = callTool(params.name, params.arguments);
      if (out.error !== undefined) return { content: [{ type: "text", text: out.error }], isError: true };
      return toolResult(out.value);
    }
    case "resources/list": return { resources: listResources() };
    case "resources/templates/list": return { resourceTemplates: [] };
    case "resources/read": {
      const lang = params.language === "fr" ? "fr" : "en";
      const r = readResource(params.uri, lang);
      if (!r) throw Object.assign(new Error("Unknown resource: " + params.uri), { code: -32002 });
      return { contents: [r] };
    }
    case "prompts/list": return { prompts: PROMPTS.map(({ name, description, arguments: args }) => ({ name, description, arguments: args })) };
    case "prompts/get": {
      const p = getPrompt(params.name, params.arguments);
      if (!p) throw Object.assign(new Error("Unknown prompt: " + params.name), { code: -32602 });
      return p;
    }
    default:
      throw Object.assign(new Error("Method not found: " + method), { code: -32601 });
  }
}

function onMessage(line) {
  let msg;
  try { msg = JSON.parse(line); } catch (e) { return error(null, -32700, "Parse error"); }
  if (Array.isArray(msg)) return msg.forEach(onMessage);
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    if (msg && msg.id !== undefined) error(msg.id, -32600, "Invalid request");
    return;
  }
  // Notifications (no id) get no answer.
  const isRequest = msg.id !== undefined && msg.id !== null;
  if (!isRequest) return; // e.g. notifications/initialized, notifications/cancelled
  try {
    result(msg.id, handle(msg));
  } catch (e) {
    error(msg.id, e.code || -32603, e.message || "Internal error");
  }
}

if (process.argv.includes("--list-tools")) {
  listTools().forEach((t) => process.stdout.write(t.name + "\n"));
  process.exit(0);
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on("line", (line) => { if (line.trim()) onMessage(line); });
rl.on("close", () => process.exit(0));
process.stderr.write("bloxd-ui-editor MCP server " + pkg.version + " ready\n");
