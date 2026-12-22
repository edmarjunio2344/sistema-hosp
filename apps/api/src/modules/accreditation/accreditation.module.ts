import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ACCREDITATION_COMPLIANCE_LABELS,
  ACCREDITATION_COMPLIANCE_STATUSES,
  ACCREDITATION_EVIDENCE_ENTITY_TYPES,
  ACCREDITATION_EVIDENCE_TYPE_LABELS,
  ACCREDITATION_LEVEL_LABELS,
  ACCREDITATION_MANUAL_STATUS_LABELS,
  ACCREDITATION_MANUAL_STATUSES,
  ACCREDITATION_REQUIREMENT_LEVELS,
  ACCREDITATION_STANDARD_LABELS,
  ACCREDITATION_STANDARD_TYPES,
  AccreditationActivityLogDto,
  AccreditationComplianceStatus,
  AccreditationEvidenceCatalogItemDto,
  AccreditationEvidenceDto,
  AccreditationEvidenceEntityType,
  AccreditationLogEventType,
  AccreditationManualDetailDto,
  AccreditationManualStatus,
  AccreditationManualSummaryDto,
  AccreditationPreAuditHistoryDto,
  AccreditationRequirementDto,
  AccreditationRequirementLevel,
  AccreditationSectionDto,
  AccreditationStandardType,
  MEETING_LINK_ENTITY_TYPES,
  MEETING_MINUTE_STATUSES,
  MEETING_MINUTE_TYPES,
  MeetingLinkCatalogItemDto,
  MeetingLinkEntityType,
  MeetingMinuteDto,
  MeetingMinuteLinkDto,
  MeetingMinuteStatus,
  MeetingMinuteType,
  MeetingParticipantItemDto,
  NC_STAGE_LABELS,
  NcStage,
  OMBUDSMAN_STAGE_LABELS,
  OmbudsmanStage,
  STRATEGIC_ACTION_STATUS_LABELS,
  StrategicActionFieldChangeDto,
  StrategicActionStatus,
} from '@rdt/shared';
import { DatabaseService, DbTransactionClient } from '../../database/database.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser, CurrentUser, Roles } from '../../common/decorators';

