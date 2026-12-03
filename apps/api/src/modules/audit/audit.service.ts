import { Inject, Injectable } from '@nestjs/common';
import {
  AuditLogDto,
  IntegrityIssueDto,
  IntegrityVerificationReportDto,
  OriginSurface,
} from '@rdt/shared';
import { DatabaseService, DbTransactionClient } from '../../database/database.service';
import { getCurrentAuditContext } from '../../common/audit-context';
import {
  computeAuditEntryHash,
  GENESIS_PREV_HASH,
  normalizeForJsonb,
} from './canonical-hash';

export interface RecordAuditInput {
  entityType: string;
  entityId: string;
  action: string;
  previousValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  reason?: string | null;
  actorOverride?: {
    actorId: string | null;
    actorEmail: string;
    actorRole: string;
    ipAddress?: string;
    userAgent?: string;
    originSurface?: OriginSurface;
  };
}

@Injectable()
export class AuditService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  async record(
    input: RecordAuditInput,
    existingTx?: DbTransactionClient,
  ): Promise<AuditLogDto> {
    if (existingTx) {
      return this.insertWithinTx(existingTx, input);
    }
    return this.db.transaction((tx) => this.insertWithinTx(tx, input));
  }

  private async insertWithinTx(
    tx: DbTransactionClient,
    input: RecordAuditInput,
  ): Promise<AuditLogDto> {
    // Garante linearidade estrita da cadeia de hashes sem gaps em caso de rollback
    await tx.query('LOCK TABLE audit_logs IN EXCLUSIVE MODE');

    const lastRes = await tx.query<{ seq_id: string | number; entry_hash: string }>(
      'SELECT seq_id, entry_hash FROM audit_logs ORDER BY seq_id DESC LIMIT 1',
    );

    const seqId = lastRes.rows.length > 0 ? Number(lastRes.rows[0].seq_id) + 1 : 1;
    const prevHash =
      lastRes.rows.length > 0 ? lastRes.rows[0].entry_hash : GENESIS_PREV_HASH;

    // Timestamp sempre obtido do relógio do servidor/banco, nunca do cliente
    const clockRes = await tx.query<{ ts: Date | string }>(
      'SELECT clock_timestamp() AS ts',
    );
    const occurredAtIso = new Date(clockRes.rows[0].ts).toISOString();

    const reqCtx = getCurrentAuditContext();
    const actorId =
      input.actorOverride !== undefined ? input.actorOverride.actorId : reqCtx.actorId;
    const actorEmailSnapshot =
      input.actorOverride?.actorEmail ?? reqCtx.actorEmail;
    const actorRoleSnapshot =
      input.actorOverride?.actorRole ?? reqCtx.actorRole;
    const ipAddress = input.actorOverride?.ipAddress ?? reqCtx.ipAddress;
    const userAgent = input.actorOverride?.userAgent ?? reqCtx.userAgent;
    const originSurface =
      input.actorOverride?.originSurface ?? reqCtx.originSurface;

    const previousValues = normalizeForJsonb(input.previousValues ?? null);
    const newValues = normalizeForJsonb(input.newValues ?? null);
    const reason = input.reason?.trim() || null;

    const entryHash = computeAuditEntryHash({
      seqId,
      occurredAtIso,
      actorId,
      actorEmailSnapshot,
      actorRoleSnapshot,
      ipAddress,
      userAgent,
      originSurface,
      entityType: input.entityType,
      entityId: input.entityId,
      action: input.action,
      previousValues,
      newValues,
      reason,
      prevHash,
    });

    const insertRes = await tx.query<{ id: string }>(
      `INSERT INTO audit_logs (
        seq_id, occurred_at, actor_id, actor_email_snapshot, actor_role_snapshot,
        ip_address, user_agent, origin_surface, entity_type, entity_id,
        action, previous_values, new_values, reason, prev_hash, entry_hash
      ) VALUES (
        $1, $2::timestamptz, $3, $4, $5,
        $6, $7, $8, $9, $10,
        $11, $12::jsonb, $13::jsonb, $14, $15, $16
      ) RETURNING id`,
      [
        seqId,
        occurredAtIso,
        actorId,
        actorEmailSnapshot,
        actorRoleSnapshot,
        ipAddress,
        userAgent,
        originSurface,
        input.entityType,
        input.entityId,
        input.action,
        previousValues ? JSON.stringify(previousValues) : null,
        newValues ? JSON.stringify(newValues) : null,
        reason,
        prevHash,
        entryHash,
      ],
    );

    return {
      seqId,
      id: insertRes.rows[0].id,
      occurredAt: occurredAtIso,
      actorId,
      actorName: null,
      actorEmailSnapshot,
      actorRoleSnapshot,
      ipAddress,
      userAgent,
      originSurface: originSurface as OriginSurface,
      entityType: input.entityType,
      entityId: input.entityId,
      action: input.action,
      previousValues,
      newValues,
      reason,
      prevHash,
      entryHash,
    };
  }

  async verifyIntegrity(): Promise<IntegrityVerificationReportDto> {
    const clockRes = await this.db.query<{ ts: Date | string }>(
      'SELECT clock_timestamp() AS ts',
    );
    const verifiedAt = new Date(clockRes.rows[0].ts).toISOString();

    const res = await this.db.query<{
      seq_id: string | number;
      id: string;
      occurred_at: Date | string;
      actor_id: string | null;
      actor_email_snapshot: string;
      actor_role_snapshot: string;
      ip_address: string;
      user_agent: string;
      origin_surface: string;
      entity_type: string;
      entity_id: string;
      action: string;
      previous_values: Record<string, unknown> | null;
      new_values: Record<string, unknown> | null;
      reason: string | null;
      prev_hash: string;
      entry_hash: string;
    }>('SELECT * FROM audit_logs ORDER BY seq_id ASC');

    const issues: IntegrityIssueDto[] = [];
    let expectedSeqId = 1;
    let expectedPrevHash = GENESIS_PREV_HASH;

    for (const row of res.rows) {
      const actualSeqId = Number(row.seq_id);
      const occurredAtIso = new Date(row.occurred_at).toISOString();

      if (actualSeqId !== expectedSeqId) {
        issues.push({
          seqId: actualSeqId,
          auditId: row.id,
          issueType: 'SEQUENCE_GAP',
          details: `Quebra de sequência detectada: esperado seq_id #${expectedSeqId}, encontrado #${actualSeqId}. Indica remoção manual de registros no banco de dados.`,
        });
      }

      if (row.prev_hash !== expectedPrevHash) {
        issues.push({
          seqId: actualSeqId,
          auditId: row.id,
          issueType: 'PREV_HASH_MISMATCH',
          details: `O prev_hash do registro #${actualSeqId} não corresponde ao entry_hash do registro anterior.`,
          expectedHash: expectedPrevHash,
          actualHash: row.prev_hash,
        });
      }

      const recomputedHash = computeAuditEntryHash({
        seqId: actualSeqId,
        occurredAtIso,
        actorId: row.actor_id,
        actorEmailSnapshot: row.actor_email_snapshot,
        actorRoleSnapshot: row.actor_role_snapshot,
        ipAddress: row.ip_address,
        userAgent: row.user_agent,
        originSurface: row.origin_surface,
        entityType: row.entity_type,
        entityId: row.entity_id,
        action: row.action,
        previousValues: row.previous_values,
        newValues: row.new_values,
        reason: row.reason,
        prevHash: row.prev_hash,
      });

      if (recomputedHash !== row.entry_hash) {
        issues.push({
          seqId: actualSeqId,
          auditId: row.id,
          issueType: 'ENTRY_HASH_TAMPERED',
          details: `Adulteração detectada no registro #${actualSeqId} (${row.entity_type}:${row.action}): o conteúdo do banco diverge da assinatura SHA-256 original.`,
          expectedHash: recomputedHash,
          actualHash: row.entry_hash,
        });
      }

      expectedSeqId = actualSeqId + 1;
      expectedPrevHash = row.entry_hash;
    }

    const total = res.rows.length;
    return {
      valid: issues.length === 0,
      verifiedAt,
      totalEntriesChecked: total,
      firstEntryAt: total > 0 ? new Date(res.rows[0].occurred_at).toISOString() : null,
      lastEntryAt:
        total > 0 ? new Date(res.rows[total - 1].occurred_at).toISOString() : null,
      lastEntryHash: total > 0 ? res.rows[total - 1].entry_hash : null,
      issues,
    };
  }

  async listLogs(filters: {
    entityType?: string;
    entityId?: string;
    actorId?: string;
    action?: string;
    from?: string;
    to?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ items: AuditLogDto[]; total: number; page: number; pageSize: number }> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filters.entityType) {
      params.push(filters.entityType);
      conditions.push(`a.entity_type = $${params.length}`);
    }
    if (filters.entityId) {
      params.push(filters.entityId);
      conditions.push(`a.entity_id = $${params.length}`);
    }
    if (filters.actorId) {
      params.push(filters.actorId);
      conditions.push(`a.actor_id = $${params.length}`);
    }
    if (filters.action) {
      params.push(filters.action);
      conditions.push(`a.action = $${params.length}`);
    }
    if (filters.from) {
      params.push(filters.from);
      conditions.push(`a.occurred_at >= $${params.length}::timestamptz`);
    }
    if (filters.to) {
      params.push(filters.to);
      conditions.push(`a.occurred_at <= $${params.length}::timestamptz`);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const page = Math.max(1, Number(filters.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(filters.pageSize || 30)));
    const offset = (page - 1) * pageSize;

    const countRes = await this.db.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM audit_logs a ${whereSql}`,
      params,
    );

    const rowsRes = await this.db.query<any>(
      `SELECT a.*, u.name AS actor_name
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_id
       ${whereSql}
       ORDER BY a.seq_id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, offset],
    );

    return {
      items: rowsRes.rows.map((r) => this.mapRow(r)),
      total: Number(countRes.rows[0]?.total || 0),
      page,
      pageSize,
    };
  }

  async getEntityHistory(entityType: string, entityId: string): Promise<AuditLogDto[]> {
    const res = await this.db.query<any>(
      `SELECT a.*, u.name AS actor_name
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_id
       WHERE a.entity_type = $1 AND a.entity_id = $2
       ORDER BY a.seq_id DESC`,
      [entityType, entityId],
    );
    return res.rows.map((r) => this.mapRow(r));
  }

  private mapRow(r: any): AuditLogDto {
    return {
      seqId: Number(r.seq_id),
      id: r.id,
      occurredAt: new Date(r.occurred_at).toISOString(),
      actorId: r.actor_id,
      actorName: r.actor_name ?? null,
      actorEmailSnapshot: r.actor_email_snapshot,
      actorRoleSnapshot: r.actor_role_snapshot,
      ipAddress: r.ip_address,
      userAgent: r.user_agent,
      originSurface: r.origin_surface,
      entityType: r.entity_type,
      entityId: r.entity_id,
      action: r.action,
      previousValues: r.previous_values ?? null,
      newValues: r.new_values ?? null,
      reason: r.reason ?? null,
      prevHash: r.prev_hash,
      entryHash: r.entry_hash,
    };
  }
}
