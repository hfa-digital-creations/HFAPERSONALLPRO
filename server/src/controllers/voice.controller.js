import path from 'node:path';
import { z } from 'zod';
import { transcribe, speak, isWhisperAvailable, isPiperAvailable } from '../services/voice.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

export const status = asyncHandler(async (req, res) => {
  res.json({ sttAvailable: isWhisperAvailable(), ttsAvailable: isPiperAvailable() });
});

export const transcribeAudio = asyncHandler(async (req, res, next) => {
  if (!req.file) throw new ApiError(400, 'No audio file uploaded');
  try {
    const ext = path.extname(req.file.originalname) || '.webm';
    const text = await transcribe(req.file.buffer, ext);
    res.json({ text });
  } catch (err) {
    if (err.code === 'VOICE_UNAVAILABLE') return next(new ApiError(503, err.message));
    next(new ApiError(502, `Transcription failed: ${err.message}`));
  }
});

const speakSchema = z.object({ text: z.string().min(1).max(2000) });

export const speakText = asyncHandler(async (req, res, next) => {
  const { text } = speakSchema.parse(req.body);
  try {
    const wavBuffer = await speak(text);
    res.set('Content-Type', 'audio/wav');
    res.send(wavBuffer);
  } catch (err) {
    if (err.code === 'VOICE_UNAVAILABLE') return next(new ApiError(503, err.message));
    next(new ApiError(502, `Speech synthesis failed: ${err.message}`));
  }
});
