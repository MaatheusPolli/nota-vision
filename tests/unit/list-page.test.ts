import { describe, expect, it } from 'vitest';

// Caminhos em variável: o tsconfig da raiz não compila JSX (o web tem typecheck próprio).
const web = '../../apps/web';

describe('lista de documentos', () => {
  it('filtro de status tem rótulo acessível', async () => {
    const { createElement } = await import(`${web}/node_modules/react/index.js`);
    const { renderToStaticMarkup } = await import(`${web}/node_modules/react-dom/server.node.js`);
    const { ListPage } = await import(`${web}/src/pages/ListPage.tsx`);

    const html: string = renderToStaticMarkup(createElement(ListPage));

    expect(html).toMatch(/<select[^>]*aria-label="Filtrar por status"/);
  });
});
