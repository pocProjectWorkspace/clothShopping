import {
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Put,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import { LocalMediaStorage } from './local-media-storage';
import { MAX_UPLOAD_BYTES, UPLOAD_CONTENT_TYPES, isSafeKey } from './media-keys';
import { MEDIA_STORAGE } from './media-storage';
import type { MediaStorage } from './media-storage';

/**
 * Only mounted when MEDIA_STORAGE=local: receives the presigned PUTs and serves the objects that
 * S3 and CloudFront handle in deployed environments.
 */
@Controller('media/local')
export class LocalMediaController {
  constructor(@Inject(MEDIA_STORAGE) private readonly storage: MediaStorage) {}

  @Put('*key')
  @HttpCode(204)
  async upload(
    @Param('key') keyParam: string | string[],
    @Query('token') token: string | undefined,
    @Query('exp') exp: string | undefined,
    @Req() req: Request,
  ): Promise<void> {
    const local = this.local();
    const key = joinKey(keyParam);
    if (!token || !exp || !isSafeKey(key) || !local.verifyUploadToken(key, token, Number(exp))) {
      throw new UnauthorizedException('Upload link is invalid or expired');
    }
    const contentType = req.header('content-type')?.split(';')[0]?.trim() ?? '';
    if (!(contentType in UPLOAD_CONTENT_TYPES))
      throw new UnauthorizedException('Unsupported content type');
    const body = await readBody(req, MAX_UPLOAD_BYTES);
    await local.put(key, body, contentType);
  }

  @Get('*key')
  async serve(@Param('key') keyParam: string | string[], @Res() res: Response): Promise<void> {
    const key = joinKey(keyParam);
    const object = isSafeKey(key) ? await this.local().get(key) : null;
    if (!object) throw new NotFoundException('Not found');
    res.setHeader('Content-Type', object.contentType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.end(object.body);
  }

  private local(): LocalMediaStorage {
    if (!(this.storage instanceof LocalMediaStorage)) throw new NotFoundException('Not found');
    return this.storage;
  }
}

function joinKey(param: string | string[]): string {
  return Array.isArray(param) ? param.join('/') : param;
}

function readBody(req: Request, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        req.destroy();
        reject(new UnauthorizedException('Upload too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
