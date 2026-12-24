import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * A short name for this version of the shared rules. The game and the match server are published separately,
 * so each works this out from the same files, and the browser refuses to join when they differ.
 */
export function buildId(): string {
  const dir = fileURLToPath(new URL('../../shared/src/', import.meta.url)), hash = createHash('sha256');
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts')).sort()) hash.update(f).update(readFileSync(dir + f, 'utf8').replaceAll('\r\n', '\n'));
  return hash.digest('hex').slice(0, 10);
}
