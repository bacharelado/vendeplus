# Verificação automática de e-mail (M5) — guia de ativação

Custo: **R$ 0** no plano gratuito da Brevo (300 e-mails/dia, verificado em
15/12/2026). Só vira pago se o volume passar do limite gratuito e o HELIO
aprovar um plano — nada é cobrado automaticamente pelo código.

## O que já está no código (PR draft)

- Cadastro novo nasce com e-mail pendente e recebe link de confirmação
  (validade de 48 horas, uso único, token guardado só como hash).
- Abrir o link mostra um botão; só o clique confirma (scanner de e-mail
  não consome o token).
- Reenvio em Minha área, com limite de 3 a cada 15 minutos.
- Sem chave configurada, o cadastro não quebra: fica pendente, visível no
  painel admin (selo "E-mail pendente") e no log
  (`VENDEPLUS_EMAIL_NOT_CONFIGURED`).
- Contas existentes entram como confirmadas na migration (legado, via
  `DEFAULT 1` na coluna; cadastro novo nasce pendente com NULL explícito).
  A migration é só DDL aditivo, sem UPDATE/comentários, como exige o
  validador de `scripts/d1-migrations.mjs`.
- Publicar na vitrine passa a exigir, além de aprovado + WhatsApp
  verificado (A1), e-mail confirmado (M5).

## O que o HELIO precisa fazer para ativar (nesta ordem)

1. Criar conta gratuita na Brevo (brevo.com), sem cartão.
2. Em **Settings > Senders, Domains, IPs > Senders**, adicionar e verificar
   o e-mail remetente (chega um código de 6 dígitos nele). Não precisa de
   domínio próprio para começar; com domínio próprio depois, autenticar
   DKIM/DMARC melhora a entrega e reduz spam.
3. Gerar a chave de API transacional na Brevo. **Não mandar a chave no
   chat.**
4. Na Cloudflare Pages (projeto `vendeplus` > Settings > Variables and
   Secrets), cadastrar em **Production** (e Preview, se quiser testar):
   - `BREVO_API_KEY` = a chave (tipo Secret)
   - `EMAIL_FROM` = o e-mail remetente verificado
   - `EMAIL_FROM_NAME` = `VENDE+ ITA` (opcional)
   - `APP_ORIGIN` = `https://vendeplus.pages.dev` (opcional; sem ela, o
     link usa a origem da requisição)
   Atenção à lição de 14/12: nunca reenviar `secret_text` vazio em PATCH de
   variáveis; editar pela tela, uma variável por vez.
5. Aprovar o merge da PR e a aplicação da migration
   `0009_email_verification.sql` no D1 de produção (e preview). Sem a
   migration, o código degrada e ninguém é bloqueado; sem a chave, cadastros
   novos ficam pendentes e não publicam.
6. Testar: cadastrar uma conta com e-mail seu, abrir o link, confirmar,
   conferir o selo "E-mail confirmado" no admin e publicar um anúncio de
   teste. Conferir também a caixa de spam.

## Limitações honestas

- Remetente sem domínio próprio autenticado tem mais risco de spam e a
  Brevo adiciona a marca dela no plano gratuito. Domínio próprio
  (ex.: vendeplusita.com.br, decisão pendente) resolve quando existir.
- Se a Brevo recusar/limitar a conta (aprovação de envio), os cadastros
  ficam pendentes até resolver; o admin enxerga pelo selo.
- A confirmação prova acesso à caixa de e-mail, não identidade da pessoa.
