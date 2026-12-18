import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ZodValidationPipe } from './zod-validation.pipe';

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe(z.object({ page: z.coerce.number().int().min(1) }));

  it('returns the parsed, coerced value', () => {
    expect(pipe.transform({ page: '2' })).toEqual({ page: 2 });
  });

  it('throws a 400 with the issue paths and messages', () => {
    try {
      pipe.transform({ page: '0' });
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(BadRequestException);
      const body = (err as BadRequestException).getResponse() as { issues: unknown[] };
      expect(body.issues).toEqual([{ path: ['page'], message: expect.any(String) }]);
    }
  });
});
