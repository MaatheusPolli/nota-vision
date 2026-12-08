import type { Documento } from '../schema/documento.js';
import type { Issue } from '../schema/issue.js';
import type { ConfidenceMap } from '../validate/confidence.js';

export interface DocumentoExportavel {
  id: string;
  status: string;
  documento: Documento;
  confianca?: ConfidenceMap;
  issues?: Issue[];
  custoUsd?: number;
}

export function toJson(d: DocumentoExportavel): string {
  return JSON.stringify(
    {
      id: d.id,
      status: d.status,
      ...d.documento,
      _meta: { confianca: d.confianca ?? {}, issues: d.issues ?? [], custoUsd: d.custoUsd ?? 0 },
    },
    null,
    2,
  );
}
