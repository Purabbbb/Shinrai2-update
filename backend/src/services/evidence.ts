import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, unlink } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { ApiError } from '../utils/errors.js';

export const IMAGE_LIMIT = 5 * 1024 * 1024;
export const VIDEO_LIMIT = 20 * 1024 * 1024;
export const MAX_IMAGES = 3;
export interface EvidenceInput { kind: 'image' | 'video'; originalName: string; mimeType: string; extension: string; data: Buffer; hash: string }
export interface StoredEvidence { kind: 'image' | 'video'; storageKey: string; originalName: string; mimeType: string; size: number }

const formats: Record<string, { extension: string; extensions: string[]; kind: 'image' | 'video'; check: (data: Buffer) => boolean }> = {
  'image/png': { extension: 'png', extensions: ['.png'], kind: 'image', check: b => b.length >= 33 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && b.toString('ascii', 12, 16) === 'IHDR' && b.readUInt32BE(16) > 0 && b.readUInt32BE(20) > 0 },
  'image/jpeg': { extension: 'jpg', extensions: ['.jpg', '.jpeg'], kind: 'image', check: b => b.length > 4 && b[0] === 255 && b[1] === 216 && b[2] === 255 && b[b.length - 2] === 255 && b[b.length - 1] === 217 },
  'image/webp': { extension: 'webp', extensions: ['.webp'], kind: 'image', check: b => b.length >= 20 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
  'video/mp4': { extension: 'mp4', extensions: ['.mp4'], kind: 'video', check: b => b.length >= 24 && b.toString('ascii', 4, 8) === 'ftyp' },
  'video/webm': { extension: 'webm', extensions: ['.webm'], kind: 'video', check: b => b.length >= 16 && b.subarray(0, 4).equals(Buffer.from([26, 69, 223, 163])) && b.subarray(0, 4096).includes(Buffer.from('webm')) },
};

export async function validateEvidence(file: File, expectedKind: 'image' | 'video'): Promise<EvidenceInput> {
  const format = formats[file.type];
  const name = file.name.replaceAll('\\', '/').split('/').pop()!.replace(/[\x00-\x1f\x7f]/g, '').slice(0, 120);
  if (!format || format.kind !== expectedKind || !format.extensions.includes(path.extname(name).toLowerCase())) {
    throw new ApiError(400, 'Use JPEG, PNG, or WebP images and MP4 or WebM video files.');
  }
  if (!file.size) throw new ApiError(400, 'Empty evidence files cannot be uploaded.');
  if (file.size > (expectedKind === 'image' ? IMAGE_LIMIT : VIDEO_LIMIT)) {
    throw new ApiError(413, expectedKind === 'image' ? 'Each image must be 5 MB or smaller.' : 'The video must be 20 MB or smaller.');
  }
  const data = Buffer.from(await file.arrayBuffer());
  if (!format.check(data)) throw new ApiError(400, `The contents of ${name} do not match its image or video format.`);
  return { kind: expectedKind, originalName: name, mimeType: file.type, extension: format.extension, data, hash: createHash('sha256').update(data).digest('hex') };
}

export function evidencePath(storageKey: string) {
  if (!/^[a-f0-9-]{36}\.(png|jpg|webp|mp4|webm)$/.test(storageKey)) throw new ApiError(404, 'Evidence is unavailable.');
  const directory = path.resolve(config.uploadDir);
  const target = path.resolve(directory, storageKey);
  if (!target.startsWith(directory + path.sep)) throw new ApiError(404, 'Evidence is unavailable.');
  return target;
}

export async function removeEvidence(files: StoredEvidence[]) {
  await Promise.all(files.map(file => unlink(evidencePath(file.storageKey)).catch(error => {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Could not remove an uncommitted evidence file.');
  })));
}

export async function storeEvidence(inputs: EvidenceInput[]): Promise<StoredEvidence[]> {
  await mkdir(config.uploadDir, { recursive: true });
  const stored: StoredEvidence[] = [];
  try {
    for (const input of inputs) {
      const record = { kind: input.kind, storageKey: `${randomUUID()}.${input.extension}`, originalName: input.originalName, mimeType: input.mimeType, size: input.data.length };
      // Track only files created by this request, including partially written files.
      const file = await open(evidencePath(record.storageKey), 'wx');
      stored.push(record);
      try { await file.writeFile(input.data); } finally { await file.close(); }
    }
    return stored;
  } catch (error) { await removeEvidence(stored); throw error; }
}
