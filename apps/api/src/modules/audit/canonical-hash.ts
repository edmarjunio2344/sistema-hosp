import { createHash } from 'node:crypto';

export const GENESIS_PREV_HASH = '0'.repeat(64);

/**
 * Normaliza valores para armazenamento JSONB determinístico (remove undefined).
 */
export function normalizeForJsonb<T>(value: T | null | undefined): T | null {
  if (value === undefined || value === null) {
    return null;
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Serialização JSON canônica (chaves de objetos ordenadas alfabeticamente em todos os níveis)
 * para garantir que a string assinada com SHA-256 seja 100% reproduzível após leitura do PostgreSQL JSONB.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) {
    return 'null';
  }
  if (typeof value === 'boolean' || typeof value === 'number') {
    return JSON.stringify(value);
  }
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map((item) => canonicalJson(item)).join(',') + ']';
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const sortedKeys = Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort();
    const pairs = sortedKeys.map(
      (k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`,
    );
    return '{' + pairs.join(',') + '}';
  }
  return JSON.stringify(String(value));
}

export interface AuditHashPayload {
  seqId: number;
  occurredAtIso: string;
  actorId: string | null;
  actorEmailSnapshot: string;
  actorRoleSnapshot: string;
  ipAddress: string;
  userAgent: string;
  originSurface: string;
  entityType: string;
  entityId: string;
  action: string;
  previousValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
  reason: string | null;
  prevHash: string;
}

export function computeAuditEntryHash(payload: AuditHashPayload): string {
  const canonicalPayload = canonicalJson({
    seqId: Number(payload.seqId),
    occurredAtIso: new Date(payload.occurredAtIso).toISOString(),
    actorId: payload.actorId ?? null,
    actorEmailSnapshot: payload.actorEmailSnapshot,
    actorRoleSnapshot: payload.actorRoleSnapshot,
    ipAddress: payload.ipAddress,
    userAgent: payload.userAgent,
    originSurface: payload.originSurface,
    entityType: payload.entityType,
    entityId: payload.entityId,
    action: payload.action,
    previousValues: normalizeForJsonb(payload.previousValues),
    newValues: normalizeForJsonb(payload.newValues),
    reason: payload.reason ?? null,
    prevHash: payload.prevHash,
  });

  return createHash('sha256').update(canonicalPayload, 'utf8').digest('hex');
}
