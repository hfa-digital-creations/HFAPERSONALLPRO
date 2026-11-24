import { minioClient } from '../config/minioClient.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/apiError.js';

export async function ensureBucket() {
  const exists = await minioClient.bucketExists(env.minio.bucket).catch(() => false);
  if (!exists) {
    await minioClient.makeBucket(env.minio.bucket);
    console.log(`[storage] created MinIO bucket "${env.minio.bucket}"`);
  } else {
    console.log(`[storage] MinIO bucket "${env.minio.bucket}" ready`);
  }
}

export async function uploadBuffer(objectKey, buffer, contentType) {
  await minioClient.putObject(env.minio.bucket, objectKey, buffer, buffer.length, {
    'Content-Type': contentType,
  });
  return objectKey;
}

/**
 * Best-effort delete — callers treat a missing object as already-deleted
 * rather than failing the whole request, since the DB row being gone is
 * what actually matters to the user.
 */
export async function deleteObject(objectKey) {
  if (!objectKey) return;
  await minioClient.removeObject(env.minio.bucket, objectKey).catch((err) => {
    console.error(`[storage] failed to delete object "${objectKey}":`, err.message);
  });
}

/**
 * Buffers an object fully into memory — for cases the object needs to be
 * handed to something other than an HTTP response (e.g. as a nodemailer
 * attachment for the Client Payment Automation template's "email the
 * receipt" step), where streamObjectToResponse's res.pipe() doesn't fit.
 * Fine for receipts/invoices (single-digit KB PDFs) — not meant for large
 * files, which should keep using the streaming path above.
 */
export async function getObjectBuffer(objectKey) {
  let stream;
  try {
    stream = await minioClient.getObject(env.minio.bucket, objectKey);
  } catch (err) {
    if (err.code === 'NoSuchKey' || err.code === 'NotFound') {
      throw new ApiError(404, 'File not found in storage');
    }
    throw err;
  }
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

/**
 * Streams an object straight into the Express response — keeps downloads
 * behind our own auth middleware instead of handing out presigned MinIO
 * URLs, and lets us set a friendly Content-Disposition filename.
 */
/**
 * For media the app plays inside the page (call recordings, reels, ad
 * creatives) — NOT for real downloads. Download managers such as IDM
 * intercept any audio/video response in the browser (answering "204
 * Intercepted by the IDM Advanced Integration"), which silently broke the
 * players. Sent as plain binary with no download header they leave it alone;
 * the page reads the real type from X-Media-Type and builds the blob itself.
 */
export async function streamMediaForPlayback(objectKey, res, mediaType) {
  res.set('X-Media-Type', mediaType);
  res.set('Cache-Control', 'private, no-store');
  return streamObjectToResponse(objectKey, res, { contentType: 'application/octet-stream' });
}

export async function streamObjectToResponse(objectKey, res, { filename, contentType } = {}) {
  let stream;
  try {
    stream = await minioClient.getObject(env.minio.bucket, objectKey);
  } catch (err) {
    if (err.code === 'NoSuchKey' || err.code === 'NotFound') {
      throw new ApiError(404, 'File not found in storage');
    }
    throw err;
  }

  if (contentType) res.set('Content-Type', contentType);
  if (filename) res.set('Content-Disposition', `attachment; filename="${filename}"`);

  await new Promise((resolve, reject) => {
    stream.on('error', reject);
    stream.on('end', resolve);
    stream.pipe(res);
  });
}
