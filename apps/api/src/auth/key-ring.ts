/**
 * A secret setting may hold several keys separated by commas: the current key first, then the
 * previous ones still accepted while a rotation completes (docs/08, "Rotating secrets"). New
 * signatures, hashes and ciphertexts always use the first key; verification tries each in turn.
 */
export type KeyRing = readonly string[];

export function keyRing(setting: string | KeyRing): string[] {
  const keys = (typeof setting === 'string' ? setting.split(',') : [...setting])
    .map((k) => k.trim())
    .filter((k) => k.length > 0);
  if (keys.length === 0) throw new Error('A secret setting needs at least one key');
  return keys;
}

/** The key new material is produced with. */
export function currentKey(setting: string | KeyRing): string {
  return keyRing(setting)[0]!;
}
