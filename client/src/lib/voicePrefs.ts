import type { VoiceLanguage } from '@/hooks/useGeminiLiveVoice';

const LANGUAGE_KEY = 'hfa-voice-language';

export const VOICE_LANGUAGE_LABEL: Record<VoiceLanguage, string> = {
  ta: 'தமிழ்',
  en: 'English',
  auto: 'Auto',
};

export function getVoiceLanguage(): VoiceLanguage {
  try {
    const v = localStorage.getItem(LANGUAGE_KEY);
    return v === 'en' || v === 'auto' ? v : 'ta';
  } catch {
    return 'ta';
  }
}

export function setVoiceLanguage(language: VoiceLanguage) {
  try {
    localStorage.setItem(LANGUAGE_KEY, language);
  } catch {
    // Not remembered in private mode — fine.
  }
}
