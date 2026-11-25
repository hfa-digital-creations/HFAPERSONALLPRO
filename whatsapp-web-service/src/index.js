import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import qrcode from 'qrcode';
import pkg from 'whatsapp-web.js';

const { Client, LocalAuth, MessageMedia, Buttons } = pkg;

const PORT = Number(process.env.PORT || 3100);
const SERVICE_API_KEY = process.env.WHATSAPP_WEB_SERVICE_API_KEY;
const MAIN_API_URL = process.env.MAIN_API_URL || 'http://localhost:4000/api';
const SESSION_DATA_PATH = process.env.SESSION_DATA_PATH || './sessions';

if (!SERVICE_API_KEY) {
  console.error('[whatsapp-web-service] WHATSAPP_WEB_SERVICE_API_KEY is not set — refusing to start.');
  process.exit(1);
}

// Belt-and-suspenders alongside the try/catch in the 'message' handler
// below: with multiple numbers sharing this one process, letting Node's
// default behavior (crash the whole process) apply to a rejection
// anywhere would silently drop every other account's live session too.
process.on('unhandledRejection', (err) => {
  console.error('[whatsapp-web-service] unhandled rejection (process kept alive):', err);
});

// This service owns nothing but Puppeteer session lifecycle and message
// send/receive — every inbound event is pushed to the main API
// (whatsappWebInternal.controller.js), which is the only place CRM
// linking, activity logs, and socket events happen. Keeps the one heavy,
// crash-prone dependency (Chromium) fully isolated from the main app's
// process — a Puppeteer OOM or crash here can never take down the API.
const clients = new Map(); // accountId -> whatsapp-web.js Client
// Confirmed live: a session can sit as a live Client object indefinitely
// without ever reaching 'qr' or 'ready' after a stop/start cycle (19+
// minutes observed, no error, no event — just silently stuck), while
// clients.size (the only thing /health reported before this) still
// counted it as active. Tracked per account so /health can report the
// real state and the startup watchdog below knows what "stuck" means:
// 'initializing' (no qr/ready yet) | 'qr_pending' (waiting on a scan,
// not stuck) | 'ready'.
const sessionState = new Map(); // accountId -> 'initializing' | 'qr_pending' | 'ready'
// Remembers which linking method (QR vs. phone-number pairing code) a
// session was started with, so the startup watchdog's auto-recovery
// restart (restartSession, no caller-supplied phoneNumber of its own)
// retries with the same method instead of silently falling back to QR.
const sessionPhoneNumber = new Map(); // accountId -> phoneNumber | undefined
const STARTUP_TIMEOUT_MS = 90_000;

// Confirmed live: while the main server restarts (a deploy, or node --watch
// in development) every forwarded event failed with "fetch failed" and the
// inbound client message was simply lost. Now retried with back-off for up
// to ~2 minutes when the main server is unreachable or answers 5xx. Safe to
// retry: inbound messages are de-duplicated on wa_message_id server-side.
const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 15000, 30000, 60000];

