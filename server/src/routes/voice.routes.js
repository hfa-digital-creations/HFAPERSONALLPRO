import { Router } from 'express';
import multer from 'multer';
import { status, transcribeAudio, speakText } from '../controllers/voice.controller.js';
import { requireAuth } from '../middleware/auth.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

export const voiceRouter = Router();

voiceRouter.use(requireAuth);
voiceRouter.get('/status', status);
voiceRouter.post('/transcribe', upload.single('audio'), transcribeAudio);
voiceRouter.post('/speak', speakText);
