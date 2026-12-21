import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { PGlite } from '@electric-sql/pglite';
import { Pool, PoolClient } from 'pg';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

export interface QueryResultRow {
  [column: string]: any;
}

export interface DbQueryResult<T = QueryResultRow> {
  rows: T[];
  rowCount: number;
}

export interface DbTransactionClient {
  query<T = QueryResultRow>(sql: string, params?: unknown[]): Promise<DbQueryResult<T>>;
}

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private pool: Pool | null = null;
  private pglite: PGlite | null = null;
  private initialized = false;
  private txMutex: Promise<void> = Promise.resolve();
  private checkpointTimer: NodeJS.Timeout | null = null;

  async onModuleInit(): Promise<void> {
    await this.init();
  }

  async init(): Promise<void> {
    if (this.initialized) return;

    const useEmbedded =
      process.env.LOCAL_EMBEDDED === 'true' || !process.env.DATABASE_URL;

    if (useEmbedded) {
      const loadMod = async (specifier: string): Promise<any> => {
        const mod = await import(specifier);
        return mod?.default && Object.keys(mod).length === 1 ? mod.default : mod;
      };

      const [pgliteMod, nodeFsMod, pgTrgmMod, fuzzyMod] = await Promise.all([
        loadMod('@electric-sql/pglite'),
        loadMod('@electric-sql/pglite/nodefs'),
        loadMod('@electric-sql/pglite/contrib/pg_trgm'),
        loadMod('@electric-sql/pglite/contrib/fuzzystrmatch'),
      ]);

      const PGliteClass = pgliteMod.PGlite ?? pgliteMod.default?.PGlite;
      const NodeFS = nodeFsMod.NodeFS ?? nodeFsMod.default?.NodeFS;
      const pg_trgm = pgTrgmMod.pg_trgm ?? pgTrgmMod.default?.pg_trgm;
      const fuzzystrmatch =
        fuzzyMod.fuzzystrmatch ?? fuzzyMod.default?.fuzzystrmatch;

      const extensions: Record<string, any> = {};
      if (pg_trgm) extensions.pg_trgm = pg_trgm;
      if (fuzzystrmatch) extensions.fuzzystrmatch = fuzzystrmatch;

      const dataDir = process.env.PGLITE_DATA_DIR || 'memory://';
      if (dataDir !== 'memory://') {
        const baseDir = process.cwd().replace(/\\/g, '/').endsWith('/apps/api')
          ? path.resolve(process.cwd(), '../..')
          : process.cwd();
        const resolved = path.resolve(baseDir, dataDir);
        fs.mkdirSync(resolved, { recursive: true });
        // No Windows, o atributo ReadOnly (R) em diretórios faz o Emscripten/NodeFS
        // recusar escrita (EACCES ao criar postmaster.pid -> RuntimeError: unreachable)
        if (process.platform === 'win32') {
          try {
            execFileSync('attrib', ['-R', resolved], { stdio: 'ignore' });
            execFileSync('attrib', ['-R', path.join(resolved, '*'), '/S', '/D'], {
              stdio: 'ignore',
            });
          } catch {
            // ignora caso o diretório ainda esteja vazio
          }
        }
        // Limpa travas/sockets residuais de encerramento abrupto do PGlite no Windows
        const staleLockFiles = [
          'postmaster.pid',
          '.s.PGSQL.5432.lock.out',
          '.s.PGSQL.5432.lock.in',
          '.s.PGSQL.5432.out',
          '.s.PGSQL.5432.in',
        ];
        for (const lockName of staleLockFiles) {
          const lockPath = path.join(resolved, lockName);
          if (fs.existsSync(lockPath)) {
            try {
              fs.unlinkSync(lockPath);
              this.logger.warn(`Removido arquivo de trava residual: ${lockPath}`);
            } catch {
              // ignora se não for possível remover
            }
          }
        }
        this.logger.log(`Iniciando PostgreSQL embarcado (PGlite) em: ${resolved}`);
        this.pglite = await PGliteClass.create({
          fs: new NodeFS(resolved),
          extensions,
        });
        // Mantém checkpoints frequentes em disco para evitar corrupção de WAL no Windows
        this.checkpointTimer = setInterval(() => {
          this.pglite?.exec('CHECKPOINT;').catch(() => {});
        }, 30_000);
        this.checkpointTimer.unref?.();
      } else {
        this.logger.log('Iniciando PostgreSQL embarcado em memória (PGlite memory://)');
        this.pglite = await PGliteClass.create({
          extensions,
        });
      }
    } else {
      this.logger.log('Conectando ao servidor PostgreSQL via DATABASE_URL');
      this.pool = new Pool({
        connectionString: process.env.DATABASE_URL,
        max: 20,
      });
    }

    this.initialized = true;
    await this.runMigrations();
  }

  async query<T = QueryResultRow>(
    sql: string,
    params: unknown[] = [],
  ): Promise<DbQueryResult<T>> {
    if (!this.initialized) {
      await this.init();
    }
    if (this.pglite) {
      const res = await this.pglite.query<T>(sql, params);
      return {
        rows: res.rows,
        rowCount: res.affectedRows ?? res.rows.length,
      };
    }
    if (this.pool) {
      const res = await this.pool.query(sql, params);
      return {
        rows: res.rows as T[],
        rowCount: res.rowCount ?? res.rows.length,
      };
    }
    throw new Error('DatabaseService não inicializado');
  }

  async execRaw(sql: string): Promise<void> {
    if (!this.initialized) {
      await this.init();
    }
    if (this.pglite) {
      await this.pglite.exec(sql);
      return;
    }
    if (this.pool) {
      await this.pool.query(sql);
      return;
    }
    throw new Error('DatabaseService não inicializado');
  }

  async transaction<R>(fn: (tx: DbTransactionClient) => Promise<R>): Promise<R> {
    if (!this.initialized) {
      await this.init();
    }

    if (this.pglite) {
      // Serializa transações na conexão única do PGlite para evitar interleaving
      let release!: () => void;
      const prev = this.txMutex;
      this.txMutex = new Promise<void>((resolve) => {
        release = resolve;
      });
      await prev;
      try {
        return await this.pglite.transaction(async (pgTx) => {
          const wrapper: DbTransactionClient = {
            query: async <T = QueryResultRow>(sql: string, params: unknown[] = []) => {
              const res = await pgTx.query<T>(sql, params);
              return {
                rows: res.rows,
                rowCount: res.affectedRows ?? res.rows.length,
              };
            },
          };
          return await fn(wrapper);
        });
      } finally {
        release();
      }
    }

    if (this.pool) {
      const client: PoolClient = await this.pool.connect();
      try {
        await client.query('BEGIN');
        const wrapper: DbTransactionClient = {
          query: async <T = QueryResultRow>(sql: string, params: unknown[] = []) => {
            const res = await client.query(sql, params);
            return {
              rows: res.rows as T[],
              rowCount: res.rowCount ?? res.rows.length,
            };
          },
        };
        const result = await fn(wrapper);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    throw new Error('DatabaseService não inicializado');
  }

  private resolveMigrationsDir(): string {
    const candidates = [
      path.resolve(process.cwd(), 'migrations'),
      path.resolve(process.cwd(), 'apps/api/migrations'),
      path.resolve(__dirname, '../../migrations'),
      path.resolve(__dirname, '../../../migrations'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
    throw new Error(`Diretório de migrações não encontrado: ${candidates.join(', ')}`);
  }

  async runMigrations(): Promise<void> {
    await this.execRaw(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version VARCHAR(100) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
      );
    `);

    const migrationsDir = this.resolveMigrationsDir();
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    for (const file of files) {
      const existing = await this.query<{ version: string }>(
        'SELECT version FROM schema_migrations WHERE version = $1',
        [file],
      );
      if (existing.rows.length > 0) continue;

      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      this.logger.log(`Aplicando migração SQL: ${file}`);
      await this.execRaw(sql);
      await this.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.checkpointTimer) {
      clearInterval(this.checkpointTimer);
      this.checkpointTimer = null;
    }
    if (this.pglite) {
      try {
        await this.pglite.exec('CHECKPOINT;');
      } catch {
        // ignora
      }
      await this.pglite.close();
      this.pglite = null;
    }
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
    this.initialized = false;
  }
}
