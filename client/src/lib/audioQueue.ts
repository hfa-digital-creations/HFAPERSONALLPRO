// Sequential playback queue for the streamed TTS chunks emitted by
// server/src/ai-engine/streamingSpeaker.js — one WAV Blob per sentence,
// played back-to-back via a single <audio> element that auto-advances.
// Plain closures, no new dependency, matching this codebase's established
// pattern for straightforward media handling (vad.ts, the Whiteboard's
// plain-SVG approach instead of a canvas library).
export interface AudioQueue {
  enqueue: (blob: Blob) => void;
  clear: () => void;
}

export function createAudioQueue(onSpeakingChange: (speaking: boolean) => void): AudioQueue {
  const queue: Blob[] = [];
  let currentAudio: HTMLAudioElement | null = null;
  let currentUrl: string | null = null;

  function playNext() {
    const next = queue.shift();
    if (!next) {
      currentAudio = null;
      onSpeakingChange(false);
      return;
    }

    onSpeakingChange(true);
    const url = URL.createObjectURL(next);
    currentUrl = url;
    const audio = new Audio(url);
    currentAudio = audio;

    const advance = () => {
      URL.revokeObjectURL(url);
      if (currentUrl === url) currentUrl = null;
      playNext();
    };
    audio.onended = advance;
    audio.onerror = advance;
    audio.play().catch(advance);
  }

  return {
    enqueue(blob) {
      queue.push(blob);
      if (!currentAudio) playNext();
    },
    // Called on barge-in — must drop everything immediately, not just
    // pause the currently-playing chunk, or queued sentences would start
    // playing right after the interruption instead of staying silent.
    clear() {
      queue.length = 0;
      currentAudio?.pause();
      currentAudio = null;
      if (currentUrl) {
        URL.revokeObjectURL(currentUrl);
        currentUrl = null;
      }
      onSpeakingChange(false);
    },
  };
}
