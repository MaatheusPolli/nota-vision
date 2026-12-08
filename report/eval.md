# Avaliação — NotaVision

> ⚠️ **Respostas simuladas.** Este relatório foi gerado com respostas do modelo *simuladas* (gabarito + erros típicos injetados com seed fixa, ver `eval/gerar-dataset.ts`). Ele valida o pipeline e as métricas, **não** a acurácia do Claude. Para números reais: `pnpm eval --real` (tem custo) e, depois, `pnpm eval --gravadas`.

Dataset: 30 documentos sintéticos (`eval/dataset/`), processados pelo pipeline completo.

## Resumo

| Métrica | Valor | Limiar |
|---|---|---|
| Acurácia por campo (média) | **97.9%** | ≥ 90.0% |
| Documentos 100% corretos | 21/30 | |
| Taxa de revisão (docs com algum campo `low`) | **26.7%** | |
| Erros detectados (foram para revisão) | **94.4%** | |
| Docs `pronto` com erro silencioso | **1** (3.3%) | ≤ 10.0% |
| Custo médio por documento (estimado) | US$ 0.0208 | |
| Tempo por documento (média / p95) — sem latência do LLM | 0.09 s / 0.20 s | < 12 s |

**Resultado: ✅ dentro dos limiares**

## Por campo

"Sinalizados" = campo errado que foi para revisão humana. "Silenciosos" = campo errado em documento que saiu como `pronto`.

| Campo | Ocorrências | Acurácia | Erros sinalizados | Erros silenciosos |
|---|---|---|---|---|
| `tipo` | 30 | 100.0% | 0 | 0 |
| `emitente.nome` | 30 | 100.0% | 0 | 0 |
| `emitente.cnpj` | 30 | 93.3% | 2 | 0 |
| `emissao` | 30 | 100.0% | 0 | 0 |
| `formaPagamento` | 30 | 100.0% | 0 | 0 |
| `chaveAcesso` | 30 | 96.7% | 1 | 0 |
| `subtotal` | 30 | 100.0% | 0 | 0 |
| `desconto` | 30 | 100.0% | 0 | 0 |
| `total` | 30 | 86.7% | 4 | 0 |
| `itens.quantidadeDeItens` | 30 | 93.3% | 2 | 0 |
| `itens[].descricao` | 135 | 97.8% | 2 | 1 |
| `itens[].quantidade` | 135 | 98.5% | 2 | 0 |
| `itens[].valorUnitario` | 135 | 98.5% | 2 | 0 |
| `itens[].valorTotal` | 135 | 98.5% | 2 | 0 |

## Leitura

- Campos com regra determinística (aritmética, dígitos verificadores, data): 11 erro(s) sinalizado(s), 0 silencioso(s).
- Campos sem regra própria (descrições, nome, forma de pagamento, quantidade e unitário dos itens): 1 erro(s) silencioso(s). Nesses campos a confiança máxima é `medium` — o sistema diz que não conferiu.
- Erros silenciosos apareceram em: `itens[].descricao`.
