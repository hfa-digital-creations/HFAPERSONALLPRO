import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import ffmpegPath from 'ffmpeg-static';
import { env } from '../config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VENDOR_DIR = path.resolve(__dirname, '../../vendor');

const WHISPER_SERVER_EXE = path.join(VENDOR_DIR, 'whisper/bin/Release/whisper-server.exe');
const WHISPER_MODEL_PATH = path.join(VENDOR_DIR, 'whisper/models', env.voice.whisperModel);

const PIPER_EXE = path.join(VENDOR_DIR, 'piper/bin/piper/piper.exe');
const PIPER_VOICE_PATH = path.join(VENDOR_DIR, 'piper/voices', `${env.voice.piperVoice}.onnx`);

let whisperProcess = null;

export function isWhisperAvailable() {
  return fs.existsSync(WHISPER_SERVER_EXE) && fs.existsSync(WHISPER_MODEL_PATH);
}

export function isPiperAvailable() {
  return fs.existsSync(PIPER_EXE) && fs.existsSync(PIPER_VOICE_PATH);
}

async function pingWhisperServer() {
  try {
    const res = await fetch(`http://${env.voice.whisperServerHost}:${env.voice.whisperServerPort}/`);
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Spawns whisper-server.exe as a long-lived child process (avoids the
 * ~100-200ms model reload cost of a fresh process per transcription). No-op
 * if the vendored binary/model aren't present — voice endpoints report that
 * clearly instead of the server crashing on startup.
 */
export async function startWhisperServer() {
  if (!isWhisperAvailable()) {
    console.log('[voice] whisper.cpp binary/model not found in server/vendor/whisper — voice input disabled. See scripts/setup-voice.sh.');
    return;
  }

  if (await pingWhisperServer()) {
    console.log('[voice] whisper-server already running, reusing it');
    return;
  }

  whisperProcess = spawn(
    WHISPER_SERVER_EXE,
    ['-m', WHISPER_MODEL_PATH, '--host', env.voice.whisperServerHost, '--port', String(env.voice.whisperServerPort)],
    { stdio: 'ignore' }
  );
  whisperProcess.on('exit', (code) => {
    if (code !== null && code !== 0) console.error(`[voice] whisper-server exited with code ${code}`);
    whisperProcess = null;
  });

  for (let attempt = 0; attempt < 30; attempt++) {
    if (await pingWhisperServer()) {
      console.log('[voice] whisper-server ready');
      return;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  console.error('[voice] whisper-server did not become ready in time');
}

export function stopWhisperServer() {
  whisperProcess?.kill();
}

function tempFile(ext) {
  return path.join(os.tmpdir(), `hfa-voice-${crypto.randomUUID()}${ext}`);
}

async function convertToWav16kMono(inputPath) {
  const outputPath = tempFile('.wav');
  await new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath, ['-y', '-i', inputPath, '-ar', '16000', '-ac', '1', outputPath]);
    proc.on('error', reject);
    proc.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with code ${code}`))));
  });
  return outputPath;
}

export async function transcribe(audioBuffer, originalExt = '.webm') {
  if (!isWhisperAvailable()) {
    throw Object.assign(new Error('Voice input is not set up. Run scripts/setup-voice.sh to download whisper.cpp.'), {
      code: 'VOICE_UNAVAILABLE',
    });
  }
  if (!(await pingWhisperServer())) {
    throw Object.assign(new Error('whisper-server is not responding.'), { code: 'VOICE_UNAVAILABLE' });
  }

  const rawPath = tempFile(originalExt);
  let wavPath;
  try {
    await fsp.writeFile(rawPath, audioBuffer);
    wavPath = await convertToWav16kMono(rawPath);

    const wavBuffer = await fsp.readFile(wavPath);
    const form = new FormData();
    form.append('file', new Blob([wavBuffer], { type: 'audio/wav' }), 'audio.wav');
    form.append('response_format', 'json');

    const res = await fetch(`http://${env.voice.whisperServerHost}:${env.voice.whisperServerPort}/inference`, {
      method: 'POST',
      body: form,
    });
    if (!res.ok) throw new Error(`whisper-server returned ${res.status}`);
    const data = await res.json();
    return (data.text || '').trim();
  } finally {
    await fsp.rm(rawPath, { force: true });
    if (wavPath) await fsp.rm(wavPath, { force: true });
  }
}

export async function speak(text) {
  if (!isPiperAvailable()) {
    throw Object.assign(new Error('Voice output is not set up. Run scripts/setup-voice.sh to download Piper.'), {
      code: 'VOICE_UNAVAILABLE',
    });
  }

  const outputPath = tempFile('.wav');
  try {
    await new Promise((resolve, reject) => {
      const proc = spawn(PIPER_EXE, ['--model', PIPER_VOICE_PATH, '--output_file', outputPath]);
      proc.stdin.write(text);
      proc.stdin.end();
      proc.on('error', reject);
      proc.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`piper exited with code ${code}`))));
    });
    return await fsp.readFile(outputPath);
  } finally {
    await fsp.rm(outputPath, { force: true });
  }
}
