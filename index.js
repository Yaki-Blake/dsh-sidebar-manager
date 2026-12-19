import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

function createLeftBridge() {

const BRIDGE_PREFIX = "/api/dsh-sidebar-manager";
const MAX_JSON_BODY_BYTES = 64 * 1024;
const MAX_HIDDEN_IDS = 500;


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


function apply(ctx) {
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
  return { apply };
}

function createRightBridge() {
/** Host half of rightbar-manager: a local bridge that persists right-guide visibility and order. */


const ROUTE_PREFIX = '/api/rightbar-manager'
const MAX_BODY_BYTES = 64 * 1024
const MAX_ITEMS = 500
const MAX_ID_LENGTH = 200

function stateFile() {
  return path.join(process.env.DSH_HOME ?? path.join(os.homedir(), '.dsh'), 'rightbar-manager.json')
}

function sanitizeList(value) {
  if (!Array.isArray(value)) return []
  const result = []
  const seen = new Set()
  for (const item of value) {
    if (typeof item !== 'string') continue
    const id = item.trim()
    if (id === '' || id.length > MAX_ID_LENGTH || seen.has(id)) continue
    seen.add(id)
    result.push(id)
    if (result.length >= MAX_ITEMS) break
  }
  return result
}

async function readState() {
  try {
    const raw = await fs.readFile(stateFile(), 'utf8')
    const parsed = JSON.parse(raw)
    return { exists: true, hidden: sanitizeList(parsed?.hidden), order: sanitizeList(parsed?.order) }
  } catch (error) {
    if (error?.code === 'ENOENT') return { exists: false, hidden: [], order: [] }
    throw error
  }
}

async function writeState(hidden, order) {
  const file = stateFile()
  await fs.mkdir(path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  try {
    await fs.writeFile(temp, JSON.stringify({ version: 2, hidden, order }, null, 2), 'utf8')
    await fs.rename(temp, file)
  } catch (error) {
    await fs.rm(temp, { force: true }).catch(() => {})
    throw error
  }
}

function isLoopbackAddress(address) {
  return address === '::1' || address === '::ffff:127.0.0.1' || /^127\./.test(address)
}

/** Only same-origin requests from this machine may use the bridge. */
function isBridgeRequestAllowed(request) {
  const headers = request.headers ?? {}
  const hostHeader = headers.host
  if (typeof hostHeader !== 'string' || hostHeader === '') return false
  let hostUrl
  try {
    hostUrl = new URL(`http://${hostHeader}`)
  } catch {
    return false
  }
  if (headers['sec-fetch-site'] === 'cross-site') return false
  const origin = headers.origin
  if (origin !== undefined) {
    let originUrl
    try {
      originUrl = new URL(origin)
    } catch {
      return false
    }
    if (originUrl.host !== hostUrl.host) return false
  }
  const socket = request.socket ?? {}
  const remote = socket.remoteAddress ?? ''
  const loopbackName = hostUrl.hostname === 'localhost' || hostUrl.hostname === '[::1]' || hostUrl.hostname === '::1' || /^127\./.test(hostUrl.hostname)
  if (loopbackName) return isLoopbackAddress(remote)
  return socket.localAddress !== undefined && socket.localAddress === hostUrl.hostname
}

/** Ask the host's own connection gate who is calling, the same way first-party bridges do. */
function bridgeAuthRejection(request, connection) {
  if (connection === undefined || connection === null) return 503
  try {
    if (typeof connection.admit === 'function') {
      const verdict = connection.admit(request)
      if (verdict?.rejection !== undefined) return verdict.rejection
      if (verdict?.peer !== undefined) return undefined
      return 503
    }
    if (typeof connection.requestRejection === 'function') return connection.requestRejection(request) ?? undefined
  } catch {
    return 503
  }
  return 503
}

function sendJson(response, status, body) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer',
  })
  response.end(JSON.stringify(body))
}

function readJsonBody(request) {
  return new Promise((resolve) => {
    let settled = false
    let size = 0
    const chunks = []
    const finish = (value) => {
      if (settled) return
      settled = true
      resolve(value)
    }
    request.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        finish(undefined)
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => {
      if (size > MAX_BODY_BYTES) {
        finish(undefined)
        return
      }
      try {
        finish(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        finish(undefined)
      }
    })
    request.on('error', () => finish(undefined))
  })
}

function apply(ctx) {
  ctx.inject(['webServer'], (webCtx) => {
    let authCtx = webCtx
    if (typeof webCtx.inject === 'function') {
      webCtx.inject(['connection.authentication'], (scoped) => {
        authCtx = scoped
        scoped.effect(() => () => {
          if (authCtx === scoped) authCtx = webCtx
        }, 'rightbar-manager: bridge auth scope')
      })
    }
    webCtx.effect(() => {
      const route = {
        kind: 'exact',
        path: `${ROUTE_PREFIX}/settings`,
        handler: async (request, response) => {
          let connection
          try {
            connection = authCtx.get('connection')
          } catch {
            connection = undefined
          }
          const rejection = bridgeAuthRejection(request, connection)
          if (rejection !== undefined) {
            sendJson(response, rejection, { ok: false, error: 'host authentication required' })
            return
          }
          if (!isBridgeRequestAllowed(request)) {
            sendJson(response, 403, { ok: false, error: 'forbidden' })
            return
          }
          if (request.method !== 'POST') {
            sendJson(response, 405, { ok: false, error: 'method not allowed' })
            return
          }
          try {
            const body = await readJsonBody(request)
            if (body === undefined || body === null || typeof body !== 'object' || Array.isArray(body)) {
              sendJson(response, 400, { ok: false, error: 'invalid JSON body' })
              return
            }
            for (const key of ['hidden', 'order']) {
              if (body[key] !== undefined && !Array.isArray(body[key])) {
                sendJson(response, 400, { ok: false, error: `${key} must be an array` })
                return
              }
            }
            const current = await readState()
            const next = { hidden: current.hidden, order: current.order }
            let changed = false
            if (Array.isArray(body.hidden)) {
              next.hidden = sanitizeList(body.hidden)
              changed = true
            }
            if (Array.isArray(body.order)) {
              next.order = sanitizeList(body.order)
              changed = true
            }
            if (changed) await writeState(next.hidden, next.order)
            sendJson(response, 200, { ok: true, exists: changed || current.exists, ...next })
          } catch (error) {
            sendJson(response, 500, { ok: false, error: String(error?.message ?? error) })
          }
        },
      }
      return webCtx.get('webServer').register(route)
    }, 'rightbar-manager: settings bridge')
  })
}

  return { apply };
}

export const name = 'dsh-sidebar-manager';
export const inject = [];

const leftBridge = createLeftBridge();
const rightBridge = createRightBridge();

export function apply(ctx) {
  const disposeLeft = leftBridge.apply(ctx);
  const disposeRight = rightBridge.apply(ctx);
  return () => {
    for (const dispose of [disposeLeft, disposeRight]) {
      if (typeof dispose === 'function') {
        try { dispose(); } catch {}
      }
    }
  };
}
