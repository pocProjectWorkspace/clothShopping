import { Body, Controller, Delete, HttpCode, Ip, Param, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuditService } from '../audit/audit.service';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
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
  constructor(
    private readonly media: MediaService,
    private readonly audit: AuditService,
  ) {}

  @Post('media/uploads')
  presign(@Body(new ZodValidationPipe(PresignBodySchema)) body: PresignBody) {
    return this.media.presignUpload(body);
  }

  @Post('products/:productId/media')
  async attach(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Param('productId', new ZodValidationPipe(Uuid)) productId: string,
    @Body(new ZodValidationPipe(AttachBodySchema)) body: AttachBody,
  ) {
    const result = await this.media.attachToProduct(productId, body.key, body.alt);
    await this.audit.record({
      actorId: user.id,
      action: 'product.media.attach',
      entity: 'product',
      entityId: productId,
      after: { key: body.key, alt: body.alt },
      ip,
    });
    return result;
  }

  @Delete('products/:productId/media/:mediaId')
  @HttpCode(204)
  async detach(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Param('productId', new ZodValidationPipe(Uuid)) productId: string,
    @Param('mediaId', new ZodValidationPipe(Uuid)) mediaId: string,
  ): Promise<void> {
    await this.media.removeFromProduct(productId, mediaId);
    await this.audit.record({
      actorId: user.id,
      action: 'product.media.detach',
      entity: 'product',
      entityId: productId,
      before: { mediaId },
      ip,
    });
  }
}
