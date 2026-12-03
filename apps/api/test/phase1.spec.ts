import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import * as OTPAuth from 'otpauth';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/database/database.service';
import { SeedService } from '../src/database/seed.service';

describe('Fase 1 — Autenticação, RBAC, Demandas Imutáveis e Hash Chain de Auditoria', () => {
  let app: INestApplication;
  let db: DatabaseService;

  let adminToken = '';
  let gestorToken = '';
  let funcToken = '';
  let otherDeptFuncToken = '';
  let auditorToken = '';

  let deptTiId = '';
  let deptFinId = '';
  let createdDemandId = '';
  let firstCommentId = '';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.LOCAL_EMBEDDED = 'true';
    process.env.PGLITE_DATA_DIR = 'memory://';
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-2026-very-strong-key';

    app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    db = app.get(DatabaseService);
    const seeder = app.get(SeedService);
    await seeder.seedDemoForTests();

    const depts = await db.query<{ id: string; code: string }>(
      'SELECT id, code FROM departments',
    );
    expect(depts.rows.length).toBeGreaterThanOrEqual(19);
    deptTiId = depts.rows.find((d) => d.code === 'STI')!.id;
    deptFinId = depts.rows.find((d) => d.code === 'FAT')!.id;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('autentica os 4 perfis RBAC, bloqueia senha inválida e rotaciona Refresh Token', async () => {
    const badLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@empresa.com.br', password: 'WrongPassword!' });
    expect(badLogin.status).toBe(401);

    const loginUser = async (email: string, password: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password });
      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeTruthy();
      return res.body;
    };

    const adminSession = await loginUser('admin@empresa.com.br', 'Admin@2026!');
    adminToken = adminSession.accessToken;

    // Testa rotação de Refresh Token (reuso do refresh token antigo deve falhar)
    const oldRefresh = adminSession.refreshToken;
    const rotated = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldRefresh });
    expect(rotated.status).toBe(200);
    adminToken = rotated.body.accessToken;

    const replayAttempt = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldRefresh });
    expect(replayAttempt.status).toBe(401);

    gestorToken = (await loginUser('gestor@empresa.com.br', 'Gestor@2026!')).accessToken;
    funcToken = (await loginUser('funcionario@empresa.com.br', 'Func@2026!')).accessToken;
    otherDeptFuncToken = (
      await loginUser('ana.financeiro@empresa.com.br', 'Func@2026!')
    ).accessToken;
    auditorToken = (await loginUser('auditor@empresa.com.br', 'Auditor@2026!')).accessToken;
  });

  it('configura, valida e exige autenticação em dois fatores (2FA TOTP)', async () => {
    const setupRes = await request(app.getHttpServer())
      .post('/api/v1/auth/2fa/setup')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(setupRes.status).toBe(201);
    expect(setupRes.body.secret).toBeTruthy();
    expect(setupRes.body.qrCodeDataUrl).toContain('data:image/png;base64');

    const totp = new OTPAuth.TOTP({
      issuer: 'Registro de Demandas',
      label: 'admin@empresa.com.br',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(setupRes.body.secret),
    });

    const enableRes = await request(app.getHttpServer())
      .post('/api/v1/auth/2fa/enable')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: totp.generate() });
    expect(enableRes.status).toBe(201);
    expect(enableRes.body.recoveryCodes).toHaveLength(6);

    // Novo login agora deve exigir challenge 2FA
    const step1 = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@empresa.com.br', password: 'Admin@2026!' });
    expect(step1.status).toBe(200);
    expect(step1.body.requiresTwoFactor).toBe(true);
    expect(step1.body.accessToken).toBeUndefined();

    const step2 = await request(app.getHttpServer())
      .post('/api/v1/auth/2fa/verify')
      .send({
        challengeToken: step1.body.challengeToken,
        code: totp.generate(),
      });
    expect(step2.status).toBe(200);
    expect(step2.body.accessToken).toBeTruthy();
    adminToken = step2.body.accessToken;
  });

  it('impõe RBAC rigoroso: Auditor é 100% somente leitura nas entidades de negócio', async () => {
    const readDemands = await request(app.getHttpServer())
      .get('/api/v1/demands')
      .set('Authorization', `Bearer ${auditorToken}`);
    expect(readDemands.status).toBe(200);
    expect(readDemands.body.length).toBeGreaterThanOrEqual(4);

    const createAttempt = await request(app.getHttpServer())
      .post('/api/v1/demands')
      .set('Authorization', `Bearer ${auditorToken}`)
      .send({
        title: 'Tentativa indevida pelo auditor',
        descriptionHtml: '<p>Teste</p>',
        originChannel: 'EMAIL',
        originEvidence: 'E-mail teste auditoria',
        priority: 'BAIXA',
        departmentId: deptTiId,
      });
    expect(createAttempt.status).toBe(403);
  });

  it('cria demandas com sequencial único, sanitiza XSS e isola visibilidade por setor para funcionários', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/demands')
      .set('Authorization', `Bearer ${funcToken}`)
      .send({
        title: 'Parametrização de certificado digital A1 no faturamento',
        descriptionHtml:
          '<p>Atualizar certificado vencendo.<script>window.hacked=true</script></p>',
        originChannel: 'CHAMADO',
        originEvidence: 'Chamado interno #9910 aberto pela equipe fiscal às 10:05',
        priority: 'ALTA',
        departmentId: deptTiId,
        tags: ['Certificado', 'NFE'],
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.code).toMatch(/^INF-\d{4}-0006$/);
    expect(createRes.body.descriptionHtml).not.toContain('<script>');
    expect(createRes.body.tags).toEqual(['certificado', 'nfe']);
    createdDemandId = createRes.body.id;

    // Colaboradora de outro setor NÃO pode visualizar nem editar registro de setor não liberado (403)
    const crossDeptRead = await request(app.getHttpServer())
      .get(`/api/v1/demands/${createdDemandId}`)
      .set('Authorization', `Bearer ${otherDeptFuncToken}`);
    expect(crossDeptRead.status).toBe(403);

    const crossDeptEdit = await request(app.getHttpServer())
      .patch(`/api/v1/demands/${createdDemandId}`)
      .set('Authorization', `Bearer ${otherDeptFuncToken}`)
      .send({ title: 'Tentativa de edição por terceiro' });
    expect(crossDeptEdit.status).toBe(403);

    // Admin libera acesso ao setor STI à parte para ana.financeiro e ela passa a visualizar (200)
    const usersList = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`);
    const ana = usersList.body.find((u: any) => u.email === 'ana.financeiro@empresa.com.br');
    expect(ana).toBeTruthy();

    const grantRes = await request(app.getHttpServer())
      .put(`/api/v1/users/${ana.id}/departments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ departmentIds: [deptTiId] });
    expect(grantRes.status).toBe(200);
    expect(grantRes.body.allowedDepartmentIds).toContain(deptTiId);

    const grantedRead = await request(app.getHttpServer())
      .get(`/api/v1/demands/${createdDemandId}`)
      .set('Authorization', `Bearer ${otherDeptFuncToken}`);
    expect(grantedRead.status).toBe(200);

    // Coordenador (GESTOR) gera link de convite e novo colaborador cria conta
    const invRes = await request(app.getHttpServer())
      .post('/api/v1/users/invites')
      .set('Authorization', `Bearer ${gestorToken}`)
      .send({ maxUses: 5, expiresInDays: 3 });
    expect(invRes.status).toBe(201);
    expect(invRes.body.token).toBeTruthy();

    const invInfo = await request(app.getHttpServer()).get(
      `/api/v1/auth/invites/${invRes.body.token}`,
    );
    expect(invInfo.status).toBe(200);
    expect(invInfo.body.valid).toBe(true);

    const acceptRes = await request(app.getHttpServer())
      .post(`/api/v1/auth/invites/${invRes.body.token}/accept`)
      .send({
        name: 'Novo Colaborador Convidado',
        email: 'convidado@empresa.com.br',
        password: 'Convite@2026!',
      });
    expect(acceptRes.status).toBe(201);
    expect(acceptRes.body.accessToken).toBeTruthy();
    expect(acceptRes.body.user.role).toBe('FUNCIONARIO');

    // Auditor enxerga todas as áreas
    const auditorRead = await request(app.getHttpServer())
      .get(`/api/v1/demands/${createdDemandId}`)
      .set('Authorization', `Bearer ${auditorToken}`);
    expect(auditorRead.status).toBe(200);
  });

  it('mantém comentários imutáveis, permite retificação referenciada e preenche conclusão pelo servidor', async () => {
    const c1 = await request(app.getHttpServer())
      .post(`/api/v1/demands/${createdDemandId}/comments`)
      .set('Authorization', `Bearer ${funcToken}`)
      .send({ contentHtml: '<p>Certificado vence no dia 28/11.</p>' });
    expect(c1.status).toBe(201);
    firstCommentId = c1.body.id;

    // Retificação referenciando o comentário original
    const c2 = await request(app.getHttpServer())
      .post(`/api/v1/demands/${createdDemandId}/comments`)
      .set('Authorization', `Bearer ${funcToken}`)
      .send({
        contentHtml: '<p>Correção: o vencimento exato é 29/11 às 23:59.</p>',
        correctsCommentId: firstCommentId,
      });
    expect(c2.status).toBe(201);
    expect(c2.body.eventType).toBe('CORRECTION');
    expect(c2.body.correctsCommentId).toBe(firstCommentId);

    // Conclui a demanda e confere carimbo do servidor
    const statusRes = await request(app.getHttpServer())
      .post(`/api/v1/demands/${createdDemandId}/status`)
      .set('Authorization', `Bearer ${funcToken}`)
      .send({
        status: 'CONCLUIDA',
        note: 'Certificado renovado e testado na SEFAZ.',
      });
    expect(statusRes.status).toBe(201);
    expect(statusRes.body.completedAt).toBeTruthy();

    const originalComment = statusRes.body.comments.find(
      (c: any) => c.id === firstCommentId,
    );
    expect(originalComment.contentPlain).toContain('28/11');
    expect(originalComment.correctedByIds).toContain(c2.body.id);
  });

  it('impõe regras de Legal Hold, Soft Delete justificado e bloqueia deleção física por trigger no SGBD', async () => {
    // Funcionário comum não pode fazer soft delete
    const funcDel = await request(app.getHttpServer())
      .delete(`/api/v1/demands/${createdDemandId}`)
      .set('Authorization', `Bearer ${funcToken}`)
      .send({ reason: 'Tentativa por funcionário comum sem permissão.' });
    expect(funcDel.status).toBe(403);

    // Admin ativa Legal Hold (bloqueio de auditoria)
    const holdOn = await request(app.getHttpServer())
      .patch(`/api/v1/demands/${createdDemandId}/audit-hold`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        underAuditHold: true,
        reason: 'Demanda em análise pela auditoria fiscal anual.',
      });
    expect(holdOn.status).toBe(200);
    expect(holdOn.body.underAuditHold).toBe(true);

    // Gestor tenta soft delete com Legal Hold ativo -> bloqueado (409)
    const blockedDel = await request(app.getHttpServer())
      .delete(`/api/v1/demands/${createdDemandId}`)
      .set('Authorization', `Bearer ${gestorToken}`)
      .send({ reason: 'Tentando excluir demanda sob bloqueio de auditoria.' });
    expect(blockedDel.status).toBe(409);

    // Admin libera Legal Hold e Gestor executa Soft Delete válido
    await request(app.getHttpServer())
      .patch(`/api/v1/demands/${createdDemandId}/audit-hold`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ underAuditHold: false, reason: 'Conferência fiscal encerrada.' });

    const validSoftDel = await request(app.getHttpServer())
      .delete(`/api/v1/demands/${createdDemandId}`)
      .set('Authorization', `Bearer ${gestorToken}`)
      .send({ reason: 'Registro substituído pelo processo unificado da matriz.' });
    expect(validSoftDel.status).toBe(200);

    // Tentativa direta de DELETE físico ou UPDATE em tabela append-only no PostgreSQL deve falhar nos triggers
    await expect(
      db.query('DELETE FROM demands WHERE id = $1', [createdDemandId]),
    ).rejects.toThrow(/Exclusão física proibida/);

    await expect(
      db.query('UPDATE demand_comments SET content_plain = $1 WHERE id = $2', [
        'Fraude',
        firstCommentId,
      ]),
    ).rejects.toThrow(/append-only/);

    await expect(
      db.query('UPDATE audit_logs SET reason = $1 WHERE seq_id = 1', ['Fraude']),
    ).rejects.toThrow(/append-only/);
  });

  it('valida 100% do Hash Chain e detecta imediatamente adulteração ou deleção manual no banco', async () => {
    // 1. Em estado normal, toda a cadeia gerada nos testes deve ser matematicamente íntegra
    const cleanCheck = await request(app.getHttpServer())
      .post('/api/v1/audit/verify-integrity')
      .set('Authorization', `Bearer ${auditorToken}`)
      .send({});
    expect(cleanCheck.status).toBe(201);
    expect(cleanCheck.body.valid).toBe(true);
    expect(cleanCheck.body.totalEntriesChecked).toBeGreaterThan(15);
    expect(cleanCheck.body.issues).toHaveLength(0);

    // 2. Simula ataque de superusuário/DBA desativando trigger para adulterar um registro antigo
    await db.execRaw(`
      ALTER TABLE audit_logs DISABLE TRIGGER trg_immutable_audit_logs;
      UPDATE audit_logs SET new_values = '{"adulterado": true}'::jsonb WHERE seq_id = 5;
      DELETE FROM audit_logs WHERE seq_id = 8;
      ALTER TABLE audit_logs ENABLE TRIGGER trg_immutable_audit_logs;
    `);

    const tamperedCheck = await request(app.getHttpServer())
      .post('/api/v1/audit/verify-integrity')
      .set('Authorization', `Bearer ${auditorToken}`)
      .send({});

    expect(tamperedCheck.status).toBe(201);
    expect(tamperedCheck.body.valid).toBe(false);

    const issueTypes = tamperedCheck.body.issues.map((i: any) => i.issueType);
    expect(issueTypes).toContain('ENTRY_HASH_TAMPERED');
    expect(issueTypes).toContain('SEQUENCE_GAP');
    expect(issueTypes).toContain('PREV_HASH_MISMATCH');

    const tamperedSeq5 = tamperedCheck.body.issues.find(
      (i: any) => i.seqId === 5 && i.issueType === 'ENTRY_HASH_TAMPERED',
    );
    expect(tamperedSeq5).toBeTruthy();
  });
});