function cleanStr(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toIso(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const s = String(val).trim();
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function parseDateInput(val: unknown): string | null {
  if (!val) return null;
  const s = String(val).trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s}T12:00:00.000Z`;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) {
    throw new BadRequestException(`Data inválida: ${s}`);
  }
  return d.toISOString();
}

function dateKey(val: unknown): string | null {
  const iso = toIso(val);
  return iso ? iso.slice(0, 10) : null;
}

function fmtDateBr(val: unknown): string | null {
  const k = dateKey(val);
  if (!k) return null;
  const [y, m, d] = k.split('-');
  return `${d}/${m}/${y}`;
}

function computeCompliancePercent(counts: {
  requirementsCount: number;
  conformeCount: number;
  naoAplicavelCount: number;
}): number {
  const applicable = counts.requirementsCount - counts.naoAplicavelCount;
  if (applicable <= 0) return 0;
  return Math.round((counts.conformeCount / applicable) * 100);
}

@Injectable()
export class AccreditationService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  private async nextManualCode(tx: DbTransactionClient): Promise<string> {
    const year = new Date().getFullYear();
    const res = await tx.query<{ last_number: number }>(
      `INSERT INTO accreditation_manual_counters (year, last_number)
       VALUES ($1, 1)
       ON CONFLICT (year) DO UPDATE SET last_number = accreditation_manual_counters.last_number + 1
       RETURNING last_number`,
      [year],
    );
    const num = String(res.rows[0].last_number).padStart(4, '0');
    return `ACR-${year}-${num}`;
  }

  private async ensureManualExists(
    manualId: string,
  ): Promise<{ id: string; code: string; title: string }> {
    const res = await this.db.query<{ id: string; code: string; title: string }>(
      `SELECT id, code, title FROM accreditation_manuals WHERE id = $1`,
      [manualId],
    );
    if (!res.rows[0]) {
      throw new NotFoundException('Manual de acreditação não encontrado.');
    }
    return res.rows[0];
  }

  private async resolveActorName(
    user: AuthenticatedUser,
    executor?: DbTransactionClient,
  ): Promise<string> {
    if (user?.name) return user.name;
    const db = executor || this.db;
    const res = await db.query<{ name: string }>(`SELECT name FROM users WHERE id = $1`, [user.id]);
    return res.rows[0]?.name || user.email || 'Usuário';
  }

  private async logActivity(
    input: {
      manualId: string;
      sectionId?: string | null;
      sectionTitle?: string | null;
      requirementId?: string | null;
      requirementCode?: string | null;
      requirementTitle?: string | null;
      eventType: AccreditationLogEventType;
      summary: string;
      changes?: StrategicActionFieldChangeDto[];
      user: AuthenticatedUser;
    },
    executor?: DbTransactionClient,
  ): Promise<void> {
    const db = executor || this.db;
    const actorName = await this.resolveActorName(input.user, executor);
    await db.query(
      `INSERT INTO accreditation_activity_logs (
         manual_id, section_id, section_title_snapshot,
         requirement_id, requirement_code_snapshot, requirement_title_snapshot,
         event_type, summary, changes_json, actor_id, actor_name_snapshot
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11)`,
      [
        input.manualId,
        input.sectionId ?? null,
        input.sectionTitle ?? null,
        input.requirementId ?? null,
        input.requirementCode ?? null,
        input.requirementTitle ?? null,
        input.eventType,
        input.summary,
        JSON.stringify(input.changes || []),
        input.user.id,
        actorName,
      ],
    );
  }

  private async fetchRequirementSnapshot(reqId: string): Promise<any | null> {
    const res = await this.db.query<any>(
      `SELECT
         r.*,
         s.code AS section_code,
         COALESCE(s.title, r.section_name) AS resolved_section_name,
         p.code AS process_code,
         p.name AS process_name,
         d.name AS department_name
       FROM accreditation_requirements r
       LEFT JOIN accreditation_sections s ON s.id = r.section_id
       LEFT JOIN quality_processes p ON p.id = r.process_id
       LEFT JOIN departments d ON d.id = r.department_id
       WHERE r.id = $1`,
      [reqId],
    );
    return res.rows[0] || null;
  }

  // ==================== CATÁLOGO UNIVERSAL DE EVIDÊNCIAS DO SISTEMA ====================
  async searchEvidenceCatalog(filters: {
    type?: string;
    q?: string;
  }): Promise<AccreditationEvidenceCatalogItemDto[]> {
    const wantedTypes: AccreditationEvidenceEntityType[] =
      filters.type &&
      (ACCREDITATION_EVIDENCE_ENTITY_TYPES as readonly string[]).includes(filters.type) &&
      filters.type !== 'EXTERNAL_LINK'
        ? [filters.type as AccreditationEvidenceEntityType]
        : [
            'PROCESS',
            'DOCUMENT',
            'INDICATOR',
            'RNC',
            'OMBUDSMAN',
            'STRATEGIC_PLAN',
            'ACTION_PLAN',
            'TRAINING',
            'DEMAND',
            'MEETING_MINUTE',
          ];

    const q = filters.q?.trim() || '';
    const like = q ? `%${q}%` : null;
    const perTypeLimit = wantedTypes.length === 1 ? 80 : 30;

    const results: AccreditationEvidenceCatalogItemDto[] = [];

    const tasks = wantedTypes.map(async (t) => {
      if (t === 'PROCESS') {
        const res = await this.db.query<any>(
          `SELECT p.id, p.code, p.name, p.status, d.name AS dept_name
           FROM quality_processes p
           LEFT JOIN departments d ON d.id = p.department_id
           ${like ? `WHERE p.code ILIKE $1 OR p.name ILIKE $1 OR COALESCE(d.name, '') ILIKE $1` : ''}
           ORDER BY p.updated_at DESC
           LIMIT ${perTypeLimit}`,
          like ? [like] : [],
        );
        return res.rows.map<AccreditationEvidenceCatalogItemDto>((r) => ({
          entityType: 'PROCESS',
          entityId: r.id,
          entityCode: r.code,
          entityTitle: r.name,
          subtitle: [r.dept_name, r.status].filter(Boolean).join(' • ') || null,
          entityUrl: `/quality/processes/${r.id}`,
        }));
      }

      if (t === 'DOCUMENT') {
        const res = await this.db.query<any>(
          `SELECT doc.id, doc.doc_code, doc.title, doc.doc_type, doc.version, doc.status,
                  d.name AS dept_name, p.code AS proc_code
           FROM quality_process_documents doc
           LEFT JOIN departments d ON d.id = doc.department_id
           LEFT JOIN quality_processes p ON p.id = doc.process_id
           ${like ? `WHERE COALESCE(doc.doc_code, '') ILIKE $1 OR doc.title ILIKE $1 OR doc.doc_type ILIKE $1` : ''}
           ORDER BY doc.updated_at DESC
           LIMIT ${perTypeLimit}`,
          like ? [like] : [],
        );
        return res.rows.map<AccreditationEvidenceCatalogItemDto>((r) => ({
          entityType: 'DOCUMENT',
          entityId: r.id,
          entityCode: r.doc_code || `${r.doc_type} v${r.version}`,
          entityTitle: r.title,
          subtitle:
            [r.doc_type, `v${r.version}`, r.status, r.dept_name || r.proc_code]
              .filter(Boolean)
              .join(' • ') || null,
          entityUrl: `/quality/documents`,
        }));
      }

      if (t === 'INDICATOR') {
        const res = await this.db.query<any>(
          `SELECT ind.id, ind.process_id, ind.name, ind.unit, ind.target_value, ind.frequency,
                  p.code AS proc_code, p.name AS proc_name
           FROM quality_process_indicators ind
           JOIN quality_processes p ON p.id = ind.process_id
           ${like ? `WHERE ind.name ILIKE $1 OR p.name ILIKE $1 OR p.code ILIKE $1` : ''}
           ORDER BY ind.updated_at DESC
           LIMIT ${perTypeLimit}`,
          like ? [like] : [],
        );
        return res.rows.map<AccreditationEvidenceCatalogItemDto>((r) => ({
          entityType: 'INDICATOR',
          entityId: r.id,
          entityCode: r.proc_code,
          entityTitle: r.name,
          subtitle:
            [
              r.proc_name,
              r.target_value !== null && r.target_value !== undefined
                ? `Meta: ${r.target_value}${r.unit || ''}`
                : null,
              r.frequency,
            ]
              .filter(Boolean)
              .join(' • ') || null,
          entityUrl: `/quality/processes/${r.process_id}`,
        }));
      }

      if (t === 'RNC') {
        const res = await this.db.query<any>(
          `SELECT r.id, r.code, r.title, r.stage, r.risk_level, d.name AS dept_name
           FROM quality_records r
           LEFT JOIN departments d ON d.id = r.target_department_id
           ${like ? `WHERE r.code ILIKE $1 OR r.title ILIKE $1` : ''}
           ORDER BY r.updated_at DESC
           LIMIT ${perTypeLimit}`,
          like ? [like] : [],
        );
        return res.rows.map<AccreditationEvidenceCatalogItemDto>((r) => ({
          entityType: 'RNC',
          entityId: r.id,
          entityCode: r.code,
          entityTitle: r.title,
          subtitle:
            [NC_STAGE_LABELS[r.stage as NcStage] || r.stage, r.dept_name]
              .filter(Boolean)
              .join(' • ') || null,
          entityUrl: `/quality/${r.id}`,
        }));
      }

      if (t === 'OMBUDSMAN') {
        const res = await this.db.query<any>(
          `SELECT o.id, o.code, o.title, o.manifestation_type, o.stage, d.name AS dept_name
           FROM quality_ombudsman_records o
           LEFT JOIN departments d ON d.id = o.department_id
           ${like ? `WHERE o.code ILIKE $1 OR o.title ILIKE $1` : ''}
           ORDER BY o.updated_at DESC
           LIMIT ${perTypeLimit}`,
          like ? [like] : [],
        );
        return res.rows.map<AccreditationEvidenceCatalogItemDto>((r) => ({
          entityType: 'OMBUDSMAN',
          entityId: r.id,
          entityCode: r.code,
          entityTitle: r.title,
          subtitle:
            [OMBUDSMAN_STAGE_LABELS[r.stage as OmbudsmanStage] || r.stage, r.dept_name]
              .filter(Boolean)
              .join(' • ') || null,
          entityUrl: `/quality/ombudsman/${r.id}`,
        }));
      }

      if (t === 'STRATEGIC_PLAN') {
        const res = await this.db.query<any>(
          `SELECT id, code, title, cycle_label, status
           FROM strategic_plans
           ${like ? `WHERE code ILIKE $1 OR title ILIKE $1 OR COALESCE(cycle_label, '') ILIKE $1` : ''}
           ORDER BY updated_at DESC
           LIMIT ${perTypeLimit}`,
          like ? [like] : [],
        );
        return res.rows.map<AccreditationEvidenceCatalogItemDto>((r) => ({
          entityType: 'STRATEGIC_PLAN',
          entityId: r.id,
          entityCode: r.code,
          entityTitle: r.title,
          subtitle:
            [r.cycle_label ? `Ciclo ${r.cycle_label}` : null, r.status]
              .filter(Boolean)
              .join(' • ') || null,
          entityUrl: `/strategy/plans/${r.id}`,
        }));
      }

      if (t === 'ACTION_PLAN') {
        const res = await this.db.query<any>(
          `SELECT sa.id, sa.code, sa.title, sa.status, sa.progress_percent, d.name AS dept_name
           FROM strategic_action_plans sa
           LEFT JOIN departments d ON d.id = sa.department_id
           ${like ? `WHERE COALESCE(sa.code, '') ILIKE $1 OR sa.title ILIKE $1` : ''}
           ORDER BY sa.updated_at DESC
           LIMIT ${perTypeLimit}`,
          like ? [like] : [],
        );
        return res.rows.map<AccreditationEvidenceCatalogItemDto>((r) => ({
          entityType: 'ACTION_PLAN',
          entityId: r.id,
          entityCode: r.code,
          entityTitle: r.title,
          subtitle:
            [
              STRATEGIC_ACTION_STATUS_LABELS[r.status as StrategicActionStatus] || r.status,
              `${Number(r.progress_percent || 0)}%`,
              r.dept_name,
            ]
              .filter(Boolean)
              .join(' • ') || null,
          entityUrl: `/strategy/actions?monitor=${r.id}`,
        }));
      }

      if (t === 'TRAINING') {
        const res = await this.db.query<any>(
          `SELECT id, code, process_name, level
           FROM trainings
           WHERE deleted_at IS NULL
           ${like ? `AND (code ILIKE $1 OR process_name ILIKE $1)` : ''}
           ORDER BY created_at DESC
           LIMIT ${perTypeLimit}`,
          like ? [like] : [],
        );
        return res.rows.map<AccreditationEvidenceCatalogItemDto>((r) => ({
          entityType: 'TRAINING',
          entityId: r.id,
          entityCode: r.code,
          entityTitle: r.process_name,
          subtitle: `Nível ${r.level}`,
          entityUrl: `/trainings/${r.id}`,
        }));
      }

      if (t === 'DEMAND') {
        const res = await this.db.query<any>(
          `SELECT dm.id, dm.code, dm.title, dm.status, d.name AS dept_name
           FROM demands dm
           LEFT JOIN departments d ON d.id = dm.department_id
           WHERE dm.deleted_at IS NULL
           ${like ? `AND (dm.code ILIKE $1 OR dm.title ILIKE $1)` : ''}
           ORDER BY dm.updated_at DESC
           LIMIT ${perTypeLimit}`,
          like ? [like] : [],
        );
        return res.rows.map<AccreditationEvidenceCatalogItemDto>((r) => ({
          entityType: 'DEMAND',
          entityId: r.id,
          entityCode: r.code,
          entityTitle: r.title,
          subtitle: [r.status, r.dept_name].filter(Boolean).join(' • ') || null,
          entityUrl: `/demands/${r.id}`,
        }));
      }

      if (t === 'MEETING_MINUTE') {
        const res = await this.db.query<any>(
          `SELECT mm.id, mm.code, mm.title, mm.meeting_type, mm.meeting_date, mm.status, d.name AS dept_name
           FROM meeting_minutes mm
           LEFT JOIN departments d ON d.id = mm.department_id
           ${like ? `WHERE mm.code ILIKE $1 OR mm.title ILIKE $1 OR COALESCE(mm.agenda, '') ILIKE $1` : ''}
           ORDER BY mm.meeting_date DESC
           LIMIT ${perTypeLimit}`,
          like ? [like] : [],
        );
        return res.rows.map<AccreditationEvidenceCatalogItemDto>((r) => ({
          entityType: 'MEETING_MINUTE',
          entityId: r.id,
          entityCode: r.code,
          entityTitle: r.title,
          subtitle:
            [fmtDateBr(r.meeting_date), r.dept_name, r.status].filter(Boolean).join(' • ') || null,
          entityUrl: `/accreditation/minutes?minute=${r.id}`,
        }));
      }

      return [];
    });

    const settled = await Promise.all(tasks);
    for (const chunk of settled) {
      results.push(...chunk);
    }
    return results;
  }

  // ==================== MANUAIS DE ACREDITAÇÃO ====================
  async listManuals(filters: {
    status?: string;
    standardType?: string;
    q?: string;
  }): Promise<AccreditationManualSummaryDto[]> {
    const where: string[] = [];
    const params: unknown[] = [];

    if (
      filters.status &&
      (ACCREDITATION_MANUAL_STATUSES as readonly string[]).includes(filters.status)
    ) {
      params.push(filters.status);
      where.push(`m.status = $${params.length}`);
    }
    if (
      filters.standardType &&
      (ACCREDITATION_STANDARD_TYPES as readonly string[]).includes(filters.standardType)
    ) {
      params.push(filters.standardType);
      where.push(`m.standard_type = $${params.length}`);
    }
    if (filters.q && filters.q.trim()) {
      params.push(`%${filters.q.trim()}%`);
      const idx = params.length;
      where.push(
        `(m.title ILIKE $${idx} OR m.code ILIKE $${idx} OR COALESCE(m.version, '') ILIKE $${idx} OR COALESCE(m.target_level, '') ILIKE $${idx})`,
      );
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const res = await this.db.query<any>(
      `SELECT
         m.*,
         ru.name AS responsible_user_name,
         (SELECT COUNT(*)::int FROM accreditation_sections s WHERE s.manual_id = m.id) AS sections_count,
         (SELECT COUNT(*)::int FROM accreditation_requirements r WHERE r.manual_id = m.id) AS requirements_count,
         (SELECT COUNT(*)::int FROM accreditation_requirements r WHERE r.manual_id = m.id AND r.compliance_status = 'CONFORME') AS conforme_count,
         (SELECT COUNT(*)::int FROM accreditation_requirements r WHERE r.manual_id = m.id AND r.compliance_status = 'PARCIALMENTE_CONFORME') AS parcial_count,
         (SELECT COUNT(*)::int FROM accreditation_requirements r WHERE r.manual_id = m.id AND r.compliance_status = 'NAO_CONFORME') AS nao_conforme_count,
         (SELECT COUNT(*)::int FROM accreditation_requirements r WHERE r.manual_id = m.id AND r.compliance_status = 'NAO_AVALIADO') AS nao_avaliado_count,
         (SELECT COUNT(*)::int FROM accreditation_requirements r WHERE r.manual_id = m.id AND r.compliance_status = 'NAO_APLICAVEL') AS nao_aplicavel_count,
         (SELECT COUNT(*)::int FROM accreditation_requirement_evidences e WHERE e.manual_id = m.id) AS evidences_count
       FROM accreditation_manuals m
       LEFT JOIN users ru ON ru.id = m.responsible_user_id
       ${whereSql}
       ORDER BY m.created_at DESC`,
      params,
    );

    return res.rows.map((r) => {
      const requirementsCount = Number(r.requirements_count || 0);
      const conformeCount = Number(r.conforme_count || 0);
      const parcialCount = Number(r.parcial_count || 0);
      const naoConformeCount = Number(r.nao_conforme_count || 0);
      const naoAvaliadoCount = Number(r.nao_avaliado_count || 0);
      const naoAplicavelCount = Number(r.nao_aplicavel_count || 0);

      return {
        id: r.id,
        code: r.code,
        title: r.title,
        standardType: r.standard_type as AccreditationStandardType,
        version: r.version ?? null,
        targetLevel: r.target_level ?? null,
        status: r.status as AccreditationManualStatus,
        auditTargetDate: toIso(r.audit_target_date),
        responsibleUserId: r.responsible_user_id ?? null,
        responsibleUserName: r.responsible_user_name ?? null,
        sectionsCount: Number(r.sections_count || 0),
        requirementsCount,
        conformeCount,
        parcialCount,
        naoConformeCount,
        naoAvaliadoCount,
        naoAplicavelCount,
        evidencesCount: Number(r.evidences_count || 0),
        compliancePercent: computeCompliancePercent({
          requirementsCount,
          conformeCount,
          naoAplicavelCount,
        }),
        createdAt: toIso(r.created_at)!,
        updatedAt: toIso(r.updated_at)!,
      };
    });
  }

  async getManualDetail(manualId: string): Promise<AccreditationManualDetailDto> {
    const mRes = await this.db.query<any>(
      `SELECT m.*, ru.name AS responsible_user_name, cu.name AS created_by_name
       FROM accreditation_manuals m
       LEFT JOIN users ru ON ru.id = m.responsible_user_id
       LEFT JOIN users cu ON cu.id = m.created_by_id
       WHERE m.id = $1`,
      [manualId],
    );
    const m = mRes.rows[0];
    if (!m) {
      throw new NotFoundException('Manual de acreditação não encontrado.');
    }

    const [secRes, reqRes, evRes, histRes, logsRes] = await Promise.all([
      this.db.query<any>(
        `SELECT s.*, ou.name AS owner_user_name
         FROM accreditation_sections s
         LEFT JOIN users ou ON ou.id = s.owner_user_id
         WHERE s.manual_id = $1
         ORDER BY s.sort_order ASC, s.code ASC NULLS LAST, s.created_at ASC`,
        [manualId],
      ),
      this.db.query<any>(
        `SELECT
           r.*,
           COALESCE(s.title, r.section_name) AS resolved_section_name,
           p.code AS process_code,
           p.name AS process_name,
           d.name AS department_name,
           au.name AS pre_audited_by_name
         FROM accreditation_requirements r
         LEFT JOIN accreditation_sections s ON s.id = r.section_id
         LEFT JOIN quality_processes p ON p.id = r.process_id
         LEFT JOIN departments d ON d.id = r.department_id
         LEFT JOIN users au ON au.id = r.pre_audited_by_id
         WHERE r.manual_id = $1
         ORDER BY r.code ASC, r.created_at ASC`,
        [manualId],
      ),
      this.db.query<any>(
        `SELECT e.*, lu.name AS linked_by_name
         FROM accreditation_requirement_evidences e
         LEFT JOIN users lu ON lu.id = e.linked_by_id
         WHERE e.manual_id = $1
         ORDER BY e.created_at DESC`,
        [manualId],
      ),
      this.db.query<any>(
        `SELECT h.*, au.name AS audited_by_name
         FROM accreditation_pre_audit_history h
         JOIN accreditation_requirements r ON r.id = h.requirement_id
         LEFT JOIN users au ON au.id = h.audited_by_id
         WHERE r.manual_id = $1
         ORDER BY h.created_at DESC`,
        [manualId],
      ),
      this.db.query<any>(
        `SELECT l.*, u.name AS actor_live_name, s.title AS section_live_title
         FROM accreditation_activity_logs l
         LEFT JOIN users u ON u.id = l.actor_id
         LEFT JOIN accreditation_sections s ON s.id = l.section_id
         WHERE l.manual_id = $1
         ORDER BY l.created_at DESC
         LIMIT 300`,
        [manualId],
      ),
    ]);

    const evByReq = new Map<string, AccreditationEvidenceDto[]>();
    for (const e of evRes.rows) {
      const list = evByReq.get(e.requirement_id) || [];
      list.push({
        id: e.id,
        manualId: e.manual_id,
        requirementId: e.requirement_id,
        entityType: e.entity_type as AccreditationEvidenceEntityType,
        entityId: e.entity_id ?? null,
        entityCode: e.entity_code ?? null,
        entityTitle: e.entity_title,
        entityUrl: e.entity_url ?? null,
        notes: e.notes ?? null,
        linkedById: e.linked_by_id ?? null,
        linkedByName: e.linked_by_name ?? null,
        createdAt: toIso(e.created_at)!,
      });
      evByReq.set(e.requirement_id, list);
    }

    const histByReq = new Map<string, AccreditationPreAuditHistoryDto[]>();
    for (const h of histRes.rows) {
      const list = histByReq.get(h.requirement_id) || [];
      list.push({
        id: h.id,
        requirementId: h.requirement_id,
        previousStatus: (h.previous_status as AccreditationComplianceStatus) ?? null,
        newStatus: h.new_status as AccreditationComplianceStatus,
        notes: h.notes ?? null,
        auditedById: h.audited_by_id ?? null,
        auditedByName: h.audited_by_name ?? null,
        createdAt: toIso(h.created_at)!,
      });
      histByReq.set(h.requirement_id, list);
    }

    const requirements: AccreditationRequirementDto[] = reqRes.rows.map((r) => ({
      id: r.id,
      manualId: r.manual_id,
      sectionId: r.section_id ?? null,
      sectionName: r.resolved_section_name ?? r.section_name ?? null,
      subsectionName: r.subsection_name ?? null,
      code: r.code,
      title: r.title,
      description: r.description ?? null,
      requirementLevel: r.requirement_level as AccreditationRequirementLevel,
      isCore: Boolean(r.is_core),
      processId: r.process_id ?? null,
      processCode: r.process_code ?? null,
      processName: r.process_name ?? null,
      departmentId: r.department_id ?? null,
      departmentName: r.department_name ?? null,
      complianceStatus: r.compliance_status as AccreditationComplianceStatus,
      preAuditNotes: r.pre_audit_notes ?? null,
      preAuditedById: r.pre_audited_by_id ?? null,
      preAuditedByName: r.pre_audited_by_name ?? null,
      preAuditedAt: toIso(r.pre_audited_at),
      evidences: evByReq.get(r.id) || [],
      auditHistory: histByReq.get(r.id) || [],
      createdAt: toIso(r.created_at)!,
      updatedAt: toIso(r.updated_at)!,
    }));

    const sections: AccreditationSectionDto[] = secRes.rows.map((s) => {
      const sReqs = requirements.filter((r) => r.sectionId === s.id);
      const reqCount = sReqs.length;
      const conf = sReqs.filter((r) => r.complianceStatus === 'CONFORME').length;
      const parc = sReqs.filter((r) => r.complianceStatus === 'PARCIALMENTE_CONFORME').length;
      const nc = sReqs.filter((r) => r.complianceStatus === 'NAO_CONFORME').length;
      const na = sReqs.filter((r) => r.complianceStatus === 'NAO_APLICAVEL').length;
      const evCount = sReqs.reduce((acc, r) => acc + r.evidences.length, 0);

      return {
        id: s.id,
        manualId: s.manual_id,
        code: s.code ?? null,
        title: s.title,
        description: s.description ?? null,
        ownerUserId: s.owner_user_id ?? null,
        ownerUserName: s.owner_user_name ?? null,
        sortOrder: Number(s.sort_order || 0),
        requirementsCount: reqCount,
        conformeCount: conf,
        parcialCount: parc,
        naoConformeCount: nc,
        naoAplicavelCount: na,
        evidencesCount: evCount,
        compliancePercent: computeCompliancePercent({
          requirementsCount: reqCount,
          conformeCount: conf,
          naoAplicavelCount: na,
        }),
        createdAt: toIso(s.created_at)!,
        updatedAt: toIso(s.updated_at)!,
      };
    });

    const activityLogs: AccreditationActivityLogDto[] = logsRes.rows.map((l) => {
      let changes: StrategicActionFieldChangeDto[] = [];
      if (Array.isArray(l.changes_json)) {
        changes = l.changes_json;
      } else if (typeof l.changes_json === 'string') {
        try {
          const parsed = JSON.parse(l.changes_json);
          if (Array.isArray(parsed)) changes = parsed;
        } catch {
          changes = [];
        }
      }
      return {
        id: l.id,
        manualId: l.manual_id,
        sectionId: l.section_id ?? null,
        sectionTitle: l.section_live_title ?? l.section_title_snapshot ?? null,
        requirementId: l.requirement_id ?? null,
        requirementCode: l.requirement_code_snapshot ?? null,
        requirementTitle: l.requirement_title_snapshot ?? null,
        eventType: l.event_type as AccreditationLogEventType,
        summary: l.summary,
        changes,
        actorId: l.actor_id ?? null,
        actorName: l.actor_live_name ?? l.actor_name_snapshot ?? null,
        createdAt: toIso(l.created_at)!,
      };
    });

    const conformeCount = requirements.filter((r) => r.complianceStatus === 'CONFORME').length;
    const parcialCount = requirements.filter(
      (r) => r.complianceStatus === 'PARCIALMENTE_CONFORME',
    ).length;
    const naoConformeCount = requirements.filter(
      (r) => r.complianceStatus === 'NAO_CONFORME',
    ).length;
    const naoAvaliadoCount = requirements.filter(
      (r) => r.complianceStatus === 'NAO_AVALIADO',
    ).length;
    const naoAplicavelCount = requirements.filter(
      (r) => r.complianceStatus === 'NAO_APLICAVEL',
    ).length;

    return {
      id: m.id,
      code: m.code,
      title: m.title,
      standardType: m.standard_type as AccreditationStandardType,
      version: m.version ?? null,
      targetLevel: m.target_level ?? null,
      status: m.status as AccreditationManualStatus,
      auditTargetDate: toIso(m.audit_target_date),
      responsibleUserId: m.responsible_user_id ?? null,
      responsibleUserName: m.responsible_user_name ?? null,
      description: m.description ?? null,
      createdByName: m.created_by_name ?? null,
      sectionsCount: sections.length,
      requirementsCount: requirements.length,
      conformeCount,
      parcialCount,
      naoConformeCount,
      naoAvaliadoCount,
      naoAplicavelCount,
      evidencesCount: evRes.rows.length,
      compliancePercent: computeCompliancePercent({
        requirementsCount: requirements.length,
        conformeCount,
        naoAplicavelCount,
      }),
      sections,
      requirements,
      activityLogs,
      createdAt: toIso(m.created_at)!,
      updatedAt: toIso(m.updated_at)!,
    };
  }

  async createManual(body: any, user: AuthenticatedUser): Promise<AccreditationManualDetailDto> {
    const title = cleanStr(body?.title);
    if (!title) {
      throw new BadRequestException('Informe o título do manual de acreditação.');
    }

    const standardType: AccreditationStandardType =
      body?.standardType &&
      (ACCREDITATION_STANDARD_TYPES as readonly string[]).includes(body.standardType)
        ? body.standardType
        : 'ONA';

    const status: AccreditationManualStatus =
      body?.status && (ACCREDITATION_MANUAL_STATUSES as readonly string[]).includes(body.status)
        ? body.status
        : 'EM_PREPARACAO';

    const manualId = await this.db.transaction(async (tx) => {
      const code = await this.nextManualCode(tx);
      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO accreditation_manuals (
           code, title, standard_type, version, target_level, status,
           audit_target_date, responsible_user_id, description, created_by_id
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         RETURNING id`,
        [
          code,
          title,
          standardType,
          cleanStr(body?.version),
          cleanStr(body?.targetLevel),
          status,
          parseDateInput(body?.auditTargetDate),
          cleanStr(body?.responsibleUserId) || user.id,
          cleanStr(body?.description),
          user.id,
        ],
      );
      const id = inserted.rows[0].id;

      await this.logActivity(
        {
          manualId: id,
          eventType: 'MANUAL_CRIADO',
          summary: `Manual de acreditação ${code} ("${title}") criado (${ACCREDITATION_STANDARD_LABELS[standardType]}).`,
          user,
        },
        tx,
      );

      await this.auditService.record(
        {
          entityType: 'ACCREDITATION_MANUAL',
          entityId: id,
          action: 'ACCREDITATION_MANUAL_CREATED',
          newValues: { code, title, standardType, status },
        },
        tx,
      );

      return id;
    });

    return this.getManualDetail(manualId);
  }

  async updateManual(
    manualId: string,
    body: any,
    user: AuthenticatedUser,
  ): Promise<AccreditationManualDetailDto> {
    const beforeRes = await this.db.query<any>(
      `SELECT m.*, ru.name AS responsible_user_name
       FROM accreditation_manuals m
       LEFT JOIN users ru ON ru.id = m.responsible_user_id
       WHERE m.id = $1`,
      [manualId],
    );
    const before = beforeRes.rows[0];
    if (!before) {
      throw new NotFoundException('Manual de acreditação não encontrado.');
    }

    const sets: string[] = [];
    const params: unknown[] = [];
    const setField = (col: string, val: unknown) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };

    if (body?.title !== undefined) {
      const title = cleanStr(body.title);
      if (!title) throw new BadRequestException('O título do manual não pode ficar vazio.');
      setField('title', title);
    }
    if (body?.standardType !== undefined) {
      if (!(ACCREDITATION_STANDARD_TYPES as readonly string[]).includes(body.standardType)) {
        throw new BadRequestException('Padrão/norma inválido.');
      }
      setField('standard_type', body.standardType);
    }
    if (body?.version !== undefined) setField('version', cleanStr(body.version));
    if (body?.targetLevel !== undefined) setField('target_level', cleanStr(body.targetLevel));
    if (body?.status !== undefined) {
      if (!(ACCREDITATION_MANUAL_STATUSES as readonly string[]).includes(body.status)) {
        throw new BadRequestException('Status do manual inválido.');
      }
      setField('status', body.status);
    }
    if (body?.auditTargetDate !== undefined) {
      setField('audit_target_date', parseDateInput(body.auditTargetDate));
    }
    if (body?.responsibleUserId !== undefined) {
      setField('responsible_user_id', cleanStr(body.responsibleUserId));
    }
    if (body?.description !== undefined) setField('description', cleanStr(body.description));

    if (sets.length > 0) {
      sets.push(`updated_at = clock_timestamp()`);
      params.push(manualId);
      await this.db.query(
        `UPDATE accreditation_manuals SET ${sets.join(', ')} WHERE id = $${params.length}`,
        params,
      );

      const afterRes = await this.db.query<any>(
        `SELECT m.*, ru.name AS responsible_user_name
         FROM accreditation_manuals m
         LEFT JOIN users ru ON ru.id = m.responsible_user_id
         WHERE m.id = $1`,
        [manualId],
      );
      const after = afterRes.rows[0];

      const changes: StrategicActionFieldChangeDto[] = [];
      const diff = (field: string, label: string, a: unknown, b: unknown, fa?: string | null, fb?: string | null) => {
        const na = a === undefined || a === '' ? null : a;
        const nb = b === undefined || b === '' ? null : b;
        if (na === nb) return;
        changes.push({
          field,
          label,
          from: fa !== undefined ? fa : na !== null ? String(na) : null,
          to: fb !== undefined ? fb : nb !== null ? String(nb) : null,
        });
      };

      diff('title', 'Título do Manual', before.title, after.title);
      diff(
        'standardType',
        'Norma / Padrão',
        before.standard_type,
        after.standard_type,
        ACCREDITATION_STANDARD_LABELS[before.standard_type as AccreditationStandardType],
        ACCREDITATION_STANDARD_LABELS[after.standard_type as AccreditationStandardType],
      );
      diff('version', 'Versão', before.version, after.version);
      diff('targetLevel', 'Nível Alvo', before.target_level, after.target_level);
      diff(
        'status',
        'Status',
        before.status,
        after.status,
        ACCREDITATION_MANUAL_STATUS_LABELS[before.status as AccreditationManualStatus],
        ACCREDITATION_MANUAL_STATUS_LABELS[after.status as AccreditationManualStatus],
      );
      diff(
        'auditTargetDate',
        'Data Prevista da Auditoria',
        dateKey(before.audit_target_date),
        dateKey(after.audit_target_date),
        fmtDateBr(before.audit_target_date) ?? 'Não definida',
        fmtDateBr(after.audit_target_date) ?? 'Não definida',
      );
      diff(
        'responsibleUserId',
        'Responsável',
        before.responsible_user_id ?? null,
        after.responsible_user_id ?? null,
        before.responsible_user_name ?? 'Não definido',
        after.responsible_user_name ?? 'Não definido',
      );
      diff('description', 'Descrição', before.description ?? null, after.description ?? null);

      if (changes.length > 0) {
        await this.logActivity({
          manualId,
          eventType: 'MANUAL_EDITADO',
          summary: `Dados do manual atualizados: ${changes.map((c) => c.label).join(', ')}.`,
          changes,
          user,
        });
      }
    }

    return this.getManualDetail(manualId);
  }

  async deleteManual(manualId: string): Promise<{ deleted: true }> {
    const existing = await this.ensureManualExists(manualId);
    await this.db.transaction(async (tx) => {
      await tx.query(`DELETE FROM accreditation_manuals WHERE id = $1`, [manualId]);
      await this.auditService.record(
        {
          entityType: 'ACCREDITATION_MANUAL',
          entityId: manualId,
          action: 'ACCREDITATION_MANUAL_DELETED',
          previousValues: { code: existing.code, title: existing.title },
        },
        tx,
      );
    });
    return { deleted: true };
  }

  // ==================== SEÇÕES DO MANUAL ====================
  async addSection(
    manualId: string,
    body: any,
    user: AuthenticatedUser,
  ): Promise<AccreditationManualDetailDto> {
    await this.ensureManualExists(manualId);

    const title = cleanStr(body?.title);
    if (!title) {
      throw new BadRequestException('Informe o nome/título da seção.');
    }

    const cntRes = await this.db.query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM accreditation_sections WHERE manual_id = $1`,
      [manualId],
    );
    const nextOrder = Number(cntRes.rows[0]?.cnt || 0) + 1;
    const code = cleanStr(body?.code) || `Seção ${nextOrder}`;
    const description = cleanStr(body?.description);
    const ownerUserId = cleanStr(body?.ownerUserId);

    let ownerName: string | null = null;
    if (ownerUserId) {
      const uRes = await this.db.query<{ name: string }>(`SELECT name FROM users WHERE id = $1`, [
        ownerUserId,
      ]);
      ownerName = uRes.rows[0]?.name || null;
    }

    await this.db.transaction(async (tx) => {
      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO accreditation_sections (
           manual_id, code, title, description, owner_user_id, sort_order, created_by_id
         ) VALUES ($1,$2,$3,$4,$5,$6,$7)
         RETURNING id`,
        [manualId, code, title, description, ownerUserId, nextOrder, user.id],
      );

      await this.logActivity(
        {
          manualId,
          sectionId: inserted.rows[0].id,
          sectionTitle: title,
          eventType: 'SECAO_CRIADA',
          summary: `Seção ${code} — "${title}" cadastrada no manual${ownerName ? ` (Responsável: ${ownerName})` : ''}.`,
          user,
        },
        tx,
      );

      await tx.query(
        `UPDATE accreditation_manuals SET updated_at = clock_timestamp() WHERE id = $1`,
        [manualId],
      );
    });

    return this.getManualDetail(manualId);
  }

  async updateSection(
    manualId: string,
    sectionId: string,
    body: any,
    user: AuthenticatedUser,
  ): Promise<AccreditationManualDetailDto> {
    await this.ensureManualExists(manualId);

    const beforeRes = await this.db.query<any>(
      `SELECT s.*, ou.name AS owner_user_name
       FROM accreditation_sections s
       LEFT JOIN users ou ON ou.id = s.owner_user_id
       WHERE s.id = $1 AND s.manual_id = $2`,
      [sectionId, manualId],
    );
    const before = beforeRes.rows[0];
    if (!before) {
      throw new NotFoundException('Seção do manual não encontrada.');
    }

    const sets: string[] = [];
    const params: unknown[] = [];
    const setField = (col: string, val: unknown) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };

    const nextCode = body?.code !== undefined ? cleanStr(body.code) : before.code;
    const nextTitle = body?.title !== undefined ? cleanStr(body.title) : before.title;
    const nextDesc =
      body?.description !== undefined ? cleanStr(body.description) : before.description;
    const nextOwnerId =
      body?.ownerUserId !== undefined ? cleanStr(body.ownerUserId) : before.owner_user_id;

    if (!nextTitle) {
      throw new BadRequestException('O título da seção não pode ficar vazio.');
    }

    if (body?.code !== undefined) setField('code', nextCode);
    if (body?.title !== undefined) setField('title', nextTitle);
    if (body?.description !== undefined) setField('description', nextDesc);
    if (body?.ownerUserId !== undefined) setField('owner_user_id', nextOwnerId);
    if (body?.sortOrder !== undefined) setField('sort_order', Number(body.sortOrder) || 0);

    if (sets.length > 0) {
      sets.push(`updated_at = clock_timestamp()`);
      params.push(sectionId, manualId);

      let nextOwnerName: string | null = before.owner_user_name ?? null;
      if ((before.owner_user_id ?? null) !== (nextOwnerId ?? null)) {
        if (nextOwnerId) {
          const uRes = await this.db.query<{ name: string }>(
            `SELECT name FROM users WHERE id = $1`,
            [nextOwnerId],
          );
          nextOwnerName = uRes.rows[0]?.name || null;
        } else {
          nextOwnerName = null;
        }
      }

      await this.db.transaction(async (tx) => {
        await tx.query(
          `UPDATE accreditation_sections
           SET ${sets.join(', ')}
           WHERE id = $${params.length - 1} AND manual_id = $${params.length}`,
          params,
        );

        if (nextTitle !== before.title) {
          await tx.query(
            `UPDATE accreditation_requirements SET section_name = $1 WHERE section_id = $2`,
            [nextTitle, sectionId],
          );
        }

        const changes: StrategicActionFieldChangeDto[] = [];
        if ((before.code ?? null) !== (nextCode ?? null)) {
          changes.push({
            field: 'code',
            label: 'Código da Seção',
            from: before.code ?? null,
            to: nextCode ?? null,
          });
        }
        if (before.title !== nextTitle) {
          changes.push({
            field: 'title',
            label: 'Nome da Seção',
            from: before.title,
            to: nextTitle,
          });
        }
        if ((before.owner_user_id ?? null) !== (nextOwnerId ?? null)) {
          changes.push({
            field: 'ownerUserId',
            label: 'Responsável pela Seção',
            from: before.owner_user_name ?? 'Não definido',
            to: nextOwnerName ?? 'Não definido',
          });
        }
        if ((before.description ?? null) !== (nextDesc ?? null)) {
          changes.push({
            field: 'description',
            label: 'Descrição',
            from: before.description ?? null,
            to: nextDesc ?? null,
          });
        }

        if (changes.length > 0) {
          await this.logActivity(
            {
              manualId,
              sectionId,
              sectionTitle: nextTitle,
              eventType: 'SECAO_EDITADA',
              summary: `Seção "${nextTitle}" atualizada (${changes.map((c) => c.label).join(', ')}).`,
              changes,
              user,
            },
            tx,
          );
        }

        await tx.query(
          `UPDATE accreditation_manuals SET updated_at = clock_timestamp() WHERE id = $1`,
          [manualId],
        );
      });
    }

    return this.getManualDetail(manualId);
  }

  async deleteSection(
    manualId: string,
    sectionId: string,
    user: AuthenticatedUser,
  ): Promise<AccreditationManualDetailDto> {
    await this.ensureManualExists(manualId);

    const beforeRes = await this.db.query<any>(
      `SELECT * FROM accreditation_sections WHERE id = $1 AND manual_id = $2`,
      [sectionId, manualId],
    );
    const before = beforeRes.rows[0];
    if (!before) {
      throw new NotFoundException('Seção do manual não encontrada.');
    }

    await this.db.transaction(async (tx) => {
      await tx.query(`DELETE FROM accreditation_sections WHERE id = $1 AND manual_id = $2`, [
        sectionId,
        manualId,
      ]);

      await this.logActivity(
        {
          manualId,
          sectionId: null,
          sectionTitle: before.title,
          eventType: 'SECAO_EXCLUIDA',
          summary: `Seção ${before.code ? before.code + ' — ' : ''}"${before.title}" removida do manual.`,
          user,
        },
        tx,
      );

      await tx.query(
        `UPDATE accreditation_manuals SET updated_at = clock_timestamp() WHERE id = $1`,
        [manualId],
      );
    });

    return this.getManualDetail(manualId);
  }

  // ==================== REQUISITOS & PRÉ-AUDITORIA ====================
  async addRequirement(
    manualId: string,
    body: any,
    user: AuthenticatedUser,
  ): Promise<AccreditationManualDetailDto> {
    await this.ensureManualExists(manualId);

    const title = cleanStr(body?.title);
    if (!title) {
      throw new BadRequestException('Informe o título/enunciado do requisito.');
    }

    let sectionId = cleanStr(body?.sectionId);
    let sectionName = cleanStr(body?.sectionName);

    if (sectionId) {
      const secRes = await this.db.query<{ id: string; title: string }>(
        `SELECT id, title FROM accreditation_sections WHERE id = $1 AND manual_id = $2`,
        [sectionId, manualId],
      );
      if (!secRes.rows[0]) {
        throw new BadRequestException('Seção informada não pertence a este manual.');
      }
      sectionName = secRes.rows[0].title;
    }

    let code = cleanStr(body?.code);
    if (!code) {
      const cntRes = await this.db.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM accreditation_requirements WHERE manual_id = $1`,
        [manualId],
      );
      code = `REQ-${String(Number(cntRes.rows[0]?.cnt || 0) + 1).padStart(3, '0')}`;
    }

    const requirementLevel: AccreditationRequirementLevel =
      body?.requirementLevel &&
      (ACCREDITATION_REQUIREMENT_LEVELS as readonly string[]).includes(body.requirementLevel)
        ? body.requirementLevel
        : 'NIVEL_1';

    const complianceStatus: AccreditationComplianceStatus =
      body?.complianceStatus &&
      (ACCREDITATION_COMPLIANCE_STATUSES as readonly string[]).includes(body.complianceStatus)
        ? body.complianceStatus
        : 'NAO_AVALIADO';

    const processId = cleanStr(body?.processId);
    let departmentId = cleanStr(body?.departmentId);

    if (processId && !departmentId) {
      const pRes = await this.db.query<{ department_id: string | null }>(
        `SELECT department_id FROM quality_processes WHERE id = $1`,
        [processId],
      );
      if (pRes.rows[0]?.department_id) {
        departmentId = pRes.rows[0].department_id;
      }
    }

    const isCore = Boolean(body?.isCore) || requirementLevel === 'CORE';
    const preAuditNotes = cleanStr(body?.preAuditNotes);
    const evaluatedNow = complianceStatus !== 'NAO_AVALIADO';

    await this.db.transaction(async (tx) => {
      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO accreditation_requirements (
           manual_id, section_id, section_name, subsection_name, code, title, description,
           requirement_level, is_core, process_id, department_id,
           compliance_status, pre_audit_notes, pre_audited_by_id, pre_audited_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         RETURNING id`,
        [
          manualId,
          sectionId,
          sectionName,
          cleanStr(body?.subsectionName),
          code,
          title,
          cleanStr(body?.description),
          requirementLevel,
          isCore,
          processId,
          departmentId,
          complianceStatus,
          preAuditNotes,
          evaluatedNow ? user.id : null,
          evaluatedNow ? new Date().toISOString() : null,
        ],
      );

      const reqId = inserted.rows[0].id;

      await this.logActivity(
        {
          manualId,
          sectionId,
          sectionTitle: sectionName,
          requirementId: reqId,
          requirementCode: code,
          requirementTitle: title,
          eventType: 'REQUISITO_CRIADO',
          summary: `Requisito ${code} cadastrado${sectionName ? ` na seção "${sectionName}"` : ''}: "${title}".`,
          user,
        },
        tx,
      );

      if (evaluatedNow) {
        await tx.query(
          `INSERT INTO accreditation_pre_audit_history (
             requirement_id, previous_status, new_status, notes, audited_by_id
           ) VALUES ($1, $2, $3, $4, $5)`,
          [reqId, null, complianceStatus, preAuditNotes, user.id],
        );

        await this.logActivity(
          {
            manualId,
            sectionId,
            sectionTitle: sectionName,
            requirementId: reqId,
            requirementCode: code,
            requirementTitle: title,
            eventType: 'PRE_AUDITORIA_AVALIADA',
            summary: `Pré-auditoria inicial do requisito ${code}: ${ACCREDITATION_COMPLIANCE_LABELS[complianceStatus]}.`,
            changes: [
              {
                field: 'complianceStatus',
                label: 'Conformidade',
                from: 'Não Avaliado',
                to: ACCREDITATION_COMPLIANCE_LABELS[complianceStatus],
              },
            ],
            user,
          },
          tx,
        );
      }

      await tx.query(
        `UPDATE accreditation_manuals SET updated_at = clock_timestamp() WHERE id = $1`,
        [manualId],
      );
    });

    return this.getManualDetail(manualId);
  }

  async updateRequirement(
    manualId: string,
    reqId: string,
    body: any,
    user: AuthenticatedUser,
  ): Promise<AccreditationManualDetailDto> {
    await this.ensureManualExists(manualId);

    const before = await this.fetchRequirementSnapshot(reqId);
    if (!before || before.manual_id !== manualId) {
      throw new NotFoundException('Requisito de acreditação não encontrado.');
    }

    const sets: string[] = [];
    const params: unknown[] = [];
    const setField = (col: string, val: unknown) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };

    if (body?.sectionId !== undefined) {
      const nextSecId = cleanStr(body.sectionId);
      if (nextSecId) {
        const secRes = await this.db.query<{ id: string; title: string }>(
          `SELECT id, title FROM accreditation_sections WHERE id = $1 AND manual_id = $2`,
          [nextSecId, manualId],
        );
        if (!secRes.rows[0]) {
          throw new BadRequestException('Seção informada não pertence a este manual.');
        }
        setField('section_id', nextSecId);
        setField('section_name', secRes.rows[0].title);
      } else {
        setField('section_id', null);
        if (body?.sectionName === undefined) {
          setField('section_name', null);
        }
      }
    } else if (body?.sectionName !== undefined) {
      setField('section_name', cleanStr(body.sectionName));
    }

    if (body?.subsectionName !== undefined)
      setField('subsection_name', cleanStr(body.subsectionName));
    if (body?.code !== undefined) {
      const code = cleanStr(body.code);
      if (!code) throw new BadRequestException('O código do requisito não pode ficar vazio.');
      setField('code', code);
    }
    if (body?.title !== undefined) {
      const title = cleanStr(body.title);
      if (!title) throw new BadRequestException('O título do requisito não pode ficar vazio.');
      setField('title', title);
    }
    if (body?.description !== undefined) setField('description', cleanStr(body.description));
    if (body?.requirementLevel !== undefined) {
      if (
        !(ACCREDITATION_REQUIREMENT_LEVELS as readonly string[]).includes(body.requirementLevel)
      ) {
        throw new BadRequestException('Nível do requisito inválido.');
      }
      setField('requirement_level', body.requirementLevel);
    }
    if (body?.isCore !== undefined) setField('is_core', Boolean(body.isCore));
    if (body?.processId !== undefined) setField('process_id', cleanStr(body.processId));
    if (body?.departmentId !== undefined) setField('department_id', cleanStr(body.departmentId));

    let preAuditChanged = false;
    let nextStatus = before.compliance_status as AccreditationComplianceStatus;
    let nextPreAuditNotes: string | null = before.pre_audit_notes ?? null;

    if (body?.complianceStatus !== undefined) {
      if (
        !(ACCREDITATION_COMPLIANCE_STATUSES as readonly string[]).includes(body.complianceStatus)
      ) {
        throw new BadRequestException('Status de pré-auditoria inválido.');
      }
      if (body.complianceStatus !== before.compliance_status) {
        preAuditChanged = true;
      }
      nextStatus = body.complianceStatus;
      setField('compliance_status', nextStatus);
    }

    if (body?.preAuditNotes !== undefined) {
      const cleaned = cleanStr(body.preAuditNotes);
      if (cleaned !== (before.pre_audit_notes ?? null)) {
        preAuditChanged = true;
      }
      nextPreAuditNotes = cleaned;
      setField('pre_audit_notes', cleaned);
    }

    if (preAuditChanged) {
      setField('pre_audited_by_id', user.id);
      sets.push(`pre_audited_at = clock_timestamp()`);
    }

    if (sets.length > 0) {
      sets.push(`updated_at = clock_timestamp()`);
      params.push(reqId, manualId);

      await this.db.query(
        `UPDATE accreditation_requirements
         SET ${sets.join(', ')}
         WHERE id = $${params.length - 1} AND manual_id = $${params.length}`,
        params,
      );

      const after = await this.fetchRequirementSnapshot(reqId);

      const structuralChanges: StrategicActionFieldChangeDto[] = [];
      const auditChanges: StrategicActionFieldChangeDto[] = [];

      const pushDiff = (
        arr: StrategicActionFieldChangeDto[],
        field: string,
        label: string,
        a: unknown,
        b: unknown,
        fa?: string | null,
        fb?: string | null,
      ) => {
        const na = a === undefined || a === '' ? null : a;
        const nb = b === undefined || b === '' ? null : b;
        if (na === nb) return;
        arr.push({
          field,
          label,
          from: fa !== undefined ? fa : na !== null ? String(na) : null,
          to: fb !== undefined ? fb : nb !== null ? String(nb) : null,
        });
      };

      if (after) {
        pushDiff(
          structuralChanges,
          'sectionId',
          'Seção',
          before.section_id ?? null,
          after.section_id ?? null,
          before.resolved_section_name ?? 'Sem seção',
          after.resolved_section_name ?? 'Sem seção',
        );
        pushDiff(structuralChanges, 'subsectionName', 'Subseção / Padrão', before.subsection_name, after.subsection_name);
        pushDiff(structuralChanges, 'code', 'Código', before.code, after.code);
        pushDiff(structuralChanges, 'title', 'Título do Requisito', before.title, after.title);
        pushDiff(structuralChanges, 'description', 'Descrição', before.description, after.description);
        pushDiff(
          structuralChanges,
          'requirementLevel',
          'Nível',
          before.requirement_level,
          after.requirement_level,
          ACCREDITATION_LEVEL_LABELS[before.requirement_level as AccreditationRequirementLevel],
          ACCREDITATION_LEVEL_LABELS[after.requirement_level as AccreditationRequirementLevel],
        );
        pushDiff(
          structuralChanges,
          'isCore',
          'Requisito Core',
          Boolean(before.is_core),
          Boolean(after.is_core),
          before.is_core ? 'Sim' : 'Não',
          after.is_core ? 'Sim' : 'Não',
        );
        pushDiff(
          structuralChanges,
          'processId',
          'Processo Mapeado',
          before.process_id ?? null,
          after.process_id ?? null,
          before.process_name ? `${before.process_code} — ${before.process_name}` : 'Sem processo',
          after.process_name ? `${after.process_code} — ${after.process_name}` : 'Sem processo',
        );
        pushDiff(
          structuralChanges,
          'departmentId',
          'Setor',
          before.department_id ?? null,
          after.department_id ?? null,
          before.department_name ?? 'Sem setor',
          after.department_name ?? 'Sem setor',
        );

        pushDiff(
          auditChanges,
          'complianceStatus',
          'Conformidade',
          before.compliance_status,
          after.compliance_status,
          ACCREDITATION_COMPLIANCE_LABELS[before.compliance_status as AccreditationComplianceStatus],
          ACCREDITATION_COMPLIANCE_LABELS[after.compliance_status as AccreditationComplianceStatus],
        );
        pushDiff(
          auditChanges,
          'preAuditNotes',
          'Parecer Pré-Auditoria',
          before.pre_audit_notes ?? null,
          after.pre_audit_notes ?? null,
        );

        if (preAuditChanged) {
          await this.db.query(
            `INSERT INTO accreditation_pre_audit_history (
               requirement_id, previous_status, new_status, notes, audited_by_id
             ) VALUES ($1, $2, $3, $4, $5)`,
            [reqId, before.compliance_status, nextStatus, nextPreAuditNotes, user.id],
          );

          await this.logActivity({
            manualId,
            sectionId: after.section_id ?? null,
            sectionTitle: after.resolved_section_name ?? null,
            requirementId: reqId,
            requirementCode: after.code,
            requirementTitle: after.title,
            eventType: 'PRE_AUDITORIA_AVALIADA',
            summary: `Pré-auditoria do requisito ${after.code} atualizada para "${ACCREDITATION_COMPLIANCE_LABELS[nextStatus]}".`,
            changes: auditChanges,
            user,
          });
        }

        if (structuralChanges.length > 0) {
          await this.logActivity({
            manualId,
            sectionId: after.section_id ?? null,
            sectionTitle: after.resolved_section_name ?? null,
            requirementId: reqId,
            requirementCode: after.code,
            requirementTitle: after.title,
            eventType: 'REQUISITO_EDITADO',
            summary: `Requisito ${after.code} editado: ${structuralChanges.map((c) => c.label).join(', ')}.`,
            changes: structuralChanges,
            user,
          });
        }
      }

      await this.db.query(
        `UPDATE accreditation_manuals SET updated_at = clock_timestamp() WHERE id = $1`,
        [manualId],
      );
    }

    return this.getManualDetail(manualId);
  }

  async deleteRequirement(
    manualId: string,
    reqId: string,
    user: AuthenticatedUser,
  ): Promise<AccreditationManualDetailDto> {
    await this.ensureManualExists(manualId);

    const before = await this.fetchRequirementSnapshot(reqId);
    if (!before || before.manual_id !== manualId) {
      throw new NotFoundException('Requisito de acreditação não encontrado.');
    }

    await this.db.transaction(async (tx) => {
      await tx.query(`DELETE FROM accreditation_requirements WHERE id = $1 AND manual_id = $2`, [
        reqId,
        manualId,
      ]);

      await this.logActivity(
        {
          manualId,
          sectionId: before.section_id ?? null,
          sectionTitle: before.resolved_section_name ?? null,
          requirementId: null,
          requirementCode: before.code,
          requirementTitle: before.title,
          eventType: 'REQUISITO_EXCLUIDO',
          summary: `Requisito ${before.code} ("${before.title}") removido.`,
          user,
        },
        tx,
      );

      await tx.query(
        `UPDATE accreditation_manuals SET updated_at = clock_timestamp() WHERE id = $1`,
        [manualId],
      );
    });

    return this.getManualDetail(manualId);
  }

  // ==================== VÍNCULO UNIVERSAL DE EVIDÊNCIAS ====================
  async addEvidence(
    manualId: string,
    reqId: string,
    body: any,
    user: AuthenticatedUser,
  ): Promise<AccreditationManualDetailDto> {
    await this.ensureManualExists(manualId);

    const reqSnap = await this.fetchRequirementSnapshot(reqId);
    if (!reqSnap || reqSnap.manual_id !== manualId) {
      throw new NotFoundException('Requisito de acreditação não encontrado.');
    }

    const entityType = body?.entityType as AccreditationEvidenceEntityType;
    if (!(ACCREDITATION_EVIDENCE_ENTITY_TYPES as readonly string[]).includes(entityType)) {
      throw new BadRequestException('Tipo de evidência inválido.');
    }

    const entityId = entityType === 'EXTERNAL_LINK' ? null : cleanStr(body?.entityId);
    let entityCode = cleanStr(body?.entityCode);
    let entityTitle = cleanStr(body?.entityTitle);
    let entityUrl = cleanStr(body?.entityUrl);

    if (entityType !== 'EXTERNAL_LINK') {
      if (!entityId) {
        throw new BadRequestException('Selecione o registro do sistema que servirá de evidência.');
      }

      const dup = await this.db.query<{ id: string }>(
        `SELECT id FROM accreditation_requirement_evidences
         WHERE requirement_id = $1 AND entity_type = $2 AND entity_id = $3`,
        [reqId, entityType, entityId],
      );
      if (dup.rows[0]) {
        throw new BadRequestException(
          'Este registro já está vinculado como evidência neste requisito.',
        );
      }

      if (!entityTitle || !entityUrl) {
        const catalog = await this.searchEvidenceCatalog({ type: entityType });
        const found = catalog.find((c) => c.entityId === entityId);
        if (found) {
          if (!entityCode) entityCode = found.entityCode;
          if (!entityTitle) entityTitle = found.entityTitle;
          if (!entityUrl) entityUrl = found.entityUrl;
        }
      }
    }

    if (!entityTitle) {
      throw new BadRequestException('Informe o título/descrição da evidência.');
    }

    const notes = cleanStr(body?.notes);

    await this.db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO accreditation_requirement_evidences (
           manual_id, requirement_id, entity_type, entity_id,
           entity_code, entity_title, entity_url, notes, linked_by_id
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [manualId, reqId, entityType, entityId, entityCode, entityTitle, entityUrl, notes, user.id],
      );

      await this.logActivity(
        {
          manualId,
          sectionId: reqSnap.section_id ?? null,
          sectionTitle: reqSnap.resolved_section_name ?? null,
          requirementId: reqId,
          requirementCode: reqSnap.code,
          requirementTitle: reqSnap.title,
          eventType: 'EVIDENCIA_VINCULADA',
          summary: `Evidência vinculada ao requisito ${reqSnap.code}: [${ACCREDITATION_EVIDENCE_TYPE_LABELS[entityType]}] ${entityCode ? entityCode + ' — ' : ''}${entityTitle}${notes ? ` (${notes})` : ''}.`,
          user,
        },
        tx,
      );

      await tx.query(
        `UPDATE accreditation_manuals SET updated_at = clock_timestamp() WHERE id = $1`,
        [manualId],
      );
    });

    return this.getManualDetail(manualId);
  }

  async deleteEvidence(
    manualId: string,
    reqId: string,
    evidenceId: string,
    user: AuthenticatedUser,
  ): Promise<AccreditationManualDetailDto> {
    await this.ensureManualExists(manualId);

    const reqSnap = await this.fetchRequirementSnapshot(reqId);
    const evRes = await this.db.query<any>(
      `SELECT * FROM accreditation_requirement_evidences
       WHERE id = $1 AND requirement_id = $2 AND manual_id = $3`,
      [evidenceId, reqId, manualId],
    );
    const ev = evRes.rows[0];
    if (!ev) {
      throw new NotFoundException('Evidência não encontrada.');
    }

    await this.db.transaction(async (tx) => {
      await tx.query(
        `DELETE FROM accreditation_requirement_evidences
         WHERE id = $1 AND requirement_id = $2 AND manual_id = $3`,
        [evidenceId, reqId, manualId],
      );

      await this.logActivity(
        {
          manualId,
          sectionId: reqSnap?.section_id ?? null,
          sectionTitle: reqSnap?.resolved_section_name ?? null,
          requirementId: reqId,
          requirementCode: reqSnap?.code ?? null,
          requirementTitle: reqSnap?.title ?? null,
          eventType: 'EVIDENCIA_REMOVIDA',
          summary: `Evidência desvinculada do requisito ${reqSnap?.code || ''}: [${ACCREDITATION_EVIDENCE_TYPE_LABELS[ev.entity_type as AccreditationEvidenceEntityType] || ev.entity_type}] ${ev.entity_code ? ev.entity_code + ' — ' : ''}${ev.entity_title}.`,
          user,
        },
        tx,
      );

      await tx.query(
        `UPDATE accreditation_manuals SET updated_at = clock_timestamp() WHERE id = $1`,
        [manualId],
      );
    });

    return this.getManualDetail(manualId);
  }
}

