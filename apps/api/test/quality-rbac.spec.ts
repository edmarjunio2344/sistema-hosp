import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/database/database.service';
import { SeedService } from '../src/database/seed.service';

describe('Qualidade (RNC) — Restrições do perfil Colaborador (somente abertura e acompanhamento)', () => {
  let app: INestApplication;
  let db: DatabaseService;
  let adminToken = '';
  let gestorToken = '';
  let funcToken = '';
  let funcId = '';
  let deptStiId = '';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.LOCAL_EMBEDDED = 'true';
    process.env.PGLITE_DATA_DIR = 'memory://';
    process.env.JWT_ACCESS_SECRET = 'test-quality-rbac-secret-2026-key';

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
    deptStiId = depts.rows.find((d) => d.code === 'STI')!.id;

    const login = async (email: string, password: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password });
      expect(res.status).toBe(200);
      return { token: res.body.accessToken as string, id: res.body.user.id as string };
    };

    ({ token: adminToken } = await login('admin@empresa.com.br', 'Admin@2026!'));
    ({ token: gestorToken } = await login('gestor@empresa.com.br', 'Gestor@2026!'));
    ({ token: funcToken, id: funcId } = await login('funcionario@empresa.com.br', 'Func@2026!'));
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('permite Colaborador abrir RNC (identificada ou anônima) e visualizar toda a evolução, mas bloqueia análise, edição de plano 5W2H e execução', async () => {
    // 0. Colaborador abre RNC identificada
    const openIdentifiedRes = await request(app.getHttpServer())
      .post('/api/v1/quality')
      .set('Authorization', `Bearer ${funcToken}`)
      .send({
        title: 'Ajuste necessário no fluxo de triagem',
        description: 'Identificada demora na emissão da etiqueta na recepção.',
        occurrenceLocation: 'Recepção Principal',
        isAnonymous: false,
      });
    expect(openIdentifiedRes.status).toBe(201);
    expect(openIdentifiedRes.body.isAnonymous).toBe(false);
    expect(openIdentifiedRes.body.reporterName).toBeTruthy();

    // 1. Colaborador abre RNC anônima
    const openRes = await request(app.getHttpServer())
      .post('/api/v1/quality')
      .set('Authorization', `Bearer ${funcToken}`)
      .send({
        title: 'Falha na identificação do paciente na triagem',
        description: 'Pulseira impressa sem data de nascimento durante o turno da manhã.',
        occurrenceLocation: 'Recepção Principal',
        isAnonymous: true,
      });
    expect(openRes.status).toBe(201);
    expect(openRes.body.isQualityMember).toBe(false);
    const rncId = openRes.body.id;

    // 2. Admin faz triagem e encaminha para STI (mesmo atribuindo responsável = colaboradora)
    const triageRes = await request(app.getHttpServer())
      .post(`/api/v1/quality/${rncId}/triage`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        classification: 'NAO_CONFORMIDADE',
        riskLevel: 'ALTO',
        immediateAction: 'Conferência manual imediata das pulseiras do turno.',
        targetDepartmentId: deptStiId,
        responsibleUserId: funcId,
      });
    expect(triageRes.status).toBe(201);

    // 3. Colaborador tenta enviar análise de causa raiz -> BLOQUEADO (403)
    const funcAnalysisRes = await request(app.getHttpServer())
      .post(`/api/v1/quality/${rncId}/analysis`)
      .set('Authorization', `Bearer ${funcToken}`)
      .send({
        rootCauseMethod: 'CINCO_PORQUES',
        rootCauseData: { whys: ['Impressora desconfigurada'] },
        rootCauseSummary: 'Modelo de etiqueta desatualizado.',
        actionPlans: [{ whatAction: 'Atualizar layout da etiqueta' }],
      });
    expect(funcAnalysisRes.status).toBe(403);

    // 4. Coordenador (GESTOR) preenche análise e plano 5W2H -> PERMITIDO (201)
    const gestorAnalysisRes = await request(app.getHttpServer())
      .post(`/api/v1/quality/${rncId}/analysis`)
      .set('Authorization', `Bearer ${gestorToken}`)
      .send({
        rootCauseMethod: 'CINCO_PORQUES',
        rootCauseData: { whys: ['Layout da etiqueta desatualizado'] },
        rootCauseSummary: 'Layout da impressora térmica sem campo de nascimento.',
        actionPlans: [{ whatAction: 'Atualizar layout da impressora térmica' }],
      });
    expect(gestorAnalysisRes.status).toBe(201);
    const actionPlanId = gestorAnalysisRes.body.actionPlans[0].id;

    // 5. Admin aprova plano -> etapa EM_EXECUCAO
    const valRes = await request(app.getHttpServer())
      .post(`/api/v1/quality/${rncId}/validate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APROVAR', validationNotes: 'Plano aprovado pela Qualidade.' });
    expect(valRes.status).toBe(201);

    // 6. Colaborador tenta alterar status da ação ou concluir execução -> BLOQUEADO (403)
    const funcActionRes = await request(app.getHttpServer())
      .patch(`/api/v1/quality/${rncId}/actions/${actionPlanId}`)
      .set('Authorization', `Bearer ${funcToken}`)
      .send({ status: 'CONCLUIDA' });
    expect(funcActionRes.status).toBe(403);

    const funcExecRes = await request(app.getHttpServer())
      .post(`/api/v1/quality/${rncId}/complete-execution`)
      .set('Authorization', `Bearer ${funcToken}`)
      .send({ executionNotes: 'Tentativa colaborador' });
    expect(funcExecRes.status).toBe(403);

    // 7. Colaborador PODE visualizar toda a evolução e os registros feitos pelos outros usuários
    const viewRes = await request(app.getHttpServer())
      .get(`/api/v1/quality/${rncId}`)
      .set('Authorization', `Bearer ${funcToken}`);
    expect(viewRes.status).toBe(200);
    expect(viewRes.body.stage).toBe('EM_EXECUCAO');
    expect(viewRes.body.rootCauseSummary).toContain('Layout da impressora');
    expect(viewRes.body.actionPlans).toHaveLength(1);
    expect(viewRes.body.timeline.length).toBeGreaterThanOrEqual(4);
  });

  it('emite sessão independente da Extensão Chrome via /auth/extension-session a partir do login Web', async () => {
    const extRes = await request(app.getHttpServer())
      .post('/api/v1/auth/extension-session')
      .set('Authorization', `Bearer ${funcToken}`)
      .send({});
    expect(extRes.status).toBe(200);
    expect(extRes.body.accessToken).toBeTruthy();
    expect(extRes.body.refreshToken).toBeTruthy();
    expect(extRes.body.user.id).toBe(funcId);

    // Token da extensão autentica /auth/me e renova via /auth/refresh de forma independente
    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${extRes.body.accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.id).toBe(funcId);

    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('X-Client-Surface', 'EXTENSION')
      .send({ refreshToken: extRes.body.refreshToken });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.accessToken).toBeTruthy();
    expect(refreshRes.body.refreshToken).toBe(extRes.body.refreshToken);

    // Mesmo após logout no Painel Web e múltiplas renovações, a extensão continua logada
    const webLogoutRes = await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${funcToken}`)
      .send({});
    expect(webLogoutRes.status).toBe(200);

    const secondRefreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('X-Client-Surface', 'EXTENSION')
      .send({ refreshToken: extRes.body.refreshToken });
    expect(secondRefreshRes.status).toBe(200);
    expect(secondRefreshRes.body.accessToken).toBeTruthy();
  });
});
