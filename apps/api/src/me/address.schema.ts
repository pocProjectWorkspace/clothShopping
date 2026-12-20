import type { AddressRules } from '@kapda/catalog';
import { z } from 'zod';

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

/** Builds the address validator for a market from its rules (PIN and state in IN; emirate and area in AE). */
export function addressSchemaFor(rules: AddressRules) {
  const regions = rules.regions as [string, ...string[]];
  return z.object({
    name: text(80),
    phone: z
      .string()
      .trim()
      .regex(/^\+[1-9][0-9]{7,14}$/, 'Enter a valid mobile number'),
    line1: text(120),
    line2: optionalText(120),
    landmark: optionalText(120),
    area: rules.areaRequired ? text(80) : optionalText(80),
    city: text(80),
    region: regions.length > 0 ? z.enum(regions) : text(80),
    postalCode: rules.postalCode.required
      ? z
          .string()
          .trim()
          .regex(new RegExp(rules.postalCode.pattern), `Enter a valid ${rules.postalCode.label}`)
      : z
          .unknown()
          .optional()
          .transform(() => undefined),
    isDefault: z.boolean().optional(),
  });
}

export type AddressInput = z.output<ReturnType<typeof addressSchemaFor>>;
