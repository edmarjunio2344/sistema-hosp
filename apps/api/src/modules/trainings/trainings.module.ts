import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ImageHighlightAnnotation,
  TrainingAcknowledgmentDto,
  TrainingDetailDto,
  TrainingLevel,
  TrainingQuizQuestionDto,
  TrainingStepDto,
  TrainingSummaryDto,
  TrainingVersionDto,
  TrainingVersionStatus,
} from '@rdt/shared';
import { DatabaseService, DbTransactionClient } from '../../database/database.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser, CurrentUser, Roles } from '../../common/decorators';
import { sanitizeRichText } from '../../common/sanitize';
import { sha256Hex } from '../../common/crypto.util';
import { getCurrentAuditContext } from '../../common/audit-context';

export interface CreateTrainingBody {
  title: string;
  summary?: string;
  processName: string;
  systemId?: string | null;
  categoryId?: string | null;
  level?: TrainingLevel;
  quizRequired?: boolean;
  minQuizScore?: number;
}

export interface SaveVersionContentBody {
  title?: string;
  summary?: string;
  changelog?: string;
  quizRequired?: boolean;
  minQuizScore?: number;
  steps?: Array<{
    title: string;
    contentHtml: string;
    alertBoxText?: string | null;
    alertSeverity?: 'INFO' | 'ATENCAO' | 'CRITICO' | null;
    videoUrl?: string | null;
    imageAttachmentId?: string | null;
    imageHighlights?: ImageHighlightAnnotation[];
  }>;
  quizQuestions?: Array<{
    questionText: string;
    options: string[];
    correctOptionIndex: number;
  }>;
}

