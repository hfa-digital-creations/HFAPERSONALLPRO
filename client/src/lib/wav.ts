// Wraps raw PCM16 mono bytes (as already produced by pcmCapture.ts) in a
// minimal 44-byte WAV header. Needed for the wake-word passive-listening
// loop's one-shot transcription calls: Gemini's generateContent documents
// WAV/MP3/AIFF/AAC/OGG/FLAC as supported audio input — not webm, which is
// what MediaRecorder would otherwise produce — so this avoids needing a
// server-side transcoder (ffmpeg was removed in Phase 45) by building a
// valid container entirely client-side from bytes we already have.
export function pcm16ToWavBase64(pcmChunks: Uint8Array[], sampleRate: number): string {
  const dataLength = pcmChunks.reduce((sum, c) => sum + c.length, 0);
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);

  function writeString(offset: number, str: string) {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  }

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate (16-bit mono)
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeString(36, 'data');
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (const chunk of pcmChunks) {
    new Uint8Array(buffer, offset, chunk.length).set(chunk);
    offset += chunk.length;
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