async function callMainApi(path, body) {
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetch(`${MAIN_API_URL}/internal/whatsapp-web${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': SERVICE_API_KEY },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60000),
      });
    } catch (err) {
      res = null;
      if (attempt >= RETRY_DELAYS_MS.length) throw err;
    }
    if (res && res.ok) {
      if (attempt > 0) console.log(`[whatsapp-web-service] main API call ${path} delivered after ${attempt} retr${attempt === 1 ? 'y' : 'ies'}`);
      return;
    }
    if (res && res.status < 500) {
      const text = await res.text().catch(() => '');
      console.error(`[whatsapp-web-service] main API call ${path} failed (${res.status}):`, text);
      return; // a 4xx won't fix itself by retrying
    }
    if (attempt >= RETRY_DELAYS_MS.length) {
      console.error(`[whatsapp-web-service] main API call ${path} failed after ${attempt} retries (${res ? res.status : 'unreachable'})`);
      return;
    }
    await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt]));
  }
}

// Confirmed live: after this container gets recreated (a rebuild/deploy,
// or Docker killing it on a host reboot), Chromium refuses to launch —
// "Failed to launch the browser process... The profile appears to be in
// use by another Chromium process" — because whatsapp-web.js's LocalAuth
// profile dir (persisted in a named volume, so it survives the
// container being recreated) still has the previous container's now-dead
// Chromium's SingletonLock/SingletonCookie/SingletonSocket files in it.
// Real Chromium checks these to stop two instances sharing one profile
// at once, but the process they point to died with the old container —
// this one is always the only writer to this volume, so any Singleton*
// file found here is necessarily stale and safe to clear before
// launching. Without this, "always live" silently breaks on every
// restart until someone notices and deletes these by hand.
function clearStaleSingletonLocks(accountId) {
  const sessionDir = path.join(SESSION_DATA_PATH, `session-${accountId}`);
  for (const name of ['SingletonLock', 'SingletonCookie', 'SingletonSocket']) {
    try {
      fs.rmSync(path.join(sessionDir, name), { force: true });
    } catch (err) {
      console.error(`[whatsapp-web-service] failed to clear stale ${name} for ${accountId}:`, err.message);
    }
  }
}

function createSessionClient(accountId, phoneNumber) {
  clearStaleSingletonLocks(accountId);
  const client = new Client({
    authStrategy: new LocalAuth({ clientId: accountId, dataPath: SESSION_DATA_PATH }),
    puppeteer: {
      headless: true,
      executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
      // --disable-dev-shm-usage: Docker's default /dev/shm is too small
      // for Chromium and causes crashes without this. --no-sandbox is
      // required to run Chromium as root inside a container at all.
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    },
    // Set only when the caller asked for "Link with phone number" —
    // whatsapp-web.js reads this constructor option internally at
    // initialize() time to decide whether to emit 'qr' or 'code'/request
    // a pairing code instead; there's no separate method to call.
    ...(phoneNumber ? { pairWithPhoneNumber: { phoneNumber, showNotification: true } } : {}),
  });

  client.on('qr', async (qr) => {
    sessionState.set(accountId, 'qr_pending');
    const qrCode = await qrcode.toDataURL(qr);
    callMainApi(`/accounts/${accountId}/qr`, { qrCode }).catch((err) => console.error('[whatsapp-web-service]', err.message));
  });

  client.on('code', (code) => {
    sessionState.set(accountId, 'qr_pending');
    callMainApi(`/accounts/${accountId}/code`, { pairingCode: code }).catch((err) => console.error('[whatsapp-web-service]', err.message));
  });

  client.on('ready', () => {
    sessionState.set(accountId, 'ready');
    const phoneNumber = client.info?.wid?.user || null;
    callMainApi(`/accounts/${accountId}/ready`, { phoneNumber }).catch((err) => console.error('[whatsapp-web-service]', err.message));
  });

  client.on('auth_failure', (msg) => console.error(`[whatsapp-web-service] auth_failure for ${accountId}:`, msg));

  client.on('disconnected', (reason) => {
    clients.delete(accountId);
    sessionState.delete(accountId);
    sessionPhoneNumber.delete(accountId);
    // reason is 'LOGOUT' only when our own /logout route called
    // client.logout() (the deliberate "Remove" flow) — every other value
    // (a WAState like 'CONFLICT'/'UNPAIRED', or 'Max qrcode retries
    // reached') is WhatsApp's own session ending the connection without
    // anyone here asking it to. The main API uses this to decide whether
    // the disconnect is worth notifying a human about.
    callMainApi(`/accounts/${accountId}/disconnected`, { reason }).catch((err) => console.error('[whatsapp-web-service]', err.message));
  });

  // The common set only (text/image/video/document/audio) — sticker/gif/
  // poll/location/contact-card messages are received but skipped, not
  // silently mis-recorded as something they're not.
  const SUPPORTED_TYPES = { chat: 'text', image: 'image', video: 'video', document: 'document', ptt: 'audio', audio: 'audio' };

  client.on('message', async (msg) => {
    // A single message that WhatsApp Web's own internals fail to resolve
    // (confirmed live: msg.getChat() throwing on a message surfaced right
    // after a LocalAuth session restore's history sync) must never take
    // the whole process down — with multiple numbers running in one
    // process, an uncaught rejection here would drop every connected
    // session, not just this message's, defeating the entire point of
    // isolating whatsapp-web/Chromium into its own service.
    try {
      // Confirmed live: WhatsApp Status updates (stories) arrive through
      // this same 'message' event with chat id 'status@broadcast' —
      // without this check they get recorded as if a contact named after
      // whoever posted the status had started a real 1:1 conversation,
      // with their internal status-feed id misrecorded as a phone number.
      if (msg.isStatus) return;

      const messageType = SUPPORTED_TYPES[msg.type];
      if (!messageType) return; // unsupported type (sticker/poll/location/...) — deferred scope, not a bug

      // Deliberately NOT calling msg.getChat()/msg.getContact() for the
      // essential fields — confirmed live (wwebjs/whatsapp-web.js#201838,
      // a currently-open upstream bug tied to a recent WhatsApp Web
      // update) that both throw the same internal "r" error against the
      // live app version, silently dropping every inbound message before
      // it could ever be recorded. msg.from/author/id/body/type are
      // already plain properties on the event payload itself — no
      // additional Store lookup needed. isGroup is derived from the
      // '@g.us' suffix WhatsApp always uses for group chat ids; for a
      // group, msg.from IS the chat id and msg.author is the actual
      // sender within it (msg.author is empty/undefined for a 1:1 chat).
      const isGroup = msg.from.endsWith('@g.us');
      const waChatId = msg.from;
      const waId = isGroup ? msg.author : msg.from;

      // A nice-to-have only — best-effort, non-fatal if it hits the same
      // broken binding. contactPhone always has a real value regardless
      // (derived from waId itself, not from this call).
      let contactName = null;
      try {
        const contact = await msg.getContact();
        contactName = contact.pushname || contact.name || null;
      } catch {
        // swallowed — the message is still recorded correctly without a
        // display name; whatsappWeb.service.js falls back to phone/wa_id.
      }

      let mediaBase64 = null;
      let mediaMimeType = null;
      if (msg.hasMedia && messageType !== 'text') {
        try {
          const media = await msg.downloadMedia();
          mediaBase64 = media.data;
          mediaMimeType = media.mimetype;
        } catch (err) {
          console.error('[whatsapp-web-service] media download failed:', err.message);
        }
      }

      // Confirmed live: msg.id._serialized comes back undefined for every
      // real inbound message in this environment (151 real messages
      // recorded, 0 with a non-null wa_message_id) — the same class of
      // WhatsApp-Web-internal shape drift as the getChat/getContact and
      // downloadMedia breaks above, just silent until a reconnect's
      // history-sync re-delivered a burst of old messages with no way to
      // dedupe them (whatsappWeb.service.js's `ON CONFLICT
      // (chat_id, wa_message_id) DO NOTHING` never matches on NULL,
      // Postgres treats every NULL as distinct). Diagnostic logging of
      // the raw msg.id shape (added when this was first found) showed
      // WhatsApp Web's own internal object already carries the fully
      // serialized id under a differently-named field, `$1` (e.g.
      // "false_<remote>_<id>_<participant>") — using that directly is
      // the real fix, not a fallback approximation; msg.id.id alone
      // (just the last segment) is kept as a last-resort backstop for
      // the unlikely case `$1` itself is ever missing too.
      const waMessageId = msg.id?._serialized || msg.id?.$1 || msg.id?.id || null;
      if (!msg.id?._serialized) {
        console.warn('[whatsapp-web-service] msg.id._serialized missing, used fallback:', JSON.stringify(msg.id));
      }

      await callMainApi(`/accounts/${accountId}/message`, {
        waChatId,
        waId,
        contactName,
        contactPhone: waId?.split('@')[0] || null,
        isGroup,
        chatName: null, // needs msg.getChat(), currently broken upstream — chats.name stays null, UI falls back to contact name/phone
        waMessageId,
        messageType,
        body: msg.body || null,
        mediaBase64,
        mediaMimeType,
      });
    } catch (err) {
      console.error(`[whatsapp-web-service] failed to process inbound message for ${accountId}:`, err.message);
    }
  });

  return client;
}

