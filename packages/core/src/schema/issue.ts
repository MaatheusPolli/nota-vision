export type Severity = 'error' | 'warning';

export interface Issue {
  /** Caminho do campo afetado, ex.: "total", "itens[2].valorTotal", "emitente.cnpj". */
  field: string;
  code: string;
  severity: Severity;
  message: string;
}
