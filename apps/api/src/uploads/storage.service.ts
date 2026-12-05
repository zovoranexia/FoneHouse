import { BadRequestException, Injectable, Logger, UnsupportedMediaTypeException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AppConfig } from '../config/app-config';

export type FileKind = 'image' | 'image-or-pdf';
export type Visibility = 'public' | 'private';

export interface StoredFile {
  /** Storage key relative to the visibility root, e.g. "product/2026/11/ab12….webp". */
  key: string;
  visibility: Visibility;
  /** Public URL for public files; null for private ones (served through an authenticated endpoint). */
  url: string | null;
  size: number;
  mimeType: string;
  originalName: string;
}

const SIGNATURES: Array<{ mime: string; ext: string; test: (b: Buffer) => boolean }> = [
  { mime: 'image/jpeg', ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/png', ext: 'png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/webp', ext: 'webp', test: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
  { mime: 'image/gif', ext: 'gif', test: (b) => ['GIF87a', 'GIF89a'].includes(b.subarray(0, 6).toString('latin1')) },
  { mime: 'application/pdf', ext: 'pdf', test: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
];

/**
 * Local-disk storage behind a small interface (save / delete / read) so an S3-compatible driver can be
 * swapped in later without touching callers.
 *
 *   <UPLOAD_DIR>/public/…   served directly at UPLOAD_PUBLIC_URL (product images, banners)
 *   <UPLOAD_DIR>/private/…  never served statically (payment proofs; read via an authenticated endpoint)
 *
 * File types are decided from the file's magic bytes, never from the client-supplied name or MIME type.
 * SVG and HTML are deliberately not accepted (script injection).
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);

  constructor(private readonly config: AppConfig) {}

  get publicRoot(): string {
    return path.join(this.config.upload.dir, 'public');
  }
  private get privateRoot(): string {
    return path.join(this.config.upload.dir, 'private');
  }

  async save(buffer: Buffer, opts: { folder: string; visibility: Visibility; allow: FileKind; originalName?: string }): Promise<StoredFile> {
    if (!/^[a-z0-9-]{1,40}$/.test(opts.folder)) throw new BadRequestException('Invalid upload folder');
    if (buffer.length === 0) throw new BadRequestException('The uploaded file is empty');

    const detected = SIGNATURES.find((s) => s.test(buffer));
    const allowed = detected && (opts.allow === 'image-or-pdf' || detected.mime.startsWith('image/'));
    if (!detected || !allowed) {
      throw new UnsupportedMediaTypeException(opts.allow === 'image' ? 'Only JPEG, PNG, WebP or GIF images are allowed' : 'Only JPEG, PNG, WebP, GIF or PDF files are allowed');
    }

    const now = new Date();
    const key = `${opts.folder}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}.${detected.ext}`;
    const root = opts.visibility === 'public' ? this.publicRoot : this.privateRoot;
    const target = this.resolveInside(root, key);

    await mkdir(path.dirname(target), { recursive: true });
    // Public files must be readable by nginx (a different user in its own container); private receipts only by the API.
    await writeFile(target, buffer, { flag: 'wx', mode: opts.visibility === 'public' ? 0o644 : 0o600 });

    return {
      key,
      visibility: opts.visibility,
      url: opts.visibility === 'public' ? `${this.config.upload.publicUrl}/${key}` : null,
      size: buffer.length,
      mimeType: detected.mime,
      originalName: (opts.originalName ?? 'upload').replace(/[^\w.\- ]+/g, '_').slice(-120),
    };
  }

  /** Delete a previously stored public file by its URL. Unknown or foreign URLs are ignored. */
  async deletePublicByUrl(url: string | null | undefined): Promise<void> {
    const prefix = `${this.config.upload.publicUrl}/`;
    if (!url || !url.startsWith(prefix)) return;
    await this.remove(this.publicRoot, url.slice(prefix.length));
  }

  async deletePrivate(key: string): Promise<void> {
    await this.remove(this.privateRoot, key);
  }

  async readPrivate(key: string): Promise<Buffer> {
    return readFile(this.resolveInside(this.privateRoot, key));
  }

  private async remove(root: string, key: string): Promise<void> {
    try {
      await unlink(this.resolveInside(root, key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') this.logger.warn(`Could not delete ${key}: ${(error as Error).message}`);
    }
  }

  /** Resolve a key under `root`, refusing anything that escapes it (../ traversal). */
  private resolveInside(root: string, key: string): string {
    const resolvedRoot = path.resolve(root);
    const target = path.resolve(resolvedRoot, key);
    if (target !== resolvedRoot && !target.startsWith(resolvedRoot + path.sep)) throw new BadRequestException('Invalid file path');
    return target;
  }
}
