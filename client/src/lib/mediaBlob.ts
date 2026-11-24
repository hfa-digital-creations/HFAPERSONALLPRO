import { api } from '@/lib/api';

/**
 * Loads in-page media (call recordings, reels, ad creatives) as a Blob with
 * its real type. The server sends these as plain binary + an X-Media-Type
 * header so download managers like IDM don't hijack them (they intercept any
 * audio/video response); the type is restored here so <audio>/<video>/<img>
 * play it normally.
 */
export async function fetchMediaBlob(url: string, params?: Record<string, string>): Promise<Blob> {
  const res = await api.get(url, { params, responseType: 'blob' });
  const type = String(res.headers['x-media-type'] || (res.data as Blob).type || 'application/octet-stream');
  return new Blob([res.data as Blob], { type });
}
