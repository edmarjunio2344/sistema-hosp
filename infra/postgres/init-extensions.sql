-- Extensões obrigatórias para busca full-text sem acentos, tolerância a erros de digitação e criptografia
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
