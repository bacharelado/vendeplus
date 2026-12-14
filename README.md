# VENDE+ — Marketplace VENDE+ ITA

Marketplace local de Itacoatiara-AM, **mobile-first**, produto da APOCALYPTIC em desenvolvimento. Marca principal VENDE+; VENDE+ ITA identifica a operação inicial em Itacoatiara. Slogan: **Compre e venda na sua cidade.** A operação cobre **todos os bairros de Itacoatiara**, com o bairro informado em texto livre pelo vendedor. O comprador explora anúncios **sem cadastro** e negocia direto no WhatsApp de quem vende; o vendedor tem conta e **perfil público próprio**, com foto de capa e vídeo (link do YouTube) nos anúncios. **O VENDE+ não intermedeia pagamentos ou entregas.**

## Código aberto e licença

O código-fonte deste repositório é proposto sob a **GNU Affero General Public License v3.0 (AGPL-3.0-only)**. Consulte o arquivo [LICENSE](LICENSE) para os termos completos. A licença permite uso, estudo, modificação e redistribuição do código, inclusive em atividades comerciais, desde que suas condições sejam cumpridas. Em especial, a seção 13 trata da oferta do código-fonte correspondente aos usuários que interagem remotamente com versões modificadas.

A licença de software não concede direitos sobre o nome VENDE+, logotipos, identidade visual, domínios, conteúdos de terceiros, dados de usuários, credenciais, segredos ou serviços externos. Consulte [TRADEMARKS.md](TRADEMARKS.md) e as licenças de cada dependência e ativo. A adoção da licença neste repositório não substitui uma revisão de titularidade, dependências e ativos antes de uma publicação oficial.

Contribuições são bem-vindas conforme [CONTRIBUTING.md](CONTRIBUTING.md).

## Identidade da marca

- **Marca principal:** VENDE+.
- **Identidade regional inicial:** VENDE+ ITA.
- **Apresentação pública:** Marketplace VENDE+ — Itacoatiara.
- **Slogan:** Compre e venda na sua cidade.
- **Cobertura:** todos os bairros de Itacoatiara-AM; o vendedor informa o bairro em texto livre no cadastro e nos anúncios.

## Versão oficial e ambientes

