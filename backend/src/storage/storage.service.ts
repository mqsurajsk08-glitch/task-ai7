import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { v4 as uuid } from 'uuid';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly driver: string;
  private readonly localDir: string;
  private readonly bucket: string;
  private s3Client: any = null;

  constructor(private readonly prisma: PrismaService) {
    this.driver = process.env.STORAGE_DRIVER || 'local';
    const isServerless = Boolean(process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL);
    this.localDir = isServerless
      ? '/tmp/task-ai7-uploads'
      : path.resolve(process.cwd(), process.env.LOCAL_UPLOAD_DIR || './uploads');
    this.bucket = process.env.S3_BUCKET || 'task-ai7-attachments';

    if (this.driver === 's3' && process.env.S3_ACCESS_KEY && process.env.S3_SECRET_KEY) {
      // Lazy-load AWS S3 SDK only when S3 storage is explicitly enabled to keep serverless cold starts fast
      const { S3Client } = require('@aws-sdk/client-s3');
      this.s3Client = new S3Client({
        endpoint: process.env.S3_ENDPOINT || undefined,
        region: process.env.S3_REGION || 'us-east-1',
        forcePathStyle: true,
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY,
          secretAccessKey: process.env.S3_SECRET_KEY,
        },
      });
    } else {
      if (!fs.existsSync(this.localDir)) {
        fs.mkdirSync(this.localDir, { recursive: true });
      }
    }
  }

  async uploadFile(params: {
    file: Express.Multer.File;
    uploadedById: string;
    taskId?: string;
    reportId?: string;
    folder?: string;
  }) {
    const safeName = params.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    const folder = params.folder || 'general';
    const key = `${folder}/${uuid()}-${safeName}`;

    let url = `/api/v1/storage/files/${encodeURIComponent(key)}`;

    if (this.s3Client) {
      const { PutObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
      const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: params.file.buffer,
          ContentType: params.file.mimetype,
        }),
      );
      url = await getSignedUrl(
        this.s3Client,
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
        { expiresIn: 3600 * 24 },
      );
    } else {
      const targetPath = path.join(this.localDir, key);
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, params.file.buffer);
    }

    const attachment = await this.prisma.attachment.create({
      data: {
        uploadedById: params.uploadedById,
        taskId: params.taskId ?? null,
        reportId: params.reportId ?? null,
        fileName: params.file.originalname,
        mimeType: params.file.mimetype,
        sizeBytes: params.file.size,
        storageKey: key,
        url,
      },
    });

    this.logger.log(`Stored attachment ${attachment.id} (${key}) via ${this.s3Client ? 's3' : 'local'}`);
    return attachment;
  }

  async getLocalFileStream(storageKey: string): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
    const attachment = await this.prisma.attachment.findUnique({ where: { storageKey } });
    if (!attachment) {
      throw new NotFoundException('Attachment not found');
    }

    if (this.s3Client) {
      const { GetObjectCommand } = require('@aws-sdk/client-s3');
      const res = await this.s3Client.send(new GetObjectCommand({ Bucket: this.bucket, Key: storageKey }));
      const chunks: Uint8Array[] = [];
      for await (const chunk of res.Body as any) {
        chunks.push(chunk);
      }
      return {
        buffer: Buffer.concat(chunks),
        mimeType: attachment.mimeType,
        fileName: attachment.fileName,
      };
    }

    const resolved = path.resolve(this.localDir, storageKey);
    if (!resolved.startsWith(this.localDir) || !fs.existsSync(resolved)) {
      throw new NotFoundException('Stored file missing');
    }
    return {
      buffer: fs.readFileSync(resolved),
      mimeType: attachment.mimeType,
      fileName: attachment.fileName,
    };
  }
}
