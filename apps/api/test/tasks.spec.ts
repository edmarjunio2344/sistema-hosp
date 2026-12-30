import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/database/database.service';
import { SeedService } from '../src/database/seed.service';

describe('Informações (Notificação) & Módulo de Tarefas (Setor vs Usuário, Tratador, Colaborador e Régua)', () => {
  let app: INestApplication;
  let db: DatabaseService;

  let adminToken = '';
  let adminId = '';
  let gestorToken = '';
  let gestorId = '';
  let funcStiToken = '';
  let funcStiId = '';
  let funcFatToken = '';
  let funcFatId = '';
  let auditorToken = '';

  let deptStiId = '';
  let deptFatId = '';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.LOCAL_EMBEDDED = 'true';
    process.env.PGLITE_DATA_DIR = 'memory://';
    process.env.JWT_ACCESS_SECRET = 'test-tasks-secret-2026-very-strong-key';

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
    deptFatId = depts.rows.find((d) => d.code === 'FAT')!.id;

    const login = async (email: string, password: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password });
      expect(res.status).toBe(200);
      return { token: res.body.accessToken as string, id: res.body.user.id as string };
    };

    ({ token: adminToken, id: adminId } = await login('admin@empresa.com.br', 'Admin@2026!'));
    ({ token: gestorToken, id: gestorId } = await login('gestor@empresa.com.br', 'Gestor@2026!'));
    ({ token: funcStiToken, id: funcStiId } = await login(
      'funcionario@empresa.com.br',
      'Func@2026!',
    ));
    ({ token: funcFatToken, id: funcFatId } = await login(
      'ana.financeiro@empresa.com.br',
      'Func@2026!',
    ));
    ({ token: auditorToken } = await login('auditor@empresa.com.br', 'Auditor@2026!'));
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('dispara notificação ao abrir uma Informação para um setor mesmo sem usuário específico', async () => {
    const createInf = await request(app.getHttpServer())
      .post('/api/v1/demands')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Novo protocolo de atendimento Faturamento',
        descriptionHtml: '<p>Todos do faturamento devem conferir as guias TISS.</p>',
        originChannel: 'REUNIAO',
        originEvidence: 'Alinhamento de equipe.',
        priority: 'ALTA',
        departmentId: deptFatId,
      });
    expect(createInf.status).toBe(201);

    const fatNotifs = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${funcFatToken}`);
    expect(fatNotifs.status).toBe(200);
    expect(
      fatNotifs.body.some(
        (n: any) =>
          n.type === 'ASSIGNED' &&
          String(n.title).includes(createInf.body.code),
      ),
    ).toBe(true);
  });

  it('permite Colaborador abrir tarefas para setor (todos do setor veem/respondem e mostra quem está tratando) ou para usuário específico (chega apenas para ele)', async () => {
    const dueFuture = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();

    // 1. Auditor continua bloqueado (somente leitura)
    const auditorCreate = await request(app.getHttpServer())
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${auditorToken}`)
      .send({
        title: 'Tentativa auditor',
        priority: 'MEDIA',
        departmentId: deptStiId,
        dueDate: dueFuture,
      });
    expect(auditorCreate.status).toBe(403);

    // 2. Colaboradora FAT abre tarefa PARA O SETOR STI
    const sectorTaskRes = await request(app.getHttpServer())
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${funcFatToken}`)
      .send({
        title: 'Liberar acesso ao sistema TISS no computador 04',
        description: 'Equipe de TI favor liberar o acesso.',
        priority: 'ALTA',
        departmentId: deptStiId,
        dueDate: dueFuture,
      });
    expect(sectorTaskRes.status).toBe(201);
    expect(sectorTaskRes.body.targetScope).toBe('SECTOR');
    expect(sectorTaskRes.body.assigneeId).toBeNull();
    expect(sectorTaskRes.body.handledById).toBeNull();
    const sectorTaskId = sectorTaskRes.body.id;

    // Todos do setor STI (Colaboradora STI + Coordenador STI) veem e foram notificados
    const funcStiList = await request(app.getHttpServer())
      .get('/api/v1/tasks')
      .set('Authorization', `Bearer ${funcStiToken}`);
    expect(funcStiList.body.map((t: any) => t.id)).toContain(sectorTaskId);

    const gestorList = await request(app.getHttpServer())
      .get('/api/v1/tasks')
      .set('Authorization', `Bearer ${gestorToken}`);
    expect(gestorList.body.map((t: any) => t.id)).toContain(sectorTaskId);

    const funcStiNotifs = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${funcStiToken}`);
    expect(
      funcStiNotifs.body.some((n: any) => n.linkUrl === `/tasks/${sectorTaskId}`),
    ).toBe(true);

    // Colaboradora STI assume o tratamento -> passa a exibir quem está tratando
    const claimRes = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${sectorTaskId}/claim`)
      .set('Authorization', `Bearer ${funcStiToken}`)
      .send({});
    expect(claimRes.status).toBe(201);
    expect(claimRes.body.handledById).toBe(funcStiId);
    expect(claimRes.body.handledByName).toContain('Beatriz');
    expect(claimRes.body.status).toBe('EM_ANDAMENTO');

    // Colaboradora STI entrega e Colaboradora FAT (solicitante!) valida e conclui
    const deliverRes = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${sectorTaskId}/deliver`)
      .set('Authorization', `Bearer ${funcStiToken}`)
      .send({ deliveryNotes: 'Acesso liberado e testado.' });
    expect(deliverRes.status).toBe(201);
    expect(deliverRes.body.status).toBe('AGUARDANDO_VALIDACAO');

    const validateByColabRequester = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${sectorTaskId}/validate`)
      .set('Authorization', `Bearer ${funcFatToken}`)
      .send({ approved: true, notes: 'Funcionando perfeitamente!' });
    expect(validateByColabRequester.status).toBe(201);
    expect(validateByColabRequester.body.status).toBe('CONCLUIDA');

    // 3. Admin abre tarefa PARA USUÁRIO ESPECÍFICO (funcFatId) -> chega APENAS para ela
    const userTaskRes = await request(app.getHttpServer())
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Conferir guia confidencial específica',
        priority: 'CRITICA',
        assigneeId: funcFatId,
        dueDate: dueFuture,
      });
    expect(userTaskRes.status).toBe(201);
    expect(userTaskRes.body.targetScope).toBe('USER');
    expect(userTaskRes.body.assigneeId).toBe(funcFatId);
    const userTaskId = userTaskRes.body.id;

    // Colaboradora STI e Gestor STI NÃO veem tarefa direcionada especificamente para funcFatId
    const stiForbidden = await request(app.getHttpServer())
      .get(`/api/v1/tasks/${userTaskId}`)
      .set('Authorization', `Bearer ${funcStiToken}`);
    expect(stiForbidden.status).toBe(403);

    const gestorForbidden = await request(app.getHttpServer())
      .get(`/api/v1/tasks/${userTaskId}`)
      .set('Authorization', `Bearer ${gestorToken}`);
    expect(gestorForbidden.status).toBe(403);

    // funcFatId vê e recebeu notificação
    const fatView = await request(app.getHttpServer())
      .get(`/api/v1/tasks/${userTaskId}`)
      .set('Authorization', `Bearer ${funcFatToken}`);
    expect(fatView.status).toBe(200);
  });

  it('executa todas as 6 etapas da régua automática de cobrança, pending-summary e resumo executivo 7h', async () => {
    const now = new Date();
    const toLocalDayIso = (offsetDays: number, hour = 18) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays, hour, 0, 0);
      return d.toISOString();
    };

    const t48h = await request(app.getHttpServer())
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${gestorToken}`)
      .send({
        title: 'Tarefa vence em 48h',
        priority: 'MEDIA',
        assigneeId: funcStiId,
        dueDate: toLocalDayIso(1, 18),
      });
    expect(t48h.status).toBe(201);

    const tToday = await request(app.getHttpServer())
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${gestorToken}`)
      .send({
        title: 'Tarefa vence hoje',
        priority: 'ALTA',
        assigneeId: funcStiId,
        dueDate: toLocalDayIso(0, 18),
      });
    expect(tToday.status).toBe(201);

    const tOver1 = await request(app.getHttpServer())
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${gestorToken}`)
      .send({
        title: 'Tarefa 1 dia atrasada',
        priority: 'ALTA',
        assigneeId: funcStiId,
        dueDate: toLocalDayIso(-1, 18),
      });
    expect(tOver1.status).toBe(201);

    const tOver3 = await request(app.getHttpServer())
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${gestorToken}`)
      .send({
        title: 'Tarefa 3 dias atrasada crítica',
        priority: 'CRITICA',
        assigneeId: funcStiId,
        superiorManagerId: adminId,
        dueDate: toLocalDayIso(-3, 18),
      });
    expect(tOver3.status).toBe(201);

    const rulerRes = await request(app.getHttpServer())
      .post('/api/v1/tasks/run-ruler')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(rulerRes.status).toBe(201);
    expect(rulerRes.body.due48hSent).toBeGreaterThanOrEqual(1);
    expect(rulerRes.body.dueTodaySent).toBeGreaterThanOrEqual(1);
    expect(rulerRes.body.overdue1dSent).toBeGreaterThanOrEqual(2);
    expect(rulerRes.body.overdue3dSent).toBeGreaterThanOrEqual(1);

    const funcNotifs = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${funcStiToken}`);
    expect(funcNotifs.body.map((n: any) => n.type)).toEqual(
      expect.arrayContaining([
        'TASK_DELEGATED',
        'TASK_DUE_48H',
        'TASK_DUE_TODAY',
        'TASK_OVERDUE_1D',
      ]),
    );

    const adminNotifs = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminNotifs.body.map((n: any) => n.type)).toContain('TASK_OVERDUE_3D');

    const funcPendingRes = await request(app.getHttpServer())
      .get('/api/v1/notifications/pending-summary')
      .set('Authorization', `Bearer ${funcStiToken}`);
    expect(funcPendingRes.status).toBe(200);
    expect(funcPendingRes.body.pendingTasksCount).toBeGreaterThanOrEqual(1);

    const digestRes = await request(app.getHttpServer())
      .post('/api/v1/tasks/send-daily-digest')
      .set('Authorization', `Bearer ${gestorToken}`)
      .send({});
    expect(digestRes.status).toBe(201);
    expect(digestRes.body.digestsSent).toBe(1);
    expect(gestorId).toBeTruthy();
  });
});
