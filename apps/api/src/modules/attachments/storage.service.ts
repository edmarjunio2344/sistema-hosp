import { Injectable, Logger } from '@nestjs/common';
import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import * as fs from 'node:fs';
import * as path from 'node:path';

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private s3Client: S3Client | null = null;
  private bucketReady = false;

  private isS3Driver(): boolean {
    return (process.env.STORAGE_DRIVER || 'local').toLowerCase() === 's3';
  }

  private getLocalRoot(): string {
    const raw = process.env.LOCAL_STORAGE_DIR || './data/storage';
    const baseDir = process.cwd().replace(/\\/g, '/').endsWith('/apps/api')
      ? path.resolve(process.cwd(), '../..')
      : process.cwd();
    const resolved = path.resolve(baseDir, raw);
    fs.mkdirSync(resolved, { recursive: true });
    return resolved;
  }

  private getS3(): S3Client {
    if (!this.s3Client) {
      this.s3Client = new S3Client({
        region: process.env.S3_REGION || 'us-east-1',
        endpoint: process.env.S3_ENDPOINT || 'http://localhost:9000',
        forcePathStyle: true,
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY || 'minioadmin',
          secretAccessKey: process.env.S3_SECRET_KEY || 'minioadmin123',
        },
      });
    }
    return this.s3Client;
  }

  private async ensureBucket() {
    if (this.bucketReady || !this.isS3Driver()) return;
    const bucket = process.env.S3_BUCKET || 'rdt-evidencias';
    const s3 = this.getS3();
    try {
      await s3.send(new HeadBucketCommand({ Bucket: bucket }));
    } catch {
      this.logger.log(`Criando bucket S3/MinIO: ${bucket}`);
      await s3.send(new CreateBucketCommand({ Bucket: bucket }));
    }
    this.bucketReady = true;
  }

  async putObject(key: string, buffer: Buffer, mimeType: string): Promise<void> {
    if (this.isS3Driver()) {
      await this.ensureBucket();
      const bucket = process.env.S3_BUCKET || 'rdt-evidencias';
      await this.getS3().send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: buffer,
          ContentType: mimeType,
        }),
      );
      return;
    }

    const fullPath = path.join(this.getLocalRoot(), key);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, buffer);
  }

  async getObject(key: string): Promise<Buffer> {
    if (this.isS3Driver()) {
      const bucket = process.env.S3_BUCKET || 'rdt-evidencias';
      const resp = await this.getS3().send(
        new GetObjectCommand({ Bucket: bucket, Key: key }),
      );
      const chunks: Buffer[] = [];
      for await (const chunk of resp.Body as any) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      return Buffer.concat(chunks);
    }

    const fullPath = path.join(this.getLocalRoot(), key);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Objeto não encontrado no armazenamento: ${key}`);
    }
    return fs.readFileSync(fullPath);
  }
}