@ApiTags('Acreditação (ONA & Manuais)')
@ApiBearerAuth()
@Controller('accreditation')
export class AccreditationController {
  constructor(@Inject(AccreditationService) private readonly service: AccreditationService) {}

  @Get('evidence-catalog')
  @ApiOperation({
    summary: 'Buscar registros de todo o sistema para vincular como evidência de acreditação',
  })
  evidenceCatalog(@Query('type') type?: string, @Query('q') q?: string) {
    return this.service.searchEvidenceCatalog({ type, q });
  }

  @Get('manuals')
  @ApiOperation({ summary: 'Listar manuais de acreditação (ONA, ISO, JCI, etc.)' })
  listManuals(
    @Query('status') status?: string,
    @Query('standardType') standardType?: string,
    @Query('q') q?: string,
  ) {
    return this.service.listManuals({ status, standardType, q });
  }

  @Get('manuals/:id')
  @ApiOperation({
    summary: 'Detalhar manual com seções, requisitos, pré-auditoria, evidências e logs',
  })
  detailManual(@Param('id') id: string) {
    return this.service.getManualDetail(id);
  }

  @Post('manuals')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Cadastrar novo manual de acreditação' })
  createManual(@Body() body: any, @CurrentUser() user: AuthenticatedUser) {
    return this.service.createManual(body, user);
  }

