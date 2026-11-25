import { api } from './api';

function sanitizeFilename(filename: string) {
  return filename.replace(/[\\/:*?"<>|—]+/g, '-').replace(/\s+/g, ' ').trim() || 'document';
}

export async function downloadFile(url: string, filename: string) {
  const response = await api.get(url, { responseType: 'blob' });
  const blobUrl = window.URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = sanitizeFilename(filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Delay revocation so Chromium/Edge finishes reading the blob for the download.
  setTimeout(() => window.URL.revokeObjectURL(blobUrl), 60_000);
}

export async function fetchPdfBlobUrl(url: string): Promise<string> {
  const response = await api.get(url, { responseType: 'blob' });
  return window.URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
}
