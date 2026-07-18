import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

function required(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',

  db: {
    host: required('DB_HOST', 'localhost'),
    port: Number(process.env.DB_PORT || 5432),
    user: required('DB_USER', 'hfa_admin'),
    password: required('DB_PASSWORD', 'hfa_dev_password'),
    name: required('DB_NAME', 'hfa_os'),
  },

  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: Number(process.env.REDIS_PORT || 6379),
  },

  minio: {
    endPoint: process.env.MINIO_ENDPOINT || 'localhost',
    port: Number(process.env.MINIO_PORT || 9000),
    accessKey: process.env.MINIO_ROOT_USER || 'hfa_admin',
    secretKey: process.env.MINIO_ROOT_PASSWORD || 'hfa_dev_password',
    bucket: process.env.MINIO_BUCKET || 'hfa-os',
  },

  jwt: {
    accessSecret: required('JWT_ACCESS_SECRET', 'dev_access_secret_change_me'),
    refreshSecret: required('JWT_REFRESH_SECRET', 'dev_refresh_secret_change_me'),
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },

  aiEngine: {
    provider: process.env.AI_ENGINE_PROVIDER || 'gemini',
    geminiApiKey: process.env.GEMINI_API_KEY || null,
    geminiChatModel: process.env.GEMINI_CHAT_MODEL || 'gemini-3.1-flash-lite',
    geminiEmbedModel: process.env.GEMINI_EMBED_MODEL || 'gemini-embedding-001',
    geminiLiveModel: process.env.GEMINI_LIVE_MODEL || 'gemini-3.1-flash-live-preview',
  },

  // Optional — the Research Agent only performs live web search when this is
  // set (free tier: https://tavily.com). Without it, research requests
  // return an explanatory message instead of an LLM hallucinating results.
  search: {
    tavilyApiKey: process.env.TAVILY_API_KEY || null,
  },

  // Optional — the CRM's Meta Ads module only works once these are set (a
  // Meta App at developers.facebook.com). Without them, the connect flow
  // returns a clear error instead of silently failing partway through an
  // OAuth redirect.
  meta: {
    appId: process.env.META_APP_ID || null,
    appSecret: process.env.META_APP_SECRET || null,
    redirectUri: process.env.META_REDIRECT_URI || null,
    webhookVerifyToken: process.env.META_WEBHOOK_VERIFY_TOKEN || null,
    tokenEncryptionKey: process.env.META_TOKEN_ENCRYPTION_KEY || null,
    graphApiVersion: process.env.META_GRAPH_API_VERSION || 'v25.0',
    // Shown on the public /data-deletion instructions page as the address
    // a user emails to request their data be removed. Falls back to a
    // sane default so the page still renders something real if unset.
    supportEmail: process.env.SUPPORT_EMAIL || 'support@hfadigital.in',
    privacyPolicyUrl: process.env.PRIVACY_POLICY_URL || null,
  },

  // Optional — WhatsApp Business Cloud API. Reuses the same META_APP_ID/
  // META_APP_SECRET/META_TOKEN_ENCRYPTION_KEY above (Embedded Signup
  // authenticates through the same Meta App, just with WhatsApp scopes
  // added) — only the webhook verify token is WhatsApp-specific, since
  // Meta registers it as a separate webhook subscription field
  // ('whatsapp_business_account') from the leadgen one.
  whatsapp: {
    // A distinct callback path from META_REDIRECT_URI (different route,
    // same underlying Meta App) — must be added as its own entry under
    // the App's "Valid OAuth Redirect URIs" alongside the Meta Ads one.
    redirectUri: process.env.WHATSAPP_REDIRECT_URI || null,
    webhookVerifyToken: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || null,
    graphApiVersion: process.env.WHATSAPP_GRAPH_API_VERSION || process.env.META_GRAPH_API_VERSION || 'v25.0',
  },

  // Optional — notification emails only send once all three of these are
  // set. Without them, notifyUser() still creates the in-app row and
  // pushes the Socket.io event; the email attempt just no-ops (same
  // stance as TAVILY_API_KEY for the Research Agent).
  email: {
    host: process.env.SMTP_HOST || null,
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || null,
    pass: process.env.SMTP_PASS || null,
    from: process.env.SMTP_FROM || null,
  },
};
