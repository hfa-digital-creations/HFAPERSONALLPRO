import { Readable } from 'node:stream';
import { minioClient } from '../config/minioClient.js';
import { env } from '../config/env.js';
import { pool } from '../config/db.js';
import { ApiError } from '../utils/apiError.js';

/**
 * Files live in MinIO by default. STORAGE_DRIVER=postgres keeps them in a
 * Postgres table instead — for free hosted test deploys (e.g. Render) that
 * have a database but no object storage. Fine for test-sized data only.
 */
const usePostgres = () => process.env.STORAGE_DRIVER === 'postgres';

const pgStore = {
  async ensure() {
    await pool.query(`CREATE TABLE IF NOT EXISTS storage_objects (
      object_key   TEXT PRIMARY KEY,
      content_type TEXT,
      size         INTEGER NOT NULL,
      data         BYTEA NOT NULL,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  },
  async put(objectKey, buffer, contentType) {
    await pool.query(
      `INSERT INTO storage_objects (object_key, content_type, size, data) VALUES ($1, $2, $3, $4)
       ON CONFLICT (object_key) DO UPDATE SET content_type = EXCLUDED.content_type, size = EXCLUDED.size, data = EXCLUDED.data, created_at = now()`,
      [objectKey, contentType || null, buffer.length, buffer]
    );
  },
  async remove(objectKey) {
    await pool.query('DELETE FROM storage_objects WHERE object_key = $1', [objectKey]);
  },
  async get(objectKey) {
    const { rows } = await pool.query('SELECT data FROM storage_objects WHERE object_key = $1', [objectKey]);
    if (!rows[0]) throw new ApiError(404, 'File not found in storage');
    return rows[0].data;
  },
};

export async function ensureBucket() {
  if (usePostgres()) {
    await pgStore.ensure();
    console.log('[storage] using Postgres file storage (STORAGE_DRIVER=postgres)');
    return;
  }
  const exists = await minioClient.bucketExists(env.minio.bucket).catch(() => false);
  if (!exists) {
    await minioClient.makeBucket(env.minio.bucket);
    console.log(`[storage] created MinIO bucket "${env.minio.bucket}"`);
  } else {
    console.log(`[storage] MinIO bucket "${env.minio.bucket}" ready`);
  }
}

export async function uploadBuffer(objectKey, buffer, contentType) {
  if (usePostgres()) {
    await pgStore.put(objectKey, buffer, contentType);
    return objectKey;
  }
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
  const remove = usePostgres()
    ? pgStore.remove(objectKey)
    : minioClient.removeObject(env.minio.bucket, objectKey);
  await remove.catch((err) => {
    console.error(`[storage] failed to delete object "${objectKey}":`, err.message);
  });
}

async function openObjectStream(objectKey) {
  if (usePostgres()) return Readable.from([await pgStore.get(objectKey)]);
  try {
    return await minioClient.getObject(env.minio.bucket, objectKey);
  } catch (err) {
    if (err.code === 'NoSuchKey' || err.code === 'NotFound') {
      throw new ApiError(404, 'File not found in storage');
    }
    throw err;
  }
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
  if (usePostgres()) return pgStore.get(objectKey);
  const stream = await openObjectStream(objectKey);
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
  const stream = await openObjectStream(objectKey);

  if (contentType) res.set('Content-Type', contentType);
  if (filename) {
    const safeName = String(filename).replace(/[^a-zA-Z0-9._ -]+/g, '-').replace(/-+/g, '-').trim() || 'document';
    res.set('Content-Disposition', `attachment; filename="${safeName}"`);
  }

  await new Promise((resolve, reject) => {
    stream.on('error', reject);
    stream.on('end', resolve);
    stream.pipe(res);
  });
}
