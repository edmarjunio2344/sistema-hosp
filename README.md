# Gestão de Comunicação — Hospital de Olhos do Norte de Minas

Plataforma interna corporativa desenhada como **registro confiável e probatório** para gestão de demandas, trilha de auditoria imutável (Hash Chain SHA-256), busca full-text tolerante a acentos/erros de digitação, treinamentos versionados com comprovação de leitura e **Extensão Google Chrome (Manifest V3)** para o dia a dia dos funcionários.

---

## Visão Geral das Entregas (Fases 1 a 5 Concluídas)

- [x] **Fase 1 — Fundação, Autenticação, RBAC, Demandas e Auditoria Hash Chain:**
  - Login com **Argon2id**, **2FA TOTP** (QR Code + códigos de recuperação), rotação de Refresh Token e fluxo **SSO Google Workspace (OAuth2/OIDC)**.
  - Perfis RBAC (`ADMIN`, `GESTOR`, `FUNCIONARIO`, `AUDITOR` estritamente somente leitura).
  - Demandas com código sequencial atômico (`DEM-AAAA-NNNN`), descrição *rich text* sanitizada, evidência e canal de origem, demandas relacionadas, comentários imutáveis com **retificação por referência**, **Legal Hold**, **Exclusão Lógica (Soft Delete)** justificada, e visões **Lista, Kanban e Calendário**.
  - Trilha de auditoria **append-only** com triggers PostgreSQL (`BEFORE UPDATE OR DELETE`), encadeamento **Hash Chain SHA-256** e tela/endpoint **Verificar Integridade**.
- [x] **Fase 2 — Anexos com SHA-256, Busca Full-Text e Dossiê em PDF:**
  - Upload imutável de anexos (prints, PDFs, e-mails `.eml`/`.msg`, áudios) no **MinIO/S3** (ou armazenamento local auditável) com cálculo de **SHA-256**, validação por *magic bytes*, substituição não-destrutiva e rotina de verificação criptográfica do objeto armazenado.
  - Busca full-text PostgreSQL (`to_tsvector('portuguese', unaccent(...))` + `pg_trgm` `word_similarity`) tolerante a acentos e erros leves de digitação em título, descrição, comentários, tags e nomes de anexos, com destaque (`<mark>`), filtros combináveis, **Buscas Salvas** e exportação em **CSV/PDF**.
  - Geração do **"Dossiê da Demanda" em PDF** reunindo dados cadastrais, linha do tempo integral, tabela de anexos com SHA-256 e selo criptográfico de auditoria.
- [x] **Fase 3 — Treinamentos e Tutoriais Versionados:**
  - Cadastro por sistema, categoria, processo e nível (`Básico`/`Avançado`), editor passo a passo com **ferramenta visual de marcação/destaque em prints** (caixas, numeração e tarja LGPD), alertas e vídeo opcional.
  - Ciclo de versões (`Rascunho → Em Revisão → Publicado → Obsoleto`) com congelamento da versão publicada por trigger SQL, busca interna, **Mini Quiz** opcional e confirmação **"Li e entendi"** com carimbo do servidor, IP e `proofHash` SHA-256.
- [x] **Fase 4 — Extensão Google Chrome (Manifest V3):**
  - **Popup rápido (< 30s)** e **Side Panel** contínuo em `apps/extension`.
  - Login único integrado (+ 2FA), **captura de print da aba atual em 1 clique** (para nova demanda, comentário ou passo de tutorial em rascunho), "Minhas Demandas", busca unificada, **treinamentos contextuais pelo domínio do site aberto** e notificações nativas do navegador (`chrome.alarms` + `chrome.notifications`).
- [x] **Fase 5 — Relatórios, Notificações, LGPD, Backups e Guia de TI:**
  - Relatórios consolidados por período, pessoa, setor, sistema, status e adesão a treinamentos (+ exportação PDF).
  - Varredura automática de prazos próximos (48h) e vencidos disparando alertas in-app e **e-mail via SMTP/Mailpit**.
  - Painel de **Política de Retenção LGPD** com trava para registros sob **Legal Hold**.
  - Scripts de **Backup e Restauração** com manifesto `SHA256SUMS.txt` e templates de política corporativa para Chrome Enterprise.

