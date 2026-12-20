import { z } from 'zod';

export const RequestOtpBodySchema = z.object({ phone: z.string().trim().min(7).max(20) });
export type RequestOtpBody = z.infer<typeof RequestOtpBodySchema>;

export const TokenClientSchema = z.enum(['web', 'mobile']);

export const VerifyOtpBodySchema = z.object({
  phone: z.string().trim().min(7).max(20),
  code: z.string().regex(/^[0-9]{6}$/, 'Enter the 6-digit code'),
  /** web (default) receives the refresh token as a cookie; mobile receives it in the body. */
  client: TokenClientSchema.default('web'),
  device: z.string().trim().max(120).optional(),
});

/** Mobile sends the refresh token in the body; web relies on the cookie, so the body may be empty. */
export const RefreshBodySchema = z
  .object({ refreshToken: z.string().min(20).max(200).optional() })
  .optional()
  .transform((body) => body ?? {});
export type RefreshBody = z.infer<typeof RefreshBodySchema>;
export type VerifyOtpBody = z.infer<typeof VerifyOtpBodySchema>;
