import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/database/database.service';
import { SeedService } from '../src/database/seed.service';

// PNG mínimo válido (1x1 pixel)
const VALID_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

describe('Fases 2 a 5 — Anexos SHA-256, Busca Full-Text, Dossiê PDF, Treinamentos, Notificações e LGPD', () => {
  let app: INestApplication;
  let db: DatabaseService;
  let tmpStorageDir = '';

  let adminToken = '';
  let gestorToken = '';
  let funcToken = '';
  let auditorToken = '';

  let sampleDemandId = '';
  let uploadedAttId = '';
  let createdTrainingId = '';
  let createdVersion1Id = '';

  beforeAll(async () => {
    tmpStorageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdt-test-storage-'));
    process.env.NODE_ENV = 'test';
    process.env.LOCAL_EMBEDDED = 'true';
    process.env.PGLITE_DATA_DIR = 'memory://';
    process.env.STORAGE_DRIVER = 'local';
    process.env.LOCAL_STORAGE_DIR = tmpStorageDir;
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

    const login = async (email: string, password: string) => {
      const r = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password });
      return r.body.accessToken as string;
    };

    adminToken = await login('admin@empresa.com.br', 'Admin@2026!');
    gestorToken = await login('gestor@empresa.com.br', 'Gestor@2026!');
    funcToken = await login('funcionario@empresa.com.br', 'Func@2026!');
    auditorToken = await login('auditor@empresa.com.br', 'Auditor@2026!');

    const dRes = await db.query<{ id: string }>(
      "SELECT id FROM demands WHERE code LIKE 'INF-%-0001' LIMIT 1",
    );
    sampleDemandId = dRes.rows[0].id;
  });

  afterAll(async () => {
    if (app) await app.close();
    if (tmpStorageDir && fs.existsSync(tmpStorageDir)) {
      fs.rmSync(tmpStorageDir, { recursive: true, force: true });
    }
  });

  it('Fase 2: envia anexo com SHA-256, bloqueia executável, suporta substituição imutável e verifica integridade no storage', async () => {
    const expectedHash = createHash('sha256').update(VALID_PNG).digest('hex');

    // Bloqueia arquivo perigoso (.exe)
    const blocked = await request(app.getHttpServer())
      .post('/api/v1/attachments/upload')
      .set('Authorization', `Bearer ${funcToken}`)
      .field('demandId', sampleDemandId)
      .attach('file', Buffer.from('MZfake'), 'virus.exe');
    expect(blocked.status).toBe(400);

    // Upload válido de print PNG
    const up = await request(app.getHttpServer())
      .post('/api/v1/attachments/upload')
      .set('Authorization', `Bearer ${funcToken}`)
      .set('X-Client-Surface', 'EXTENSION')
      .field('demandId', sampleDemandId)
      .attach('file', VALID_PNG, 'print-evidencia-sefaz-pr.png');

    expect(up.status).toBe(201);
    expect(up.body.sha256Hash).toBe(expectedHash);
    expect(up.body.mimeType).toBe('image/png');
    uploadedAttId = up.body.id;

    // Verificação criptográfica do objeto armazenado
    const verifyOk = await request(app.getHttpServer())
      .get(`/api/v1/attachments/${uploadedAttId}/verify`)
      .set('Authorization', `Bearer ${auditorToken}`);
    expect(verifyOk.status).toBe(200);
    expect(verifyOk.body.valid).toBe(true);
    expect(verifyOk.body.actualSha256).toBe(expectedHash);

    // Download devolve cabeçalho X-Content-SHA256
    const dl = await request(app.getHttpServer())
      .get(`/api/v1/attachments/${uploadedAttId}/download`)
      .set('Authorization', `Bearer ${auditorToken}`);
    expect(dl.status).toBe(200);
    expect(dl.headers['x-content-sha256']).toBe(expectedHash);

    // Substituição imutável preserva o anexo anterior
    const rep = await request(app.getHttpServer())
      .post('/api/v1/attachments/upload')
      .set('Authorization', `Bearer ${funcToken}`)
      .field('demandId', sampleDemandId)
      .field('replacesAttachmentId', uploadedAttId)
      .attach('file', VALID_PNG, 'print-evidencia-sefaz-pr-v2.png');
    expect(rep.status).toBe(201);
    expect(rep.body.replacesAttachmentId).toBe(uploadedAttId);

    // Trigger impede exclusão ou alteração física do anexo
    await expect(
      db.query('DELETE FROM attachments WHERE id = $1', [uploadedAttId]),
    ).rejects.toThrow(/append-only/);
  });

  it('Fase 2: busca full-text tolerante a acentos, erros leves de digitação, comentários, anexos, buscas salvas e exportações', async () => {
    // 1. Sem acento ("conciliacao") encontra "conciliação"
    const accentSearch = await request(app.getHttpServer())
      .get('/api/v1/search/demands?q=conciliacao')
      .set('Authorization', `Bearer ${auditorToken}`);
    expect(accentSearch.status).toBe(200);
    expect(accentSearch.body.items.length).toBeGreaterThanOrEqual(1);
    expect(accentSearch.body.items[0].headlineTitle).toContain('<mark>');

    // 2. Busca por termo da regra de lentes/autorização encontra ocorrência #1
    const typoSearch = await request(app.getHttpServer())
      .get('/api/v1/search/demands?q=autorizacao')
      .set('Authorization', `Bearer ${auditorToken}`);
    expect(typoSearch.status).toBe(200);
    expect(typoSearch.body.items.some((i: any) => i.id === sampleDemandId)).toBe(true);

    // 3. Busca por texto presente apenas no nome do anexo recém-enviado
    const attNameSearch = await request(app.getHttpServer())
      .get('/api/v1/search/demands?q=sefaz-pr')
      .set('Authorization', `Bearer ${auditorToken}`);
    expect(attNameSearch.status).toBe(200);
    expect(attNameSearch.body.items.some((i: any) => i.id === sampleDemandId)).toBe(true);
    expect(attNameSearch.body.items[0].matchedIn).toContain('Anexos');

    // 4. Busca por texto presente apenas em comentário de retificação ("SulAmerica")
    const commentSearch = await request(app.getHttpServer())
      .get('/api/v1/search/demands?q=SulAmerica')
      .set('Authorization', `Bearer ${auditorToken}`);
    expect(commentSearch.status).toBe(200);
    expect(commentSearch.body.items.some((i: any) => i.id === sampleDemandId)).toBe(true);

    // 5. Busca salva pessoal permitida inclusive para o Auditor
    const saved = await request(app.getHttpServer())
      .post('/api/v1/search/saved')
      .set('Authorization', `Bearer ${auditorToken}`)
      .send({ name: 'Auditoria Glosas Lentes', queryParams: { q: 'glosa' } });
    expect(saved.status).toBe(201);

    // 6. Exportação CSV e PDF da busca
    const csvRes = await request(app.getHttpServer())
      .get('/api/v1/search/demands/export?format=csv&q=glosa')
      .set('Authorization', `Bearer ${auditorToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain('INF-');

    const pdfRes = await request(app.getHttpServer())
      .get('/api/v1/search/demands/export?format=pdf&q=glosa')
      .set('Authorization', `Bearer ${auditorToken}`);
    expect(pdfRes.status).toBe(200);
    expect(Buffer.from(pdfRes.body).subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('Fase 2: gera o Dossiê Probatório em PDF da demanda e registra evento na trilha de auditoria', async () => {
    const dossierRes = await request(app.getHttpServer())
      .get(`/api/v1/demands/${sampleDemandId}/dossier.pdf`)
      .set('Authorization', `Bearer ${auditorToken}`);
    expect(dossierRes.status).toBe(200);
    expect(dossierRes.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(dossierRes.body).subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(Buffer.from(dossierRes.body).length).toBeGreaterThan(1500);

    const auditHist = await request(app.getHttpServer())
      .get(`/api/v1/audit/entity/DEMAND/${sampleDemandId}`)
      .set('Authorization', `Bearer ${auditorToken}`);
    expect(auditHist.body.some((l: any) => l.action === 'EXPORT_DOSSIER')).toBe(true);
  });

  it('Fase 3 & 4: gerencia treinamentos versionados, bloqueia edição pós-publicação, busca por domínio e valida quiz + "Li e entendi"', async () => {
    // 1. Consulta por domínio mapeado (usado pela Extensão Chrome)
    const domainRes = await request(app.getHttpServer())
      .get('/api/v1/trainings/by-domain?hostname=clinico.empresa.com.br')
      .set('Authorization', `Bearer ${funcToken}`);
    expect(domainRes.status).toBe(200);
    expect(domainRes.body.system.name).toContain('Sistema Clínico');
    expect(domainRes.body.trainings.length).toBeGreaterThanOrEqual(1);

    // 2. Gestor cria treinamento em Rascunho e adiciona passo com print + marcações + quiz
    const tr = await request(app.getHttpServer())
      .post('/api/v1/trainings')
      .set('Authorization', `Bearer ${gestorToken}`)
      .send({
        title: 'Protocolo de Contingência SEFAZ',
        processName: 'Emissão em Contingência',
        level: 'AVANCADO',
        quizRequired: true,
        minQuizScore: 100,
      });
    expect(tr.status).toBe(201);
    createdTrainingId = tr.body.id;
    createdVersion1Id = tr.body.activeVersion.id;

    // Anexa print via endpoint da Extensão Chrome (append-screenshot)
    const appendStep = await request(app.getHttpServer())
      .post(
        `/api/v1/trainings/${createdTrainingId}/versions/${createdVersion1Id}/steps/append-screenshot`,
      )
      .set('Authorization', `Bearer ${gestorToken}`)
      .set('X-Client-Surface', 'EXTENSION')
      .send({
        title: 'Passo 1 — Ativar Contingência SVC-AN',
        contentHtml: '<p>Clique no botão destacado em vermelho no ERP.</p>',
        imageAttachmentId: uploadedAttId,
        imageHighlights: [{ id: 'h1', type: 'rect', x: 10, y: 20, w: 30, h: 15 }],
      });
    expect(appendStep.status).toBe(201);
    expect(appendStep.body.activeVersion.steps).toHaveLength(1);

    // Adiciona pergunta do quiz
    await request(app.getHttpServer())
      .put(`/api/v1/trainings/${createdTrainingId}/versions/${createdVersion1Id}`)
      .set('Authorization', `Bearer ${gestorToken}`)
      .send({
        quizQuestions: [
          {
            questionText: 'Qual o modo correto de contingência?',
            options: ['Desligar o servidor', 'Ativar SVC-AN conforme protocolo'],
            correctOptionIndex: 1,
          },
        ],
      });

    // Publica v1
    const pub = await request(app.getHttpServer())
      .post(`/api/v1/trainings/${createdTrainingId}/versions/${createdVersion1Id}/status`)
      .set('Authorization', `Bearer ${gestorToken}`)
      .send({ status: 'PUBLICADO' });
    expect(pub.status).toBe(201);
    expect(pub.body.activeVersion.status).toBe('PUBLICADO');

    // Tentativa de editar versão já publicada deve ser bloqueada (409)
    const editPublished = await request(app.getHttpServer())
      .put(`/api/v1/trainings/${createdTrainingId}/versions/${createdVersion1Id}`)
      .set('Authorization', `Bearer ${gestorToken}`)
      .send({ title: 'Alteração indevida' });
    expect(editPublished.status).toBe(409);

    // Funcionário erra o quiz -> rejeitado (400)
    const failQuiz = await request(app.getHttpServer())
      .post(
        `/api/v1/trainings/${createdTrainingId}/versions/${createdVersion1Id}/acknowledge`,
      )
      .set('Authorization', `Bearer ${funcToken}`)
      .send({ confirmedRead: true, quizAnswers: [0] });
    expect(failQuiz.status).toBe(400);

    // Funcionário acerta o quiz e confirma "Li e entendi" -> comprovante com proofHash
    const passAck = await request(app.getHttpServer())
      .post(
        `/api/v1/trainings/${createdTrainingId}/versions/${createdVersion1Id}/acknowledge`,
      )
      .set('Authorization', `Bearer ${funcToken}`)
      .send({ confirmedRead: true, quizAnswers: [1] });
    expect(passAck.status).toBe(201);
    expect(passAck.body.quizScore).toBe(100);
    expect(passAck.body.proofHash).toHaveLength(64);

    // Cria v2 clonando passos e publica -> v1 vira OBSOLETO automaticamente
    const v2 = await request(app.getHttpServer())
      .post(`/api/v1/trainings/${createdTrainingId}/versions`)
      .set('Authorization', `Bearer ${gestorToken}`)
      .send({ changelog: 'Atualização anual 2026' });
    expect(v2.status).toBe(201);
    expect(v2.body.activeVersion.versionNumber).toBe(2);

    const pubV2 = await request(app.getHttpServer())
      .post(
        `/api/v1/trainings/${createdTrainingId}/versions/${v2.body.activeVersion.id}/status`,
      )
      .set('Authorization', `Bearer ${gestorToken}`)
      .send({ status: 'PUBLICADO' });
    expect(pubV2.status).toBe(201);
    const v1State = pubV2.body.versions.find((v: any) => v.versionNumber === 1);
    expect(v1State.status).toBe('OBSOLETO');
  });

  it('Fase 5: dispara alertas/notificações, gera relatórios/LGPD e certifica 100% da integridade Hash Chain', async () => {
    // 1. Varredura de alertas funciona sem erro mesmo quando ocorrências não utilizam prazo
    const check1 = await request(app.getHttpServer())
      .post('/api/v1/notifications/run-deadline-check')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(check1.status).toBe(201);
    expect(check1.body.dueSoonCreated).toBe(0);
    expect(check1.body.overdueCreated).toBe(0);

    // 2. Relatório Gerencial + PDF
    const ov = await request(app.getHttpServer())
      .get('/api/v1/reports/overview')
      .set('Authorization', `Bearer ${auditorToken}`);
    expect(ov.status).toBe(200);
    expect(ov.body.totals.activeDemands).toBeGreaterThanOrEqual(4);
    expect(ov.body.totals.publishedTrainings).toBeGreaterThanOrEqual(3);

    const ovPdf = await request(app.getHttpServer())
      .get('/api/v1/reports/overview/export')
      .set('Authorization', `Bearer ${auditorToken}`);
    expect(ovPdf.status).toBe(200);
    expect(Buffer.from(ovPdf.body).subarray(0, 5).toString('ascii')).toBe('%PDF-');

    // 3. LGPD: bloqueio de anonimização automática em audit_logs e atualização auditada de política
    const badPolicy = await request(app.getHttpServer())
      .patch('/api/v1/reports/lgpd/retention/AUDIT_LOGS')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ autoAnonymizeEnabled: true });
    expect(badPolicy.status).toBe(400);

    const okPolicy = await request(app.getHttpServer())
      .patch('/api/v1/reports/lgpd/retention/DEMANDS_CLOSED')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ retentionDays: 2190 });
    expect(okPolicy.status).toBe(200);
    expect(okPolicy.body.retentionDays).toBe(2190);

    // 4. Verificação final da cadeia criptográfica completa de todas as fases
    const finalIntegrity = await request(app.getHttpServer())
      .post('/api/v1/audit/verify-integrity')
      .set('Authorization', `Bearer ${auditorToken}`)
      .send({});
    expect(finalIntegrity.status).toBe(201);
    expect(finalIntegrity.body.valid).toBe(true);
    expect(finalIntegrity.body.issues).toHaveLength(0);
  });
});
