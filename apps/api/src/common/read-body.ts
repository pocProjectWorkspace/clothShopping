import { PayloadTooLargeException } from '@nestjs/common';
import type { Request } from 'express';

/**
 * Collects a request body the JSON parser left alone (raw image bytes). Rejects once `limit`
 * bytes have arrived rather than buffering the rest.
 */
export function readRawBody(req: Request, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        req.destroy();
        reject(new PayloadTooLargeException('Upload too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
