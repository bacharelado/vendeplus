# Segurança do VENDE+

## Controles implementados

- Senhas com scrypt e sal individual; sessão aleatória com token armazenado por hash. Cookies `__Host-`, `HttpOnly`, `Secure` e `SameSite=Lax`.
- Escritas exigem origem do próprio site. JSON é validado por tipo, tamanho em bytes e leitura limitada do fluxo, mesmo sem `Content-Length`.
- Consultas SQL parametrizadas e autorização por proprietário no servidor. O vendedor não pode escolher permissões ou o proprietário de um anúncio.
- Edições usam comparação de status para não desfazer remoção, rejeição ou pausa concorrente. As alterações e os eventos são agrupados no D1.
- CSP sem scripts inline ou `eval`, proibição de enquadramento, HSTS em HTTPS, `nosniff` e restrição de câmera, microfone e geolocalização. O frame externo autorizado é o Google Drive usado pelo vídeo.
- Respostas das APIs e erros não ficam em cache. Caminhos inexistentes têm HTTP 404; APIs inexistentes retornam JSON.
- Upload autenticado, validação e reprocessamento da imagem, cotas e verificação de propriedade. A entrega depende de anúncio publicado e vendedor não suspenso.
- Limites persistentes para autenticação, publicação, fotos e denúncias. Denúncias inválidas não entram na fila e a leitura de corpos excessivos é interrompida.
- Administração (M4): sessão de administrador dura 12 horas a partir do login (contas comuns, 7 dias). Suspender/reativar vendedor, remover anúncio e decidir denúncia com suspensão ou remoção exigem redigitar a senha do administrador (reauth, com limite de 10 tentativas a cada 15 minutos); cookie roubado sozinho não executa essas ações. Arquivar denúncia, publicar/rejeitar oferta em revisão e confirmar WhatsApp pelo código não pedem reauth. Leituras administrativas (lista de vendedores com e-mail/WhatsApp) continuam só com a sessão — risco residual até o MFA. Sessões de administrador abertas antes desta mudança mantêm a validade antiga até expirar ou até sair e entrar de novo.
- Verificação de e-mail (M5, preparada em draft): token de 48 horas de uso único guardado por hash, envio pela Brevo (plano gratuito) com chave só em segredo da Cloudflare, reenvio limitado e degradação sem quebrar cadastro quando não configurado. Migration 0009 e ativação exigem aprovação; ver `docs/EMAIL-VERIFICACAO.md`.
- Alteração de senha encerra as outras sessões. A recuperação por e-mail foi retirada; o login oferece suporte no WhatsApp, sem redefinição automática ou envio de dados da conta.

## Verificação

```bash
npm ci
npm test
python3 tests/schema_test.py
npm audit --audit-level=moderate
npm run build
npm run test:e2e
node scripts/smoke-http.mjs https://vendeplus.pages.dev/
```

Os testes Node usam bancos SQLite isolados, incluindo isolamento entre duas contas e disputas entre edição e moderação. Os testes Playwright usam APIs simuladas para validar a interface em computador e celular. O smoke HTTP só lê a publicação online. Nenhum desses resultados substitui uma auditoria completa ou prova ausência de vulnerabilidades.

## Limites que exigem trabalho operacional

- Preparar uma ferramenta de redefinição para o suporte após confirmar a titularidade. Não usar nome, telefone informado ou outros dados públicos como prova suficiente, nem solicitar senhas ou códigos por mensagem.
- Fortalecer a autenticação administrativa com um segundo fator (MFA/TOTP opt-in) e uma política de recuperação adequada. O login atual não possui MFA próprio; reauth por senha e sessão de 12 horas (M4) reduzem o dano de cookie roubado, mas não substituem o segundo fator. Roadmap TOTP: segredo gerado no servidor e guardado pelo administrador em autenticador no notebook (sem depender de celular), ativação opt-in com confirmação de código antes de valer, códigos de recuperação de uso único guardados offline, e recuperação assistida documentada para não travar o único administrador.
- Verificar controle de WhatsApp: contas `pending` podem publicar anúncios comuns, e o produto não deve afirmar que esse contato foi verificado.
- Manter tratamento de denúncias, contestação, retenção/exclusão de dados, termos e política de privacidade definidos para a operação.
- Testar backup/restauração, carga, limites de infraestrutura e alertas de custo. As cotas do código não substituem os limites do provedor.
- A busca e a ordenação da interface consideram as páginas carregadas, com aviso quando há mais resultados. Busca global e indexação por anúncio exigem evolução da arquitetura.

Referências: [Cloudflare Pages e respostas 404](https://developers.cloudflare.com/pages/configuration/serving-pages/), [headers em Functions](https://developers.cloudflare.com/pages/configuration/headers/) e [CSP da OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html).
