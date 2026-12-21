import { z } from 'zod';

export const ServiceabilityQuerySchema = z.object({
  postal: z.string().trim().min(1).max(12).optional(),
  region: z.string().trim().min(1).max(40).optional(),
});
export type ServiceabilityQueryDto = z.infer<typeof ServiceabilityQuerySchema>;
