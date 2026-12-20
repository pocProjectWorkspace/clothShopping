import { z } from 'zod';

export const RequestOtpBodySchema = z.object({ phone: z.string().trim().min(7).max(20) });
export type RequestOtpBody = z.infer<typeof RequestOtpBodySchema>;

export const VerifyOtpBodySchema = z.object({
  phone: z.string().trim().min(7).max(20),
  code: z.string().regex(/^[0-9]{6}$/, 'Enter the 6-digit code'),
});
export type VerifyOtpBody = z.infer<typeof VerifyOtpBodySchema>;
