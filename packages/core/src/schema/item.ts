import { z } from 'zod';

export const ItemSchema = z.object({
  descricao: z.string().min(1).describe('Descrição do item como impressa'),
  quantidade: z.number().positive().describe('Quantidade (pode ser fracionada, ex.: 0.535 kg)'),
  valorUnitario: z.number().nonnegative().describe('Valor unitário em reais'),
  valorTotal: z.number().nonnegative().describe('Valor total do item em reais'),
});

export type Item = z.infer<typeof ItemSchema>;