@Injectable()
export class TrainingsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  private async nextCode(tx: DbTransactionClient): Promise<string> {
    const yrRes = await tx.query<{ yr: number }>(
      'SELECT EXTRACT(YEAR FROM clock_timestamp())::int AS yr',
    );
    const year = yrRes.rows[0].yr;
    const seqRes = await tx.query<{ last_number: number }>(
      `INSERT INTO training_counters (year, last_number)
       VALUES ($1, 1)
       ON CONFLICT (year) DO UPDATE
       SET last_number = training_counters.last_number + 1
       RETURNING last_number`,
      [year],
    );
    return `TRN-${year}-${String(seqRes.rows[0].last_number).padStart(4, '0')}`;
  }

  async list(
    user: AuthenticatedUser,
    filters: {
      q?: string;
      systemId?: string;
      categoryId?: string;
      level?: string;
      status?: string;
    },
  ): Promise<TrainingSummaryDto[]> {
    const conditions: string[] = ['t.deleted_at IS NULL'];
    const params: unknown[] = [user.id];

    // Funcionário comum visualiza apenas treinamentos que possuem versão publicada vigente
    if (user.role === 'FUNCIONARIO') {
      conditions.push('t.current_published_version_id IS NOT NULL');
    }

    if (filters.systemId) {
      params.push(filters.systemId);
      conditions.push(`t.system_id = $${params.length}`);
    }
    if (filters.categoryId) {
      params.push(filters.categoryId);
      conditions.push(`t.category_id = $${params.length}`);
    }
    if (filters.level) {
      params.push(filters.level);
      conditions.push(`t.level = $${params.length}`);
    }
    if (filters.status) {
      params.push(filters.status);
      conditions.push(`lv.status = $${params.length}`);
    }
    if (filters.q && filters.q.trim()) {
      params.push(filters.q.trim());
      const qIdx = params.length;
      const corpus = `coalesce(t.code,'') || ' ' || coalesce(t.process_name,'') || ' ' || coalesce(lv.title,'') || ' ' || coalesce(lv.summary,'') || ' ' || coalesce(st.steps_text,'')`;
      conditions.push(`(
        to_tsvector('portuguese', unaccent(${corpus})) @@ websearch_to_tsquery('portuguese', unaccent($${qIdx}))
        OR unaccent(lower(${corpus})) LIKE '%' || unaccent(lower($${qIdx})) || '%'
        OR word_similarity(unaccent(lower($${qIdx})), unaccent(lower(${corpus}))) >= 0.35
      )`);
    }

    const res = await this.db.query<any>(
      `SELECT
        t.*,
        sys.name AS system_name,
        cat.name AS category_name,
        lv.id AS latest_version_id,
        lv.version_number AS latest_version_number,
        lv.title AS latest_title,
        lv.summary AS latest_summary,
        lv.status AS latest_status,
        pv.version_number AS published_version_number,
        pv.title AS published_title,
        coalesce((
          SELECT COUNT(*)::int FROM training_acknowledgments ta
          WHERE ta.training_version_id = coalesce(t.current_published_version_id, lv.id)
        ), 0) AS ack_count,
        EXISTS(
          SELECT 1 FROM training_acknowledgments ta
          WHERE ta.training_version_id = coalesce(t.current_published_version_id, lv.id)
            AND ta.user_id = $1
        ) AS ack_by_me
       FROM trainings t
       LEFT JOIN systems sys ON sys.id = t.system_id
       LEFT JOIN categories cat ON cat.id = t.category_id
       JOIN LATERAL (
         SELECT * FROM training_versions v
         WHERE v.training_id = t.id
         ORDER BY v.version_number DESC
         LIMIT 1
       ) lv ON true
       LEFT JOIN training_versions pv ON pv.id = t.current_published_version_id
       LEFT JOIN LATERAL (
         SELECT string_agg(ts.title || ' ' || ts.content_plain, ' ') AS steps_text
         FROM training_steps ts
         WHERE ts.training_version_id = coalesce(t.current_published_version_id, lv.id)
       ) st ON true
       WHERE ${conditions.join(' AND ')}
       ORDER BY t.updated_at DESC`,
      params,
    );

    return res.rows.map((r) => this.mapSummary(r));
  }

  async findPublishedByDomain(hostname: string, user: AuthenticatedUser) {
    const clean = (hostname || '').trim().toLowerCase();
    if (!clean) return { system: null, trainings: [] };

    const sysRes = await this.db.query<any>(
      'SELECT * FROM systems WHERE is_active = true',
    );
    const matched = sysRes.rows.find((s) => {
      const domains: string[] = Array.isArray(s.mapped_domains) ? s.mapped_domains : [];
      return domains.some((d) => {
        const dl = d.toLowerCase();
        return clean === dl || clean.endsWith(`.${dl}`);
      });
    });

    if (!matched) {
      return { system: null, trainings: [] };
    }

    const trainings = await this.list(
      { ...user, role: 'FUNCIONARIO' },
      { systemId: matched.id },
    );
    return {
      system: {
        id: matched.id,
        name: matched.name,
        slug: matched.slug,
        mappedDomains: matched.mapped_domains || [],
      },
      trainings,
    };
  }

  async getById(
    id: string,
    user: AuthenticatedUser,
    requestedVersionId?: string,
  ): Promise<TrainingDetailDto> {
    const tRes = await this.db.query<any>(
      `SELECT
        t.*,
        sys.name AS system_name,
        cat.name AS category_name,
        lv.id AS latest_version_id,
        lv.version_number AS latest_version_number,
        lv.title AS latest_title,
        lv.summary AS latest_summary,
        lv.status AS latest_status,
        pv.version_number AS published_version_number,
        pv.title AS published_title,
        coalesce((
          SELECT COUNT(*)::int FROM training_acknowledgments ta
          WHERE ta.training_version_id = coalesce(t.current_published_version_id, lv.id)
        ), 0) AS ack_count,
        EXISTS(
          SELECT 1 FROM training_acknowledgments ta
          WHERE ta.training_version_id = coalesce(t.current_published_version_id, lv.id)
            AND ta.user_id = $2
        ) AS ack_by_me
       FROM trainings t
       LEFT JOIN systems sys ON sys.id = t.system_id
       LEFT JOIN categories cat ON cat.id = t.category_id
       JOIN LATERAL (
         SELECT * FROM training_versions v
         WHERE v.training_id = t.id
         ORDER BY v.version_number DESC
         LIMIT 1
       ) lv ON true
       LEFT JOIN training_versions pv ON pv.id = t.current_published_version_id
       WHERE t.id = $1 AND t.deleted_at IS NULL
       LIMIT 1`,
      [id, user.id],
    );

    if (tRes.rows.length === 0) {
      throw new NotFoundException('Treinamento não encontrado.');
    }
    const row = tRes.rows[0];
    if (user.role === 'FUNCIONARIO' && !row.current_published_version_id) {
      throw new NotFoundException('Treinamento ainda não publicado.');
    }

    const versionsRes = await this.db.query<any>(
      `SELECT tv.*, a.name AS author_name, r.name AS reviewer_name
       FROM training_versions tv
       JOIN users a ON a.id = tv.author_id
       LEFT JOIN users r ON r.id = tv.reviewer_id
       WHERE tv.training_id = $1
       ${user.role === 'FUNCIONARIO' ? "AND tv.status IN ('PUBLICADO', 'OBSOLETO')" : ''}
       ORDER BY tv.version_number DESC`,
      [id],
    );

    const versions: TrainingVersionDto[] = versionsRes.rows.map((v) => ({
      id: v.id,
      trainingId: v.training_id,
      versionNumber: v.version_number,
      title: v.title,
      summary: v.summary,
      status: v.status,
      changelog: v.changelog,
      quizRequired: v.quiz_required,
      minQuizScore: v.min_quiz_score,
      authorId: v.author_id,
      authorName: v.author_name,
      reviewerName: v.reviewer_name ?? null,
      publishedAt: v.published_at ? new Date(v.published_at).toISOString() : null,
      createdAt: new Date(v.created_at).toISOString(),
    }));

    const targetVersion =
      versions.find((v) => v.id === requestedVersionId) ||
      versions.find((v) => v.id === row.current_published_version_id) ||
      versions[0];

    if (!targetVersion) {
      throw new NotFoundException('Nenhuma versão disponível para este treinamento.');
    }

    const stepsRes = await this.db.query<any>(
      `SELECT ts.*, att.original_name AS img_name, att.sha256_hash AS img_sha256
       FROM training_steps ts
       LEFT JOIN attachments att ON att.id = ts.image_attachment_id
       WHERE ts.training_version_id = $1
       ORDER BY ts.step_order ASC`,
      [targetVersion.id],
    );

    const steps: TrainingStepDto[] = stepsRes.rows.map((s) => ({
      id: s.id,
      stepOrder: s.step_order,
      title: s.title,
      contentHtml: s.content_html,
      contentPlain: s.content_plain,
      alertBoxText: s.alert_box_text ?? null,
      alertSeverity: s.alert_severity ?? null,
      videoUrl: s.video_url ?? null,
      imageAttachmentId: s.image_attachment_id ?? null,
      imageOriginalName: s.img_name ?? null,
      imageSha256: s.img_sha256 ?? null,
      imageHighlights: Array.isArray(s.image_highlights) ? s.image_highlights : [],
    }));

    const quizRes = await this.db.query<any>(
      `SELECT * FROM training_quiz_questions
       WHERE training_version_id = $1
       ORDER BY question_order ASC`,
      [targetVersion.id],
    );

    const includeCorrectAnswers = user.role === 'ADMIN' || user.role === 'GESTOR' || user.role === 'AUDITOR';
    const quizQuestions: TrainingQuizQuestionDto[] = quizRes.rows.map((q) => ({
      id: q.id,
      questionOrder: q.question_order,
      questionText: q.question_text,
      options: Array.isArray(q.options_json) ? q.options_json : [],
      ...(includeCorrectAnswers ? { correctOptionIndex: q.correct_option_index } : {}),
    }));

    const ackRes = await this.db.query<any>(
      `SELECT ta.*, u.name AS user_name, u.email AS user_email, d.name AS department_name
       FROM training_acknowledgments ta
       JOIN users u ON u.id = ta.user_id
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE ta.training_version_id = $1 AND ta.user_id = $2
       LIMIT 1`,
      [targetVersion.id, user.id],
    );

    const myAcknowledgment: TrainingAcknowledgmentDto | null = ackRes.rows[0]
      ? {
          id: ackRes.rows[0].id,
          trainingVersionId: ackRes.rows[0].training_version_id,
          userId: ackRes.rows[0].user_id,
          userName: ackRes.rows[0].user_name,
          userEmail: ackRes.rows[0].user_email,
          departmentName: ackRes.rows[0].department_name ?? null,
          confirmedRead: ackRes.rows[0].confirmed_read,
          quizScore: ackRes.rows[0].quiz_score,
          quizPassed: ackRes.rows[0].quiz_passed,
          ipAddress: ackRes.rows[0].ip_address,
          proofHash: ackRes.rows[0].proof_hash,
          acknowledgedAt: new Date(ackRes.rows[0].acknowledged_at).toISOString(),
        }
      : null;

    return {
      ...this.mapSummary(row),
      versions,
      activeVersion: {
        ...targetVersion,
        steps,
        quizQuestions,
        myAcknowledgment,
      },
    };
  }

  async create(body: CreateTrainingBody, user: AuthenticatedUser): Promise<TrainingDetailDto> {
    if (!body.title || body.title.trim().length < 4) {
      throw new BadRequestException('Informe um título com ao menos 4 caracteres.');
    }
    if (!body.processName || body.processName.trim().length < 3) {
      throw new BadRequestException('Informe o processo ou prática relacionada.');
    }

    const trainingId = await this.db.transaction(async (tx) => {
      const code = await this.nextCode(tx);
      const tIns = await tx.query<any>(
        `INSERT INTO trainings (code, system_id, category_id, process_name, level, created_by_id)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [
          code,
          body.systemId || null,
          body.categoryId || null,
          body.processName.trim(),
          body.level || 'BASICO',
          user.id,
        ],
      );
      const tr = tIns.rows[0];

      const vIns = await tx.query<any>(
        `INSERT INTO training_versions (
          training_id, version_number, title, summary, status, changelog,
          quiz_required, min_quiz_score, author_id
        ) VALUES ($1, 1, $2, $3, 'RASCUNHO', 'Versão inicial', $4, $5, $6) RETURNING *`,
        [
          tr.id,
          body.title.trim(),
          (body.summary || '').trim(),
          Boolean(body.quizRequired),
          body.minQuizScore ?? 70,
          user.id,
        ],
      );

      await this.auditService.record(
        {
          entityType: 'TRAINING',
          entityId: tr.id,
          action: 'CREATE_TRAINING',
          newValues: {
            code: tr.code,
            title: vIns.rows[0].title,
            processName: tr.process_name,
            level: tr.level,
            versionId: vIns.rows[0].id,
          },
        },
        tx,
      );

      return tr.id as string;
    });

    return this.getById(trainingId, user);
  }

  async createNewVersion(
    trainingId: string,
    changelog: string,
    user: AuthenticatedUser,
  ): Promise<TrainingDetailDto> {
    const newVersionId = await this.db.transaction(async (tx) => {
      const lastRes = await tx.query<any>(
        `SELECT * FROM training_versions
         WHERE training_id = $1
         ORDER BY version_number DESC
         LIMIT 1`,
        [trainingId],
      );
      if (lastRes.rows.length === 0) {
        throw new NotFoundException('Treinamento não encontrado.');
      }
      const prev = lastRes.rows[0];
      const nextNum = prev.version_number + 1;

      const ins = await tx.query<any>(
        `INSERT INTO training_versions (
          training_id, version_number, title, summary, status, changelog,
          quiz_required, min_quiz_score, author_id
        ) VALUES ($1, $2, $3, $4, 'RASCUNHO', $5, $6, $7, $8) RETURNING *`,
        [
          trainingId,
          nextNum,
          prev.title,
          prev.summary,
          changelog?.trim() || `Revisão v${nextNum}`,
          prev.quiz_required,
          prev.min_quiz_score,
          user.id,
        ],
      );
      const nextVer = ins.rows[0];

      // Clona passos e quiz da versão anterior
      await tx.query(
        `INSERT INTO training_steps (
          training_version_id, step_order, title, content_html, content_plain,
          alert_box_text, alert_severity, video_url, image_attachment_id, image_highlights
        )
        SELECT $1, step_order, title, content_html, content_plain,
               alert_box_text, alert_severity, video_url, image_attachment_id, image_highlights
        FROM training_steps
        WHERE training_version_id = $2
        ORDER BY step_order ASC`,
        [nextVer.id, prev.id],
      );

      await tx.query(
        `INSERT INTO training_quiz_questions (
          training_version_id, question_order, question_text, options_json, correct_option_index
        )
        SELECT $1, question_order, question_text, options_json, correct_option_index
        FROM training_quiz_questions
        WHERE training_version_id = $2
        ORDER BY question_order ASC`,
        [nextVer.id, prev.id],
      );

      await tx.query(
        'UPDATE trainings SET updated_at = clock_timestamp() WHERE id = $1',
        [trainingId],
      );

      await this.auditService.record(
        {
          entityType: 'TRAINING_VERSION',
          entityId: nextVer.id,
          action: 'CREATE_VERSION',
          newValues: {
            trainingId,
            versionNumber: nextNum,
            clonedFromVersion: prev.version_number,
            changelog: nextVer.changelog,
          },
        },
        tx,
      );

      return nextVer.id as string;
    });

    return this.getById(trainingId, user, newVersionId);
  }

  async saveVersionContent(
    trainingId: string,
    versionId: string,
    body: SaveVersionContentBody,
    user: AuthenticatedUser,
  ): Promise<TrainingDetailDto> {
    await this.db.transaction(async (tx) => {
      const vRes = await tx.query<any>(
        'SELECT * FROM training_versions WHERE id = $1 AND training_id = $2 LIMIT 1',
        [versionId, trainingId],
      );
      if (vRes.rows.length === 0) {
        throw new NotFoundException('Versão de treinamento não encontrada.');
      }
      const ver = vRes.rows[0];
      if (ver.status === 'PUBLICADO' || ver.status === 'OBSOLETO') {
        throw new ConflictException(
          'Versões publicadas ou obsoletas são imutáveis. Crie uma nova versão para editar.',
        );
      }

      const nextTitle = body.title !== undefined ? body.title.trim() : ver.title;
      const nextSummary = body.summary !== undefined ? body.summary.trim() : ver.summary;
      const nextChangelog =
        body.changelog !== undefined ? body.changelog.trim() : ver.changelog;
      const nextQuizReq =
        body.quizRequired !== undefined ? Boolean(body.quizRequired) : ver.quiz_required;
      const nextMinScore =
        body.minQuizScore !== undefined ? Number(body.minQuizScore) : ver.min_quiz_score;

      await tx.query(
        `UPDATE training_versions
         SET title = $1, summary = $2, changelog = $3,
             quiz_required = $4, min_quiz_score = $5, updated_at = clock_timestamp()
         WHERE id = $6`,
        [nextTitle, nextSummary, nextChangelog, nextQuizReq, nextMinScore, versionId],
      );

      if (Array.isArray(body.steps)) {
        await tx.query('DELETE FROM training_steps WHERE training_version_id = $1', [
          versionId,
        ]);
        for (let i = 0; i < body.steps.length; i++) {
          const st = body.steps[i];
          const san = sanitizeRichText(st.contentHtml || '');
          await tx.query(
            `INSERT INTO training_steps (
              training_version_id, step_order, title, content_html, content_plain,
              alert_box_text, alert_severity, video_url, image_attachment_id, image_highlights
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`,
            [
              versionId,
              i + 1,
              (st.title || `Passo ${i + 1}`).trim(),
              san.html,
              san.plain,
              st.alertBoxText?.trim() || null,
              st.alertBoxText?.trim() ? st.alertSeverity || 'ATENCAO' : null,
              st.videoUrl?.trim() || null,
              st.imageAttachmentId || null,
              JSON.stringify(Array.isArray(st.imageHighlights) ? st.imageHighlights : []),
            ],
          );
        }
      }

      if (Array.isArray(body.quizQuestions)) {
        await tx.query(
          'DELETE FROM training_quiz_questions WHERE training_version_id = $1',
          [versionId],
        );
        for (let i = 0; i < body.quizQuestions.length; i++) {
          const q = body.quizQuestions[i];
          await tx.query(
            `INSERT INTO training_quiz_questions (
              training_version_id, question_order, question_text, options_json, correct_option_index
            ) VALUES ($1, $2, $3, $4::jsonb, $5)`,
            [
              versionId,
              i + 1,
              q.questionText.trim(),
              JSON.stringify(q.options || []),
              Number(q.correctOptionIndex || 0),
            ],
          );
        }
      }

      await tx.query(
        'UPDATE trainings SET updated_at = clock_timestamp() WHERE id = $1',
        [trainingId],
      );

      await this.auditService.record(
        {
          entityType: 'TRAINING_VERSION',
          entityId: versionId,
          action: 'UPDATE_DRAFT_STEPS',
          newValues: {
            trainingId,
            title: nextTitle,
            stepsCount: body.steps?.length,
            quizCount: body.quizQuestions?.length,
          },
        },
        tx,
      );
    });

    return this.getById(trainingId, user, versionId);
  }

  async appendScreenshotStep(
    trainingId: string,
    versionId: string,
    body: {
      title: string;
      contentHtml?: string;
      imageAttachmentId: string;
      imageHighlights?: ImageHighlightAnnotation[];
    },
    user: AuthenticatedUser,
  ): Promise<TrainingDetailDto> {
    await this.db.transaction(async (tx) => {
      const vRes = await tx.query<any>(
        'SELECT * FROM training_versions WHERE id = $1 AND training_id = $2 LIMIT 1',
        [versionId, trainingId],
      );
      if (vRes.rows.length === 0) {
        throw new NotFoundException('Versão não encontrada.');
      }
      if (vRes.rows[0].status === 'PUBLICADO' || vRes.rows[0].status === 'OBSOLETO') {
        throw new ConflictException(
          'Não é possível anexar passo em versão já publicada. Crie uma nova versão em rascunho.',
        );
      }

      const maxRes = await tx.query<{ next_order: number }>(
        'SELECT COALESCE(MAX(step_order), 0)::int + 1 AS next_order FROM training_steps WHERE training_version_id = $1',
        [versionId],
      );
      const san = sanitizeRichText(body.contentHtml || '<p>Captura enviada pela Extensão Chrome.</p>');

      await tx.query(
        `INSERT INTO training_steps (
          training_version_id, step_order, title, content_html, content_plain,
          image_attachment_id, image_highlights
        ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
        [
          versionId,
          maxRes.rows[0].next_order,
          body.title.trim(),
          san.html,
          san.plain,
          body.imageAttachmentId,
          JSON.stringify(body.imageHighlights || []),
        ],
      );

      await this.auditService.record(
        {
          entityType: 'TRAINING_VERSION',
          entityId: versionId,
          action: 'APPEND_STEP_SCREENSHOT',
          newValues: {
            trainingId,
            stepOrder: maxRes.rows[0].next_order,
            title: body.title,
            imageAttachmentId: body.imageAttachmentId,
          },
        },
        tx,
      );
    });

    return this.getById(trainingId, user, versionId);
  }

  async changeVersionStatus(
    trainingId: string,
    versionId: string,
    nextStatus: TrainingVersionStatus,
    user: AuthenticatedUser,
  ): Promise<TrainingDetailDto> {
    await this.db.transaction(async (tx) => {
      const vRes = await tx.query<any>(
        'SELECT * FROM training_versions WHERE id = $1 AND training_id = $2 LIMIT 1',
        [versionId, trainingId],
      );
      if (vRes.rows.length === 0) {
        throw new NotFoundException('Versão não encontrada.');
      }
      const ver = vRes.rows[0];

      if (ver.status === 'OBSOLETO') {
        throw new ConflictException('Versão obsoleta não pode mudar de status.');
      }

      if (nextStatus === 'PUBLICADO') {
        const stepsCountRes = await tx.query<{ c: string }>(
          'SELECT COUNT(*)::text AS c FROM training_steps WHERE training_version_id = $1',
          [versionId],
        );
        if (Number(stepsCountRes.rows[0]?.c || 0) === 0) {
          throw new BadRequestException(
            'Adicione pelo menos 1 passo ao tutorial antes de publicar.',
          );
        }

        // Marca versão publicada anterior como OBSOLETO
        await tx.query(
          `UPDATE training_versions
           SET status = 'OBSOLETO', updated_at = clock_timestamp()
           WHERE training_id = $1 AND status = 'PUBLICADO' AND id <> $2`,
          [trainingId, versionId],
        );

        await tx.query(
          `UPDATE training_versions
           SET status = 'PUBLICADO',
               reviewer_id = $1,
               published_at = clock_timestamp(),
               updated_at = clock_timestamp()
           WHERE id = $2`,
          [user.id, versionId],
        );

        await tx.query(
          `UPDATE trainings
           SET current_published_version_id = $1, updated_at = clock_timestamp()
           WHERE id = $2`,
          [versionId, trainingId],
        );
      } else if (nextStatus === 'OBSOLETO') {
        await tx.query(
          `UPDATE training_versions SET status = 'OBSOLETO', updated_at = clock_timestamp() WHERE id = $1`,
          [versionId],
        );
        await tx.query(
          `UPDATE trainings
           SET current_published_version_id = NULL, updated_at = clock_timestamp()
           WHERE id = $1 AND current_published_version_id = $2`,
          [trainingId, versionId],
        );
      } else {
        await tx.query(
          `UPDATE training_versions SET status = $1, updated_at = clock_timestamp() WHERE id = $2`,
          [nextStatus, versionId],
        );
      }

      await this.auditService.record(
        {
          entityType: 'TRAINING_VERSION',
          entityId: versionId,
          action: nextStatus === 'PUBLICADO' ? 'TRAINING_PUBLISH' : 'TRAINING_STATUS_CHANGE',
          previousValues: { status: ver.status },
          newValues: { status: nextStatus, versionNumber: ver.version_number, trainingId },
        },
        tx,
      );
    });

    return this.getById(trainingId, user, versionId);
  }

  async acknowledge(
    trainingId: string,
    versionId: string,
    body: { confirmedRead: boolean; quizAnswers?: number[] },
    user: AuthenticatedUser,
  ): Promise<TrainingAcknowledgmentDto> {
    if (!body.confirmedRead) {
      throw new BadRequestException(
        'É necessário marcar a declaração "Li e entendi" para confirmar o treinamento.',
      );
    }

    const vRes = await this.db.query<any>(
      'SELECT * FROM training_versions WHERE id = $1 AND training_id = $2 LIMIT 1',
      [versionId, trainingId],
    );
    if (vRes.rows.length === 0) {
      throw new NotFoundException('Versão de treinamento não encontrada.');
    }
    const ver = vRes.rows[0];
    if (ver.status !== 'PUBLICADO') {
      throw new BadRequestException(
        'Apenas a versão publicada vigente pode receber confirmação de leitura.',
      );
    }

    const existing = await this.db.query(
      'SELECT id FROM training_acknowledgments WHERE training_version_id = $1 AND user_id = $2',
      [versionId, user.id],
    );
    if (existing.rows.length > 0) {
      throw new ConflictException(
        'Você já registrou a confirmação "Li e entendi" para esta versão.',
      );
    }

    const questionsRes = await this.db.query<any>(
      'SELECT * FROM training_quiz_questions WHERE training_version_id = $1 ORDER BY question_order ASC',
      [versionId],
    );

    let quizScore: number | null = null;
    let quizPassed: boolean | null = null;

    if (questionsRes.rows.length > 0) {
      const answers = Array.isArray(body.quizAnswers) ? body.quizAnswers : [];
      if (ver.quiz_required && answers.length < questionsRes.rows.length) {
        throw new BadRequestException(
          'Responda todas as perguntas do mini quiz antes de confirmar a leitura.',
        );
      }
      if (answers.length > 0) {
        let correct = 0;
        questionsRes.rows.forEach((q, idx) => {
          if (Number(answers[idx]) === Number(q.correct_option_index)) {
            correct++;
          }
        });
        quizScore = Math.round((correct / questionsRes.rows.length) * 100);
        quizPassed = quizScore >= Number(ver.min_quiz_score || 70);
        if (ver.quiz_required && !quizPassed) {
          throw new BadRequestException(
            `Aproveitamento de ${quizScore}% abaixo do mínimo exigido (${ver.min_quiz_score}%). Revise o treinamento e tente novamente.`,
          );
        }
      }
    }

    const ctx = getCurrentAuditContext();

    return this.db.transaction(async (tx) => {
      const tsRes = await tx.query<{ ts: Date | string }>('SELECT clock_timestamp() AS ts');
      const ackAtIso = new Date(tsRes.rows[0].ts).toISOString();

      const proofHash = sha256Hex(
        JSON.stringify({
          trainingId,
          versionId,
          versionNumber: ver.version_number,
          userId: user.id,
          userEmail: user.email,
          quizScore,
          ipAddress: ctx.ipAddress,
          acknowledgedAt: ackAtIso,
        }),
      );

      const ins = await tx.query<any>(
        `INSERT INTO training_acknowledgments (
          training_version_id, user_id, confirmed_read, quiz_score, quiz_passed,
          ip_address, user_agent, proof_hash, acknowledged_at
        ) VALUES ($1, $2, true, $3, $4, $5, $6, $7, $8::timestamptz) RETURNING *`,
        [
          versionId,
          user.id,
          quizScore,
          quizPassed,
          ctx.ipAddress,
          ctx.userAgent,
          proofHash,
          ackAtIso,
        ],
      );

      await this.auditService.record(
        {
          entityType: 'TRAINING_ACK',
          entityId: ins.rows[0].id,
          action: 'TRAINING_ACK',
          newValues: {
            trainingId,
            trainingVersionId: versionId,
            versionNumber: ver.version_number,
            quizScore,
            quizPassed,
            proofHash,
          },
        },
        tx,
      );

      return {
        id: ins.rows[0].id,
        trainingVersionId: versionId,
        versionNumber: ver.version_number,
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        departmentName: null,
        confirmedRead: true,
        quizScore,
        quizPassed,
        ipAddress: ctx.ipAddress,
        proofHash,
        acknowledgedAt: ackAtIso,
      };
    });
  }

  async listAcknowledgments(trainingId: string): Promise<TrainingAcknowledgmentDto[]> {
    const res = await this.db.query<any>(
      `SELECT ta.*, tv.version_number, u.name AS user_name, u.email AS user_email, d.name AS department_name
       FROM training_acknowledgments ta
       JOIN training_versions tv ON tv.id = ta.training_version_id
       JOIN users u ON u.id = ta.user_id
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE tv.training_id = $1
       ORDER BY ta.acknowledged_at DESC`,
      [trainingId],
    );
    return res.rows.map((r) => ({
      id: r.id,
      trainingVersionId: r.training_version_id,
      versionNumber: r.version_number,
      userId: r.user_id,
      userName: r.user_name,
      userEmail: r.user_email,
      departmentName: r.department_name ?? null,
      confirmedRead: r.confirmed_read,
      quizScore: r.quiz_score,
      quizPassed: r.quiz_passed,
      ipAddress: r.ip_address,
      proofHash: r.proof_hash,
      acknowledgedAt: new Date(r.acknowledged_at).toISOString(),
    }));
  }

  async softDelete(id: string, reason: string, user: AuthenticatedUser) {
    if (!reason || reason.trim().length < 5) {
      throw new BadRequestException('Motivo obrigatório para exclusão lógica.');
    }
    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE trainings
         SET deleted_at = clock_timestamp(), deleted_by_id = $1, deletion_reason = $2
         WHERE id = $3`,
        [user.id, reason.trim(), id],
      );
      await this.auditService.record(
        {
          entityType: 'TRAINING',
          entityId: id,
          action: 'SOFT_DELETE',
          reason: reason.trim(),
        },
        tx,
      );
    });
    return { deleted: true };
  }

  private mapSummary(r: any): TrainingSummaryDto {
    return {
      id: r.id,
      code: r.code,
      systemId: r.system_id ?? null,
      systemName: r.system_name ?? null,
      categoryId: r.category_id ?? null,
      categoryName: r.category_name ?? null,
      processName: r.process_name,
      level: r.level,
      currentPublishedVersionId: r.current_published_version_id ?? null,
      latestVersionId: r.latest_version_id,
      latestVersionNumber: Number(r.latest_version_number),
      latestTitle: r.latest_title,
      latestSummary: r.latest_summary,
      latestStatus: r.latest_status,
      publishedVersionNumber: r.published_version_number
        ? Number(r.published_version_number)
        : null,
      publishedTitle: r.published_title ?? null,
      acknowledgmentsCount: Number(r.ack_count || 0),
      acknowledgedByMe: Boolean(r.ack_by_me),
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }
}

@ApiTags('Treinamentos e Tutoriais Versionados')
@ApiBearerAuth()
@Controller('trainings')
export class TrainingsController {
  constructor(
    @Inject(TrainingsService) private readonly trainingsService: TrainingsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Lista e busca treinamentos/tutoriais' })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('q') q?: string,
    @Query('systemId') systemId?: string,
    @Query('categoryId') categoryId?: string,
    @Query('level') level?: string,
    @Query('status') status?: string,
  ) {
    return this.trainingsService.list(user, { q, systemId, categoryId, level, status });
  }

  @Get('by-domain')
  @ApiOperation({
    summary:
      'Retorna sistema e treinamentos publicados relacionados ao domínio aberto na aba do Chrome',
  })
  findByDomain(
    @Query('hostname') hostname: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.trainingsService.findPublishedByDomain(hostname, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalhes do treinamento, versões, passos e quiz' })
  getById(
    @Param('id') id: string,
    @Query('versionId') versionId: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.trainingsService.getById(id, user, versionId);
  }

  @Post()
  @Roles('ADMIN', 'GESTOR')
  @ApiOperation({ summary: 'Cria novo treinamento e versão v1 em Rascunho' })
  create(@Body() body: CreateTrainingBody, @CurrentUser() user: AuthenticatedUser) {
    return this.trainingsService.create(body, user);
  }

  @Post(':id/versions')
  @Roles('ADMIN', 'GESTOR')
  @ApiOperation({ summary: 'Cria nova versão em Rascunho clonando a versão anterior' })
  createNewVersion(
    @Param('id') id: string,
    @Body() body: { changelog?: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.trainingsService.createNewVersion(id, body.changelog || '', user);
  }

  @Put(':id/versions/:versionId')
  @Roles('ADMIN', 'GESTOR')
  @ApiOperation({ summary: 'Salva passos, anotações visuais de print e quiz de um rascunho' })
  saveVersionContent(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() body: SaveVersionContentBody,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.trainingsService.saveVersionContent(id, versionId, body, user);
  }

  @Post(':id/versions/:versionId/steps/append-screenshot')
  @Roles('ADMIN', 'GESTOR')
  @ApiOperation({
    summary: 'Adiciona um novo passo com captura de tela (usado pela Extensão Chrome)',
  })
  appendScreenshotStep(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body()
    body: {
      title: string;
      contentHtml?: string;
      imageAttachmentId: string;
      imageHighlights?: ImageHighlightAnnotation[];
    },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.trainingsService.appendScreenshotStep(id, versionId, body, user);
  }

  @Post(':id/versions/:versionId/status')
  @Roles('ADMIN', 'GESTOR')
  @ApiOperation({
    summary: 'Transiciona status da versão (RASCUNHO -> EM_REVISAO -> PUBLICADO -> OBSOLETO)',
  })
  changeVersionStatus(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() body: { status: TrainingVersionStatus },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.trainingsService.changeVersionStatus(id, versionId, body.status, user);
  }

  @Post(':id/versions/:versionId/acknowledge')
  @Roles('ADMIN', 'GESTOR', 'FUNCIONARIO')
  @ApiOperation({
    summary: 'Registra confirmação probatória "Li e entendi" (+ mini quiz opcional)',
  })
  acknowledge(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() body: { confirmedRead: boolean; quizAnswers?: number[] },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.trainingsService.acknowledge(id, versionId, body, user);
  }

  @Get(':id/acknowledgments')
  @Roles('ADMIN', 'GESTOR', 'AUDITOR')
  @ApiOperation({ summary: 'Relatório nominal de comprovação de leitura por versão' })
  listAcknowledgments(@Param('id') id: string) {
    return this.trainingsService.listAcknowledgments(id);
  }

  @Delete(':id')
  @Roles('ADMIN', 'GESTOR')
  @ApiOperation({ summary: 'Exclusão lógica de treinamento com justificativa' })
  softDelete(
    @Param('id') id: string,
    @Body() body: { reason: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.trainingsService.softDelete(id, body.reason, user);
  }
}

@Module({
  controllers: [TrainingsController],
  providers: [TrainingsService],
  exports: [TrainingsService],
})
export class TrainingsModule {}