const app = express();
app.use(express.json({ limit: '20mb' })); // headroom for base64 media

app.use((req, res, next) => {
  const provided = req.headers['x-api-key'];
  if (!provided || typeof provided !== 'string') return res.status(401).json({ error: 'Missing x-api-key header' });
  const expected = Buffer.from(SERVICE_API_KEY);
  const actual = Buffer.from(provided);
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return res.status(401).json({ error: 'Invalid service API key' });
  }
  next();
});

// activeSessions previously just counted Map entries — misleading, since
// a session stuck in 'initializing' (see STARTUP_TIMEOUT_MS above)
// counted identically to a genuinely working one. sessions here reports
// each account's real state so a stuck-but-uncaught case is visible
// instead of looking identical to healthy from the outside.
app.get('/health', (req, res) =>
  res.json({ status: 'ok', activeSessions: clients.size, sessions: Object.fromEntries(sessionState) })
);

app.post('/accounts/:id/start', (req, res) => {
  const { id } = req.params;
  if (clients.has(id)) return res.json({ started: true, alreadyRunning: true });
  const { phoneNumber } = req.body || {};
  if (phoneNumber) sessionPhoneNumber.set(id, phoneNumber);
  else sessionPhoneNumber.delete(id);
  const client = createSessionClient(id, phoneNumber);
  clients.set(id, client);
  sessionState.set(id, 'initializing');
  client.initialize().catch((err) => {
    console.error(`[whatsapp-web-service] initialize failed for ${id}:`, err.message);
    clients.delete(id);
    sessionState.delete(id);
  });
  scheduleStartupWatchdog(id);
  res.json({ started: true });
});