- **Site oficial (Cloudflare Pages):** https://vendeplus.pages.dev/
- **Código oficial:** branch `main`, no repositório `bacharelado/vendeplus`.
- **Prévia:** branches e pull requests do Cloudflare Pages, com banco `vendeplus-preview` separado do banco de produção `vendeplus-production`.
- Abrir um PR, validar na prévia e liberar manualmente o SHA aprovado no Pages. O procedimento está no [plano do piloto](docs/OPERACAO-PILOTO.md#liberação-acompanhada-no-poranga-ii).
- O pipeline **Workers Builds** é separado do Pages e vem apresentando falha de configuração relacionada a `previews`. O sucesso de Pages não prova o sucesso de Workers Builds; não confundir os dois.
- Verificar o resultado da Cloudflare Pages após cada merge. Não alterar segredos, dados reais, migrar bancos ou contratar serviços por causa de um deploy.

## Arquitetura

| Camada | Tecnologia e responsabilidade |
| --- | --- |
| Interface | React, TypeScript, CSS, Vite; navegação adaptada a celular |
| Backend | Cloudflare Pages Functions em `functions/api` |
| Banco | Cloudflare D1/SQL; anúncios, contas, sessões, moderação e denúncias |
| Imagens | Cloudinary autenticado para novos uploads e compatibilidade com R2 para arquivos existentes quando configurado |
| Negociação | Link direto para o WhatsApp do vendedor, sem checkout |
| Qualidade | Testes unitários (Node test), testes SQL, TypeScript/build e Playwright desktop/mobile, executados em CI (`.github/workflows/quality.yml` e `playwright.yml`); prévia isolada de produção |

### Principais caminhos

- `#inicio`: vitrine, busca e categorias; `#catalogo` abre a seção de anúncios.
- `#anuncio-ID`: detalhes do anúncio e contato pelo WhatsApp.
- `#vendedor-ID`: perfil público do vendedor.
- `#entrar`: login, cadastro e contato de suporte pelo WhatsApp para recuperar acesso.
- `#area`: anúncios da conta, rascunhos existentes, perfil e segurança.
- `#publicar`: formulário de publicação; aceita `?anuncio=ID` ou `?rascunho=ID` para edição.
- `#admin`: administração com autenticação e perfil autorizado.

Rotas antigas continuam compatíveis. Veja [Navegação](docs/NAVEGACAO.md).

### APIs relevantes

- `GET /api/listings`: catálogo público, consulta por ID e paginação por cursor; resultados retornam até 200 itens por chamada.
- `/api/account/*`: cadastro, login, sessão, publicação, edição, pausa, reativação e administração conforme autorização.
- `GET/POST /api/media-upload`: disponibilidade e upload de imagens associado a anúncio do proprietário.
- `GET /api/media/*`: imagem pública de anúncio publicado ou miniatura privada na sessão do proprietário.
- `GET /api/sellers/*`: perfil público e anúncios publicados.
- `GET /api/contact` abre o WhatsApp do anúncio ou da vitrine após conferir confirmação, visibilidade e consentimento aplicável.
- `POST /api/reports`: registro de denúncia.
- `POST /api/photo-analyze`: **desativado**. Não há preenchimento automático com IA no produto atual.

## Executar e testar

Requisitos: Git, Node.js 22.12+ e npm.

```bash
git clone https://github.com/bacharelado/vendeplus.git
cd vendeplus
npm ci
npm run dev
```

O servidor Vite local **não executa** Cloudflare Pages Functions; para fluxo completo com D1 e imagens, utilizar prévia isolada com bindings autorizados.

```bash
npm test
python3 tests/schema_test.py
npm run build
npm run test:e2e
node scripts/smoke-http.mjs https://vendeplus.pages.dev/
```

Os testes devem evitar alterações em contas/anúncios reais. Testes de integração utilizam contas e identificadores técnicos, com limpeza dos registros temporários.

## Proteções e limites

- Senhas armazenadas com scrypt e sal individual; sessões aleatórias em cookies `HttpOnly`, `Secure` e `SameSite=Lax`.
- APIs de escrita verificam sessão, origem, propriedade do anúncio, tamanho dos pedidos e limites de requisição.
- Middleware global aplica CSP, HSTS em HTTPS, proteção contra enquadramento e respostas sem cache para as APIs. Caminhos inexistentes respondem com HTTP 404.
- A vitrine permite combinar busca, categoria e bairro e ordenar as páginas carregadas por preço ou data. O vídeo externo só carrega depois do toque.
- O upload exige imagem válida, reprocessamento no servidor e controle de cotas; a imagem do anúncio pode ser removida quando deixar de estar referenciada.
- Anúncios comuns podem ser publicados automaticamente; um filtro simples sinaliza alguns conteúdos para revisão. **Isso não é verificação de vendedor, certificação antifraude ou garantia de negociação.**
- Cotas do piloto de Cloudinary: 10 tentativas a cada 15 minutos; 15 novos uploads por conta e 200 uploads globais a cada 30 dias. O uso de banda também gera consumo e deve ser acompanhado.

## Anúncios em vídeo (implantação em etapas)

- A primeira etapa permite associar **um link HTTPS do YouTube ou Shorts** a cada anúncio, sem hospedar vídeos no VENDE+ e sem contratar plano pago.
- Um vídeo novo torna a oferta **pendente de moderação**, para conferência pela administração. O comprador só carrega o player quando toca em **Assistir**.
- A gravação depende da coluna `video_id`, criada pela migração `migrations/0007_seller_video.sql` através do runner de migrações (`scripts/d1-migrations.mjs`, com ledger e checksum). A migração roda no D1 isolado de Preview pelo workflow de prévia; a migração de Production exige procedimento separado, backup verificado e aprovação explícita.
- O envio direto de arquivo de vídeo, métricas de visualização e cliques em WhatsApp ainda não estão incluídos nesta etapa.

## Pendências abertas

1. Ferramenta segura de redefinição para pedidos recebidos no WhatsApp, com verificação de titularidade e auditoria; o contato já está disponível no login.
2. Acompanhar o prazo de confirmação manual do WhatsApp dos primeiros vendedores.
3. Página de termos publicada no site (`#termos`); política de privacidade detalhada, retenção e exclusão de dados ainda em conformidade a concluir.
4. Tratamento de denúncias, recurso de contestação, limites de abuso e autenticação forte para administração.
5. Testes de carga, monitoramento de saúde/custos, backup e recuperação.
6. Descoberta de anúncios em mecanismos de busca: as rotas por `#` não fornecem HTML individual indexável.
7. Estudo de fotos múltiplas sem ultrapassar os recursos gratuitos.
8. Testes observacionais com compradores e vendedores reais e indicadores de adoção.
9. Diagnóstico do Workers Builds separado para eliminar a falha persistente sem prejudicar o deploy de Pages.

## Regras de operação

Orçamento autorizado: **R$ 0**. Não ativar serviços pagos ou expor chaves do Cloudinary, tokens da Cloudflare ou dados pessoais em commits e relatórios. A liberação de produção segue o plano do piloto e os checks do commit final.

Consulte o [índice de documentação](docs/README.md) para navegação, operação, segurança e registros históricos.