---

## 1. Instalação e Execução Local

### Opção A — Modo Local Rápido (Windows/Linux/macOS, sem precisar de Docker)
Por padrão o `.env` usa `LOCAL_EMBEDDED=true` (**PGlite — PostgreSQL 16 real embarcado em `./data/pglite`**) e `STORAGE_DRIVER=local` (`./data/storage`):

```powershell
# 1. Instalar dependências do monorepo
npm install

# 2. Compilar pacotes, API, Painel Web e Extensão Chrome
npm run build

# 3. Iniciar API (porta 3333) + Painel Web (porta 5173) em um único comando
npm run dev
```

- **Painel Web:** http://localhost:5173 (ou integrado em http://localhost:3333)
- **Documentação OpenAPI (Swagger):** http://localhost:3333/api/docs

### Opção B — Docker e Docker Compose (Homologação / Produção)
Sobe **PostgreSQL 16**, **MinIO (S3)**, **Redis 7**, **Mailpit (SMTP Web UI em `:8025`)**, **API** e **Painel Web (Nginx)**:

```bash
cp .env.example .env
# Edite os segredos JWT/TOTP no .env antes de subir em produção
docker compose up --build -d
```

---

## 2. Credenciais de Homologação (Seed Inicial)

| Perfil | E-mail | Senha | Permissões |
| :--- | :--- | :--- | :--- |
| **Administrador** | `admin@empresa.com.br` | `Admin@2026!` | Acesso total, usuários, sistemas, Legal Hold, LGPD e integridade |
| **Gestor** | `gestor@empresa.com.br` | `Gestor@2026!` | Cria/edita demandas, categorias, publica treinamentos e relatórios |
| **Funcionário** | `funcionario@empresa.com.br` | `Func@2026!` | Registra demandas, comenta, anexa prints e confirma treinamentos |
| **Auditor** | `auditor@empresa.com.br` | `Auditor@2026!` | 100% somente leitura, busca, dossiê PDF, relatórios e integridade |

---

## 3. Variáveis de Ambiente (`.env`)

| Variável | Descrição | Padrão Local |
| :--- | :--- | :--- |
| `PORT` | Porta HTTP da API NestJS | `3333` |
| `WEB_URL` | Origem do Painel Web (CORS e links de e-mail) | `http://localhost:5173` |
| `LOCAL_EMBEDDED` | `true` usa PGlite local; `false` conecta ao PostgreSQL via `DATABASE_URL` | `true` |
| `DATABASE_URL` | String de conexão PostgreSQL 16 (Docker/Produção) | `postgresql://...` |
| `JWT_ACCESS_SECRET` | Segredo HMAC de assinatura dos Access Tokens (min. 32 chars em prod) | *(obrigatório trocar)* |
| `JWT_REFRESH_SECRET` | Segredo dos Refresh Tokens | *(obrigatório trocar)* |
| `TOTP_ENCRYPTION_KEY` | Chave AES-256-GCM (64 hex) para criptografar segredos 2FA no banco | *(obrigatório trocar)* |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Credenciais OAuth 2.0 do Google Cloud Console para SSO | *(vazio = desativado)* |
| `GOOGLE_ALLOWED_DOMAIN` | Restringe SSO Google a um domínio corporativo (ex.: `empresa.com.br`) | *(opcional)* |
| `STORAGE_DRIVER` | `local` (disco) ou `s3` (MinIO / AWS S3 / R2) | `local` |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | Credenciais do serviço de objetos S3 compatível | MinIO local |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Servidor SMTP para notificações de prazo (Mailpit local em `:1025`) | `localhost:1025` |

---

## 4. Testes Automatizados

```powershell
npm test
```

