import { Body, Controller, Delete, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles';
import { RolesGuard } from '../auth/roles.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { MediaService } from './media.service';

const PresignBodySchema = z.object({
  filename: z.string().trim().min(1).max(200),
  contentType: z.string().trim().min(1).max(100),
  sizeBytes: z.number().int().positive(),
});
type PresignBody = z.infer<typeof PresignBodySchema>;

const AttachBodySchema = z.object({
  key: z.string().trim().min(1).max(220),
  alt: z.string().trim().min(1).max(200),
});
type AttachBody = z.infer<typeof AttachBodySchema>;

const Uuid = z.string().uuid();

/** Catalogue staff upload product images and attach them to products. */
@Controller('admin')
@UseGuards(AuthGuard, RolesGuard)
@Roles('catalogue', 'admin')
export class AdminMediaController {
  constructor(private readonly media: MediaService) {}

  @Post('media/uploads')
  presign(@Body(new ZodValidationPipe(PresignBodySchema)) body: PresignBody) {
    return this.media.presignUpload(body);
  }

  @Post('products/:productId/media')
  attach(
    @Param('productId', new ZodValidationPipe(Uuid)) productId: string,
    @Body(new ZodValidationPipe(AttachBodySchema)) body: AttachBody,
  ) {
    return this.media.attachToProduct(productId, body.key, body.alt);
  }

  @Delete('products/:productId/media/:mediaId')
  @HttpCode(204)
  async detach(
    @Param('productId', new ZodValidationPipe(Uuid)) productId: string,
    @Param('mediaId', new ZodValidationPipe(Uuid)) mediaId: string,
  ): Promise<void> {
    await this.media.removeFromProduct(productId, mediaId);
  }
}
