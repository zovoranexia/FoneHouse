import { Global, Injectable, InternalServerErrorException, Module } from '@nestjs/common';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { AppConfig } from '../config/app-config';

/**
 * AES-256-GCM encryption for credentials stored in the database (PayPal client secret, webhook secrets …).
 * Format: base64( version(1) | iv(12) | authTag(16) | ciphertext ). The key comes from PAYMENT_SECRETS_KEY and
 * never touches the database, so a leaked DB dump alone does not reveal gateway credentials.
 */
@Injectable()
export class SecretsService {
  constructor(private readonly config: AppConfig) {}

  get available(): boolean {
    return this.config.paymentSecretsKey !== null;
  }

  private key(): Buffer {
    if (!this.config.paymentSecretsKey) {
      throw new InternalServerErrorException('PAYMENT_SECRETS_KEY is not configured, so gateway credentials cannot be stored or read');
    }
    return this.config.paymentSecretsKey;
  }

  encrypt(data: Record<string, string>): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    const body = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
    return Buffer.concat([Buffer.from([1]), iv, cipher.getAuthTag(), body]).toString('base64');
  }

  decrypt(payload: string | null | undefined): Record<string, string> {
    if (!payload) return {};
    const raw = Buffer.from(payload, 'base64');
    if (raw[0] !== 1) throw new InternalServerErrorException('Unsupported secrets format');
    const decipher = createDecipheriv('aes-256-gcm', this.key(), raw.subarray(1, 13));
    decipher.setAuthTag(raw.subarray(13, 29));
    try {
      const plain = Buffer.concat([decipher.update(raw.subarray(29)), decipher.final()]).toString('utf8');
      return JSON.parse(plain) as Record<string, string>;
    } catch {
      throw new InternalServerErrorException('Stored gateway credentials cannot be decrypted — was PAYMENT_SECRETS_KEY changed?');
    }
  }
}

@Global()
@Module({ providers: [SecretsService], exports: [SecretsService] })
export class SecretsModule {}