app.post('/accounts/:id/stop', async (req, res) => {
  const client = clients.get(req.params.id);
  if (client) {
    await client.destroy().catch((err) => console.error('[whatsapp-web-service] destroy failed:', err.message));
    clients.delete(req.params.id);
    sessionState.delete(req.params.id);
    sessionPhoneNumber.delete(req.params.id);
  }
  res.json({ stopped: true });
});

app.post('/accounts/:id/logout', async (req, res) => {
  const client = clients.get(req.params.id);
  if (client) {
    await client.logout().catch((err) => console.error('[whatsapp-web-service] logout failed:', err.message));
    await client.destroy().catch(() => {});
    clients.delete(req.params.id);
    sessionState.delete(req.params.id);
    sessionPhoneNumber.delete(req.params.id);
  }
  res.json({ loggedOut: true });
});

// Confirmed live: a connected session's Chromium page can end up with a
// detached execution context ("Attempted to use detached Frame ...")
// while whatsapp-web.js itself still reports the session as connected —
// every send then fails identically until something restarts the
// Puppeteer client, with no automatic recovery before this. A plain
// stop-then-start over two separate HTTP calls (the manual recovery
// path used before this existed) raced against Chromium's own shutdown
// and could leave the userDataDir locked with no session running at
// all — doing destroy+recreate+initialize as one in-process sequence
// avoids that race entirely.
function isRecoverableSessionError(err) {
  // "Cannot read properties of undefined (reading 'getChat')" confirmed
  // live as a real send failure (client_activities: "AI auto-reply
  // failed to send" with this exact message, ~5 minutes after a fresh
  // reconnect) — the same class of WhatsApp-Web-internal Store
  // corruption already documented on the inbound side (msg.getChat()/
  // msg.getContact() breaking against the live app version, see the
  // 'message' handler above), just hitting sendMessage() this time
  // instead. It didn't match any pattern here, so the restart-and-retry
  // below never ran and the lead's message just silently never got a
  // reply. "getChat" is matched specifically (not a blanket "Cannot read
  // properties of undefined", which is too generic a JS error shape to
  // safely assume is always this same recoverable condition).
  return /detached Frame|detached frame|Session closed|Target closed|Protocol error|reading 'getChat'|reading "getChat"/i.test(
    err?.message || ''
  );
}

