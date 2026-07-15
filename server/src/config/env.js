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
    provider: process.env.AI_ENGINE_PROVIDER || 'stub',
    ollamaBaseUrl: process.env.OLLAMA_BASE_URL || 'http://localhost:11434',
    ollamaChatModel: process.env.OLLAMA_CHAT_MODEL || 'qwen3',
    ollamaEmbedModel: process.env.OLLAMA_EMBED_MODEL || 'nomic-embed-text',
  },

  // Optional — the Research Agent only performs live web search when this is
  // set (free tier: https://tavily.com). Without it, research requests
  // return an explanatory message instead of an LLM hallucinating results.
  search: {
    tavilyApiKey: process.env.TAVILY_API_KEY || null,
  },

  // Voice: fully local (whisper.cpp for STT, Piper for TTS), vendored under
  // server/vendor/ rather than a system install — see scripts/setup-voice.sh.
  // Voice endpoints degrade gracefully (503 with a clear message) if these
  // binaries/models aren't present rather than crashing the server.
  voice: {
    whisperServerHost: process.env.WHISPER_SERVER_HOST || '127.0.0.1',
    whisperServerPort: Number(process.env.WHISPER_SERVER_PORT || 8090),
    whisperModel: process.env.WHISPER_MODEL || 'ggml-base.en.bin',
    piperVoice: process.env.PIPER_VOICE || 'en_US-lessac-medium',
  },
};
