-- NotaVision: documentos, revisões e auditoria de correções

CREATE TABLE IF NOT EXISTS documentos (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  status        TEXT NOT NULL CHECK (status IN ('recebido','processando','partial','revisao','pronto','erro')),
  arquivo_key   TEXT NOT NULL,              -- chave no storage (S3/MinIO)
  mime_type     TEXT NOT NULL,
  paginas       INT,
  dados         JSONB,                      -- documento atual (após revisão, se houve)
  dados_modelo  JSONB,                      -- extração original do modelo, intocada
  campos_incertos JSONB NOT NULL DEFAULT '[]',
  confianca     JSONB NOT NULL DEFAULT '{}', -- confiança por campo
  issues        JSONB NOT NULL DEFAULT '[]', -- issues de consistência
  falha_em      TEXT,                       -- estágio que falhou (partial/erro)
  erro          TEXT,
  custo_usd     NUMERIC(10,6) DEFAULT 0,
  duracao_ms    INT,
  webhook_url   TEXT,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  revisado_em   TIMESTAMPTZ,
  expira_em     TIMESTAMPTZ NOT NULL        -- retenção de dados pessoais
);
CREATE INDEX IF NOT EXISTS idx_documentos_status ON documentos(status);
CREATE INDEX IF NOT EXISTS idx_documentos_expira ON documentos(expira_em);

-- Toda correção humana vira dado de avaliação
CREATE TABLE IF NOT EXISTS correcoes (
  id            BIGSERIAL PRIMARY KEY,
  documento_id  UUID NOT NULL REFERENCES documentos(id) ON DELETE CASCADE,
  campo         TEXT NOT NULL,              -- ex.: "total", "itens[2].valorTotal"
  valor_modelo  JSONB,
  valor_correto JSONB,
  corrigido_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_correcoes_campo ON correcoes(campo);