// Confirmed live: a session can sit as a live Client object indefinitely
// without ever reaching 'qr' or 'ready' after a stop/start cycle (19+
// minutes observed once, no error, no event — client.initialize()'s own
// promise never settled either). If neither event fires within the
// timeout, that's not "still loading" — every normal reconnect this
// integration has ever seen lands in seconds — so treat it as stuck and
// recover automatically rather than requiring someone to notice and
// restart it by hand.
function scheduleStartupWatchdog(id) {
  setTimeout(async () => {
    if (sessionState.get(id) !== 'initializing') return; // reached qr_pending or ready, or was stopped — nothing to do
    console.error(`[whatsapp-web-service] session ${id} still stuck in 'initializing' after ${STARTUP_TIMEOUT_MS / 1000}s, restarting`);
    try {
      await restartSession(id);
    } catch (err) {
      console.error(`[whatsapp-web-service] watchdog restart failed for ${id}:`, err.message);
    }
  }, STARTUP_TIMEOUT_MS);
}

async function restartSession(id) {
  const old = clients.get(id);
  clients.delete(id);
  sessionState.delete(id);
  if (old) await old.destroy().catch((err) => console.error(`[whatsapp-web-service] destroy during recovery failed for ${id}:`, err.message));
  const fresh = createSessionClient(id, sessionPhoneNumber.get(id));
  clients.set(id, fresh);
  sessionState.set(id, 'initializing');
  scheduleStartupWatchdog(id);
  await fresh.initialize();
  return fresh;
}

app.post('/accounts/:id/send', async (req, res) => {
  const { id } = req.params;
  let client = clients.get(id);
  if (!client) return res.status(409).json({ error: 'This account has no active session — connect it first.' });
  const { waChatId, body } = req.body;
  try {
    // Confirmed live: for a chat with no prior history, sendMessage()
    // can resolve to undefined (not a rejection) even though WhatsApp
    // genuinely delivers the message — whatsapp-web.js just fails to
    // resolve a Message object back for the confirmation. Treating that
    // as a hard failure would report a real send as failed to the user;
    // waMessageId comes back null instead (the DB column allows it —
    // ON CONFLICT dedup only matters when we do have a real id).
    const message = await client.sendMessage(waChatId, body);
    res.json({ waMessageId: message?.id?._serialized || null });
  } catch (err) {
    if (!isRecoverableSessionError(err)) return res.status(502).json({ error: err.message });
    console.error(`[whatsapp-web-service] send failed with a recoverable session error for ${id}, restarting session:`, err.message);
    try {
      client = await restartSession(id);
      const message = await client.sendMessage(waChatId, body);
      res.json({ waMessageId: message?.id?._serialized || null });
    } catch (err2) {
      res.status(502).json({ error: `Session restarted but send still failed: ${err2.message}` });
    }
  }
});

// Outbound media (the quotation-PDF feature) — this app's only outbound
// path used to be text-only (send/send-to-number above); inbound media
// was already handled (recordInboundMessage uploads to MinIO), but
// nothing existed to send a file back. Same recoverable-error retry
// shape as /send, just building a MessageMedia from a base64 buffer
// (the file itself lives in MinIO on the main API's side, not here —
// this service stays a thin Puppeteer session/transport layer, same
// division of responsibility as every other endpoint in this file).
app.post('/accounts/:id/send-media', async (req, res) => {
  const { id } = req.params;
  let client = clients.get(id);
  if (!client) return res.status(409).json({ error: 'This account has no active session — connect it first.' });
  const { waChatId, mediaBase64, mimeType, filename, caption } = req.body;
  const media = new MessageMedia(mimeType, mediaBase64, filename);
  try {
    const message = await client.sendMessage(waChatId, media, { caption: caption || undefined });
    res.json({ waMessageId: message?.id?._serialized || null });
  } catch (err) {
    if (!isRecoverableSessionError(err)) return res.status(502).json({ error: err.message });
    console.error(`[whatsapp-web-service] media send failed with a recoverable session error for ${id}, restarting session:`, err.message);
    try {
      client = await restartSession(id);
      const message = await client.sendMessage(waChatId, media, { caption: caption || undefined });
      res.json({ waMessageId: message?.id?._serialized || null });
    } catch (err2) {
      res.status(502).json({ error: `Session restarted but media send still failed: ${err2.message}` });
    }
  }
});

