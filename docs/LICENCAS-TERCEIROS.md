# Avisos de dependências e serviços de terceiros

Este inventário foi gerado a partir dos campos `license` presentes em `package-lock.json` na revisão desta proposta. Ele é um ponto de partida, não uma auditoria jurídica completa nem substitui os textos de licença de cada pacote.

## Dependências npm

Foram identificados 78 pacotes com campo de licença no lockfile:

| Licença declarada no lockfile | Pacotes |
|---|---:|
| MIT | 72 |
| Apache-2.0 | 4 |
| ISC | 1 |
| BSD-3-Clause | 1 |

A maioria dos pacotes é de desenvolvimento ou ferramentas transitivas. Consulte `package-lock.json` para nome, versão, integridade, dependências e licença declarada por pacote. Antes de distribuir bundles ou binários, confirme os avisos e textos exigidos pelas licenças aplicáveis, inclusive dependências opcionais e transitivas.

## Fontes, conteúdo e serviços externos identificados

- **Google Fonts:** a folha de estilos carrega DM Sans e Manrope remotamente a partir de Google Fonts. Não há fontes auto-hospedadas identificadas na folha de estilos consultada. Confirme os termos da família de fonte específica antes de copiar ou redistribuir arquivos de fonte.
- **Cloudinary:** serviço externo usado para armazenar/entregar fotos de anúncios. Fotos enviadas por vendedores são conteúdo de usuários e não passam a ser propriedade do projeto por estarem hospedadas no serviço.
- **YouTube:** vídeos são incorporados por URL externa; o conteúdo audiovisual permanece sujeito aos direitos de seus titulares e aos termos do YouTube.
- **Identidade visual e imagens do projeto:** favicon SVG e imagem Open Graph são ativos do repositório. A origem/autoria e eventuais componentes de terceiros ainda precisam ser confirmadas pelo mantenedor antes de declarar que todos os ativos podem ser relicenciados sob AGPL-3.0-only.
- **Dados e segredos:** dados de usuários, anúncios privados, credenciais, tokens, chaves e configurações secretas não fazem parte da licença de código aberto e não devem ser publicados.

## Limitações desta revisão

- Os campos de licença do lockfile são metadados declarados pelos pacotes; não foram verificados individualmente contra cada texto legal upstream.
- Este inventário não cobre automaticamente todos os arquivos históricos, capturas, imagens, exemplos, conteúdo de usuários ou contribuições feitas fora do GitHub.
- A titularidade do código e o direito de cada autor de licenciá-lo sob AGPL-3.0-only precisam ser confirmados.
- A licença AGPL do software não concede direitos sobre a marca VENDE+, nomes, logotipos, domínios ou conteúdo de terceiros. Consulte [TRADEMARKS.md](../TRADEMARKS.md).

Atualize este documento quando dependências, serviços ou ativos forem adicionados, removidos ou substituídos.
