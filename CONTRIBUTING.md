# Contribuindo com o VENDE+

Obrigado pelo interesse em contribuir. O VENDE+ é um marketplace local em desenvolvimento, e a prioridade é tornar a compra e a venda simples e seguras.

## Antes de começar

- Leia o [README](README.md), especialmente arquitetura, limites do produto e regras de operação.
- Para mudanças relevantes, abra uma issue ou discussão antes de implementar.
- Trabalhe em uma branch própria e envie um pull request para `main`.
- Explique o problema, a solução, os riscos e como validar a alteração.

## Requisitos para contribuições

- Envie somente código, documentação e materiais que você criou ou tem autorização para disponibilizar sob a AGPL-3.0-only.
- Preserve avisos de copyright, licenças e atribuições existentes.
- Não inclua dados pessoais, anúncios reais, credenciais, tokens, chaves, arquivos de ambiente ou informações privadas.
- Não adicione serviços pagos, dependências ou custos operacionais sem discussão e aprovação dos mantenedores.
- Não enfraqueça autenticação, autorização, validação, limites, privacidade ou controles de segurança para facilitar testes.
- Não crie contas, anúncios ou interações fictícias em produção.

## Qualidade e testes

Antes de abrir um pull request, execute, quando aplicável:

```bash
npm ci
npm test
python3 tests/schema_test.py
npm run build
npm run test:e2e
```

Descreva os testes executados e os que não puderam ser executados. Mudanças em banco devem incluir migração, testes e plano de reversão compatível com os procedimentos do projeto.

## Revisão

Um pull request pode receber pedidos de alteração, ser adiado ou não ser aceito. A abertura de um pull request não garante incorporação. Mantenedores podem pedir esclarecimentos, evidências ou testes adicionais.

## Licença das contribuições

Ao enviar uma contribuição intencionalmente para inclusão neste repositório, você concorda que ela seja disponibilizada sob AGPL-3.0-only, na medida em que você detenha os direitos necessários para conceder essa licença. Você mantém seus direitos autorais. Não envie material de terceiros sem autorização compatível.

Este documento não cria obrigação de aceitar contribuições nem transfere a titularidade do projeto.
