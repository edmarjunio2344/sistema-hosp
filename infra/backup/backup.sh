#!/usr/bin/env bash
set -euo pipefail

# Backup automatizado corporativo (PostgreSQL + Storage/MinIO + Manifesto SHA-256)
BACKUP_ROOT="${BACKUP_ROOT:-./backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DEST="${BACKUP_ROOT}/${TIMESTAMP}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"

mkdir -p "${DEST}"

echo "[1/3] Exportando banco PostgreSQL (formato custom comprimido)..."
pg_dump "${DATABASE_URL:?Defina DATABASE_URL}" -Fc -f "${DEST}/database.dump"

echo "[2/3] Arquivando anexos/evidências..."
if [ -d "${LOCAL_STORAGE_DIR:-./data/storage}" ]; then
  tar -czf "${DEST}/storage.tar.gz" -C "${LOCAL_STORAGE_DIR:-./data/storage}" .
fi

echo "[3/3] Gerando manifesto criptográfico SHA-256..."
(cd "${DEST}" && sha256sum * > SHA256SUMS.txt)

echo "Removendo backups locais mais antigos que ${RETENTION_DAYS} dias..."
find "${BACKUP_ROOT}" -maxdepth 1 -mindepth 1 -type d -mtime "+${RETENTION_DAYS}" -exec rm -rf {} +

echo "Backup concluído com sucesso em: ${DEST}"