  @Patch('manuals/:id')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Atualizar dados do manual de acreditação' })
  updateManual(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.updateManual(id, body, user);
  }

  @Delete('manuals/:id')
  @Roles('ADMIN', 'GESTOR')
  @ApiOperation({ summary: 'Excluir manual de acreditação' })
  deleteManual(@Param('id') id: string) {
    return this.service.deleteManual(id);
  }

  // Seções
  @Post('manuals/:id/sections')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Cadastrar nova seção no manual de acreditação' })
  addSection(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.addSection(id, body, user);
  }

  @Patch('manuals/:id/sections/:sectionId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Atualizar seção do manual de acreditação' })
  updateSection(
    @Param('id') id: string,
    @Param('sectionId') sectionId: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.updateSection(id, sectionId, body, user);
  }

  @Delete('manuals/:id/sections/:sectionId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Excluir seção do manual de acreditação' })
  deleteSection(
    @Param('id') id: string,
    @Param('sectionId') sectionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.deleteSection(id, sectionId, user);
  }

  // Requisitos
  @Post('manuals/:id/requirements')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Cadastrar requisito dentro de uma seção do manual' })
  addRequirement(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.addRequirement(id, body, user);
  }

  @Patch('manuals/:id/requirements/:reqId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Atualizar requisito ou registrar avaliação de pré-auditoria' })
  updateRequirement(
    @Param('id') id: string,
    @Param('reqId') reqId: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.updateRequirement(id, reqId, body, user);
  }

  @Delete('manuals/:id/requirements/:reqId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Excluir requisito do manual' })
  deleteRequirement(
    @Param('id') id: string,
    @Param('reqId') reqId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.deleteRequirement(id, reqId, user);
  }

  // Evidências
  @Post('manuals/:id/requirements/:reqId/evidences')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Vincular evidência do sistema (ou externa) a um requisito' })
  addEvidence(
    @Param('id') id: string,
    @Param('reqId') reqId: string,
    @Body() body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.addEvidence(id, reqId, body, user);
  }

  @Delete('manuals/:id/requirements/:reqId/evidences/:evidenceId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Desvincular evidência de um requisito' })
  deleteEvidence(
    @Param('id') id: string,
    @Param('reqId') reqId: string,
    @Param('evidenceId') evidenceId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.deleteEvidence(id, reqId, evidenceId, user);
  }
}

