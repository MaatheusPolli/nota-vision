/** Armazenamento dos arquivos originais, fora do banco (S3/MinIO em produção). */
export interface Storage {
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer | undefined>;
  delete(key: string): Promise<void>;
}

export class MemoryStorage implements Storage {
  private readonly dados = new Map<string, Buffer>();
  async put(key: string, data: Buffer, _contentType?: string): Promise<void> {
    this.dados.set(key, data);
  }
  async get(key: string): Promise<Buffer | undefined> {
    return this.dados.get(key);
  }
  async delete(key: string): Promise<void> {
    this.dados.delete(key);
  }
  get size(): number {
    return this.dados.size;
  }
}
