import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { dataDir } from './db.ts';

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

type Kind = 'cover' | 'resource';
type Rule = { mime: string; ext: string; magic: number[][] | null; kinds: Kind[]; inline: boolean };

const RULES: Rule[] = [
  { ext: 'png', mime: 'image/png', magic: [[0x89, 0x50, 0x4e, 0x47]], kinds: ['cover', 'resource'], inline: true },
  { ext: 'jpg', mime: 'image/jpeg', magic: [[0xff, 0xd8, 0xff]], kinds: ['cover', 'resource'], inline: true },
  { ext: 'jpeg', mime: 'image/jpeg', magic: [[0xff, 0xd8, 0xff]], kinds: ['cover', 'resource'], inline: true },
  { ext: 'webp', mime: 'image/webp', magic: [[0x52, 0x49, 0x46, 0x46]], kinds: ['cover', 'resource'], inline: true },
  { ext: 'pdf', mime: 'application/pdf', magic: [[0x25, 0x50, 0x44, 0x46]], kinds: ['resource'], inline: false },
  { ext: 'zip', mime: 'application/zip', magic: [[0x50, 0x4b, 0x03, 0x04]], kinds: ['resource'], inline: false },
  { ext: 'txt', mime: 'text/plain; charset=utf-8', magic: null, kinds: ['resource'], inline: false },
];

export const ruleFor = (mime: string) => RULES.find((rule) => rule.mime === mime);

// The type comes from the extension allowlist AND the first bytes, never from the browser's Content-Type.
export const checkUpload = (originalName: string, bytes: Uint8Array, kind: Kind) => {
  if (bytes.length === 0 || bytes.length > MAX_UPLOAD_BYTES) return null;
  const ext = path.extname(originalName).slice(1).toLowerCase();
  const rule = RULES.find((r) => r.ext === ext && r.kinds.includes(kind));
  if (!rule) return null;
  if (rule.magic && !rule.magic.some((sig) => sig.every((byte, i) => bytes[i] === byte))) return null;
  return { mime: rule.mime, ext: rule.ext, inline: rule.inline };
};

// A display name that cannot carry a path or header-breaking characters.
export const safeName = (name: string) =>
  path.basename(name.replace(/\\/g, '/')).replace(/[^\w.\- ()]+/g, '_').slice(0, 120) || 'archivo';

const uploadsDir = () => path.join(dataDir(), 'uploads');

export const storeFile = (bytes: Uint8Array, ext: string) => {
  const id = randomUUID();
  const storedName = `${id}.${ext}`;
  fs.mkdirSync(uploadsDir(), { recursive: true });
  fs.writeFileSync(path.join(uploadsDir(), storedName), bytes);
  return { id, storedName };
};

export const readStored = (storedName: string): Buffer | null => {
  // stored names are generated here (uuid.ext); anything else is rejected.
  if (!/^[0-9a-f-]{36}\.[a-z]{3,4}$/.test(storedName)) return null;
  try {
    return fs.readFileSync(path.join(uploadsDir(), storedName));
  } catch {
    return null;
  }
};

export const removeStored = (storedName: string) => {
  if (!/^[0-9a-f-]{36}\.[a-z]{3,4}$/.test(storedName)) return;
  fs.rmSync(path.join(uploadsDir(), storedName), { force: true });
};