function normalizeMeetingParticipants(raw: unknown): MeetingParticipantItemDto[] {
  if (!Array.isArray(raw)) return [];
  const result: MeetingParticipantItemDto[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = cleanStr(obj.name);
    if (!name) continue;
    result.push({
      userId: cleanStr(obj.userId),
      name,
      role: cleanStr(obj.role),
      present: obj.present !== false,
    });
  }
  return result;
}

@Injectable()
export class MeetingMinutesService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(AccreditationService) private readonly accreditationService: AccreditationService,
  ) {}

  private async nextMinuteCode(tx: DbTransactionClient): Promise<string> {
    const year = new Date().getFullYear();
    const res = await tx.query<{ last_number: number }>(
      `INSERT INTO meeting_minute_counters (year, last_number)
       VALUES ($1, 1)
       ON CONFLICT (year) DO UPDATE SET last_number = meeting_minute_counters.last_number + 1
       RETURNING last_number`,
      [year],
    );
    return `ATA-${year}-${String(res.rows[0].last_number).padStart(4, '0')}`;
  }

  private async mapMinutesWithLinks(rows: any[]): Promise<MeetingMinuteDto[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);

    const linksRes = await this.db.query<any>(
      `SELECT l.*, u.name AS linked_by_name
       FROM meeting_minute_links l
       LEFT JOIN users u ON u.id = l.linked_by_id
       WHERE l.minute_id = ANY($1::uuid[])
       ORDER BY l.created_at DESC`,
      [ids],
    );

    const linksByMinute = new Map<string, MeetingMinuteLinkDto[]>();
    for (const l of linksRes.rows) {
      const list = linksByMinute.get(l.minute_id) || [];
      list.push({
        id: l.id,
        minuteId: l.minute_id,
        entityType: l.entity_type as MeetingLinkEntityType,
        entityId: l.entity_id,
        entityCode: l.entity_code ?? null,
        entityTitle: l.entity_title,
        entityUrl: l.entity_url ?? null,
        notes: l.notes ?? null,
        linkedById: l.linked_by_id ?? null,
        linkedByName: l.linked_by_name ?? null,
        createdAt: toIso(l.created_at)!,
      });
      linksByMinute.set(l.minute_id, list);
    }

    return rows.map((r) => {
      let participants: MeetingParticipantItemDto[] = [];
      if (Array.isArray(r.participants_json)) {
        participants = r.participants_json;
      } else if (typeof r.participants_json === 'string') {
        try {
          const parsed = JSON.parse(r.participants_json);
          if (Array.isArray(parsed)) participants = parsed;
        } catch {
          participants = [];
        }
      }

      return {
        id: r.id,
        code: r.code,
        title: r.title,
        meetingType: r.meeting_type as MeetingMinuteType,
        status: r.status as MeetingMinuteStatus,
        meetingDate: toIso(r.meeting_date)!,
        location: r.location ?? null,
        departmentId: r.department_id ?? null,
        departmentName: r.department_name ?? null,
        coordinatorUserId: r.coordinator_user_id ?? null,
        coordinatorUserName: r.coordinator_user_name ?? null,
        participants,
        agenda: r.agenda ?? null,
        summary: r.summary ?? null,
        decisions: r.decisions ?? null,
        nextMeetingDate: toIso(r.next_meeting_date),
        links: linksByMinute.get(r.id) || [],
        createdById: r.created_by_id ?? null,
        createdByName: r.created_by_name ?? null,
        createdAt: toIso(r.created_at)!,
        updatedAt: toIso(r.updated_at)!,
      };
    });
  }

  async listMinutes(filters: {
    q?: string;
    meetingType?: string;
    status?: string;
    departmentId?: string;
  }): Promise<MeetingMinuteDto[]> {
    const where: string[] = [];
    const params: unknown[] = [];

    if (
      filters.meetingType &&
      (MEETING_MINUTE_TYPES as readonly string[]).includes(filters.meetingType)
    ) {
      params.push(filters.meetingType);
      where.push(`m.meeting_type = $${params.length}`);
    }
    if (filters.status && (MEETING_MINUTE_STATUSES as readonly string[]).includes(filters.status)) {
      params.push(filters.status);
      where.push(`m.status = $${params.length}`);
    }
    if (filters.departmentId) {
      params.push(filters.departmentId);
      where.push(`m.department_id = $${params.length}`);
    }
    if (filters.q && filters.q.trim()) {
      params.push(`%${filters.q.trim()}%`);
      const idx = params.length;
      where.push(
        `(m.code ILIKE $${idx} OR m.title ILIKE $${idx} OR COALESCE(m.agenda, '') ILIKE $${idx} OR COALESCE(m.summary, '') ILIKE $${idx} OR COALESCE(m.decisions, '') ILIKE $${idx})`,
      );
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const res = await this.db.query<any>(
      `SELECT m.*,
              d.name AS department_name,
              cu.name AS coordinator_user_name,
              au.name AS created_by_name
       FROM meeting_minutes m
       LEFT JOIN departments d ON d.id = m.department_id
       LEFT JOIN users cu ON cu.id = m.coordinator_user_id
       LEFT JOIN users au ON au.id = m.created_by_id
       ${whereSql}
       ORDER BY m.meeting_date DESC, m.created_at DESC`,
      params,
    );

    return this.mapMinutesWithLinks(res.rows);
  }

  async getMinute(id: string): Promise<MeetingMinuteDto> {
    const res = await this.db.query<any>(
      `SELECT m.*,
              d.name AS department_name,
              cu.name AS coordinator_user_name,
              au.name AS created_by_name
       FROM meeting_minutes m
       LEFT JOIN departments d ON d.id = m.department_id
       LEFT JOIN users cu ON cu.id = m.coordinator_user_id
       LEFT JOIN users au ON au.id = m.created_by_id
       WHERE m.id = $1`,
      [id],
    );
    if (!res.rows[0]) {
      throw new NotFoundException('Ata de reunião não encontrada.');
    }
    const [mapped] = await this.mapMinutesWithLinks(res.rows);
    return mapped;
  }

  async searchLinkCatalog(filters: {
    type?: string;
    q?: string;
  }): Promise<MeetingLinkCatalogItemDto[]> {
    const q = filters.q?.trim() || '';
    const like = q ? `%${q}%` : null;
    const requestedType = filters.type?.trim() || '';

    const results: MeetingLinkCatalogItemDto[] = [];

    if (!requestedType || requestedType === 'ACCREDITATION_REQUIREMENT') {
      const reqRes = await this.db.query<any>(
        `SELECT r.id, r.manual_id, r.code, r.title, m.code AS manual_code, m.title AS manual_title,
                COALESCE(s.title, r.section_name) AS section_title
         FROM accreditation_requirements r
         JOIN accreditation_manuals m ON m.id = r.manual_id
         LEFT JOIN accreditation_sections s ON s.id = r.section_id
         ${like ? `WHERE r.code ILIKE $1 OR r.title ILIKE $1 OR m.title ILIKE $1 OR COALESCE(s.title, '') ILIKE $1` : ''}
         ORDER BY r.updated_at DESC
         LIMIT ${requestedType === 'ACCREDITATION_REQUIREMENT' ? 80 : 35}`,
        like ? [like] : [],
      );
      results.push(
        ...reqRes.rows.map<MeetingLinkCatalogItemDto>((r) => ({
          entityType: 'ACCREDITATION_REQUIREMENT',
          entityId: r.id,
          entityCode: `${r.manual_code} • ${r.code}`,
          entityTitle: r.title,
          subtitle: [r.manual_title, r.section_title].filter(Boolean).join(' › ') || null,
          entityUrl: `/accreditation/${r.manual_id}`,
        })),
      );
    }

    if (requestedType !== 'ACCREDITATION_REQUIREMENT') {
      const sysCatalog = await this.accreditationService.searchEvidenceCatalog({
        type: requestedType || undefined,
        q: q || undefined,
      });
      for (const item of sysCatalog) {
        if (item.entityType === 'MEETING_MINUTE' || item.entityType === 'EXTERNAL_LINK') {
          continue;
        }
        results.push({
          entityType: item.entityType as MeetingLinkEntityType,
          entityId: item.entityId,
          entityCode: item.entityCode,
          entityTitle: item.entityTitle,
          subtitle: item.subtitle,
          entityUrl: item.entityUrl,
        });
      }
    }

    return results;
  }

  async createMinute(body: any, user: AuthenticatedUser): Promise<MeetingMinuteDto> {
    const title = cleanStr(body?.title);
    if (!title) {
      throw new BadRequestException('Informe o título/assunto da ata de reunião.');
    }

    const meetingType: MeetingMinuteType =
      body?.meetingType && (MEETING_MINUTE_TYPES as readonly string[]).includes(body.meetingType)
        ? body.meetingType
        : 'COMISSAO';

    const status: MeetingMinuteStatus =
      body?.status && (MEETING_MINUTE_STATUSES as readonly string[]).includes(body.status)
        ? body.status
        : 'RASCUNHO';

    const meetingDate = parseDateInput(body?.meetingDate) || new Date().toISOString();
    const nextMeetingDate = parseDateInput(body?.nextMeetingDate);
    const participants = normalizeMeetingParticipants(body?.participants);

    const minuteId = await this.db.transaction(async (tx) => {
      const code = await this.nextMinuteCode(tx);
      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO meeting_minutes (
           code, title, meeting_type, status, meeting_date, location,
           department_id, coordinator_user_id, participants_json,
           agenda, summary, decisions, next_meeting_date, created_by_id
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14)
         RETURNING id`,
        [
          code,
          title,
          meetingType,
          status,
          meetingDate,
          cleanStr(body?.location),
          cleanStr(body?.departmentId),
          cleanStr(body?.coordinatorUserId) || user.id,
          JSON.stringify(participants),
          cleanStr(body?.agenda),
          cleanStr(body?.summary),
          cleanStr(body?.decisions),
          nextMeetingDate,
          user.id,
        ],
      );
      const id = inserted.rows[0].id;

      await this.auditService.record(
        {
          entityType: 'MEETING_MINUTE',
          entityId: id,
          action: 'MEETING_MINUTE_CREATED',
          newValues: { code, title, meetingType, status, meetingDate },
        },
        tx,
      );

      return id;
    });

    return this.getMinute(minuteId);
  }

  async updateMinute(id: string, body: any): Promise<MeetingMinuteDto> {
    const existing = await this.db.query<{ id: string }>(
      `SELECT id FROM meeting_minutes WHERE id = $1`,
      [id],
    );
    if (!existing.rows[0]) {
      throw new NotFoundException('Ata de reunião não encontrada.');
    }

    const sets: string[] = [];
    const params: unknown[] = [];
    const setField = (col: string, val: unknown) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };

    if (body?.title !== undefined) {
      const title = cleanStr(body.title);
      if (!title) throw new BadRequestException('O título da ata não pode ficar vazio.');
      setField('title', title);
    }
    if (body?.meetingType !== undefined) {
      if (!(MEETING_MINUTE_TYPES as readonly string[]).includes(body.meetingType)) {
        throw new BadRequestException('Tipo de reunião inválido.');
      }
      setField('meeting_type', body.meetingType);
    }
    if (body?.status !== undefined) {
      if (!(MEETING_MINUTE_STATUSES as readonly string[]).includes(body.status)) {
        throw new BadRequestException('Status da ata inválido.');
      }
      setField('status', body.status);
    }
    if (body?.meetingDate !== undefined) {
      setField('meeting_date', parseDateInput(body.meetingDate) || new Date().toISOString());
    }
    if (body?.location !== undefined) setField('location', cleanStr(body.location));
    if (body?.departmentId !== undefined) setField('department_id', cleanStr(body.departmentId));
    if (body?.coordinatorUserId !== undefined)
      setField('coordinator_user_id', cleanStr(body.coordinatorUserId));
    if (body?.participants !== undefined) {
      params.push(JSON.stringify(normalizeMeetingParticipants(body.participants)));
      sets.push(`participants_json = $${params.length}::jsonb`);
    }
    if (body?.agenda !== undefined) setField('agenda', cleanStr(body.agenda));
    if (body?.summary !== undefined) setField('summary', cleanStr(body.summary));
    if (body?.decisions !== undefined) setField('decisions', cleanStr(body.decisions));
    if (body?.nextMeetingDate !== undefined) {
      setField('next_meeting_date', parseDateInput(body.nextMeetingDate));
    }

    if (sets.length > 0) {
      sets.push(`updated_at = clock_timestamp()`);
      params.push(id);
      await this.db.query(
        `UPDATE meeting_minutes SET ${sets.join(', ')} WHERE id = $${params.length}`,
        params,
      );

      if (body?.title !== undefined) {
        const cleanedTitle = cleanStr(body.title);
        if (cleanedTitle) {
          await this.db.query(
            `UPDATE accreditation_requirement_evidences
             SET entity_title = $1
             WHERE entity_type = 'MEETING_MINUTE' AND entity_id = $2`,
            [cleanedTitle, id],
          );
        }
      }
    }

    return this.getMinute(id);
  }

  async deleteMinute(id: string): Promise<{ deleted: true }> {
    const res = await this.db.query<{ id: string; code: string; title: string }>(
      `SELECT id, code, title FROM meeting_minutes WHERE id = $1`,
      [id],
    );
    const existing = res.rows[0];
    if (!existing) {
      throw new NotFoundException('Ata de reunião não encontrada.');
    }

    await this.db.transaction(async (tx) => {
      await tx.query(
        `DELETE FROM accreditation_requirement_evidences
         WHERE entity_type = 'MEETING_MINUTE' AND entity_id = $1`,
        [id],
      );
      await tx.query(`DELETE FROM meeting_minutes WHERE id = $1`, [id]);
      await this.auditService.record(
        {
          entityType: 'MEETING_MINUTE',
          entityId: id,
          action: 'MEETING_MINUTE_DELETED',
          previousValues: { code: existing.code, title: existing.title },
        },
        tx,
      );
    });

    return { deleted: true };
  }

  async addLink(minuteId: string, body: any, user: AuthenticatedUser): Promise<MeetingMinuteDto> {
    const minuteRes = await this.db.query<{ id: string; code: string; title: string }>(
      `SELECT id, code, title FROM meeting_minutes WHERE id = $1`,
      [minuteId],
    );
    const minute = minuteRes.rows[0];
    if (!minute) {
      throw new NotFoundException('Ata de reunião não encontrada.');
    }

    const entityType = body?.entityType as MeetingLinkEntityType;
    if (!(MEETING_LINK_ENTITY_TYPES as readonly string[]).includes(entityType)) {
      throw new BadRequestException('Tipo de vínculo inválido.');
    }

    const entityId = cleanStr(body?.entityId);
    if (!entityId) {
      throw new BadRequestException('Selecione o registro do sistema para vincular à ata.');
    }

    const dup = await this.db.query<{ id: string }>(
      `SELECT id FROM meeting_minute_links
       WHERE minute_id = $1 AND entity_type = $2 AND entity_id = $3`,
      [minuteId, entityType, entityId],
    );
    if (dup.rows[0]) {
      throw new BadRequestException('Este registro já está vinculado a esta ata.');
    }

    let entityCode = cleanStr(body?.entityCode);
    let entityTitle = cleanStr(body?.entityTitle);
    let entityUrl = cleanStr(body?.entityUrl);
    const notes = cleanStr(body?.notes);

    if (!entityTitle || !entityUrl) {
      const cat = await this.searchLinkCatalog({ type: entityType });
      const found = cat.find((c) => c.entityId === entityId);
      if (found) {
        if (!entityCode) entityCode = found.entityCode;
        if (!entityTitle) entityTitle = found.entityTitle;
        if (!entityUrl) entityUrl = found.entityUrl;
      }
    }

    if (!entityTitle) {
      throw new BadRequestException('Não foi possível identificar o registro selecionado.');
    }

    await this.db.query(
      `INSERT INTO meeting_minute_links (
         minute_id, entity_type, entity_id, entity_code, entity_title, entity_url, notes, linked_by_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [minuteId, entityType, entityId, entityCode, entityTitle, entityUrl, notes, user.id],
    );

    await this.db.query(`UPDATE meeting_minutes SET updated_at = clock_timestamp() WHERE id = $1`, [
      minuteId,
    ]);

    if (entityType === 'ACCREDITATION_REQUIREMENT') {
      const reqRes = await this.db.query<{ id: string; manual_id: string }>(
        `SELECT id, manual_id FROM accreditation_requirements WHERE id = $1`,
        [entityId],
      );
      if (reqRes.rows[0]) {
        const existsEv = await this.db.query<{ id: string }>(
          `SELECT id FROM accreditation_requirement_evidences
           WHERE requirement_id = $1 AND entity_type = 'MEETING_MINUTE' AND entity_id = $2`,
          [entityId, minuteId],
        );
        if (!existsEv.rows[0]) {
          await this.accreditationService.addEvidence(
            reqRes.rows[0].manual_id,
            entityId,
            {
              entityType: 'MEETING_MINUTE',
              entityId: minuteId,
              entityCode: minute.code,
              entityTitle: minute.title,
              entityUrl: `/accreditation/minutes?minute=${minuteId}`,
              notes: notes || `Ata de reunião vinculada (${minute.code}).`,
            },
            user,
          );
        }
      }
    }

    return this.getMinute(minuteId);
  }

  async deleteLink(
    minuteId: string,
    linkId: string,
    user: AuthenticatedUser,
  ): Promise<MeetingMinuteDto> {
    const linkRes = await this.db.query<any>(
      `SELECT * FROM meeting_minute_links WHERE id = $1 AND minute_id = $2`,
      [linkId, minuteId],
    );
    const link = linkRes.rows[0];
    if (!link) {
      throw new NotFoundException('Vínculo da ata não encontrado.');
    }

    await this.db.query(`DELETE FROM meeting_minute_links WHERE id = $1 AND minute_id = $2`, [
      linkId,
      minuteId,
    ]);

    await this.db.query(`UPDATE meeting_minutes SET updated_at = clock_timestamp() WHERE id = $1`, [
      minuteId,
    ]);

    if (link.entity_type === 'ACCREDITATION_REQUIREMENT') {
      const evRes = await this.db.query<{ id: string; manual_id: string }>(
        `SELECT id, manual_id FROM accreditation_requirement_evidences
         WHERE requirement_id = $1 AND entity_type = 'MEETING_MINUTE' AND entity_id = $2`,
        [link.entity_id, minuteId],
      );
      if (evRes.rows[0]) {
        await this.accreditationService.deleteEvidence(
          evRes.rows[0].manual_id,
          link.entity_id,
          evRes.rows[0].id,
          user,
        );
      }
    }

    return this.getMinute(minuteId);
  }
}

@ApiTags('Atas de Reunião (Acreditação)')
@ApiBearerAuth()
@Controller('meeting-minutes')
export class MeetingMinutesController {
  constructor(@Inject(MeetingMinutesService) private readonly service: MeetingMinutesService) {}

  @Get('link-catalog')
  @ApiOperation({
    summary:
      'Buscar registros do sistema (requisitos, planejamentos, RNCs, processos, ouvidoria, etc.) para vincular à ata',
  })
  linkCatalog(@Query('type') type?: string, @Query('q') q?: string) {
    return this.service.searchLinkCatalog({ type, q });
  }

  @Get()
  @ApiOperation({ summary: 'Listar atas de reunião registradas' })
  list(
    @Query('q') q?: string,
    @Query('meetingType') meetingType?: string,
    @Query('status') status?: string,
    @Query('departmentId') departmentId?: string,
  ) {
    return this.service.listMinutes({ q, meetingType, status, departmentId });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalhar ata de reunião com participantes e vínculos' })
  detail(@Param('id') id: string) {
    return this.service.getMinute(id);
  }

  @Post()
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Registrar nova ata de reunião' })
  create(@Body() body: any, @CurrentUser() user: AuthenticatedUser) {
    return this.service.createMinute(body, user);
  }

  @Patch(':id')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Atualizar ata de reunião' })
  update(@Param('id') id: string, @Body() body: any) {
    return this.service.updateMinute(id, body);
  }

  @Delete(':id')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Excluir ata de reunião' })
  remove(@Param('id') id: string) {
    return this.service.deleteMinute(id);
  }

  @Post(':id/links')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({
    summary: 'Vincular ata a um requisito de acreditação ou qualquer registro do sistema',
  })
  addLink(@Param('id') id: string, @Body() body: any, @CurrentUser() user: AuthenticatedUser) {
    return this.service.addLink(id, body, user);
  }

  @Delete(':id/links/:linkId')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({ summary: 'Remover vínculo da ata' })
  removeLink(
    @Param('id') id: string,
    @Param('linkId') linkId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.deleteLink(id, linkId, user);
  }
}

@Module({
  controllers: [AccreditationController, MeetingMinutesController],
  providers: [AccreditationService, MeetingMinutesService],
  exports: [AccreditationService, MeetingMinutesService],
})
export class AccreditationModule {}
