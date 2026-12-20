/** Postgres SQLSTATE codes the API reacts to. */
const UNIQUE_VIOLATION = '23505';
const CHECK_VIOLATION = '23514';
const FOREIGN_KEY_VIOLATION = '23503';

function pgCode(err: unknown): string | undefined {
  // Drizzle wraps driver errors in DrizzleQueryError with the pg error as `cause`.
  let current: unknown = err;
  for (let i = 0; i < 3 && current && typeof current === 'object'; i++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) return code;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

export const isUniqueViolation = (err: unknown): boolean => pgCode(err) === UNIQUE_VIOLATION;
export const isCheckViolation = (err: unknown): boolean => pgCode(err) === CHECK_VIOLATION;
export const isForeignKeyViolation = (err: unknown): boolean =>
  pgCode(err) === FOREIGN_KEY_VIOLATION;
