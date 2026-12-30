"use strict";
// Small JSON Schema helpers (for tools/list) and argument checks (for tools/call).

const S = {
  str: (description, extra = {}) => Object.assign({ type: "string", description }, extra),
  num: (description, extra = {}) => Object.assign({ type: "number", description }, extra),
  int: (description, extra = {}) => Object.assign({ type: "integer", description }, extra),
  bool: (description, extra = {}) => Object.assign({ type: "boolean", description }, extra),
  obj: (description) => ({ type: "object", description, additionalProperties: true }),
  arr: (description, items = { type: "object" }) => ({ type: "array", description, items }),
  enm: (description, values) => ({ type: "string", description, enum: values }),
  language: { type: "string", enum: ["en", "fr"], description: "Language of labels and generated code. Default: en." },
};

function schemaOf(props, required = []) {
  return { type: "object", properties: props, required, additionalProperties: false };
}

// Checks required arguments and basic types. Returns an error message or null.
function check(schema, args) {
  if (args === undefined || args === null) args = {};
  if (typeof args !== "object" || Array.isArray(args)) return "Arguments must be an object.";
  for (const k of schema.required || []) {
    if (args[k] === undefined) return "Missing required argument: " + k + ".";
  }
  for (const k of Object.keys(args)) {
    const def = schema.properties[k];
    if (!def) return "Unknown argument: " + k + ". Allowed: " + Object.keys(schema.properties).join(", ") + ".";
    const v = args[k];
    if (v === undefined || v === null) continue;
    const t = def.type;
    const ok = t === "integer" ? Number.isInteger(v)
      : t === "number" ? typeof v === "number" && Number.isFinite(v)
      : t === "array" ? Array.isArray(v)
      : t === "object" ? typeof v === "object" && !Array.isArray(v)
      : typeof v === t;
    if (!ok) return "Argument " + k + " must be of type " + t + ".";
    if (def.enum && !def.enum.includes(v)) return "Argument " + k + " must be one of: " + def.enum.join(", ") + ".";
  }
  return null;
}

module.exports = { S, schemaOf, check };
