// Página "Sobre": quem faz, como as contas são conferidas, de onde vêm os dados, privacidade.
import { extend } from "./index";

extend({
  en: {
    "about.title": "About toolbox",
    "about.description": "Who makes toolbox, how each calculator is checked against official sources and real bank simulations, where the data comes from and what is collected.",
    "about.lede": "Free calculators and developer tools in Portuguese, English and Spanish, made with care, with no ads, no sign-up and no cookies.",
    "about.who.title": "Who makes it",
    "about.who.text": "toolbox is made by Fernando Carletti as a personal project. The source code is public on GitHub.",
    "about.repo": "Source code on GitHub",
    "about.method.title": "How the calculations are checked",
    "about.method.items":
      "Mortgage: the schedules are compared row by row with real simulations from Brazilian banks (Banestes, Santander and Caixa).|Inflation: Brazilian indices follow the convention of the Central Bank of Brazil's Calculadora do Cidadão; the US CPI follows the BLS inflation calculator.|Take-home pay: the INSS and income tax tables come from each year's official acts and are tested against the published figures.|Hashes, UUIDs and CPF/CNPJ: checked against official test vectors and examples (RFCs, FIPS, Receita Federal).|Every calculation has automated tests that run before each release.",
    "about.data.title": "Where the data comes from",
    "about.data.items":
      "Brazilian price indices, CDI, Selic, TR and exchange rates: the Central Bank of Brazil's time series (SGS), with data from IBGE, FGV and Fipe.|US CPI-U: Bureau of Labor Statistics. Euro area HICP: Eurostat. Mexico's INPC: Banco de México, from INEGI data.|The data is updated automatically every day and published with the site; each tool shows the date of its latest figures.",
    "about.privacy.title": "Privacy",
    "about.privacy.text":
      "Everything runs in your browser: nothing you type is sent anywhere. There are no ads and no cookies. The site keeps only anonymous usage counts (which tool was opened or used), with no identifier, and sends nothing when your browser asks not to be tracked.",
    "about.contact.title": "Corrections and suggestions",
    "about.contact.text": "Found a mistake, or missing a tool or an index? Open an issue on GitHub.",
    "about.issues": "Open an issue",
  },
  pt: {
    "about.title": "Sobre o toolbox",
    "about.description": "Quem faz o toolbox, como cada calculadora é conferida com fontes oficiais e simulações reais de bancos, de onde vêm os dados e o que é coletado.",
    "about.lede": "Calculadoras e ferramentas grátis em português, inglês e espanhol, feitas com cuidado, sem anúncio, sem cadastro e sem cookies.",
    "about.who.title": "Quem faz",
    "about.who.text": "O toolbox é feito por Fernando Carletti, como projeto pessoal. O código-fonte é público no GitHub.",
    "about.repo": "Código-fonte no GitHub",
    "about.method.title": "Como as contas são conferidas",
    "about.method.items":
      "Financiamento: as tabelas são comparadas linha a linha com simulações reais de bancos (Banestes, Santander e Caixa).|Inflação: os índices brasileiros seguem a convenção da Calculadora do Cidadão do Banco Central; o CPI dos EUA segue a calculadora do BLS.|Salário líquido: as tabelas de INSS e IR vêm dos atos oficiais de cada ano e são testadas contra os valores publicados.|Hashes, UUIDs e CPF/CNPJ: conferidos com os vetores de teste e exemplos oficiais (RFCs, FIPS, Receita Federal).|Toda conta tem testes automáticos que rodam antes de cada publicação.",
    "about.data.title": "De onde vêm os dados",
    "about.data.items":
      "Índices de preços brasileiros, CDI, Selic, TR e câmbio: séries temporais do Banco Central (SGS), com dados de IBGE, FGV e Fipe.|CPI-U dos EUA: Bureau of Labor Statistics. HICP da zona do euro: Eurostat. INPC do México: Banco de México, com dados do INEGI.|Os dados são atualizados sozinhos todo dia e publicados com o site; cada ferramenta mostra a data dos números mais recentes.",
    "about.privacy.title": "Privacidade",
    "about.privacy.text":
      "Tudo roda no seu navegador: nada do que você digita é enviado. Não há anúncios nem cookies. O site guarda só contagens anônimas de uso (qual ferramenta foi aberta ou usada), sem identificador, e não envia nada quando o seu navegador pede para não ser rastreado.",
    "about.contact.title": "Correções e sugestões",
    "about.contact.text": "Achou um erro, ou falta uma ferramenta ou um índice? Abra uma issue no GitHub.",
    "about.issues": "Abrir uma issue",
  },
  es: {
    "about.title": "Acerca de toolbox",
    "about.description": "Quién hace toolbox, cómo se verifica cada calculadora con fuentes oficiales y simulaciones reales de bancos, de dónde vienen los datos y qué se recopila.",
    "about.lede": "Calculadoras y herramientas gratis en español, portugués e inglés, hechas con cuidado, sin anuncios, sin registro y sin cookies.",
    "about.who.title": "Quién lo hace",
    "about.who.text": "toolbox lo hace Fernando Carletti como proyecto personal. El código fuente es público en GitHub.",
    "about.repo": "Código fuente en GitHub",
    "about.method.title": "Cómo se verifican los cálculos",
    "about.method.items":
      "Crédito hipotecario: las tablas se comparan fila por fila con simulaciones reales de bancos brasileños (Banestes, Santander y Caixa).|Inflación: los índices brasileños siguen la convención de la Calculadora do Cidadão del Banco Central de Brasil; el CPI de EE. UU. sigue la calculadora del BLS.|Salario neto: las tablas de INSS e impuesto sobre la renta vienen de los actos oficiales de cada año y se prueban con las cifras publicadas.|Hashes, UUID y CPF/CNPJ: verificados con los vectores de prueba y ejemplos oficiales (RFC, FIPS, Receita Federal).|Cada cálculo tiene pruebas automáticas que se ejecutan antes de cada publicación.",
    "about.data.title": "De dónde vienen los datos",
    "about.data.items":
      "Índices de precios de Brasil, CDI, Selic, TR y tipos de cambio: series del Banco Central de Brasil (SGS), con datos de IBGE, FGV y Fipe.|CPI-U de EE. UU.: Bureau of Labor Statistics. HICP de la zona euro: Eurostat. INPC de México: Banco de México, con datos del INEGI.|Los datos se actualizan solos cada día y se publican con el sitio; cada herramienta muestra la fecha de las cifras más recientes.",
    "about.privacy.title": "Privacidad",
    "about.privacy.text":
      "Todo funciona en tu navegador: nada de lo que escribes se envía. No hay anuncios ni cookies. El sitio guarda solo conteos anónimos de uso (qué herramienta se abrió o usó), sin identificador, y no envía nada cuando tu navegador pide no ser rastreado.",
    "about.contact.title": "Correcciones y sugerencias",
    "about.contact.text": "¿Encontraste un error, o falta una herramienta o un índice? Abre un issue en GitHub.",
    "about.issues": "Abrir un issue",
  },
});
