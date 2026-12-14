# Checklist para lançamento open source

Este checklist é uma barreira de liberação. Marcar itens exige evidência registrada; intenção ou suposição não é comprovação.

## Titularidade e autorização
- [ ] Identificar autores e titulares de cada parte relevante do código e confirmar autorização para licenciar sob AGPL-3.0-only.
- [ ] Revisar histórico Git completo, forks, patches, trechos copiados e contribuições externas.
- [ ] Confirmar direitos sobre código gerado ou assistido por ferramentas de IA, incluindo eventuais termos contratuais aplicáveis.
- [ ] Confirmar se universidade, empregador, cliente, parceiro ou terceiro possui direitos sobre qualquer parte do projeto.
- [ ] Definir política de contribuições futuras (DCO ou CLA) com revisão apropriada antes de exigir assinatura de colaboradores.

## Ativos e conteúdo
- [ ] Inventariar imagens, ícones, ilustrações, fontes, vídeos, textos, templates e arquivos de design.
- [ ] Registrar origem, autor, licença e atribuição exigida de cada ativo.
- [ ] Substituir ou remover ativos sem origem ou autorização comprovável.
- [ ] Manter conteúdo enviado por usuários fora do pacote de código e fora da licença do software.

## Dependências e cadeia de fornecimento
- [ ] Gerar inventário completo de dependências diretas, transitivas, opcionais e de desenvolvimento.
- [ ] Conferir cada licença no texto upstream e verificar avisos de atribuição/copyright.
- [ ] Verificar licenças de componentes incorporados no bundle final.
- [ ] Executar varredura de segredos e dados pessoais no histórico Git, não apenas na versão atual.
- [ ] Confirmar que nenhum arquivo .env, token, chave, exportação de banco, log privado ou dado de vendedor está no histórico público.

## Obrigações AGPL e publicação
- [ ] Revisar com profissional habilitado a adequação da AGPL-3.0-only à operação hospedada e aos serviços externos.
- [ ] Confirmar avisos legais visíveis na interface e acesso ao texto da licença.
- [ ] Confirmar que o link de código-fonte aponta para o código correspondente à versão implantada.
- [ ] Definir como disponibilizar o código-fonte correspondente de versões modificadas operadas por terceiros, conforme seção 13.
- [ ] Separar claramente licença do software, marca VENDE+, domínios, conteúdo, dados e serviços externos.
- [ ] Confirmar avisos de copyright e identificação correta dos titulares no repositório.

## Qualidade e governança
- [ ] CI de testes, esquema, build e auditoria de navegador concluídos.
- [ ] Documentação de instalação, configuração, operação e segurança revisada.
- [ ] Política de reporte responsável de vulnerabilidades publicada.
- [ ] Processo de revisão, triagem de issues, releases e manutenção definido.
- [ ] Plano de resposta a incidentes e remoção de segredos publicado.
- [ ] Aprovação final do mantenedor registrada antes de mesclar a licença na branch principal.

## Evidências desta proposta
- PR: https://github.com/bacharelado/vendeplus/pull/51
- Branch de preparação: chore/open-source-agpl-3
- CI de testes e auditoria de navegador: aprovadas nesta revisão.
- Preview de branch: https://chore-open-source-agpl-3.vendeplus.pages.dev
- A licença ainda não foi adotada na branch principal e não foi feito deploy de produção.
