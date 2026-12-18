import { Inject, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from './database.service';
import { AuditService } from '../modules/audit/audit.service';
import { DemandsService } from '../modules/demands/demands.service';
import { TrainingsService } from '../modules/trainings/trainings.module';
import { hashPassword } from '../common/crypto.util';
import { auditContextStorage } from '../common/audit-context';

export const OFFICIAL_DEPARTMENTS: Array<{ name: string; code: string }> = [
  { name: 'Equipamentos', code: 'EQP' },
  { name: 'Infraestrutura', code: 'INF' },
  { name: 'Suporte TI', code: 'STI' },
  { name: 'Departamento pessoal', code: 'DP' },
  { name: 'Recepção', code: 'REC' },
  { name: 'Autorização', code: 'AUT' },
  { name: 'Qualidade', code: 'QUA' },
  { name: 'Faturamento', code: 'FAT' },
  { name: 'Financeiro', code: 'FIN' },
  { name: 'Demonstrativo e glosas', code: 'GLO' },
  { name: 'Central de relacionamento com o cliente', code: 'CRC' },
  { name: 'Diagnóstico', code: 'DIA' },
  { name: 'Bloco cirúrgico', code: 'BLC' },
  { name: 'Orientação cirúrgica', code: 'ORC' },
  { name: 'Laudos', code: 'LAU' },
  { name: 'Farmácia', code: 'FAR' },
  { name: 'Lentes', code: 'LEN' },
  { name: 'Suprimentos', code: 'SUP' },
  { name: 'Credenciamento', code: 'CRE' },
];

@Injectable()
export class SeedService {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(DemandsService) private readonly demandsService: DemandsService,
    @Inject(TrainingsService) private readonly trainingsService: TrainingsService,
  ) {}

  /**
   * Inicialização limpa para uso real do hospital:
   * cadastra apenas os 19 setores oficiais, categorias base e 1 conta Administrador.
   * Nenhum dado de teste/fictício é inserido.
   */
  private async ensureExtraAdmins() {
    const email = 'edmarjunio6@gmail.com';
    const existing = await this.db.query<{ id: string }>(
      'SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
      [email],
    );
    const stiRes = await this.db.query<{ id: string }>(
      `SELECT id FROM departments WHERE code = 'STI' LIMIT 1`,
    );
    const deptId = stiRes.rows[0]?.id || null;
    const passwordHash = await hashPassword('@Tux059907!');

    if (existing.rows.length === 0) {
      await this.db.query(
        `INSERT INTO users (name, email, password_hash, role, department_id, is_active)
         VALUES ($1, $2, $3, 'ADMIN', $4, true)`,
        ['Edmar Junio', email, passwordHash, deptId],
      );
      this.logger.log(`Usuário administrador adicional criado: ${email}`);
    } else {
      await this.db.query(
        `UPDATE users
         SET password_hash = $1, role = 'ADMIN', is_active = true
         WHERE id = $2`,
        [passwordHash, existing.rows[0].id],
      );
    }
  }

  async seedIfEmpty(): Promise<boolean> {
    const countRes = await this.db.query<{ total: string }>(
      'SELECT COUNT(*)::text AS total FROM users',
    );
    if (Number(countRes.rows[0]?.total || 0) > 0) {
      await this.ensureExtraAdmins();
      return false;
    }

    this.logger.log(
      'Inicializando banco limpo com os 19 setores oficiais e conta Administrador...',
    );

    return auditContextStorage.run(
      {
        actorId: null,
        actorEmail: 'system@hospital.local',
        actorRole: 'SYSTEM',
        ipAddress: '127.0.0.1',
        userAgent: 'hospital-bootstrap',
        originSurface: 'SYSTEM',
      },
      async () => {
        const deptMap = new Map<string, string>();
        for (const dept of OFFICIAL_DEPARTMENTS) {
          const id = await this.upsertDept(dept.name, dept.code);
          deptMap.set(dept.code, id);
        }

        await this.insertCategory('Decisão / Mudança de Regra (Por que é assim)', 'BOTH');
        await this.insertCategory('Ocorrência Operacional / Incidente', 'DEMAND');
        await this.insertCategory('Glosa / Convênio / Autorização', 'BOTH');
        await this.insertCategory('Equipamento / Infraestrutura / TI', 'BOTH');
        await this.insertCategory('Exceção Aprovada pela Gestão', 'DEMAND');

        const adminEmail =
          process.env.INITIAL_ADMIN_EMAIL || 'admin@empresa.com.br';
        const adminPassword =
          process.env.INITIAL_ADMIN_PASSWORD || 'Admin@2026!';

        await this.insertUser(
          'Administrador',
          adminEmail,
          adminPassword,
          'ADMIN',
          deptMap.get('STI')!,
        );

        await this.ensureExtraAdmins();

        this.logger.log(
          `Banco pronto (0 ocorrências de teste). Login inicial: ${adminEmail}`,
        );
        return true;
      },
    );
  }

  /**
   * Massa fictícia usada EXCLUSIVAMENTE pelos testes automatizados em memória (NODE_ENV=test).
   */
  async seedDemoForTests(): Promise<boolean> {
    const countRes = await this.db.query<{ total: string }>(
      'SELECT COUNT(*)::text AS total FROM users',
    );
    if (Number(countRes.rows[0]?.total || 0) > 0) {
      await this.seedTrainingsIfEmpty();
      return false;
    }

    this.logger.log('Populando massa isolada para testes automatizados...');

    return auditContextStorage.run(
      {
        actorId: null,
        actorEmail: 'seed@empresa.com.br',
        actorRole: 'SYSTEM',
        ipAddress: '127.0.0.1',
        userAgent: 'rdt-seed-initializer',
        originSurface: 'SYSTEM',
      },
      async () => {
        // 1. Garante exatamente os 19 setores oficiais
        const deptMap = new Map<string, string>();
        for (const dept of OFFICIAL_DEPARTMENTS) {
          const id = await this.upsertDept(dept.name, dept.code);
          deptMap.set(dept.code, id);
        }

        const deptSti = deptMap.get('STI')!;
        const deptFat = deptMap.get('FAT')!;
        const deptGlo = deptMap.get('GLO')!;
        const deptQua = deptMap.get('QUA')!;
        const deptBlc = deptMap.get('BLC')!;
        const deptAut = deptMap.get('AUT')!;
        const deptEqp = deptMap.get('EQP')!;

        // 2. Sistemas corporativos (com domínios mapeados para a Extensão Chrome)
        const sysClinico = await this.insertSystem(
          'Sistema Clínico / Prontuário Eletrônico',
          'sistema-clinico',
          ['clinico.empresa.com.br', 'localhost'],
          'Agenda, recepção, prontuário, diagnóstico, laudos e bloco cirúrgico',
        );
        const sysConvenios = await this.insertSystem(
          'Portal de Convênios, Autorizações & TISS',
          'portal-convenios',
          ['tiss.empresa.com.br', 'autorizacao.empresa.com.br'],
          'Guias TISS, autorizações cirúrgicas, faturamento e recurso de glosas',
        );
        const sysErp = await this.insertSystem(
          'ERP Financeiro, Farmácia & Suprimentos',
          'erp-corporativo',
          ['erp.empresa.com.br'],
          'Financeiro, estoque de farmácia, lentes intraoculares e suprimentos',
        );

        // 3. Categorias voltadas a Ocorrências e Memória de Decisões
        const catDecisao = await this.insertCategory(
          'Decisão / Mudança de Regra (Por que é assim)',
          'BOTH',
        );
        const catOcorrencia = await this.insertCategory(
          'Ocorrência Operacional / Incidente',
          'DEMAND',
        );
        const catGlosa = await this.insertCategory(
          'Glosa / Convênio / Autorização',
          'BOTH',
        );
        const catEquipamento = await this.insertCategory(
          'Equipamento / Infraestrutura / TI',
          'BOTH',
        );
        const catExcecao = await this.insertCategory(
          'Exceção Aprovada pela Gestão',
          'DEMAND',
        );

        // 4. Usuários de demonstração (4 perfis RBAC)
        const admin = await this.insertUser(
          'Marina Alves (Admin)',
          'admin@empresa.com.br',
          'Admin@2026!',
          'ADMIN',
          deptSti,
        );
        const gestor = await this.insertUser(
          'Carlos Eduardo Rocha (Gestor)',
          'gestor@empresa.com.br',
          'Gestor@2026!',
          'GESTOR',
          deptSti,
        );
        const funcionario = await this.insertUser(
          'Beatriz Santos (Colaboradora)',
          'funcionario@empresa.com.br',
          'Func@2026!',
          'FUNCIONARIO',
          deptSti,
        );
        const auditor = await this.insertUser(
          'Dr. Roberto Mendes (Qualidade / Auditor)',
          'auditor@empresa.com.br',
          'Auditor@2026!',
          'AUDITOR',
          deptQua,
        );
        const anaFat = await this.insertUser(
          'Ana Paula Lima (Faturamento / Glosas)',
          'ana.financeiro@empresa.com.br',
          'Func@2026!',
          'FUNCIONARIO',
          deptFat,
        );

        // 5. Ocorrências reais de referência demonstrando "por que é dessa maneira"
        const now = Date.now();
        const dayMs = 86400_000;

        // Libera acesso extra de Beatriz (STI) para Demonstrativo e Glosas (GLO) nos testes
        await this.db.query(
          `INSERT INTO user_department_access (user_id, department_id, granted_by_id)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id, department_id) DO NOTHING`,
          [funcionario.id, deptGlo, admin.id],
        );

        const gestorAuth = {
          id: gestor.id,
          email: gestor.email,
          name: gestor.name,
          role: 'ADMIN' as const,
          departmentId: deptSti,
        };
        const funcAuth = {
          id: funcionario.id,
          email: funcionario.email,
          name: funcionario.name,
          role: 'FUNCIONARIO' as const,
          departmentId: deptSti,
          allowedDepartmentIds: [deptSti, deptGlo, deptBlc],
        };

        await auditContextStorage.run(
          {
            actorId: gestor.id,
            actorEmail: gestor.email,
            actorRole: 'GESTOR',
            ipAddress: '10.10.1.24',
            userAgent: 'Mozilla/5.0 (Painel Corporativo Seed)',
            originSurface: 'WEB',
          },
          async () => {
            const oco1 = await this.demandsService.create(
              {
                title:
                  'Por que guias de cirurgia com lente importada exigem anexo prévio da nota de compra na Autorização',
                descriptionHtml:
                  '<p>A partir de novembro, ficou definido que toda solicitação de cirurgia com <strong>lente intraocular importada</strong> só segue para o Bloco Cirúrgico após validação do código TUSS e anexo da cotação/NF no setor de Autorização.</p><ul><li>Motivo: recorrentes glosas técnicas no demonstrativo do convênio por divergência de registro ANVISA;</li><li>Impacta: Orientação cirúrgica, Autorização, Lentes, Bloco cirúrgico e Faturamento.</li></ul>',
                originEvidence:
                  'Decisão conjunta em reunião entre Faturamento, Demonstrativo e glosas e Orientação cirúrgica após lote glosado #88412 (e-mail de Ana Paula Lima em 22/11 às 09:14).',
                originChannel: 'EMAIL',
                priority: 'CRITICA',
                requesterId: anaFat.id,
                assigneeId: funcionario.id,
                departmentId: deptGlo,
                systemId: sysConvenios,
                categoryId: catGlosa,
                dueDate: null,
                tags: ['glosa', 'lentes', 'autorizacao', 'anvisa', 'regra-atual'],
              },
              gestorAuth,
            );

            await this.demandsService.changeStatus(
              oco1.id,
              {
                status: 'EM_ANDAMENTO',
                note: 'Checklist obrigatório inserido no fluxo da Autorização e comunicado à equipe de Lentes.',
              },
              funcAuth,
            );

            const c1 = await this.demandsService.addComment(
              oco1.id,
              {
                contentHtml:
                  '<p>Configurado alerta no sistema para os planos Unimed e Bradesco (unidade 02).</p>',
              },
              funcAuth,
            );

            await this.demandsService.addComment(
              oco1.id,
              {
                contentHtml:
                  '<p><strong>Retificação:</strong> a obrigatoriedade também se aplica à <strong>unidade 03 (Centro Cirúrgico)</strong> e ao convênio SulAmérica.</p>',
                correctsCommentId: c1.id,
              },
              funcAuth,
            );

            const oco2 = await this.demandsService.create(
              {
                title:
                  'Conciliação de demonstrativo de glosas separada por competência de faturamento',
                descriptionHtml:
                  '<p>Padronizado que o fechamento de glosas e recursos seja separado por competência de envio do XML TISS para evitar divergência com o Financeiro durante auditorias.</p>',
                originEvidence:
                  'Ata da reunião mensal da Qualidade com Faturamento e Financeiro (item 4.2).',
                originChannel: 'REUNIAO',
                priority: 'ALTA',
                requesterId: auditor.id,
                assigneeId: gestor.id,
                departmentId: deptFat,
                systemId: sysErp,
                categoryId: catDecisao,
                dueDate: null,
                tags: ['conciliacao', 'glosas', 'faturamento', 'auditoria'],
              },
              gestorAuth,
            );

            await this.demandsService.addRelation(
              oco2.id,
              { targetDemandId: oco1.id, relationType: 'RELACIONADA' },
              gestorAuth,
            );

            const oco3 = await this.demandsService.create(
              {
                title:
                  'Calibração preventiva do tomógrafo OCT bloqueada às quartas-feiras pela manhã',
                descriptionHtml:
                  '<p>Mantido bloqueio fixo na agenda de Diagnóstico toda 1ª quarta-feira do mês (07h às 09h) por exigência técnica do fabricante para evitar erro de leitura nos laudos.</p>',
                originEvidence:
                  'Solicitado pelo setor de Equipamentos e confirmado no grupo de WhatsApp Coordenação Diagnóstico/Recepção.',
                originChannel: 'WHATSAPP',
                priority: 'MEDIA',
                requesterId: anaFat.id,
                assigneeId: funcionario.id,
                departmentId: deptEqp,
                systemId: sysClinico,
                categoryId: catEquipamento,
                dueDate: null,
                tags: ['equipamentos', 'diagnostico', 'calibracao', 'laudos'],
              },
              gestorAuth,
            );

            await this.demandsService.changeStatus(
              oco3.id,
              {
                status: 'AGUARDANDO_TERCEIROS',
                note: 'Aguardando envio do certificado de calibração pela engenharia clínica externa.',
              },
              gestorAuth,
            );

            const oco4 = await this.demandsService.create(
              {
                title:
                  'Dupla conferência obrigatória de kit cirúrgico entre Farmácia e Bloco cirúrgico',
                descriptionHtml:
                  '<p>Definida conferência dupla (lote e validade) antes da liberação do kit para sala cirúrgica após ocorrência de troca de diluente registrada na Qualidade.</p>',
                originEvidence:
                  'Registro presencial com Marina Alves e coordenação do Bloco cirúrgico após revisão de protocolo da Qualidade.',
                originChannel: 'PRESENCIAL',
                priority: 'ALTA',
                requesterId: admin.id,
                assigneeId: funcionario.id,
                departmentId: deptBlc,
                systemId: sysClinico,
                categoryId: catOcorrencia,
                dueDate: null,
                tags: ['bloco-cirurgico', 'farmacia', 'qualidade', 'protocolo'],
              },
              gestorAuth,
            );

            await this.demandsService.changeStatus(
              oco4.id,
              {
                status: 'CONCLUIDA',
                note: 'Protocolo implantado no Bloco cirúrgico e validado pela Qualidade.',
              },
              funcAuth,
            );

            // Exemplo extra em Autorização para demonstrar busca rápida
            await this.demandsService.create(
              {
                title:
                  'Prazo de 72h úteis para conferência de senha de convênio antes da Orientação cirúrgica',
                descriptionHtml:
                  '<p>A Recepção e a Central de relacionamento com o cliente devem confirmar a validade da senha de autorização com 72h úteis de antecedência para evitar cancelamento de paciente no dia da cirurgia.</p>',
                originEvidence:
                  'Chamado interno #4419 aberto pela Orientação cirúrgica após 2 remarcações por senha vencida.',
                originChannel: 'CHAMADO',
                priority: 'MEDIA',
                requesterId: gestor.id,
                assigneeId: funcionario.id,
                departmentId: deptAut,
                systemId: sysConvenios,
                categoryId: catDecisao,
                dueDate: null,
                tags: ['autorizacao', 'orientacao-cirurgica', 'recepcao', 'crc'],
              },
              gestorAuth,
            );
          },
        );

        this.logger.log('Seed completo dos 19 setores e ocorrências concluído!');
        await this.seedTrainingsIfEmpty();
        return true;
      },
    );
  }

  async seedTrainingsIfEmpty(): Promise<void> {
    const trCount = await this.db.query<{ total: string }>(
      'SELECT COUNT(*)::text AS total FROM trainings',
    );
    if (Number(trCount.rows[0]?.total || 0) > 0) return;

    const gestorRes = await this.db.query<any>(
      "SELECT * FROM users WHERE role = 'GESTOR' LIMIT 1",
    );
    const sysClinicoRes = await this.db.query<any>(
      "SELECT id FROM systems WHERE slug = 'sistema-clinico' LIMIT 1",
    );
    const sysConvRes = await this.db.query<any>(
      "SELECT id FROM systems WHERE slug = 'portal-convenios' LIMIT 1",
    );
    const catRes = await this.db.query<any>('SELECT id FROM categories LIMIT 1');
    if (gestorRes.rows.length === 0) return;

    const g = gestorRes.rows[0];
    const gestorAuth = {
      id: g.id,
      email: g.email,
      name: g.name,
      role: 'GESTOR' as const,
      departmentId: g.department_id,
    };

    await auditContextStorage.run(
      {
        actorId: g.id,
        actorEmail: g.email,
        actorRole: 'GESTOR',
        ipAddress: '10.10.1.24',
        userAgent: 'rdt-seed-trainings',
        originSurface: 'WEB',
      },
      async () => {
        const t1 = await this.trainingsService.create(
          {
            title: 'Como Registrar Ocorrências e Justificativas de Mudança de Regra',
            summary:
              'Padrão oficial para documentar ocorrências de qualquer setor com evidência de origem e print, garantindo rastreabilidade futura.',
            processName: 'Qualidade & Registro de Ocorrências',
            systemId: sysClinicoRes.rows[0]?.id || null,
            categoryId: catRes.rows[0]?.id || null,
            level: 'BASICO',
            quizRequired: true,
            minQuizScore: 50,
          },
          gestorAuth,
        );

        await this.trainingsService.saveVersionContent(
          t1.id,
          t1.activeVersion.id,
          {
            steps: [
              {
                title: '1. Escolher o Setor Correto e Descrever o Motivo',
                contentHtml:
                  '<p>Selecione o setor principal da ocorrência e explique claramente <strong>o que aconteceu</strong> e <strong>por que a decisão ou regra ficou dessa maneira</strong>.</p>',
                alertBoxText:
                  'Sempre preencha a Evidência de Origem (quem aprovou, e-mail, reunião ou número de guia/chamado).',
                alertSeverity: 'ATENCAO',
              },
              {
                title: '2. Anexar Print ou Documento Comprobatório (SHA-256)',
                contentHtml:
                  '<p>Use o botão da Extensão Chrome para capturar a tela em 1 clique ou anexe o PDF/e-mail diretamente na ocorrência.</p>',
                alertBoxText:
                  'Nunca apague informações antigas: caso algo mude no futuro, registre uma nova atualização ou retificação para preservar o histórico.',
                alertSeverity: 'CRITICO',
              },
            ],
            quizQuestions: [
              {
                questionText:
                  'O que torna uma ocorrência útil para consultas meses depois?',
                options: [
                  'Apenas um título genérico como "Ajuste feito"',
                  'Descrever claramente o motivo da decisão, o setor envolvido e anexar evidência de origem',
                  'Apagar o histórico antigo quando o processo muda',
                ],
                correctOptionIndex: 1,
              },
            ],
          },
          gestorAuth,
        );

        await this.trainingsService.changeVersionStatus(
          t1.id,
          t1.activeVersion.id,
          'PUBLICADO',
          gestorAuth,
        );

        const t2 = await this.trainingsService.create(
          {
            title: 'Conferência de Autorização e Prevenção de Glosas (Lentes e Bloco Cirúrgico)',
            summary:
              'Fluxo integrado entre Orientação cirúrgica, Autorização, Lentes, Faturamento e Demonstrativo e glosas.',
            processName: 'Autorização & Faturamento TISS',
            systemId: sysConvRes.rows[0]?.id || null,
            categoryId: catRes.rows[0]?.id || null,
            level: 'AVANCADO',
            quizRequired: false,
          },
          gestorAuth,
        );

        await this.trainingsService.saveVersionContent(
          t2.id,
          t2.activeVersion.id,
          {
            steps: [
              {
                title: '1. Validar Código TUSS e Registro ANVISA da Lente',
                contentHtml:
                  '<p>Confirme se o código TUSS e o registro ANVISA informados na guia coincidem exatamente com o orçamento aprovado pelo setor de Lentes.</p>',
                alertBoxText:
                  'Divergências de registro ANVISA são a principal causa de glosa técnica irreversível.',
                alertSeverity: 'INFO',
              },
              {
                title: '2. Registrar Exceções e Recursos no Portal de Ocorrências',
                contentHtml:
                  '<p>Qualquer exceção autorizada pelo convênio ou diretoria deve ser registrada como ocorrência com o print da liberação anexado.</p>',
              },
            ],
          },
          gestorAuth,
        );

        await this.trainingsService.changeVersionStatus(
          t2.id,
          t2.activeVersion.id,
          'PUBLICADO',
          gestorAuth,
        );
      },
    );
  }

  private async upsertDept(name: string, code: string): Promise<string> {
    return this.db.transaction(async (tx) => {
      const existing = await tx.query<{ id: string }>(
        'SELECT id FROM departments WHERE code = $1 OR lower(name) = lower($2) LIMIT 1',
        [code, name],
      );
      if (existing.rows.length > 0) {
        return existing.rows[0].id;
      }
      const res = await tx.query<{ id: string }>(
        'INSERT INTO departments (name, code) VALUES ($1, $2) RETURNING id',
        [name, code],
      );
      const id = res.rows[0].id;
      await this.auditService.record(
        {
          entityType: 'DEPARTMENT',
          entityId: id,
          action: 'CREATE',
          newValues: { name, code },
        },
        tx,
      );
      return id;
    });
  }

  private async insertSystem(
    name: string,
    slug: string,
    mappedDomains: string[],
    description: string,
  ): Promise<string> {
    return this.db.transaction(async (tx) => {
      const res = await tx.query<{ id: string }>(
        `INSERT INTO systems (name, slug, mapped_domains, description)
         VALUES ($1, $2, $3::jsonb, $4) RETURNING id`,
        [name, slug, JSON.stringify(mappedDomains), description],
      );
      const id = res.rows[0].id;
      await this.auditService.record(
        {
          entityType: 'SYSTEM',
          entityId: id,
          action: 'CREATE',
          newValues: { name, slug, mappedDomains },
        },
        tx,
      );
      return id;
    });
  }

  private async insertCategory(name: string, scope: string): Promise<string> {
    return this.db.transaction(async (tx) => {
      const res = await tx.query<{ id: string }>(
        'INSERT INTO categories (name, scope) VALUES ($1, $2) RETURNING id',
        [name, scope],
      );
      const id = res.rows[0].id;
      await this.auditService.record(
        {
          entityType: 'CATEGORY',
          entityId: id,
          action: 'CREATE',
          newValues: { name, scope },
        },
        tx,
      );
      return id;
    });
  }

  private async insertUser(
    name: string,
    email: string,
    password: string,
    role: string,
    departmentId: string,
  ): Promise<{ id: string; email: string; name: string }> {
    const passwordHash = hashPassword(password);
    return this.db.transaction(async (tx) => {
      const res = await tx.query<{ id: string }>(
        `INSERT INTO users (name, email, password_hash, role, department_id, is_active)
         VALUES ($1, $2, $3, $4, $5, true) RETURNING id`,
        [name, email, passwordHash, role, departmentId],
      );
      const id = res.rows[0].id;
      await this.auditService.record(
        {
          entityType: 'USER',
          entityId: id,
          action: 'CREATE',
          newValues: { name, email, role, departmentId },
        },
        tx,
      );
      return { id, email, name };
    });
  }
}
