#!/usr/bin/env bash
set -euo pipefail

# Restauração auditada com verificação prévia de SHA-256
BACKUP_DIR="${1:?Uso: ./restore.sh <diretorio_do_backup>}"

echo "[1/3] Validando integridade criptográfica do backup..."
(cd "${BACKUP_DIR}" && sha256sum -c SHA256SUMS.txt)

echo "[2/3] Restaurando PostgreSQL..."
pg_restore --clean --if-exists --no-owner -d "${DATABASE_URL:?Defina DATABASE_URL}" "${BACKUP_DIR}/database.dump"

if [ -f "${BACKUP_DIR}/storage.tar.gz" ]; then
  echo "[3/3] Restaurando anexos/evidências..."
  mkdir -p "${LOCAL_STORAGE_DIR:-./data/storage}"
  tar -xzf "${BACKUP_DIR}/storage.tar.gz" -C "${LOCAL_STORAGE_DIR:-./data/storage}"
fi

echo "Restauração concluída! Execute POST /api/v1/audit/verify-integrity para certificar a cadeia Hash Chain."