Valida integralmente as regras críticas em duas suítes ([phase1.spec.ts](file:///c:/Users/ti/Pictures/gestor%20de%20tarefas/apps/api/test/phase1.spec.ts) e [phase2-5.spec.ts](file:///c:/Users/ti/Pictures/gestor%20de%20tarefas/apps/api/test/phase2-5.spec.ts)):
- Autenticação Argon2id, rotação de Refresh Token e 2FA TOTP.
- RBAC (bloqueio 403 do Auditor e isolamento por setor de funcionários).
- Triggers PostgreSQL *append-only* e bloqueio de deleção física.
- Detecção matemática de adulteração ou deleção manual no **Hash Chain SHA-256**.
- Upload de anexos com SHA-256, bloqueio de executáveis e verificação no storage.
- Busca full-text sem acentos/typos em título, comentários e nomes de anexos + CSV/PDF.
- Geração do **Dossiê Probatório em PDF**.
- Ciclo de versões de treinamentos, congelamento pós-publicação, busca por domínio, mini quiz e `"Li e entendi"`.
- Alertas de prazo deduplicados, relatórios gerenciais e travas LGPD / Legal Hold.

---

## 5. Backups Automáticos e Restauração

- **Linux / Servidor Docker:** agende [infra/backup/backup.sh](file:///c:/Users/ti/Pictures/gestor%20de%20tarefas/infra/backup/backup.sh) via `cron` diário (ex.: `0 2 * * * /opt/rdt/infra/backup/backup.sh`). Ele gera `database.dump` (`pg_dump -Fc`), compacta anexos e grava `SHA256SUMS.txt`.
- **Windows (Modo Local):** execute `powershell -ExecutionPolicy Bypass -File infra\backup\backup.ps1`.
- **Restauração Auditada:** execute `./infra/backup/restore.sh ./backups/<timestamp>`, que valida `SHA256SUMS.txt` antes de restaurar; em seguida execute `POST /api/v1/audit/verify-integrity` (ou clique em **Verificar Integridade** no painel) para certificar a cadeia Hash Chain pós-restauração.

---

## 6. Guia de Instalação e Distribuição da Extensão Chrome (para a TI)

### A. Testar imediatamente no seu Google Chrome (Carregamento Local)
1. Gere o build da extensão (já incluso em `npm run build`):
   ```powershell
   npm run build:extension
   ```
2. Abra o Google Chrome e acesse `chrome://extensions`.
3. Ative a chave **Modo do desenvolvedor** (canto superior direito).
4. Clique em **Carregar sem compactação** (*Load unpacked*) e selecione a pasta:
   `c:\Users\ti\Pictures\gestor de tarefas\apps\extension\dist`
5. Fixe o ícone **Registro RDT** na barra de extensões. Clique nele para abrir o **Popup rápido** (capturar print em 1 clique e abrir demanda em < 30s) ou clique no ícone de painel lateral para abrir o **Side Panel**.

### B. Preparar para Produção (Domínio HTTPS Corporativo)
Antes de empacotar para os funcionários, edite `host_permissions` em [apps/extension/public/manifest.json](file:///c:/Users/ti/Pictures/gestor%20de%20tarefas/apps/extension/public/manifest.json) substituindo `http://localhost:3333/*` pela URL HTTPS interna (ex.: `https://demandas.empresa.com.br/*`), e rode `npm run build:extension`.

### C. Distribuição Corporativa Forçada (Chrome Enterprise)
1. **Via Google Workspace Admin Console (Recomendado):**
   - Publique `apps/extension/dist` (compactado em `.zip`) como extensão **Privada para sua organização** no Chrome Web Store Developer Dashboard.
   - No Google Admin Console (`Dispositivos → Chrome → Apps e extensões → Usuários e navegadores`), adicione o ID gerado com política **Forçar instalação + Fixar na barra**, utilizando como referência [apps/extension/enterprise/google-workspace-policy.json](file:///c:/Users/ti/Pictures/gestor%20de%20tarefas/apps/extension/enterprise/google-workspace-policy.json).
2. **Via GPO / Active Directory (Intranet sem Chrome Web Store):**
   - Empacote `dist/` como `.crx` assinado no próprio Chrome (`Empacotar extensão`), hospede o `.crx` e o arquivo [apps/extension/enterprise/update-manifest.xml](file:///c:/Users/ti/Pictures/gestor%20de%20tarefas/apps/extension/enterprise/update-manifest.xml) em HTTPS interno, e distribua a chave de registro [apps/extension/enterprise/windows-gpo-chrome.reg](file:///c:/Users/ti/Pictures/gestor%20de%20tarefas/apps/extension/enterprise/windows-gpo-chrome.reg) via GPO.