// Real WhatsApp "interactive buttons" via whatsapp-web.js's own Buttons
// class — not a text fallback. Documented, real risk: WhatsApp's backend
// has been increasingly inconsistent about rendering Buttons/List
// messages sent from non-Business-API clients since ~2023 (a
// well-known whatsapp-web.js community issue, not something this
// service's code can control) — it can silently fall back to plain text,
// or occasionally error. Callers should treat a successful response here
// as "sent", not as confirmed proof the recipient saw real tappable
// buttons; there is no reliable way to tell the two apart from this side.
app.post('/accounts/:id/send-buttons', async (req, res) => {
  const { id } = req.params;
  let client = clients.get(id);
  if (!client) return res.status(409).json({ error: 'This account has no active session — connect it first.' });
  const { waChatId, body, buttons, title, footer } = req.body;
  const buttonsMsg = new Buttons(body, buttons.map((b) => ({ body: b })), title || undefined, footer || undefined);
  try {
    const message = await client.sendMessage(waChatId, buttonsMsg);
    res.json({ waMessageId: message?.id?._serialized || null });
  } catch (err) {
    if (!isRecoverableSessionError(err)) return res.status(502).json({ error: err.message });
    try {
      client = await restartSession(id);
      const message = await client.sendMessage(waChatId, buttonsMsg);
      res.json({ waMessageId: message?.id?._serialized || null });
    } catch (err2) {
      res.status(502).json({ error: `Session restarted but buttons send still failed: ${err2.message}` });
    }
  }
});

app.post('/accounts/:id/send-to-number', async (req, res) => {
  const { id } = req.params;
  let client = clients.get(id);
  if (!client) return res.status(409).json({ error: 'This account has no active session — connect it first.' });
  const { phone, body } = req.body;
  const waChatId = `${phone.replace(/\D/g, '')}@c.us`;
  try {
    // Deliberately skips client.getNumberId()'s pre-registration check —
    // confirmed live (and a well-documented whatsapp-web.js compatibility
    // gap: github.com/pedroslopez/whatsapp-web.js issues #1291/#3438/
    // #1814) that WhatsApp Web app updates periodically break its
    // internal Store.QueryExist binding, throwing a minified internal
    // error ("r") well before ever reaching sendMessage.
    //
    // Also confirmed live: sendMessage() to a number with no prior chat
    // history can resolve to undefined even though WhatsApp genuinely
    // delivers the message — the library just fails to resolve a
    // confirmation object, not the send itself. So an undefined result
    // here is NOT treated as failure (same as /send) — same honest
    // posture WhatsAppTab.tsx's own official-channel UI already takes
    // ("the synchronous response only ever reflects 'sent', not real
    // delivery"). A message to a genuinely unregistered number will
    // still show as sent with no further confirmation; there's no
    // reliable synchronous way to tell the two cases apart right now.
    const message = await client.sendMessage(waChatId, body);
    res.json({ waId: waChatId, waChatId, waMessageId: message?.id?._serialized || null });
  } catch (err) {
    if (!isRecoverableSessionError(err)) return res.status(502).json({ error: err.message });
    console.error(`[whatsapp-web-service] send-to-number failed with a recoverable session error for ${id}, restarting session:`, err.message);
    try {
      client = await restartSession(id);
      const message = await client.sendMessage(waChatId, body);
      res.json({ waId: waChatId, waChatId, waMessageId: message?.id?._serialized || null });
    } catch (err2) {
      res.status(502).json({ error: `Session restarted but send still failed: ${err2.message}` });
    }
  }
});

app.listen(PORT, () => {
  console.log(`[whatsapp-web-service] listening on http://localhost:${PORT}`);
  // Keep-alive ping every 10 minutes so this service & the main API stay awake.
  setInterval(() => {
    fetch(`${MAIN_API_URL.replace(/\/$/, '')}/health`, { signal: AbortSignal.timeout(10000) }).catch(() => {});
  }, 10 * 60 * 1000).unref();
});
