import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const BRIDGE_PREFIX = "/api/dsh-sidebar-manager";
const MAX_JSON_BODY_BYTES = 64 * 1024;
const MAX_HIDDEN_IDS = 500;

export const name = "dsh-sidebar-manager";

function dshHomeDir() {
  return process.env.DSH_HOME ?? path.join(os.homedir(), ".dsh");
}

function stateFile() {
  return path.join(dshHomeDir(), "sidebar-manager.json");
}

function parseAuthority(authority) {
  try {
    return new URL("http://" + authority);
  } catch {
    return null;
  }
}

function isLoopbackAddress(address) {
  const value = String(address ?? "");
  return value === "127.0.0.1" || value === "::1" || value === "::ffff:127.0.0.1" || /^127\./.test(value);
}

function isLoopbackHostname(hostname) {
  if (hostname === "localhost" || hostname === "[::1]" || hostname === "::1") return true;
  const parts = hostname.split(".");
  return parts.length === 4 && parts[0] === "127" && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

// Same admission rule as the host's /api routes. The bridge is only for the
// local desktop/web UI, so loopback + same-origin is enough.
function isBridgeRequestAllowed(request) {
  const host = request.headers.host;
  if (typeof host !== "string") return false;
  const hostUrl = parseAuthority(host);
  if (hostUrl === null) return false;
  if (request.headers["sec-fetch-site"] === "cross-site") return false;
  const origin = request.headers.origin;
  if (origin !== undefined) {
    try {
      if (new URL(origin).host !== hostUrl.host) return false;
    } catch {
      return false;
    }
  }
  if (isLoopbackHostname(hostUrl.hostname)) return isLoopbackAddress(request.socket.remoteAddress);
  const localAddress = request.socket.localAddress;
  if (typeof localAddress === "string" && localAddress !== "0.0.0.0" && localAddress !== "::") {
    const local = parseAuthority(localAddress.includes(":") ? `[${localAddress}]` : localAddress);
    if (local !== null && local.hostname === hostUrl.hostname) return true;
  }
  return false;
}

function bridgeAuthRejection(request, connection) {
  if (connection === undefined || connection === null) return 503;
  const admit = connection.admit;
  if (typeof admit === "function") {
    try {
      const admission = admit.call(connection, request);
      if (admission && typeof admission === "object" && "rejection" in admission) return admission.rejection;
      if (admission && typeof admission === "object" && "peer" in admission) return undefined;
      return 503;
    } catch {
      return 503;
    }
  }
  const reject = connection.requestRejection;
  if (typeof reject !== "function") return 503;
  try {
    return reject.call(connection, request) ?? undefined;
  } catch {
    return 503;
  }
}

function writeJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
  });
  res.end(payload);
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_JSON_BODY_BYTES) return undefined;
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return undefined;
  }
}

function sanitizeHidden(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  const seen = new Set();
  for (const item of value) {
    if (typeof item !== "string") continue;
    const id = item.trim();
    if (id === "" || id.length > 200 || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_HIDDEN_IDS) break;
  }
  return out;
}

async function readState() {
  try {
    const raw = await fs.readFile(stateFile(), "utf8");
    const parsed = JSON.parse(raw);
    return { exists: true, hidden: sanitizeHidden(parsed?.hidden) };
  } catch (error) {
    if (error?.code === "ENOENT") return { exists: false, hidden: [] };
    throw error;
  }
}

async function writeState(hidden) {
  const file = stateFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify({ version: 1, hidden }, null, 2), "utf8");
  await fs.rename(tmp, file);
}

export const inject = [];

export function apply(ctx) {
  ctx.inject(["webServer"], (sctx) => {
    let connectionContext = sctx;
    if (typeof sctx.inject === "function") {
      sctx.inject(["connection.authentication"], (actx) => {
        connectionContext = actx;
        actx.effect(() => () => {
          if (connectionContext === actx) connectionContext = sctx;
        }, "sidebar-manager: bridge auth context");
      });
    }

    sctx.effect(() => {
      const route = {
        kind: "exact",
        path: `${BRIDGE_PREFIX}/settings`,
        handler: async (req, res) => {
          let connection;
          try {
            connection = connectionContext.get("connection");
          } catch {
            connection = undefined;
          }
          const rejection = bridgeAuthRejection(req, connection);
          if (rejection !== undefined) {
            writeJson(res, rejection, { ok: false, error: "host authentication required" });
            return;
          }
          if (!isBridgeRequestAllowed(req)) {
            writeJson(res, 403, { ok: false, error: "requests must come from the local host" });
            return;
          }
          if (req.method !== "POST") {
            writeJson(res, 405, { ok: false, error: "method not allowed" });
            return;
          }
          const body = await readJsonBody(req);
          if (body === undefined) {
            writeJson(res, 400, { ok: false, error: "malformed JSON body" });
            return;
          }
          try {
            if (Array.isArray(body.hidden)) {
              const hidden = sanitizeHidden(body.hidden);
              await writeState(hidden);
              writeJson(res, 200, { ok: true, exists: true, hidden });
              return;
            }
            const state = await readState();
            writeJson(res, 200, { ok: true, ...state });
          } catch (error) {
            writeJson(res, 500, { ok: false, error: String(error?.message ?? error) });
          }
        },
      };
      return sctx.get("webServer").register(route);
    }, "sidebar-manager: settings bridge");
  });
}