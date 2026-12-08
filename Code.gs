/**
 * SISTEMA QSMS — Backend (Google Apps Script)
 *
 * Cole este arquivo em Extensões > Apps Script de uma PLANILHA NOVA do Google Sheets.
 * Passo a passo completo no arquivo LEIA-ME.md.
 */

// ====================== CONFIGURAÇÃO (edite ANTES de rodar setup) ======================
const ADMIN_EMAIL = 'seu.email@empresa.com';
const ADMIN_NOME  = 'Administrador';
const ADMIN_SENHA = 'Troque-Esta-Senha-2026';   // mínimo 8 caracteres. Apague daqui depois do setup.
// =======================================================================================

const SESSAO_SEG = 6 * 60 * 60;                  // sessão de 6 horas (máximo do CacheService)
const PERFIS = ['admin', 'editor', 'administrativo', 'gerencia', 'leitor', 'contratos', 'docmensal'];   // admin = coordenador/gestor; editor = TST; administrativo = só Funcionários Machine; gerencia = só indicadores; contratos = empresas terceiras e contratos; docmensal = documentação mensal
const ADMIN_ONLY = ['Obras', 'Documentos', 'BaseIA', 'Normas', 'AvaliacoesTST', 'RotinaModelos', 'Indicadores', 'AtivExtras', 'Auditoria', 'Campanhas', 'TiposAchado', 'Config'];   // abas que só o admin altera
const IA_MODEL = 'gemini-3.8-flash';                     // modelo Gemini usado em todas as funções de IA (pode ser trocado pela propriedade IA_MODEL)
const IA_LIMITE_DIA = 40;                                // perguntas por usuário por dia no Assistente SST (administrador: sem limite)
const IA_LIMITE_SECRETARIO = 15;                         // mensagens por dia no Secretário (administrador: sem limite)
const IA_LIMITE_FORM = 20;                               // 'Preencher com IA' / análise de foto por dia (administrador: sem limite)
const IA_LIMITE_ATA = 3;                                 // atas geradas por IA por dia (administrador: sem limite)
const ARQ_AUDIO_MAX = 20 * 1024 * 1024;                  // gravação de reunião                                // perguntas por usuário por dia (controla custo)
const IA_BASE_MAX = 20000;                               // caracteres da base interna enviados à IA
const ARQ_MAX_BYTES = 8 * 1024 * 1024;                   // tamanho máximo por arquivo

// Colunas de cada aba. A primeira coluna é sempre "id".
const SCHEMA = {
  Usuarios:     ['id', 'email', 'nome', 'perfil', 'ativo', 'salt', 'hash', 'cargo', 'obras', 'funcId', 'abas', 'ultimoAcesso'],   // abas: o que o usuário enxerga no menu (vazio = padrão do perfil)
  Config:       ['id', 'chave', 'valor', 'atualizadoEm'],   // configurações globais do sistema (ex.: marco zero da rotina)
  Obras:        ['id', 'nome', 'ativo', 'gestor', 'gestorEmail', 'escopo', 'endereco', 'inicio', 'previsao', 'obs'],
  Indicadores:  ['id', 'mes', 'obra', 'vt', 'dss', 'pit', 'acoes', 'insp', 'pt', 'apr', 'nv', 'ne', 'hht',
                 'acomp', 'melh', 'desvA', 'desvT', 'obs'],
  Terceiros:    ['id', 'obra', 'empresa', 'nome', 'funcao', 'qtd', 'status', 'obs',
                 'empresaId', 'dataMobilizacao', 'dataDesmobilizacao', 'dataAvaliacao', 'dataLiberacao', 'avaliador',
                 'integracao', 'motivo', 'outrosTrein', 'situacaoObra', 'vinculo', 'ambientacao', 'ambientacaoData', 'motivoDesmob',
                 'asoData', 'asoVenc', 'treinTipo', 'treinData', 'treinVenc'],
  Empresas:     ['id', 'obra', 'nome', 'tipo', 'status', 'cnpj', 'contato', 'escopo', 'mobilizacao', 'desmobilizacao', 'obs', 'email', 'portalOk', 'portalOkEm',
                 'contratoNum', 'contratoInicio', 'contratoFim', 'aditivo', 'aditivoData', 'aditivoObs', 'contratoEncerrado', 'encerramentoData', 'encerramentoJust'],
  DocsEmpresa:  ['id', 'empresaId', 'doc', 'status', 'dataAvaliacao', 'validade', 'justificativa', 'arquivoId', 'arquivoNome', 'origem', 'enviadoEm', 'conferido', 'dataRealizacao'],
  LinksPortal:  ['id', 'token', 'empresaId', 'criadoPor', 'criadoEm', 'expira', 'ativo'],   // links do portal do terceiro (nunca vão para o navegador)
  LinksPonto:   ['id', 'token', 'itemId', 'criadoPor', 'criadoEm', 'expira', 'ativo'],   // link por ponto da vistoria (público)
  OcorrEmp:     ['id', 'data', 'obra', 'empresaId', 'empresa', 'titulo', 'descricao', 'negativo', 'status', 'dataResolucao', 'resolucao', 'foto1', 'foto2', 'foto3', 'email', 'nome'],
  DocsRecebidos:['id', 'data', 'obra', 'empresaId', 'empresa', 'tipo', 'descricao', 'arquivoId', 'arquivoNome', 'email', 'nome'],
  TercDocs:     ['id', 'trabId', 'doc', 'status', 'dataAvaliacao', 'validade', 'justificativa', 'arquivoId', 'arquivoNome', 'dataRealizacao', 'origem', 'enviadoEm', 'conferido'],
  Auditorias5S: ['id', 'data', 'obra', 'area', 'seiri', 'seiton', 'seiso', 'seiketsu', 'shitsuke', 'auditor', 'obs',
                 'fotoAntes', 'fotoDepois'],
  Desvios:      ['id', 'data', 'obra', 'tipo', 'what', 'why', 'where', 'who', 'when', 'how', 'howmuch',
                 'prioridade', 'status', 'dataConclusao', 'fotoFisc', 'fotoAcao', 'fotoSol'],
  Treinamentos: ['id', 'obra', 'colaborador', 'vinculo', 'empresa', 'tipo', 'emissao', 'vencimento', 'obs', 'funcId', 'horas'],
  Ocorrencias:  ['id', 'data', 'obra', 'tipo', 'envolvido', 'empresa', 'descricao', 'causa', 'acao', 'cat',
                 'diasPerdidos', 'status', 'fotoA', 'fotoB'],
  Funcionarios: ['id', 'nome', 'matricula', 'funcao', 'obra', 'admissao', 'status', 'asoVenc', 'tamanhos', 'obs', 'vinculo', 'asoData', 'atividade', 'treinTipo', 'treinData', 'treinVenc', 'centroCusto'],
  ObraFotos:    ['id', 'obra', 'data', 'titulo', 'descricao', 'categoria', 'fotoId', 'fotoNome', 'email', 'nome'],
  ObraExtintores:['id', 'obra', 'local', 'classe', 'tipo', 'capacidade', 'quantidade', 'validade', 'situacao', 'obs'],
  ObraApont:    ['id', 'obra', 'data', 'assunto', 'descricao', 'gravidade', 'status', 'prazo', 'gestor', 'resposta', 'respostaEm', 'fotoId', 'fotoNome', 'registradoPor', 'registradoEm'],
  Pendencias:   ['id', 'data', 'obra', 'categoria', 'titulo', 'descricao', 'responsavel', 'prazo', 'status', 'resolvidoEm', 'obs', 'registradoPor', 'foto1', 'foto2', 'foto3', 'arquivoId', 'arquivoNome'],   // acompanhamentos a resolver (por obra ou Corporativo); prazo vencido vira alerta
  Tratativas:   ['id', 'origem', 'refId', 'obra', 'data', 'motivo', 'acao', 'novaPrevisao', 'autor', 'criadoEm'],   // histórico de tratativa/motivo do atraso por ação (Central de ações)
  EPIs:         ['id', 'funcId', 'data', 'epi', 'ca', 'qtd', 'validade', 'motivo', 'assinado', 'obs', 'assinaturaId', 'assinadoEm', 'assinadoNome'],
  FuncDocs:     ['id', 'funcId', 'doc', 'status', 'dataAvaliacao', 'validade', 'justificativa', 'arquivoId', 'arquivoNome', 'dataRealizacao'],
  LinksAssin:   ['id', 'token', 'funcId', 'epiIds', 'criadoPor', 'criadoEm', 'expira', 'usadoEm'],   // links de assinatura da ficha de EPI (nunca vão para o navegador)
  Maquinas:     ['id', 'empresaId', 'tipo', 'identificacao', 'descricao', 'checklistData', 'validade', 'resultado', 'responsavel', 'laudoValidade', 'obs', 'arquivoId'],
  Programas:    ['id', 'tipo', 'escopo', 'empresa', 'obra', 'versao', 'emissao', 'validade', 'status', 'responsavel', 'obs', 'arquivoId'],
  Advertencias: ['id', 'tipo', 'dataOcorrencia', 'data', 'obra', 'funcId', 'empresaId', 'nome', 'funcao', 'empresa', 'contrato', 'local', 'grau', 'relato', 'baseNC', 'normas',
                 'orientacao', 'reinc', 'testemunhas', 'responsavel', 'cargoResp', 'status', 'fotoA', 'fotoB', 'fotoC', 'fotoD', 'arquivoId'],
  LinksProva:   ['id', 'token', 'cursoId', 'titulo', 'ref', 'tipo', 'horas', 'vm', 'minimo', 'questoes', 'obra', 'criadoPor', 'criadoEm', 'expira', 'ativo'],   // gabarito: nunca vai para o navegador
  Provas:       ['id', 'linkId', 'cursoId', 'titulo', 'tipo', 'nome', 'cpfMask', 'cpfHash', 'funcId', 'trabId', 'vinculo', 'obra', 'tentativa', 'nota', 'acertos', 'total', 'aprovado', 'data', 'assinaturaId', 'validade', 'minimo', 'horas', 'liberada', 'arquivoId', 'arquivoNome', 'respostas', 'cpf'],   // cpf completo: só sai do servidor para imprimir o certificado (provaVer)
  RegistrosSeg: ['id', 'funcId', 'data', 'tipo', 'pontos', 'descricao', 'registradoPor'],
  Documentos:   ['id', 'nome', 'categoria', 'nr', 'obra', 'responsavel', 'emissao', 'validade', 'status',
                 'arquivoId', 'arquivoNome', 'visivel', 'obs'],
  AtivExtras:   ['id', 'mes', 'email', 'nome', 'audiencias', 'reunioes', 'treinExt', 'vistorias', 'pareceres', 'docs', 'outros', 'obs'],
  Auditoria:    ['id', 'quando', 'email', 'nome', 'acao', 'aba', 'regId', 'resumo'],   // log de auditoria do sistema
  BaseIA:       ['id', 'titulo', 'texto', 'ativo'],
  Normas:       ['id', 'tipo', 'numero', 'titulo', 'url', 'status', 'ultimaAtualizacao', 'paginaEm', 'hash', 'verificadoEm',
                 'mudou', 'mudouEm', 'anterior', 'aplicavel', 'notas', 'erro', 'resumo'],
  AvaliacoesTST:['id', 'funcId', 'mes', 'obra', 'avaliador', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8',
                 'fortes', 'melhorar', 'metas', 'status', 'ciencia', 'cienciaEm'],
  RotinaModelos:['id', 'cargo', 'tarefa', 'tipo', 'frequencia', 'meta', 'porObra', 'ativo', 'pessoa'],   // pessoa (e-mail) opcional: se preenchido, a rotina vale só para essa pessoa; vazio = todos do cargo
  RotinaRegs:   ['id', 'data', 'email', 'nome', 'obra', 'modeloId', 'tarefa', 'qtd', 'obs'],
  Atividades:   ['id', 'data', 'obra', 'tipo', 'qtd', 'entrada', 'saida', 'obs', 'arquivoId', 'arquivoNome', 'email', 'nome', 'comprovacao', 'assunto', 'detalhado', 'arquivoId2', 'arquivoNome2', 'arquivoId3', 'arquivoNome3', 'empresa'],   // empresa vinculada (PT/APR: terceira ou "Própria (Machine)")
  InspCampo:    ['id', 'lote', 'data', 'obra', 'local', 'inspetorEmail', 'inspetor', 'achado', 'porque', 'nr', 'risco', 'responsavel', 'prazo',
                 'status', 'solucao', 'dataSolucao', 'fotoAntes', 'fotoDepois', 'criadoEm', 'resolvidoPor',
                 'tipo', 'area', 'seiri', 'seiton', 'seiso', 'seiketsu', 'shitsuke', 'origem', 'solucaoProposta', 'fotosExtra', 'requerAcao',
                 'avaliacao', 'avaliadoPor', 'avaliadoEm', 'notaAntes', 'avaliacaoObs', 'reincN', 'reincData', 'reincLog', 'confPor', 'confEm', 'solFonte',
                 'vincTipo', 'vincId', 'vincNome'],   // vínculo opcional da vistoria a um cadastro (empresa/terceiro, funcionário ou obra/apontamento)
  TiposAchado:  ['id', 'nome', 'ativo'],
  LinksResp:    ['id', 'token', 'lote', 'obra', 'responsavel', 'criadoPor', 'criadoEm', 'expira'],   // links de resposta do gestor (nunca vão para o navegador)
  LiberacoesExc:['id', 'obra', 'empresaId', 'empresa', 'trabalhador', 'liberadoPor', 'cargoLib', 'data', 'prazo', 'pendencias', 'justificativa',
                 'recomendacaoSST', 'arquivoId', 'arquivoNome', 'status', 'dataRegularizacao', 'obsRegularizacao', 'registradoPor', 'registradoEm'],
  Campanhas:    ['id', 'mes', 'campanha', 'acao', 'dataSugerida', 'responsavel', 'obras', 'publico', 'status', 'dataRealizada', 'obs'],
  Reunioes:     ['id', 'data', 'obra', 'titulo', 'tipo', 'local', 'horaIni', 'horaFim', 'participantes', 'pauta', 'transcricao', 'ata',
                 'audioId', 'audioNome', 'email', 'responsavel', 'status', 'criadoEm'],
  SecretarioMsgs:['id', 'email', 'data', 'hora', 'role', 'texto'],
  AcompContratos:['id', 'data', 'obra', 'titulo', 'descricao', 'empresa', 'responsavel', 'status', 'obs'],
  DocsMensais:['id', 'mes', 'obra', 'empresaId', 'empresa', 'categoria', 'status', 'dataEnvio', 'dataAnalise', 'analisadoPor', 'justificativa', 'arquivoId', 'arquivoNome', 'obs', 'solicitadoPor', 'solicitadoEm'],
  ConfigSistema:['id', 'chave', 'valor', 'alteradoPor', 'alteradoEm']
};
const INSP_RISCOS = ['Baixo', 'Médio', 'Alto', 'Crítico'];
const INSP_STATUS = ['Aberta', 'Em andamento', 'Concluída'];
const CAMP27 = [{"mes": "2027-01", "campanha": "Janeiro Branco: saúde mental e bem-estar no trabalho", "acao": "Lançamento da campanha: DSS de abertura com o tema do mês (Saúde mental, convivência e pausas) e divulgação (cartaz ou banner) em todas as obras", "dataSugerida": "2027-01-04", "responsavel": "TST e RH", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-01", "campanha": "Janeiro Branco: saúde mental e bem-estar no trabalho", "acao": "Planejamento anual de SST: metas e indicadores de 2027 com gestores", "dataSugerida": "2027-01-07", "responsavel": "Coordenação SST", "obras": "Todas", "publico": "Gestores", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-01", "campanha": "Janeiro Branco: saúde mental e bem-estar no trabalho", "acao": "Ação educativa: palestra ou oficina de 20 a 30 minutos com lista de presença e fotos", "dataSugerida": "2027-01-13", "responsavel": "TST e RH", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-01", "campanha": "Janeiro Branco: saúde mental e bem-estar no trabalho", "acao": "Revisão do inventário de riscos e do PGR (anual)", "dataSugerida": "2027-01-20", "responsavel": "Coordenação SST", "obras": "Todas", "publico": "SESMT", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-01", "campanha": "Janeiro Branco: saúde mental e bem-estar no trabalho", "acao": "Ação prática: inspeção temática e Pit Stop com o tema da campanha", "dataSugerida": "2027-01-21", "responsavel": "TST e RH", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-01", "campanha": "Janeiro Branco: saúde mental e bem-estar no trabalho", "acao": "Encerramento: avaliar a campanha (participação, fotos, lições) e enviar o resumo ao gestor de cada obra", "dataSugerida": "2027-01-29", "responsavel": "TST e RH", "obras": "Todas", "publico": "Gestores e TST", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-02", "campanha": "Calor e hidratação no trabalho (verão)", "acao": "Lançamento da campanha: DSS de abertura com o tema do mês (Calor, hidratação, protetor solar e pausas) e divulgação (cartaz ou banner) em todas as obras", "dataSugerida": "2027-02-01", "responsavel": "TST", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-02", "campanha": "Calor e hidratação no trabalho (verão)", "acao": "Ação educativa: palestra ou oficina de 20 a 30 minutos com lista de presença e fotos", "dataSugerida": "2027-02-10", "responsavel": "TST", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-02", "campanha": "Calor e hidratação no trabalho (verão)", "acao": "Ação prática: inspeção temática e Pit Stop com o tema da campanha", "dataSugerida": "2027-02-18", "responsavel": "TST", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-02", "campanha": "Calor e hidratação no trabalho (verão)", "acao": "Encerramento: avaliar a campanha (participação, fotos, lições) e enviar o resumo ao gestor de cada obra", "dataSugerida": "2027-02-26", "responsavel": "TST", "obras": "Todas", "publico": "Gestores e TST", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-03", "campanha": "Mulheres na obra: segurança, respeito e saúde (Dia 8/3) + Março Azul", "acao": "Lançamento da campanha: DSS de abertura com o tema do mês (Segurança, respeito e saúde da mulher; prevenção do câncer colorretal) e divulgação (cartaz ou banner) em todas as obras", "dataSugerida": "2027-03-01", "responsavel": "TST e RH", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-03", "campanha": "Mulheres na obra: segurança, respeito e saúde (Dia 8/3) + Março Azul", "acao": "Ação educativa: palestra ou oficina de 20 a 30 minutos com lista de presença e fotos", "dataSugerida": "2027-03-10", "responsavel": "TST e RH", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-03", "campanha": "Mulheres na obra: segurança, respeito e saúde (Dia 8/3) + Março Azul", "acao": "Ação prática: inspeção temática e Pit Stop com o tema da campanha", "dataSugerida": "2027-03-18", "responsavel": "TST e RH", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-03", "campanha": "Mulheres na obra: segurança, respeito e saúde (Dia 8/3) + Março Azul", "acao": "Encerramento: avaliar a campanha (participação, fotos, lições) e enviar o resumo ao gestor de cada obra", "dataSugerida": "2027-03-26", "responsavel": "TST e RH", "obras": "Todas", "publico": "Gestores e TST", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-04", "campanha": "Abril Verde: prevenção de acidentes e doenças do trabalho", "acao": "Lançamento da campanha: DSS de abertura com o tema do mês (Dia Mundial da SST (28/4): cultura de prevenção) e divulgação (cartaz ou banner) em todas as obras", "dataSugerida": "2027-04-05", "responsavel": "Coordenação SST e TST", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-04", "campanha": "Abril Verde: prevenção de acidentes e doenças do trabalho", "acao": "Ação educativa: palestra ou oficina de 20 a 30 minutos com lista de presença e fotos", "dataSugerida": "2027-04-14", "responsavel": "Coordenação SST e TST", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-04", "campanha": "Abril Verde: prevenção de acidentes e doenças do trabalho", "acao": "Ação prática: inspeção temática e Pit Stop com o tema da campanha", "dataSugerida": "2027-04-15", "responsavel": "Coordenação SST e TST", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-04", "campanha": "Abril Verde: prevenção de acidentes e doenças do trabalho", "acao": "Dia Mundial da Segurança e Saúde no Trabalho (28/4): DSS e ação especial", "dataSugerida": "2027-04-28", "responsavel": "Coordenação SST e TST", "obras": "Todas", "publico": "Todos", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-04", "campanha": "Abril Verde: prevenção de acidentes e doenças do trabalho", "acao": "Encerramento: avaliar a campanha (participação, fotos, lições) e enviar o resumo ao gestor de cada obra", "dataSugerida": "2027-04-30", "responsavel": "Coordenação SST e TST", "obras": "Todas", "publico": "Gestores e TST", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-05", "campanha": "Maio Amarelo: segurança no trânsito", "acao": "Lançamento da campanha: DSS de abertura com o tema do mês (Deslocamento, direção defensiva e frota) e divulgação (cartaz ou banner) em todas as obras", "dataSugerida": "2027-05-03", "responsavel": "TST e Gestor da obra", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-05", "campanha": "Maio Amarelo: segurança no trânsito", "acao": "Blitz de trânsito interno: inspeção de veículos, cintos e velocidade", "dataSugerida": "2027-05-11", "responsavel": "TST", "obras": "Todas", "publico": "Motoristas e operadores", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-05", "campanha": "Maio Amarelo: segurança no trânsito", "acao": "Ação educativa: palestra ou oficina de 20 a 30 minutos com lista de presença e fotos", "dataSugerida": "2027-05-12", "responsavel": "TST e Gestor da obra", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-05", "campanha": "Maio Amarelo: segurança no trânsito", "acao": "Ação prática: inspeção temática e Pit Stop com o tema da campanha", "dataSugerida": "2027-05-20", "responsavel": "TST e Gestor da obra", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-05", "campanha": "Maio Amarelo: segurança no trânsito", "acao": "Encerramento: avaliar a campanha (participação, fotos, lições) e enviar o resumo ao gestor de cada obra", "dataSugerida": "2027-05-28", "responsavel": "TST e Gestor da obra", "obras": "Todas", "publico": "Gestores e TST", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-06", "campanha": "Brigada, incêndio e emergência + Junho Vermelho (doação de sangue)", "acao": "Lançamento da campanha: DSS de abertura com o tema do mês (Prevenção de incêndio, rota de fuga e primeiros socorros) e divulgação (cartaz ou banner) em todas as obras", "dataSugerida": "2027-06-07", "responsavel": "TST e brigada", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-06", "campanha": "Brigada, incêndio e emergência + Junho Vermelho (doação de sangue)", "acao": "Ação educativa: palestra ou oficina de 20 a 30 minutos com lista de presença e fotos", "dataSugerida": "2027-06-09", "responsavel": "TST e brigada", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-06", "campanha": "Brigada, incêndio e emergência + Junho Vermelho (doação de sangue)", "acao": "Simulado de abandono e combate a princípio de incêndio", "dataSugerida": "2027-06-10", "responsavel": "TST e brigada", "obras": "Todas", "publico": "Todos", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-06", "campanha": "Brigada, incêndio e emergência + Junho Vermelho (doação de sangue)", "acao": "Ação prática: inspeção temática e Pit Stop com o tema da campanha", "dataSugerida": "2027-06-17", "responsavel": "TST e brigada", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-06", "campanha": "Brigada, incêndio e emergência + Junho Vermelho (doação de sangue)", "acao": "Encerramento: avaliar a campanha (participação, fotos, lições) e enviar o resumo ao gestor de cada obra", "dataSugerida": "2027-06-25", "responsavel": "TST e brigada", "obras": "Todas", "publico": "Gestores e TST", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-07", "campanha": "Julho Amarelo (hepatites) + Dia Nacional de Prevenção de Acidentes de Trabalho (27/7)", "acao": "Lançamento da campanha: DSS de abertura com o tema do mês (Higiene, vacinação e prevenção de acidentes) e divulgação (cartaz ou banner) em todas as obras", "dataSugerida": "2027-07-05", "responsavel": "Coordenação SST e TST", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-07", "campanha": "Julho Amarelo (hepatites) + Dia Nacional de Prevenção de Acidentes de Trabalho (27/7)", "acao": "Ação educativa: palestra ou oficina de 20 a 30 minutos com lista de presença e fotos", "dataSugerida": "2027-07-14", "responsavel": "Coordenação SST e TST", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-07", "campanha": "Julho Amarelo (hepatites) + Dia Nacional de Prevenção de Acidentes de Trabalho (27/7)", "acao": "Ação prática: inspeção temática e Pit Stop com o tema da campanha", "dataSugerida": "2027-07-15", "responsavel": "Coordenação SST e TST", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-07", "campanha": "Julho Amarelo (hepatites) + Dia Nacional de Prevenção de Acidentes de Trabalho (27/7)", "acao": "Dia Nacional de Prevenção de Acidentes de Trabalho (27/7): DSS e ação especial", "dataSugerida": "2027-07-27", "responsavel": "Coordenação SST e TST", "obras": "Todas", "publico": "Todos", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-07", "campanha": "Julho Amarelo (hepatites) + Dia Nacional de Prevenção de Acidentes de Trabalho (27/7)", "acao": "Encerramento: avaliar a campanha (participação, fotos, lições) e enviar o resumo ao gestor de cada obra", "dataSugerida": "2027-07-30", "responsavel": "Coordenação SST e TST", "obras": "Todas", "publico": "Gestores e TST", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-08", "campanha": "Ergonomia e postura (NR-17) + Agosto Lilás", "acao": "Lançamento da campanha: DSS de abertura com o tema do mês (Postura, manuseio de cargas e respeito no ambiente de trabalho) e divulgação (cartaz ou banner) em todas as obras", "dataSugerida": "2027-08-02", "responsavel": "TST e RH", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-08", "campanha": "Ergonomia e postura (NR-17) + Agosto Lilás", "acao": "Ação educativa: palestra ou oficina de 20 a 30 minutos com lista de presença e fotos", "dataSugerida": "2027-08-11", "responsavel": "TST e RH", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-08", "campanha": "Ergonomia e postura (NR-17) + Agosto Lilás", "acao": "Ação prática: inspeção temática e Pit Stop com o tema da campanha", "dataSugerida": "2027-08-19", "responsavel": "TST e RH", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-08", "campanha": "Ergonomia e postura (NR-17) + Agosto Lilás", "acao": "Encerramento: avaliar a campanha (participação, fotos, lições) e enviar o resumo ao gestor de cada obra", "dataSugerida": "2027-08-27", "responsavel": "TST e RH", "obras": "Todas", "publico": "Gestores e TST", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-09", "campanha": "Setembro Amarelo: valorização da vida + Semana Nacional de Trânsito", "acao": "Lançamento da campanha: DSS de abertura com o tema do mês (Saúde mental, apoio entre colegas e trânsito seguro) e divulgação (cartaz ou banner) em todas as obras", "dataSugerida": "2027-09-06", "responsavel": "TST e RH", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-09", "campanha": "Setembro Amarelo: valorização da vida + Semana Nacional de Trânsito", "acao": "Ação educativa: palestra ou oficina de 20 a 30 minutos com lista de presença e fotos", "dataSugerida": "2027-09-08", "responsavel": "TST e RH", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-09", "campanha": "Setembro Amarelo: valorização da vida + Semana Nacional de Trânsito", "acao": "Ação prática: inspeção temática e Pit Stop com o tema da campanha", "dataSugerida": "2027-09-16", "responsavel": "TST e RH", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-09", "campanha": "Setembro Amarelo: valorização da vida + Semana Nacional de Trânsito", "acao": "Semana Nacional de Trânsito (18 a 25/9): ação de trânsito seguro", "dataSugerida": "2027-09-20", "responsavel": "TST", "obras": "Todas", "publico": "Todos", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-09", "campanha": "Setembro Amarelo: valorização da vida + Semana Nacional de Trânsito", "acao": "Encerramento: avaliar a campanha (participação, fotos, lições) e enviar o resumo ao gestor de cada obra", "dataSugerida": "2027-09-24", "responsavel": "TST e RH", "obras": "Todas", "publico": "Gestores e TST", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-10", "campanha": "SIPAT e Outubro Rosa", "acao": "Lançamento da campanha: DSS de abertura com o tema do mês (Semana interna de prevenção de acidentes e prevenção do câncer de mama) e divulgação (cartaz ou banner) em todas as obras", "dataSugerida": "2027-10-04", "responsavel": "CIPA, Coordenação SST e TST", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-10", "campanha": "SIPAT e Outubro Rosa", "acao": "Ação educativa: palestra ou oficina de 20 a 30 minutos com lista de presença e fotos", "dataSugerida": "2027-10-13", "responsavel": "CIPA, Coordenação SST e TST", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-10", "campanha": "SIPAT e Outubro Rosa", "acao": "SIPAT: semana interna (sugestão: 18 a 22/10), com programação diária", "dataSugerida": "2027-10-18", "responsavel": "CIPA e Coordenação SST", "obras": "Todas", "publico": "Todos", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-10", "campanha": "SIPAT e Outubro Rosa", "acao": "Ação prática: inspeção temática e Pit Stop com o tema da campanha", "dataSugerida": "2027-10-21", "responsavel": "CIPA, Coordenação SST e TST", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-10", "campanha": "SIPAT e Outubro Rosa", "acao": "Encerramento: avaliar a campanha (participação, fotos, lições) e enviar o resumo ao gestor de cada obra", "dataSugerida": "2027-10-29", "responsavel": "CIPA, Coordenação SST e TST", "obras": "Todas", "publico": "Gestores e TST", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-11", "campanha": "Novembro Azul + Dia do TST (27/11) + segurança elétrica e EPI", "acao": "Lançamento da campanha: DSS de abertura com o tema do mês (Saúde do homem, EPI e eletricidade) e divulgação (cartaz ou banner) em todas as obras", "dataSugerida": "2027-11-01", "responsavel": "TST e Coordenação SST", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-11", "campanha": "Novembro Azul + Dia do TST (27/11) + segurança elétrica e EPI", "acao": "Ação educativa: palestra ou oficina de 20 a 30 minutos com lista de presença e fotos", "dataSugerida": "2027-11-10", "responsavel": "TST e Coordenação SST", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-11", "campanha": "Novembro Azul + Dia do TST (27/11) + segurança elétrica e EPI", "acao": "Ação prática: inspeção temática e Pit Stop com o tema da campanha", "dataSugerida": "2027-11-18", "responsavel": "TST e Coordenação SST", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-11", "campanha": "Novembro Azul + Dia do TST (27/11) + segurança elétrica e EPI", "acao": "Encerramento: avaliar a campanha (participação, fotos, lições) e enviar o resumo ao gestor de cada obra", "dataSugerida": "2027-11-26", "responsavel": "TST e Coordenação SST", "obras": "Todas", "publico": "Gestores e TST", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-11", "campanha": "Novembro Azul + Dia do TST (27/11) + segurança elétrica e EPI", "acao": "Reconhecimento do Dia do TST (27/11 cai em sábado: comemorar na sexta, 26/11)", "dataSugerida": "2027-11-26", "responsavel": "Gestores", "obras": "Todas", "publico": "TST e SESMT", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-12", "campanha": "Dezembro Laranja/Vermelho: pele, sol e prevenção de IST + balanço do ano", "acao": "Lançamento da campanha: DSS de abertura com o tema do mês (Proteção solar, prevenção de IST e fechamento do ano) e divulgação (cartaz ou banner) em todas as obras", "dataSugerida": "2027-12-06", "responsavel": "TST e Coordenação SST", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-12", "campanha": "Dezembro Laranja/Vermelho: pele, sol e prevenção de IST + balanço do ano", "acao": "Ação educativa: palestra ou oficina de 20 a 30 minutos com lista de presença e fotos", "dataSugerida": "2027-12-08", "responsavel": "TST e Coordenação SST", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-12", "campanha": "Dezembro Laranja/Vermelho: pele, sol e prevenção de IST + balanço do ano", "acao": "Balanço anual de SST 2027 e metas 2028 (reunião com gestores)", "dataSugerida": "2027-12-09", "responsavel": "Coordenação SST", "obras": "Todas", "publico": "Gestores", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-12", "campanha": "Dezembro Laranja/Vermelho: pele, sol e prevenção de IST + balanço do ano", "acao": "Ação prática: inspeção temática e Pit Stop com o tema da campanha", "dataSugerida": "2027-12-16", "responsavel": "TST e Coordenação SST", "obras": "Todas", "publico": "Todos os colaboradores e terceiros", "status": "Planejada", "dataRealizada": "", "obs": ""}, {"mes": "2027-12", "campanha": "Dezembro Laranja/Vermelho: pele, sol e prevenção de IST + balanço do ano", "acao": "Encerramento: avaliar a campanha (participação, fotos, lições) e enviar o resumo ao gestor de cada obra", "dataSugerida": "2027-12-31", "responsavel": "TST e Coordenação SST", "obras": "Todas", "publico": "Gestores e TST", "status": "Planejada", "dataRealizada": "", "obs": ""}];
// Atividades lançadas no "Lançar o dia". As que exigem evidência (anexo) não são gravadas sem arquivo.
const ATIV_TIPOS = ['Jornada', 'Relato do dia', 'Visita técnica', 'DSS realizado', 'Pit Stop', 'Ação do mês', 'Inspeção de segurança', 'PT emitidas', 'APR realizadas', 'Notificação verbal', 'Notificação escrita', 'Melhoria / padrão', 'Ação de urgência resolvida', 'Ponto a solucionar'];
const ATIV_URG = ['Ação de urgência resolvida', 'Ponto a solucionar'];   // demandas fora da rotina: entram como indicador do mês
const ATIV_EVID = ['DSS realizado', 'Pit Stop', 'Ação do mês', 'PT emitidas', 'APR realizadas', 'Melhoria / padrão'];
const BACKUP_MANTER = 30;   // quantas cópias da planilha ficam guardadas
const DADOS = Object.keys(SCHEMA).filter(function (n) { return n !== 'Usuarios' && n !== 'LinksResp' && n !== 'LinksAssin' && n !== 'LinksProva' && n !== 'LinksPortal' && n !== 'LinksPonto' && n !== 'ConfigSistema'; });

// ============================== INSTALAÇÃO (rodar 1 vez) ==============================
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SCHEMA).forEach(function (nome) {
    const cols = SCHEMA[nome];
    const sh = ss.getSheetByName(nome) || ss.insertSheet(nome);
    sh.getRange(1, 1, 1, cols.length).setValues([cols])
      .setFontWeight('bold').setBackground('#1f3d2f').setFontColor('#ffffff');
    sh.getRange(2, 1, Math.max(sh.getMaxRows() - 1, 1), cols.length).setNumberFormat('@'); // tudo como texto
    sh.setFrozenRows(1);
  });
  ['Sheet1', 'Página1', 'Planilha1'].forEach(function (n) {
    const sh = ss.getSheetByName(n);
    if (sh && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });
  // O primeiro administrador só é criado se ainda não houver nenhum usuário.
  if (ler_('Usuarios').length === 0) {
    if (!ADMIN_EMAIL || ADMIN_EMAIL === 'seu.email@empresa.com') {
      throw new Error('Edite ADMIN_EMAIL no topo do arquivo antes de rodar setup().');
    }
    if (!ADMIN_SENHA || ADMIN_SENHA.length < 8) {
      throw new Error('ADMIN_SENHA precisa ter 8 caracteres ou mais.');
    }
    salvarUsuario_({ email: ADMIN_EMAIL, nome: ADMIN_NOME, perfil: 'admin', ativo: 'Sim', senha: ADMIN_SENHA }, null);
  }
  semear_();
  semearDocs_();
  semearNormas_();
  semearRotina_();
  semearCampanhas_();
  instalarGatilho_(); // backup às 2h, normas às 6h, lembrete de rotina às 7h
  pasta_(); // cria a pasta de arquivos no Drive e pede a autorização do Drive
  ss.getSheetByName('Usuarios').hideSheet(); // guarda os hashes de senha: mantenha oculta
  Logger.log('Setup concluído. Agora faça a implantação como Aplicativo da Web (veja LEIA-ME.md).');
}

// Carga inicial: obras e indicadores de Outubro/2026 vindos da planilha antiga.
function semear_() {
  if (ler_('Obras').length === 0) {
    ['True', 'Fibrasa', 'Sotreq', 'Atacado SP', 'Corporativo', 'Tercam', 'Boulevard'].forEach(function (n) {
      salvar_('Obras', { nome: n, ativo: 'Sim' });
    });
  }
  if (ler_('Indicadores').length === 0) {
    // obra, vt, dss, pit, acoes, insp, pt, apr, nv, ne, desvAX, desvTX, qaX, incX
    const base = [
      ['True', 5, 5, 5, 1, 5, 0, 0, 10, 2, 21, 11, 0, 0],
      ['Fibrasa', 9, 5, 11, 1, 8, 1, 2, 3, 1, 13, 10, 1, 1],
      ['Sotreq', 7, 2, 7, 1, 8, 0, 0, 5, 1, 20, 18, 0, 0],
      ['Atacado SP', 2, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0],
      ['Corporativo', 4, 0, 0, 1, 0, 0, 0, 1, 0, 3, 1, 0, 0],
      ['Tercam', 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      ['Boulevard', 1, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0]
    ];
    base.forEach(function (b) {
      salvar_('Indicadores', {
        mes: '2026-10', obra: b[0], vt: b[1], dss: b[2], pit: b[3], acoes: b[4], insp: b[5], pt: b[6], apr: b[7],
        nv: b[8], ne: b[9], desvA: b[10], desvT: b[11],
        obs: 'Carga inicial (planilha antiga)'
      });
    });
  }
  if (ler_('Terceiros').length === 0) {
    // obra, status, quantidade (lote inicial: detalhe por empresa/trabalhador a lançar depois)
    const lotes = [
      ['True', 'Aprovado', 17], ['True', 'Aprovado com ressalva', 9],
      ['Fibrasa', 'Aprovado', 73], ['Fibrasa', 'Aprovado com ressalva', 10], ['Fibrasa', 'Reprovado', 2],
      ['Fibrasa', 'Aguardando liberação', 19],
      ['Sotreq', 'Aprovado', 11], ['Sotreq', 'Aprovado com ressalva', 4],
      ['Tercam', 'Aprovado', 21], ['Tercam', 'Aguardando liberação', 17],
      ['Boulevard', 'Aprovado', 7]
    ];
    lotes.forEach(function (l) {
      salvar_('Terceiros', { obra: l[0], empresa: 'Lote inicial (a detalhar)', qtd: l[2], status: l[1],
                             obs: 'Carga inicial (planilha antiga)' });
    });
  }
}

// Lista base de documentos de SST para controle. Confirme a aplicabilidade de cada item com o responsável técnico.
function semearDocs_() {
  if (ler_('Documentos').length > 0) return;
  const lista = [
    ['PGR – Programa de Gerenciamento de Riscos', 'Programa', 'NR-01'],
    ['Inventário de Riscos e Plano de Ação (integrante do PGR)', 'Programa', 'NR-01'],
    ['Ordens de Serviço de SST', 'Registro', 'NR-01'],
    ['Matriz de treinamentos obrigatórios por função', 'Treinamento', 'NR-01'],
    ['Procedimento de APR – Análise Preliminar de Risco', 'Procedimento', 'NR-01'],
    ['PCMSO – Programa de Controle Médico de Saúde Ocupacional', 'Programa', 'NR-07'],
    ['Controle de ASO (exames ocupacionais)', 'Registro', 'NR-07'],
    ['Dimensionamento do SESMT', 'Registro', 'NR-04'],
    ['CIPA – ata de eleição e posse, ou designação de responsável', 'Registro', 'NR-05'],
    ['Fichas de entrega de EPI', 'Registro', 'NR-06'],
    ['Plano de Atendimento a Emergências (PAE)', 'Programa', 'NR-01 / NR-23'],
    ['Brigada de incêndio e treinamento', 'Treinamento', 'NR-23'],
    ['Procedimento de trabalho em altura', 'Procedimento', 'NR-35'],
    ['Procedimento de Permissão de Trabalho (PT)', 'Procedimento', 'NR-35 / NR-33 / NR-10'],
    ['Procedimento de espaço confinado', 'Procedimento', 'NR-33'],
    ['Prontuário das instalações elétricas', 'Registro', 'NR-10'],
    ['Inventário de máquinas e equipamentos', 'Registro', 'NR-12'],
    ['Checklist e inspeção de andaimes e escadas', 'Registro', 'NR-18'],
    ['Análise Ergonômica do Trabalho (AET)', 'Laudo', 'NR-17'],
    ['Laudo de insalubridade e periculosidade', 'Laudo', 'NR-15 / NR-16'],
    ['LTCAT – Laudo Técnico das Condições Ambientais do Trabalho', 'Laudo', 'Lei 8.213/91'],
    ['Registro e investigação de acidentes / CAT', 'Registro', 'Lei 8.213/91'],
    ['Eventos de SST no eSocial (S-2210, S-2220, S-2240)', 'Registro', 'eSocial']
  ];
  lista.forEach(function (d) {
    salvar_('Documentos', { nome: d[0], categoria: d[1], nr: d[2], obra: 'Todas', status: 'Pendente', visivel: 'Não',
                            obs: 'Lista base: confirme a aplicabilidade com o responsável técnico.' });
  });
}

// ================================== API ==================================
function doGet() {
  return ContentService.createTextOutput('API QSMS ativa.');
}

function doPost(e) {
  let resp;
  try {
    const req = JSON.parse(e.postData.contents);
    resp = { ok: true, data: rotear_(req) };
  } catch (err) {
    resp = { ok: false, erro: String(err && err.message ? err.message : err) };
  } finally { LCACHE = null; }
  return ContentService.createTextOutput(JSON.stringify(resp)).setMimeType(ContentService.MimeType.JSON);
}

function rotear_(req) {
  if (req.acao === 'login') return login_(req.email, req.senha);
  if (req.acao === 'respGet' || req.acao === 'respFoto' || req.acao === 'respSalvar') return respPublico_(req);   // página do gestor: sem login, só com o link
  if (req.acao === 'assGet' || req.acao === 'assSalvar') throw new Error('A assinatura na tela foi desativada. A ficha de EPI é assinada em papel: procure a Segurança do Trabalho.');
  if (req.acao === 'provaGet' || req.acao === 'provaEnviar') return provaPublica_(req);
  if (req.acao === 'portalGet' || req.acao === 'portalEnviar' || req.acao === 'portalTrab' || req.acao === 'portalDesmob' || req.acao === 'portalNA' || req.acao === 'portalDocMensalGet' || req.acao === 'portalDocMensalEnviar' || req.acao === 'portalDocMensalNA' || req.acao === 'portalConvencao') return portalPublico_(req);   // portal do terceiro: sem login, só com o link da empresa
  if (req.acao === 'pontoGet' || req.acao === 'pontoEnviar') return pontoPublico_(req);   // link por ponto: sem login   // prova online: sem login, só com o link   // página de assinatura da ficha de EPI: sem login, só com o link

  const s0 = sessao_(req.token), real = s0.perfil;
  // gerência só consulta (regras do leitor); administrativo grava apenas as abas de Funcionários Machine
  const s = real === 'gerencia' ? Object.assign({}, s0, { perfil: 'leitor' }) : real === 'administrativo' ? Object.assign({}, s0, { perfil: 'editor' }) : s0;
  if (real === 'gerencia' && ['tudo', 'trocarSenha', 'sair'].indexOf(req.acao) < 0) throw new Error('O perfil Gerência tem acesso somente aos indicadores.');
  if (real === 'administrativo') admtvoGuarda_(req);
  if (real === 'contratos') contratosGuarda_(req);
  if (real === 'docmensal') docmensalGuarda_(req);
  const admin = s.perfil === 'admin';
  const edita = admin || s.perfil === 'editor' || s.perfil === 'contratos' || s.perfil === 'administrativo';
  const soAdmin = function (aba) { return ADMIN_ONLY.indexOf(aba) >= 0; };

  switch (req.acao) {
    case 'tudo': {
      LCACHE = lerLote_();
      const out = {};
      const meu = ler_('Usuarios').filter(function (x) { return x.email.toLowerCase() === s.email.toLowerCase(); })[0];
      DADOS.forEach(function (n) { if (n === 'SecretarioMsgs') return; try { out[n] = ler_(n); } catch (e) { if (['FuncDocs', 'Maquinas', 'Programas', 'Advertencias', 'Provas', 'Config', 'ObraFotos', 'ObraExtintores', 'ObraApont', 'Pendencias', 'AcompContratos', 'DocsMensais'].indexOf(n) >= 0) out[n] = []; else throw e; } });
      out.SecretarioMsgs = [];
      if (!admin) {
        // Quem não é admin só enxerga documentos publicados na Biblioteca e nunca recebe a base da IA.
        const minhasAbas = meu && meu.abas ? String(meu.abas).split(';') : [];   // o admin pode liberar Gestão SST e Campanhas para consulta
        if (minhasAbas.indexOf('ger') < 0) out.Documentos = out.Documentos.filter(function (d) { return d.visivel === 'Sim'; });
        out.BaseIA = [];
        out.Auditoria = [];
        // Campanhas são informativas: todos veem as das suas obras (e as marcadas "Todas"); a aba 'camp' libera a tela de gestão, não a consulta.
        var permC = obrasPerm_(meu);
        out.Campanhas = out.Campanhas.filter(function (c) {
          var ob = String(c.obras || '').trim();
          if (!ob || /^todas$/i.test(ob)) return true;
          if (!permC) return true;
          return permC.some(function (o) { return ob.indexOf(o) >= 0; });
        });
        out.SecretarioMsgs = [];
        // usuário limitado a obras (ex.: TST de uma obra) só recebe os dados dessas obras (filtro mais abaixo) e, por isso, enxerga TUDO dessas obras (qualquer pessoa)
        const perm = obrasPerm_(meu);
        // Reuniões: quem é restrito a obras vê as reuniões dessas obras (de qualquer pessoa); os demais, só as próprias.
        if (!perm) out.Reunioes = out.Reunioes.filter(function (r) { return r.email.toLowerCase() === s.email.toLowerCase(); });
        // avaliação de desempenho é confidencial: o TST só recebe as próprias avaliações concluídas (vale sempre, mesmo dentro da obra)
        out.AvaliacoesTST = out.AvaliacoesTST.filter(function (a) { return meu && meu.funcId && a.funcId === meu.funcId && a.status === 'Concluída'; });
        // Lançamentos: quem é restrito a obras enxerga nome/observação/evidência de todos daquelas obras; quem vê todas as obras só enxerga o próprio nome (privacidade), mas os números sempre somam nos indicadores.
        if (!perm) {
          out.RotinaRegs = out.RotinaRegs.map(function (x) {
            return x.email.toLowerCase() === s.email.toLowerCase() ? x : Object.assign({}, x, { email: '', nome: '', obs: '' });
          });
          out.Atividades = out.Atividades.map(function (x) {
            return x.email.toLowerCase() === s.email.toLowerCase() ? x : Object.assign({}, x, { email: '', nome: '', obs: '', arquivoId: '', arquivoNome: '' });
          });
        }
        if (perm) {
          const ok = function (o) { return perm.indexOf(o) >= 0; };
          out.Obras = out.Obras.filter(function (o) { return ok(o.nome); });
          DADOS.forEach(function (n) {
            if (n === 'Obras' || n === 'Documentos' || SCHEMA[n].indexOf('obra') < 0) return;
            out[n] = out[n].filter(function (x) { return ok(x.obra); });
          });
          const tid = {}, eid = {}, fid = {};
          out.Terceiros.forEach(function (t) { tid[t.id] = 1; });
          out.Empresas.forEach(function (e) { eid[e.id] = 1; });
          out.Funcionarios.forEach(function (f) { fid[f.id] = 1; });
          out.TercDocs = out.TercDocs.filter(function (d) { return tid[d.trabId]; });
          out.DocsEmpresa = out.DocsEmpresa.filter(function (d) { return eid[d.empresaId]; });
          out.EPIs = out.EPIs.filter(function (d) { return fid[d.funcId]; });
          out.FuncDocs = out.FuncDocs.filter(function (d) { return fid[d.funcId]; });
          out.Provas = out.Provas.filter(function (d) { return d.funcId ? fid[d.funcId] : ok(d.obra); });
          out.Maquinas = out.Maquinas.filter(function (d) { return eid[d.empresaId]; });
          out.RegistrosSeg = out.RegistrosSeg.filter(function (d) { return fid[d.funcId]; });
        }
      } else {
        out.Equipe = ler_('Usuarios').map(function (u) { return { id: u.id, email: u.email, nome: u.nome, perfil: u.perfil, ativo: u.ativo, cargo: u.cargo, obras: u.obras, funcId: u.funcId, abas: u.abas, ultimoAcesso: u.ultimoAcesso }; });
      }
      out.Provas = (out.Provas || []).map(function (x) { const y = Object.assign({}, x); delete y.cpfHash; delete y.cpf; return y; });
      out.NormasInfo = normasInfo_();
      if (real === 'administrativo') {   // só o que pertence aos funcionários Machine
        const manter = ['Funcionarios', 'FuncDocs', 'Treinamentos', 'EPIs', 'Provas', 'Obras', 'NormasInfo'];
        Object.keys(out).forEach(function (k) { if (manter.indexOf(k) < 0) out[k] = Array.isArray(out[k]) ? [] : out[k]; });
        out.Treinamentos = out.Treinamentos.filter(function (t) { return t.funcId; });
        out.Provas = out.Provas.filter(function (t) { return t.funcId; });
      }
      out.eu = Object.assign({}, s, { perfil: real, cargo: meu ? meu.cargo : '', obras: meu ? meu.obras : '', funcId: meu ? meu.funcId : '', abas: meu ? (meu.abas || '') : '' });
      atualizarAcesso_(s.email);
      return out;
    }
    case 'salvar': {
      if (req.aba === 'Provas' || req.aba === 'LinksProva' || req.aba === 'LinksPortal') throw new Error('Operação não permitida nesta aba.');
      validarAba_(req.aba);
      if (req.aba === 'Desvios' || req.aba === 'Auditorias5S') throw new Error('Desvios e 5S agora são lançados na Vistoria de campo.');
      if (!admin && req.linha && req.linha.obra && SCHEMA[req.aba].indexOf('obra') >= 0) {
        const perm = obrasPerm_(ler_('Usuarios').filter(function (x) { return x.email.toLowerCase() === s.email.toLowerCase(); })[0]);
        if (perm && perm.indexOf(String(req.linha.obra)) < 0) throw new Error('Esta obra não está liberada para o seu usuário.');
      }
      if (req.aba === 'Atividades') return salvarAtividade_(req.linha, s, admin);
      if (req.aba === 'EPIs') return salvarEPI_(req.linha, edita);
      if (req.aba === 'InspCampo') return salvarInsp_(req.linha, s, admin);
      if (req.aba === 'LiberacoesExc') return salvarLiberacao_(req.linha, s, admin, edita);
      if (req.aba === 'RotinaRegs') {
        // qualquer perfil registra a própria rotina; só o admin lança ou altera em nome de outra pessoa
        if (!req.linha || typeof req.linha !== 'object') throw new Error('Dados inválidos.');
        return comLock_(function () {
          const antigo = req.linha.id ? ler_('RotinaRegs').filter(function (x) { return x.id === String(req.linha.id); })[0] : null;
          if (antigo && !admin && antigo.email.toLowerCase() !== s.email.toLowerCase()) throw new Error('Sem permissão para esta ação.');
          if (!admin || !req.linha.email) { req.linha.email = s.email; req.linha.nome = s.nome; }
          return salvar_('RotinaRegs', req.linha);
        });
      }
      if (req.aba === 'Reunioes') {
        if (s.perfil === 'leitor' || !req.linha || typeof req.linha !== 'object') throw new Error('Sem permissão para esta ação.');
        return comLock_(function () {
          const ant = req.linha.id ? ler_('Reunioes').filter(function (x) { return x.id === String(req.linha.id); })[0] : null;
          if (ant && !admin && ant.email.toLowerCase() !== s.email.toLowerCase()) throw new Error('Sem permissão para esta ação.');
          validarArquivos_('Reunioes', req.linha);
          req.linha.email = ant ? ant.email : s.email;
          if (!ant) { req.linha.responsavel = s.nome; req.linha.criadoEm = agora_(); }
          return salvar_('Reunioes', req.linha);
        });
      }
      if (!(soAdmin(req.aba) ? admin : edita)) throw new Error('Sem permissão para esta ação.');
      if (!req.linha || typeof req.linha !== 'object') throw new Error('Dados inválidos.');
      return comLock_(function () {
        const antigo = validarArquivos_(req.aba, req.linha);
        // campos do portal do terceiro não aparecem nos formulários: preserva o que já estava gravado
        if (antigo && ['Empresas', 'TercDocs', 'DocsEmpresa'].indexOf(req.aba) >= 0) {
          ['email', 'portalOk', 'portalOkEm', 'origem', 'enviadoEm', 'conferido', 'dataRealizacao'].forEach(function (c) { if (SCHEMA[req.aba].indexOf(c) >= 0 && req.linha[c] === undefined) req.linha[c] = antigo[c]; });
        }
        const id = salvar_(req.aba, req.linha);
        if (req.aba === 'Documentos' && antigo && antigo.arquivoId && antigo.arquivoId !== req.linha.arquivoId) {
          try { DriveApp.getFileById(antigo.arquivoId).setTrashed(true); } catch (e) {}
        }
        logAudit_(s, antigo ? 'editar' : 'criar', req.aba, id, req.linha.nome || req.linha.achado || req.linha.obra || '');
        return id;
      });
    }
    case 'salvarLote': {
      validarAba_(req.aba);
      if (['TercDocs', 'DocsEmpresa', 'Terceiros', 'FuncDocs', 'EPIs', 'Treinamentos', 'DocsMensais'].indexOf(req.aba) < 0) throw new Error('Operação não permitida nesta aba.');
      if (!(soAdmin(req.aba) ? admin : edita)) throw new Error('Sem permissão para esta ação.');
      if (!Array.isArray(req.linhas) || !req.linhas.length || req.linhas.length > 60) throw new Error('Dados inválidos.');
      return comLock_(function () {
        const atuais = {};
        ler_(req.aba).forEach(function (x) { atuais[x.id] = x; });
        const ids = [];
        req.linhas.forEach(function (l) {
          if (!l || typeof l !== 'object') return;
          const base = l.id && atuais[l.id] ? atuais[l.id] : {};
          if (req.aba === 'EPIs') { l = Object.assign({}, l); delete l.assinaturaId; delete l.assinadoEm; delete l.assinadoNome; if (!base.id) l.assinado = l.assinado === 'Sim' ? 'Sim' : 'Não'; }
          const nova = {};
          SCHEMA[req.aba].forEach(function (c) { nova[c] = (c in l && c !== 'arquivoId' && c !== 'arquivoNome') ? l[c] : base[c]; });
          nova.id = l.id ? String(l.id).replace(/[^\w-]/g, '').slice(0, 20) : undefined;   // aceita o id criado no aparelho (gravação local primeiro)
          ids.push(salvar_(req.aba, nova));
        });
        return ids;
      });
    }
    case 'terceirosLote': {
      if (!edita || soAdmin('Terceiros')) throw new Error('Sem permissão para esta ação.');
      return comLock_(function () { return terceirosLote_(req, s); });
    }
    case 'assCriar': throw new Error('A assinatura na tela foi desativada. Imprima a ficha de EPI e colha a assinatura à caneta.');
    case 'provaVer': {   // prova respondida (questões, gabarito e o que o colaborador marcou) para imprimir e arquivar
      if (!edita) throw new Error('Sem permissão para esta ação.');
      const pv = ler_('Provas').filter(function (x) { return x.id === String(req.id || ''); })[0];
      if (!pv) throw new Error('Registro não encontrado.');
      if (real === 'administrativo' && !pv.funcId) throw new Error('Sem permissão para esta prova.');
      const lk = ler_('LinksProva').filter(function (x) { return x.id === pv.linkId; })[0];
      if (!lk || !pv.respostas) return { cpf: pv.cpf || '', questoes: null, respostas: null };
      return { cpf: pv.cpf || '', questoes: JSON.parse(lk.questoes || '[]'), respostas: JSON.parse(pv.respostas || '[]') };
    }
    case 'provaAnexar': {   // via impressa e assinada à caneta, digitalizada
      if (!edita || real === 'administrativo') throw new Error('Sem permissão para esta ação.');
      return comLock_(function () {
        const p = ler_('Provas').filter(function (x) { return x.id === String(req.id || ''); })[0];
        if (!p) throw new Error('Registro não encontrado.');
        const nova = Object.assign({}, p, { arquivoId: String(req.arquivoId || ''), arquivoNome: String(req.arquivoNome || '').slice(0, 120) });
        validarArquivos_('Provas', nova);
        if (p.arquivoId && p.arquivoId !== nova.arquivoId) { try { DriveApp.getFileById(p.arquivoId).setTrashed(true); } catch (e) {} }
        salvar_('Provas', nova); return true;
      });
    }
    case 'provaCriar': return provaCriar_(req, s, edita);
    case 'pontoCriar': case 'pontoRevogar': case 'pontoConferir': case 'pontoLinks':
      if (!edita) throw new Error('Sem permissão para esta ação.');
      return pontoInterno_(req, s, real);
    case 'portalCriar': case 'portalRevogar': case 'portalAviso': case 'portalOkFinal': case 'portalLinks':
      if (!edita && real !== 'docmensal') throw new Error('Sem permissão para esta ação.');
      return portalInterno_(req, s);
    case 'docmJanela':
      if (real !== 'admin' && real !== 'docmensal') throw new Error('Sem permissão.');
      return comLock_(function () {
        var mes = String(req.mes || '');
        if (!/^\d{4}-\d{2}$/.test(mes)) throw new Error('Mês inválido.');
        var empId = String(req.empresaId || '');
        var chave = empId ? ('janelaDocMensal:' + empId) : 'janelaDocMensal';
        var cfg = ler_('ConfigSistema').filter(function (c) { return c.chave === chave; })[0];
        if (cfg) { cfg.valor = mes; cfg.alteradoPor = s.email; cfg.alteradoEm = agora_(); salvar_('ConfigSistema', cfg); }
        else { salvar_('ConfigSistema', { chave: chave, valor: mes, alteradoPor: s.email, alteradoEm: agora_() }); }
        return { ok: true, mes: mes };
      });
    case 'docmJanelaGet':
      return (function () {
        var cfgs = ler_('ConfigSistema').filter(function (c) { return c.chave.indexOf('janelaDocMensal') === 0; });
        var geral = '';
        var porEmpresa = {};
        cfgs.forEach(function (c) {
          if (c.chave === 'janelaDocMensal') geral = c.valor;
          else { var eid = c.chave.replace('janelaDocMensal:', ''); if (eid) porEmpresa[eid] = c.valor; }
        });
        return { mes: geral, porEmpresa: porEmpresa };
      })();
    case 'docmItensGet':
      return (function () {
        var cfg = ler_('ConfigSistema').filter(function (c) { return c.chave === 'docMensalItens'; })[0];
        var itens = [];
        if (cfg && cfg.valor) { try { itens = JSON.parse(cfg.valor); } catch (x) {} }
        return { itens: itens };
      })();
    case 'docmItensSalvar':
      if (real !== 'admin' && real !== 'docmensal') throw new Error('Sem permissão.');
      return comLock_(function () {
        if (!Array.isArray(req.itens) || req.itens.length > 30) throw new Error('Lista inválida (máximo 30 itens).');
        var limpos = req.itens.map(function (it) {
          return { nome: String(it.nome || '').trim().slice(0, 120), repete: !!it.repete };
        }).filter(function (it) { return it.nome.length >= 3; });
        var val = JSON.stringify(limpos);
        var cfg = ler_('ConfigSistema').filter(function (c) { return c.chave === 'docMensalItens'; })[0];
        if (cfg) { cfg.valor = val; cfg.alteradoPor = s.email; cfg.alteradoEm = agora_(); salvar_('ConfigSistema', cfg); }
        else { salvar_('ConfigSistema', { chave: 'docMensalItens', valor: val, alteradoPor: s.email, alteradoEm: agora_() }); }
        return { itens: limpos };
      });
    case 'provaLiberar': {   // libera mais tentativas: o histórico fica guardado, mas deixa de contar
      if (!edita) throw new Error('Sem permissão para esta ação.');
      return comLock_(function () {
        const p = ler_('Provas').filter(function (x) { return x.id === String(req.id || ''); })[0];
        if (!p) throw new Error('Registro não encontrado.');
        if (p.aprovado === 'Sim') throw new Error('Este colaborador já foi aprovado.');
        ler_('Provas').filter(function (x) { return x.cpfHash === p.cpfHash && x.cursoId === p.cursoId && x.aprovado !== 'Sim'; }).forEach(function (x) { x.liberada = 'Sim'; salvar_('Provas', x); });
        return true;
      });
    }
    case 'provaVincular': {   // vincula uma prova aprovada a um funcionário/terceiro cadastrado e lança o treinamento
      if (!edita) throw new Error('Sem permissão para esta ação.');
      return comLock_(function () { return provaVincular_(req, s); });
    }
    case 'migrarVistorias': {
      if (!admin) throw new Error('Apenas o administrador pode migrar o histórico.');
      return migrarVistorias_(s);
    }
    case 'excluir': {
      validarAba_(req.aba);
      if (req.aba === 'Desvios' || req.aba === 'Auditorias5S') throw new Error('Esta aba antiga está guardada só para histórico. Exclua pela Vistoria de campo.');
      if (req.aba === 'LiberacoesExc') {
        // o registro de liberação por exceção protege o setor de SST: só o administrador exclui
        if (!admin) throw new Error('Apenas o administrador pode excluir uma liberação por exceção.');
        return comLock_(function () { return excluirRegistro_('LiberacoesExc', req.id); });
      }
      if (req.aba === 'Reunioes') {
        return comLock_(function () {
          const ant = ler_('Reunioes').filter(function (x) { return x.id === String(req.id); })[0];
          if (ant && !admin && ant.email.toLowerCase() !== s.email.toLowerCase()) throw new Error('Sem permissão para esta ação.');
          if (s.perfil === 'leitor') throw new Error('Sem permissão para esta ação.');
          return excluir_('Reunioes', req.id);
        });
      }
      if (req.aba === 'InspCampo') {
        return comLock_(function () {
          const antigo = ler_('InspCampo').filter(function (x) { return x.id === String(req.id); })[0];
          if (!admin && !gerente_(s)) throw new Error('Apenas o administrador ou o gerente pode excluir uma vistoria.');
          return excluirRegistro_('InspCampo', req.id);
        });
      }
      if (req.aba === 'Atividades') {
        return comLock_(function () {
          const antigo = ler_('Atividades').filter(function (x) { return x.id === String(req.id); })[0];
          if (antigo && !admin && antigo.email.toLowerCase() !== s.email.toLowerCase()) throw new Error('Sem permissão para esta ação.');
          if (antigo && antigo.arquivoId) { try { DriveApp.getFileById(antigo.arquivoId).setTrashed(true); } catch (e) {} }
          return excluir_('Atividades', req.id);
        });
      }
      if (req.aba === 'RotinaRegs') {
        return comLock_(function () {
          const antigo = ler_('RotinaRegs').filter(function (x) { return x.id === String(req.id); })[0];
          if (antigo && !admin && antigo.email.toLowerCase() !== s.email.toLowerCase()) throw new Error('Sem permissão para esta ação.');
          return excluir_('RotinaRegs', req.id);
        });
      }
      if (!(soAdmin(req.aba) ? admin : edita)) throw new Error('Sem permissão para esta ação.');
      return comLock_(function () { logAudit_(s, 'excluir', req.aba, req.id, ''); return excluirRegistro_(req.aba, req.id); });
    }
    case 'verificarNormas': {
      if (!admin) throw new Error('Apenas administradores.');
      return verificarNormas_(false);
    }
    case 'ciencia': {
      return comLock_(function () {
        const meu2 = ler_('Usuarios').filter(function (x) { return x.email.toLowerCase() === s.email.toLowerCase(); })[0];
        const a = ler_('AvaliacoesTST').filter(function (x) { return x.id === String(req.id); })[0];
        if (!a || a.status !== 'Concluída' || !meu2 || !meu2.funcId || a.funcId !== meu2.funcId) throw new Error('Avaliação não encontrada.');
        a.ciencia = 'Sim'; a.cienciaEm = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
        salvar_('AvaliacoesTST', a);
        return true;
      });
    }
    case 'enviarInspecao': return enviarInspecao_(req, s, admin);
    case 'respCriar': return respCriar_(req, s, admin, edita);
    case 'armazenamento': {
      if (!admin) throw new Error('Sem permissão para esta ação.');
      return armazenamento_();
    }
    case 'backupAgora': {
      if (!admin) throw new Error('Sem permissão para esta ação.');
      return backup_(false);
    }
    case 'upload': return upload_(req, s);
    case 'arquivo': return obterArquivo_(req.id, s);
    case 'importarTerceiros': {
      if (!admin) throw new Error('Apenas administradores.');
      return importarTerceiros(req.obra ? String(req.obra) : '');
    }
    case 'usuarios': {
      if (!admin) throw new Error('Apenas administradores.');
      return ler_('Usuarios').map(function (u) { return { id: u.id, email: u.email, nome: u.nome, perfil: u.perfil, ativo: u.ativo, cargo: u.cargo, obras: u.obras, funcId: u.funcId, abas: u.abas, ultimoAcesso: u.ultimoAcesso }; });
    }
    case 'salvarUsuario': {
      if (!admin) throw new Error('Apenas administradores.');
      return comLock_(function () { return salvarUsuario_(req.linha || {}, s); });
    }
    case 'excluirUsuario': {
      if (!admin) throw new Error('Apenas administradores.');
      return comLock_(function () {
        const u = ler_('Usuarios').filter(function (x) { return x.id === req.id; })[0];
        if (u && u.email.toLowerCase() === s.email.toLowerCase()) throw new Error('Você não pode excluir o próprio usuário.');
        return excluir_('Usuarios', req.id);
      });
    }
    case 'trocarSenha': {
      return comLock_(function () {
        const u = ler_('Usuarios').filter(function (x) { return x.email.toLowerCase() === s.email.toLowerCase(); })[0];
        if (!u || hash_(String(req.atual || ''), u.salt) !== u.hash) throw new Error('Senha atual incorreta.');
        if (!req.nova || String(req.nova).length < 8) throw new Error('A nova senha precisa ter 8 caracteres ou mais.');
        u.salt = Utilities.getUuid();
        u.hash = hash_(String(req.nova), u.salt);
        salvar_('Usuarios', u);
        return true;
      });
    }
    case 'sair': {
      CacheService.getScriptCache().remove('sess_' + req.token);
      return true;
    }
    default:
      throw new Error('Ação desconhecida.');
  }
}

function validarAba_(aba) {
  if (DADOS.indexOf(aba) < 0 || aba === 'SecretarioMsgs') throw new Error('Aba inválida.');
}

function comLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

// ================================ AUTENTICAÇÃO ================================
function hash_(senha, salt) {
  let h = salt + senha;
  for (let i = 0; i < 200; i++) {
    h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt));
  }
  return h;
}

function login_(email, senha) {
  email = String(email || '').trim().toLowerCase();
  const cache = CacheService.getScriptCache();
  const chave = 'tent_' + Utilities.base64EncodeWebSafe(email).slice(0, 80);
  const tent = Number(cache.get(chave) || 0);
  if (tent >= 5) throw new Error('Muitas tentativas. Aguarde 10 minutos e tente de novo.');

  const u = ler_('Usuarios').filter(function (x) { return x.email.toLowerCase() === email && x.ativo === 'Sim'; })[0];
  const ok = u && hash_(String(senha || ''), u.salt) === u.hash;
  if (!ok) {
    cache.put(chave, String(tent + 1), 600);
    Utilities.sleep(800);
    throw new Error('E-mail ou senha inválidos.');
  }
  cache.remove(chave);
  const token = Utilities.getUuid() + Utilities.getUuid();
  const sess = { email: u.email, nome: u.nome, perfil: u.perfil };
  cache.put('sess_' + token, JSON.stringify(sess), SESSAO_SEG);
  return { token: token, user: sess };
}

function sessao_(token) {
  const s = token ? CacheService.getScriptCache().get('sess_' + token) : null;
  if (!s) throw new Error('SESSAO');
  return JSON.parse(s);
}

function salvarUsuario_(u, s) {
  if (PERFIS.indexOf(u.perfil) < 0) throw new Error('Perfil inválido.');
  u.email = String(u.email || '').trim().toLowerCase();
  if (!u.email || u.email.indexOf('@') < 0) throw new Error('Informe um e-mail válido.');
  if (!u.nome) throw new Error('Informe o nome.');
  u.ativo = u.ativo === 'Não' ? 'Não' : 'Sim';
  if (['', 'Gerente', 'Gestor', 'Coordenador', 'TST', 'Assistente'].indexOf(String(u.cargo || '')) < 0) throw new Error('Cargo inválido.');
  u.cargo = String(u.cargo || ''); u.obras = String(u.obras || '').slice(0, 300); u.funcId = String(u.funcId || '');
  u.abas = String(u.abas || '').split(';').map(function (x) { return x.trim(); }).filter(function (x) { return /^[a-z0-9]{2,10}$/.test(x); }).join(';').slice(0, 300);
  const onomes = ler_('Obras').map(function (o) { return o.nome; });
  const lob = obrasPerm_(u) || [];
  lob.forEach(function (o) { if (onomes.indexOf(o) < 0) throw new Error('Obra inexistente: ' + o); });
  if (u.cargo === 'TST' && u.perfil !== 'admin' && !lob.length) throw new Error('Selecione pelo menos uma obra para o TST.');

  const lista = ler_('Usuarios');
  const dup = lista.filter(function (x) { return x.email.toLowerCase() === u.email && x.id !== u.id; })[0];
  if (dup) throw new Error('Já existe um usuário com este e-mail.');
  const atual = u.id ? lista.filter(function (x) { return x.id === u.id; })[0] : null;

  if (atual && s && atual.email.toLowerCase() === s.email.toLowerCase() && (u.perfil !== 'admin' || u.ativo !== 'Sim')) {
    throw new Error('Você não pode rebaixar nem desativar o próprio usuário.');
  }
  if (!atual && (!u.senha || String(u.senha).length < 8)) throw new Error('Defina uma senha com 8 caracteres ou mais.');

  if (u.senha) {
    if (String(u.senha).length < 8) throw new Error('A senha precisa ter 8 caracteres ou mais.');
    u.salt = Utilities.getUuid();
    u.hash = hash_(String(u.senha), u.salt);
  } else {
    u.salt = atual.salt;
    u.hash = atual.hash;
  }
  delete u.senha;
  return salvar_('Usuarios', u);
}

// ============================== LEITURA / ESCRITA ==============================
function aba_(nome) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nome);
  if (!sh) throw new Error('Aba "' + nome + '" não encontrada. Rode setup() no editor.');
  return sh;
}

// Leitura em lote (opcional e mais rápida): se o serviço avançado "Google Sheets API" estiver ativado no projeto,
// todas as abas são lidas em UMA chamada. Sem ele, cai na leitura aba por aba (mais lenta, mas igual no resultado).
let LCACHE = null;   // vale só durante a ação 'tudo' (leitura); zerado ao fim de cada requisição
function lerLote_() {
  if (typeof Sheets === 'undefined') return null;
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet(), nomes = Object.keys(SCHEMA);
    const r = Sheets.Spreadsheets.Values.batchGet(ss.getId(), { ranges: nomes.map(function (n) { return "'" + n + "'"; }), valueRenderOption: 'FORMATTED_VALUE', dateTimeRenderOption: 'FORMATTED_STRING' });
    const o = {};
    (r.valueRanges || []).forEach(function (vr, i) { o[nomes[i]] = vr.values || []; });
    return o;
  } catch (e) { return null; }
}

function ler_(nome) {
  let v = LCACHE && LCACHE[nome];
  if (!v || !v.length) v = aba_(nome).getDataRange().getDisplayValues();
  const head = v[0];
  const cols = SCHEMA[nome];
  return v.slice(1).filter(function (r) { return r[0] != null && r[0] !== ''; }).map(function (r) {
    const o = {};
    cols.forEach(function (c) { const i = head.indexOf(c); o[c] = i >= 0 && r[i] != null ? String(r[i]) : ''; });
    return o;
  });
}

function salvar_(nome, row) {
  const sh = aba_(nome);
  const cols = SCHEMA[nome];
  const dados = sh.getDataRange().getDisplayValues();
  let idx = -1;
  if (row.id) {
    for (let i = 1; i < dados.length; i++) {
      if (dados[i][0] === String(row.id)) { idx = i + 1; break; }
    }
  } else {
    row.id = Utilities.getUuid().slice(0, 8);
  }
  const linha = cols.map(function (c) {
    const v = row[c];
    return v === undefined || v === null ? '' : String(v).slice(0, (nome === 'BaseIA' || nome === 'LinksProva') ? 45000 : 2000);
  });
  if (idx < 0) idx = Math.max(sh.getLastRow(), 1) + 1;
  const rg = sh.getRange(idx, 1, 1, cols.length);
  rg.setNumberFormat('@');
  rg.setValues([linha]);
  return row.id;
}

function excluir_(nome, id) {
  const sh = aba_(nome);
  const v = sh.getDataRange().getDisplayValues();
  for (let i = 1; i < v.length; i++) {
    if (v[i][0] === String(id)) { sh.deleteRow(i + 1); return true; }
  }
  throw new Error('Registro não encontrado.');
}

// =============================== EXCLUSÃO COM EFEITOS ===============================
function excluirRegistro_(aba, id) {
  if (aba === 'Documentos') {
    const d = ler_('Documentos').filter(function (x) { return x.id === String(id); })[0];
    if (d && d.arquivoId) { try { DriveApp.getFileById(d.arquivoId).setTrashed(true); } catch (e) {} }
  }
  if (aba === 'Empresas') {
    ler_('LinksPortal').filter(function (x) { return x.empresaId === String(id); }).forEach(function (x) { excluir_('LinksPortal', x.id); });
    ler_('Maquinas').filter(function (x) { return x.empresaId === String(id); }).forEach(function (x) { excluirRegistro_('Maquinas', x.id); });
    ler_('Terceiros').filter(function (x) { return x.empresaId === String(id); }).forEach(function (x) { excluirRegistro_('Terceiros', x.id); });
    ler_('DocsEmpresa').filter(function (x) { return x.empresaId === String(id); }).forEach(function (x) { excluirRegistro_('DocsEmpresa', x.id); });
    ler_('OcorrEmp').filter(function (x) { return x.empresaId === String(id); }).forEach(function (x) { excluirRegistro_('OcorrEmp', x.id); });
    ler_('DocsRecebidos').filter(function (x) { return x.empresaId === String(id); }).forEach(function (x) { excluirRegistro_('DocsRecebidos', x.id); });
  }
  if (aba === 'Terceiros') {
    ler_('TercDocs').filter(function (x) { return x.trabId === String(id); }).forEach(function (x) { excluirRegistro_('TercDocs', x.id); });
  }
  if (aba === 'OcorrEmp') { const r = ler_('OcorrEmp').filter(function (x) { return x.id === String(id); })[0]; if (r) ['foto1', 'foto2', 'foto3'].forEach(function (k) { if (r[k]) { try { DriveApp.getFileById(r[k]).setTrashed(true); } catch (e) {} } }); }
  if (aba === 'Provas') {
    const pv = ler_('Provas').filter(function (x) { return x.id === String(id); })[0];
    if (pv) [pv.assinaturaId, pv.arquivoId].forEach(function (a) { if (a) { try { DriveApp.getFileById(a).setTrashed(true); } catch (e) {} } });
  }
  if (aba === 'TercDocs' || aba === 'DocsEmpresa' || aba === 'FuncDocs' || aba === 'Maquinas' || aba === 'Programas' || aba === 'Advertencias' || aba === 'DocsRecebidos') {
    const d = ler_(aba).filter(function (x) { return x.id === String(id); })[0];
    if (d && d.arquivoId) { try { DriveApp.getFileById(d.arquivoId).setTrashed(true); } catch (e) {} }
  }
  if (aba === 'Funcionarios') {
    ler_('FuncDocs').filter(function (x) { return x.funcId === String(id); }).forEach(function (x) { excluirRegistro_('FuncDocs', x.id); });
    ler_('Provas').filter(function (x) { return x.funcId === String(id); }).forEach(function (x) { excluirRegistro_('Provas', x.id); });
    ler_('Treinamentos').filter(function (x) { return x.funcId === String(id); }).forEach(function (x) { excluir_('Treinamentos', x.id); });
    ler_('EPIs').filter(function (x) { return x.funcId === String(id) && x.assinaturaId; }).forEach(function (x) { try { DriveApp.getFileById(x.assinaturaId).setTrashed(true); } catch (e) {} });
    ['EPIs', 'RegistrosSeg', 'AvaliacoesTST'].forEach(function (n) {
      ler_(n).filter(function (x) { return x.funcId === String(id); }).forEach(function (x) { excluir_(n, x.id); });
    });
  }
  return excluir_(aba, id);
}

// ============================== ARQUIVOS (Google Drive) ==============================
function pasta_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('PASTA_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder('QSMS - Arquivos');
  props.setProperty('PASTA_ID', f.getId());
  return f;
}

function emPasta_(file) {   // o arquivo precisa estar dentro de 'QSMS - Arquivos' (pode estar em subpastas de obra/dia)
  const pid = pasta_().getId();
  let nivel = [file];
  for (let d = 0; d < 4 && nivel.length; d++) {
    const prox = [];
    for (let k = 0; k < nivel.length; k++) {
      const it = nivel[k].getParents();
      while (it.hasNext()) { const p = it.next(); if (p.getId() === pid) return true; prox.push(p); }
    }
    nivel = prox;
  }
  return false;
}

// Organização no Drive: QSMS - Arquivos / <Obra> / <AAAA-MM-DD> / arquivo. Sem obra conhecida, vai para "Geral".
function subpasta_(pai, nome) {
  const it = pai.getFoldersByName(nome);
  return it.hasNext() ? it.next() : pai.createFolder(nome);
}
function pastaDestino_(obra, data) {
  let p = pasta_();
  const nomes = ler_('Obras').map(function (o) { return o.nome; });
  const ob = nomes.indexOf(String(obra || '')) >= 0 ? String(obra).replace(/[\\\/:*?"<>|]/g, '-').slice(0, 60) : 'Geral';
  p = subpasta_(p, ob);
  if (ehData_(data) && data >= '2000-01-01' && data <= '2100-12-31') p = subpasta_(p, data);
  return p;
}

const MIME_FOTO = ['image/jpeg', 'image/png', 'image/webp'];
const MIME_DOC = ['application/pdf', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'image/jpeg', 'image/png'];

function agora_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm'); }
function logAudit_(s, acao, aba, regId, resumo) {
  try {
    salvar_('Auditoria', { quando: agora_(), email: s.email, nome: s.nome, acao: acao, aba: aba || '', regId: String(regId || ''), resumo: String(resumo || '').slice(0, 200) });
  } catch (e) { /* auditoria nunca quebra a operação */ }
}
function atualizarAcesso_(email) {
  try {
    var sh = aba_('Usuarios'), v = sh.getDataRange().getDisplayValues(), cols = SCHEMA.Usuarios, ci = cols.indexOf('ultimoAcesso');
    if (ci < 0) return;
    for (var i = 1; i < v.length; i++) {
      if (v[i][1].toLowerCase() === email.toLowerCase()) { sh.getRange(i + 1, ci + 1).setValue(agora_()); return; }
    }
  } catch (e) { /* nunca quebra o login */ }
}
function ehData_(v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')); }
function escHtml_(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

// Inspeção de campo: cada linha é um achado; achados da mesma visita compartilham o campo "lote".
function gerente_(s) {
  const u = ler_('Usuarios').filter(function (x) { return x.email.toLowerCase() === s.email.toLowerCase(); })[0];
  return !!u && (u.cargo === 'Gerente' || u.cargo === 'Gestor');
}

// Traz o histórico de Desvios (5W2H) e Auditorias 5S para a vistoria única. Roda uma vez; pode repetir sem duplicar (ids mg-...).
// As abas antigas continuam intactas na planilha.
function migrarVistorias_(s) {
  return comLock_(function () {
    const ja = {}; ler_('InspCampo').forEach(function (x) { ja[x.id] = 1; });
    const hoje = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
    let n = 0;
    const lote = function (obra, data) { return 'MIG-' + String(data).replace(/-/g, '') + '-' + String(obra).replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase(); };
    ler_('Desvios').forEach(function (d) {
      const id = 'mg-d' + d.id; if (ja[id] || !ehData_(d.data) || !d.obra) return;
      const conc = d.status === 'Concluído', prazo = ehData_(d.when) && d.when >= d.data ? d.when : d.data;
      const sol = conc ? (ehData_(d.dataConclusao) ? d.dataConclusao : prazo) : '';
      salvar_('InspCampo', { id: id, lote: lote(d.obra, d.data), data: d.data, obra: d.obra, local: d.where || '', inspetorEmail: s.email, inspetor: s.nome,
        achado: d.what || '(sem descrição)', porque: d.why || '', nr: '', risco: d.prioridade === 'Alta' ? 'Alto' : d.prioridade === 'Baixa' ? 'Baixo' : 'Médio',
        responsavel: d.who || '', prazo: prazo, status: conc ? 'Concluída' : d.status === 'Em andamento' ? 'Em andamento' : 'Aberta',
        solucao: conc ? (d.how || 'Concluído (migrado)') : (d.how || ''), dataSolucao: sol, fotoAntes: d.fotoFisc || '', fotoDepois: d.fotoSol || '',
        criadoEm: d.data + ' 00:00', resolvidoPor: conc ? (d.who || '') : '', tipo: 'Desvio', origem: 'Desvios' });
      n++;
    });
    ler_('Auditorias5S').forEach(function (a) {
      const id = 'mg-s' + a.id; if (ja[id] || !ehData_(a.data) || !a.obra) return;
      salvar_('InspCampo', { id: id, lote: lote(a.obra, a.data), data: a.data, obra: a.obra, local: a.area || '', inspetorEmail: s.email, inspetor: a.auditor || s.nome,
        achado: 'Auditoria 5S — ' + (a.area || ''), porque: a.obs || '', nr: '', risco: 'Baixo', responsavel: '', prazo: a.data, status: 'Concluída',
        solucao: 'Auditoria 5S registrada', dataSolucao: a.data, fotoAntes: a.fotoAntes || '', fotoDepois: a.fotoDepois || '', criadoEm: a.data + ' 00:00',
        resolvidoPor: a.auditor || '', tipo: '5S', area: a.area || '', seiri: a.seiri, seiton: a.seiton, seiso: a.seiso, seiketsu: a.seiketsu, shitsuke: a.shitsuke, origem: 'Auditorias5S' });
      n++;
    });
    return { migrados: n };
  });
}

function salvarInsp_(l, s, admin) {
  if (!l || typeof l !== 'object') throw new Error('Dados inválidos.');
  return comLock_(function () {
    const hoje = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
    const u = ler_('Usuarios').filter(function (x) { return x.email.toLowerCase() === s.email.toLowerCase(); })[0];
    const perm = admin ? null : obrasPerm_(u);
    const obras = ler_('Obras').filter(function (o) { return o.ativo !== 'Não'; }).map(function (o) { return o.nome; });
    const antigo = validarArquivos_('InspCampo', l);
    if (antigo && !admin && antigo.inspetorEmail.toLowerCase() !== s.email.toLowerCase()) {
      // quem não abriu a inspeção só registra a solução (status, ação, data e foto depois)
      const m = {};
      SCHEMA.InspCampo.forEach(function (c) { m[c] = antigo[c]; });
      ['status', 'solucao', 'dataSolucao', 'fotoDepois'].forEach(function (c) { if (c in l) m[c] = l[c]; });
      l = m;
    }
    if (!ehData_(l.data)) throw new Error('Informe a data da inspeção.');
    if (l.data > hoje) throw new Error('Não é possível lançar inspeção em data futura.');
    if (obras.indexOf(String(l.obra)) < 0) throw new Error('Escolha a obra.');
    if (perm && perm.indexOf(String(l.obra)) < 0) throw new Error('Esta obra não está liberada para o seu usuário.');
    l.tipo = String('tipo' in l ? l.tipo : (antigo ? antigo.tipo : '') || 'Desvio').trim().slice(0, 40) || 'Desvio';
    // 5S e lançamento livre podem ter pendência a regularizar (requerAcao = Sim): aí seguem o fluxo normal, abertos até serem resolvidos
    l.requerAcao = ((l.tipo === '5S' || l.tipo === 'Lançamento livre') && String('requerAcao' in l ? l.requerAcao : (antigo ? antigo.requerAcao : '')) === 'Sim') ? 'Sim' : '';
    if (l.tipo === '5S') {
      // auditoria 5S: não tem prazo nem solução; entra como concluída e gera a nota dos 5 sensos
      l.area = String(l.area || '').trim().slice(0, 80);
      if (l.area.length < 2) throw new Error('Informe a área auditada no 5S.');
      ['seiri', 'seiton', 'seiso', 'seiketsu', 'shitsuke'].forEach(function (k) {
        const v = Number(String(l[k]).replace(',', '.')), max5 = ((antigo && antigo.origem === 'Auditorias5S' && l.reescala !== '5') ? 10 : 5);   // histórico migrado usava 0-10
        if (l[k] === '' || l[k] === undefined || isNaN(v) || v < 0 || v > max5 || (max5 === 5 && v !== Math.floor(v))) throw new Error('As notas do 5S vão de 0 a 5 (números inteiros).');
        l[k] = String(v);
      });
      if (String(l.achado || '').trim().length < 3) l.achado = 'Auditoria 5S — ' + l.area;
      if (l.requerAcao === 'Sim') { if (INSP_RISCOS.indexOf(l.risco) < 0) l.risco = 'Médio'; }
      else {
        l.risco = INSP_RISCOS.indexOf(l.risco) < 0 ? 'Baixo' : l.risco;
        l.prazo = l.data; l.status = 'Concluída'; l.dataSolucao = l.data;
        l.solucao = 'Auditoria 5S registrada'; if (!l.resolvidoPor) l.resolvidoPor = s.nome;
      }
    } else {
      ['area', 'seiri', 'seiton', 'seiso', 'seiketsu', 'shitsuke'].forEach(function (k) { l[k] = ''; });
      if (l.tipo === 'Boa prática' || (l.tipo === 'Lançamento livre' && l.requerAcao !== 'Sim')) {   // registro positivo: não tem ação corretiva nem prazo
        l.risco = 'Baixo'; l.prazo = l.data; l.status = 'Concluída'; l.dataSolucao = l.data;
        l.solucao = 'Registro sem ação corretiva'; if (!l.resolvidoPor) l.resolvidoPor = s.nome;
      }
    }
    l.solucaoProposta = String(l.solucaoProposta || '').trim().slice(0, 600);
    l.fotosExtra = String(l.fotosExtra || '').split(';').filter(function (x) { return /^[\w-]{10,}$/.test(x); }).slice(0, 9).join(';');
    if (String(l.achado || '').trim().length < 3) throw new Error('Descreva o que foi encontrado.');
    if (INSP_RISCOS.indexOf(l.risco) < 0) throw new Error('Informe a gravidade.');
    if (INSP_STATUS.indexOf(l.status) < 0) l.status = 'Aberta';
    if (!ehData_(l.prazo)) throw new Error('Informe o prazo de solução.');
    if (l.prazo < l.data) throw new Error('O prazo não pode ser anterior à data da inspeção.');
    if (antigo && !('resolvidoPor' in l)) l.resolvidoPor = antigo.resolvidoPor;
    if (l.status === 'Concluída') {
      if (!l.resolvidoPor) l.resolvidoPor = s.nome;
      if (String(l.solucao || '').trim().length < 3) throw new Error('Descreva a solução aplicada para concluir.');
      if (!ehData_(l.dataSolucao)) l.dataSolucao = hoje;
      if (l.dataSolucao > hoje) throw new Error('A data da solução não pode ser futura.');
    } else { l.dataSolucao = ''; l.resolvidoPor = ''; }
    // avaliação da solução do 5S: quando outra pessoa resolve, volta para quem lançou avaliar e, se for o caso, ajustar a nota
    const obsAval = String(l.avaliacaoObs || '').trim().slice(0, 600), querAvaliar = l.avaliar === 'Feita';
    ['avaliacao', 'avaliadoPor', 'avaliadoEm', 'notaAntes', 'avaliacaoObs'].forEach(function (k) { l[k] = antigo ? (antigo[k] || '') : ''; });
    l.origem = antigo ? (antigo.origem || '') : '';
    if (antigo && antigo.origem === 'Auditorias5S' && l.reescala === '5') l.origem = '';   // item antigo reavaliado na escala 0-5
    if (l.tipo === '5S' && l.requerAcao === 'Sim') {
      if (l.status !== 'Concluída') l.avaliacao = '';
      else if (antigo && antigo.status !== 'Concluída' && String(antigo.inspetorEmail).toLowerCase() !== s.email.toLowerCase()) l.avaliacao = 'Pendente';
      if (querAvaliar && antigo && antigo.avaliacao === 'Pendente' && (admin || String(antigo.inspetorEmail).toLowerCase() === s.email.toLowerCase())) {
        l.avaliacao = 'Feita'; l.avaliadoPor = s.nome; l.avaliadoEm = agora_(); l.avaliacaoObs = obsAval;
        l.notaAntes = ['seiri', 'seiton', 'seiso', 'seiketsu', 'shitsuke'].map(function (k) { return antigo[k]; }).join(';');
      }
    }
    if (!l.lote) l.lote = 'INS-' + String(l.data).replace(/-/g, '') + '-' + Utilities.getUuid().slice(0, 4).toUpperCase();
    if (antigo) { l.inspetorEmail = antigo.inspetorEmail; l.inspetor = antigo.inspetor; l.criadoEm = antigo.criadoEm; }
    else { l.inspetorEmail = s.email; l.inspetor = s.nome; l.criadoEm = agora_(); }
    return salvar_('InspCampo', l);
  });
}

// Liberação por exceção: a gestão da obra libera empresa ou terceiro sem a validação do SST.
// O registro guarda quem liberou, a justificativa, a recomendação do SST e quem registrou, para respaldar o TST e o setor.
function salvarLiberacao_(l, s, admin, edita) {
  if (!edita) throw new Error('Sem permissão para esta ação.');
  if (!l || typeof l !== 'object') throw new Error('Dados inválidos.');
  return comLock_(function () {
    const hoje = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
    if (!ehData_(l.data)) throw new Error('Informe a data da liberação.');
    if (l.data > hoje) throw new Error('A data da liberação não pode ser futura.');
    if (!String(l.obra || '') || !String(l.empresa || '').trim()) throw new Error('Informe a obra e a empresa.');
    if (!String(l.liberadoPor || '').trim()) throw new Error('Informe quem liberou (nome do gestor).');
    if (String(l.justificativa || '').trim().length < 5) throw new Error('Informe a justificativa dada pela gestão.');
    if (String(l.pendencias || '').trim().length < 3) throw new Error('Liste os documentos ou itens pendentes.');
    if (l.prazo && !ehData_(l.prazo)) throw new Error('Prazo inválido.');
    l.status = ['Vigente', 'Regularizada'].indexOf(l.status) >= 0 ? l.status : 'Vigente';
    if (l.status === 'Regularizada' && !ehData_(l.dataRegularizacao)) l.dataRegularizacao = hoje;
    if (!String(l.recomendacaoSST || '').trim()) l.recomendacaoSST = 'O setor de SST não validou a documentação. A liberação foi decisão da gestão da obra, que assume a responsabilidade pelo acesso até a regularização.';
    const antigo = validarArquivos_('LiberacoesExc', l);
    if (antigo) { l.registradoPor = antigo.registradoPor; l.registradoEm = antigo.registradoEm; }
    else { l.registradoPor = s.nome + ' <' + s.email + '>'; l.registradoEm = agora_(); }
    return salvar_('LiberacoesExc', l);
  });
}

// ============================== RESPOSTA DO GESTOR POR LINK (v12) ==============================
// O TST gera um link por responsável. O gestor abre a página responder.html (sem login), vê só os itens dele naquela inspeção
// e registra a solução (texto, data, foto). O link expira e só dá acesso aos itens daquele responsável naquela inspeção.
const LINK_VALID_DIAS = 60;
function normNome_(v) { return String(v || '').toLowerCase().replace(/\s+/g, ' ').trim(); }

function respCriar_(req, s, admin, edita) {
  if (!edita) throw new Error('Sem permissão para esta ação.');
  // um link pode reunir várias vistorias (lotes) da mesma obra
  const lotes = (Array.isArray(req.lotes) && req.lotes.length ? req.lotes : [req.lote]).map(function (x) { return String(x || '').replace(/[^\w-]/g, ''); }).filter(Boolean).filter(function (x, i, a) { return a.indexOf(x) === i; }).sort().slice(0, 30);
  if (!lotes.length) throw new Error('Escolha ao menos uma inspeção.');
  const itens = ler_('InspCampo').filter(function (x) { return lotes.indexOf(x.lote) >= 0; });
  if (!itens.length) throw new Error('Inspeção não encontrada.');
  if (itens.some(function (x) { return x.obra !== itens[0].obra; })) throw new Error('Escolha inspeções de uma única obra para enviar ao mesmo gestor.');
  const u = ler_('Usuarios').filter(function (x) { return x.email.toLowerCase() === s.email.toLowerCase(); })[0];
  const perm = admin ? null : obrasPerm_(u);
  if (perm && perm.indexOf(itens[0].obra) < 0) throw new Error('Esta obra não está liberada para o seu usuário.');
  const resp = (Array.isArray(req.responsaveis) ? req.responsaveis : []).map(function (r) { return String(r || '').trim(); }).filter(Boolean).slice(0, 10);
  if (!resp.length) throw new Error('Informe o responsável.');
  const chave = lotes.join(',');
  const tz = Session.getScriptTimeZone(), hoje = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const exp = Utilities.formatDate(new Date(Date.now() + LINK_VALID_DIAS * 86400000), tz, 'yyyy-MM-dd');
  return comLock_(function () {
    const atuais = ler_('LinksResp');
    const out = {};
    resp.forEach(function (r) {
      if (!itens.some(function (x) { return normNome_(x.responsavel) === normNome_(r); })) return;
      let l = atuais.filter(function (x) { return x.lote === chave && normNome_(x.responsavel) === normNome_(r) && x.expira >= hoje; })[0];
      if (!l) {
        l = { token: Utilities.getUuid().replace(/-/g, ''), lote: chave, obra: itens[0].obra, responsavel: r, criadoPor: s.email, criadoEm: agora_(), expira: exp };
        salvar_('LinksResp', l);
      }
      out[r] = { token: l.token, expira: l.expira };
    });
    return out;
  });
}

function linkResp_(token) {
  token = String(token || '');
  if (!/^[a-f0-9]{32}$/.test(token)) throw new Error('Link inválido.');
  const cache = CacheService.getScriptCache(), ck = 'rl_' + token, n = Number(cache.get(ck) || 0);
  if (n >= 150) throw new Error('Muitas tentativas. Aguarde alguns minutos e tente de novo.');
  cache.put(ck, String(n + 1), 600);
  const l = ler_('LinksResp').filter(function (x) { return x.token === token; })[0];
  if (!l) throw new Error('Link inválido ou expirado.');
  const hoje = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  if (l.expira < hoje) throw new Error('Este link expirou. Peça um novo ao responsável pela inspeção.');
  return l;
}

function itensLink_(l) {
  const ls = String(l.lote).split(',');
  return ler_('InspCampo').filter(function (x) { return ls.indexOf(x.lote) >= 0 && normNome_(x.responsavel) === normNome_(l.responsavel); }).sort(function (a, b) { return String(a.data).localeCompare(String(b.data)); });
}

function respPublico_(req) {
  const l = linkResp_(req.token);
  const itens = itensLink_(l);
  if (req.acao === 'respGet') {
    const h = itens[0] || {};
    return {
      obra: l.obra, multi: String(l.lote).split(',').length > 1, data: h.data || '', local: h.local || '', inspetor: h.inspetor || '', responsavel: l.responsavel, expira: l.expira,
      itens: itens.map(function (x) {
        return { id: x.id, achado: x.achado, porque: x.porque, nr: x.nr, risco: x.risco, prazo: x.prazo, status: x.status, solucao: x.solucao,
                 dataSolucao: x.dataSolucao, resolvidoPor: x.resolvidoPor, fotoAntes: !!x.fotoAntes, fotoDepois: !!x.fotoDepois,
                 data: x.data, local: x.local || '', solucaoProposta: x.solucaoProposta || '', nExtra: String(x.fotosExtra || '').split(';').filter(Boolean).length };
      })
    };
  }
  const it = itens.filter(function (x) { return x.id === String(req.id || ''); })[0];
  if (!it) throw new Error('Item não encontrado neste link.');
  if (req.acao === 'respFoto') {
    const mEx = /^extra(\d)$/.exec(String(req.qual || ''));
    const fid = req.qual === 'depois' ? it.fotoDepois : mEx ? String(it.fotosExtra || '').split(';').filter(Boolean)[Number(mEx[1]) - 1] : it.fotoAntes;
    if (!fid) throw new Error('Sem foto.');
    let file;
    try { file = DriveApp.getFileById(fid); } catch (e) { throw new Error('Foto indisponível.'); }
    if (!emPasta_(file)) throw new Error('Foto indisponível.');
    const b = file.getBlob();
    return { mime: b.getContentType(), b64: Utilities.base64Encode(b.getBytes()) };
  }
  // respSalvar
  const nome = String(req.nome || '').trim().slice(0, 80);
  if (nome.length < 3) throw new Error('Informe o seu nome.');
  const texto = String(req.solucao || '').trim().slice(0, 1500);
  if (texto.length < 3) throw new Error('Descreva o que foi feito.');
  const tz = Session.getScriptTimeZone(), hoje = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const concluir = req.situacao === 'concluir';
  if (concluir) {
    if (!ehData_(req.dataSolucao) || req.dataSolucao > hoje) throw new Error('Informe a data em que foi resolvido (não pode ser futura).');
    if (req.dataSolucao < it.data) throw new Error('A data não pode ser anterior à data da inspeção.');
  } else if (req.novoPrazo) {
    if (!ehData_(req.novoPrazo) || req.novoPrazo < hoje) throw new Error('O novo prazo precisa ser uma data a partir de hoje.');
  }
  let fotoId = '';
  if (req.b64) {
    if (String(req.mime || '') !== 'image/jpeg') throw new Error('A foto precisa ser JPG.');
    if (Math.floor(String(req.b64).length * 3 / 4) > 4 * 1024 * 1024) throw new Error('A foto passa de 4 MB.');
    const f = pastaDestino_(it.obra, it.data).createFile(Utilities.newBlob(Utilities.base64Decode(String(req.b64)), 'image/jpeg', String(it.lote || 'vistoria') + ' ' + it.id + ' depois (gestor).jpg'));
    CacheService.getScriptCache().put('f_' + f.getId(), '1', 21600);
    fotoId = f.getId();
  }
  return comLock_(function () {
    const atual = ler_('InspCampo').filter(function (x) { return x.id === it.id; })[0];
    const n = {};
    SCHEMA.InspCampo.forEach(function (c) { n[c] = atual[c]; });
    if (concluir) {
      n.status = 'Concluída'; n.dataSolucao = req.dataSolucao; n.solucao = texto; n.resolvidoPor = nome + ' (pelo link do gestor)';
      if (n.tipo === '5S' && n.requerAcao === 'Sim') n.avaliacao = 'Pendente';   // volta para quem lançou avaliar a solução
      if (fotoId) n.fotoDepois = fotoId;
    } else {
      n.status = 'Em andamento'; n.solucao = 'Em andamento (' + nome + ', ' + hoje.split('-').reverse().join('/') + '): ' + texto;
      if (req.novoPrazo) n.prazo = req.novoPrazo;
      if (fotoId) n.fotoDepois = fotoId;
    }
    salvar_('InspCampo', n);
    return { ok: true, status: n.status };
  });
}

// ============================ FICHA DE EPI: assinatura digital ============================
// O funcionário assina pelo link (sem login). A assinatura e a data/hora só são gravadas pelo servidor.
function salvarEPI_(l, edita) {
  if (!edita) throw new Error('Sem permissão para esta ação.');
  if (!l || typeof l !== 'object') throw new Error('Dados inválidos.');
  if (!ler_('Funcionarios').some(function (f) { return f.id === String(l.funcId || ''); })) throw new Error('Funcionário não encontrado.');
  if (!ehData_(l.data)) throw new Error('Informe a data da entrega.');
  if (!String(l.epi || '').trim()) throw new Error('Informe o EPI entregue.');
  return comLock_(function () {
    const ant = l.id ? ler_('EPIs').filter(function (x) { return x.id === String(l.id); })[0] : null;
    const n = Object.assign({}, l);
    if (ant && ant.assinaturaId) {
      const mudou = ['data', 'epi', 'ca', 'qtd'].some(function (k) { return String(ant[k] || '') !== String(n[k] || ''); });
      if (mudou) { n.assinaturaId = ''; n.assinadoEm = ''; n.assinadoNome = ''; if (n.assinado === 'Sim') n.assinado = 'Não'; }
      else { n.assinaturaId = ant.assinaturaId; n.assinadoEm = ant.assinadoEm; n.assinadoNome = ant.assinadoNome; n.assinado = 'Sim'; }
    } else { n.assinaturaId = ''; n.assinadoEm = ''; n.assinadoNome = ''; }
    return salvar_('EPIs', n);
  });
}

function assCriar_(req, s, admin, edita) {
  if (!edita) throw new Error('Sem permissão para esta ação.');
  const f = ler_('Funcionarios').filter(function (x) { return x.id === String(req.funcId || ''); })[0];
  if (!f) throw new Error('Funcionário não encontrado.');
  const u = ler_('Usuarios').filter(function (x) { return x.email.toLowerCase() === s.email.toLowerCase(); })[0];
  const perm = admin ? null : obrasPerm_(u);
  if (perm && perm.indexOf(f.obra) < 0) throw new Error('Esta obra não está liberada para o seu usuário.');
  const pend = ler_('EPIs').filter(function (x) { return x.funcId === f.id && x.assinado !== 'Sim' && !x.assinaturaId; });
  if (!pend.length) throw new Error('Não há EPI pendente de assinatura nesta ficha.');
  const tz = Session.getScriptTimeZone(), hoje = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const exp = Utilities.formatDate(new Date(Date.now() + LINK_ASSIN_DIAS * 86400000), tz, 'yyyy-MM-dd');
  const ids = pend.map(function (x) { return x.id; }).join(';');
  return comLock_(function () {
    let l = ler_('LinksAssin').filter(function (x) { return x.funcId === f.id && !x.usadoEm && x.expira >= hoje; })[0];
    if (l) { l.epiIds = ids; l.expira = exp; } else { l = { token: Utilities.getUuid().replace(/-/g, ''), funcId: f.id, epiIds: ids, criadoPor: s.email, criadoEm: agora_(), expira: exp, usadoEm: '' }; }
    salvar_('LinksAssin', l);
    return { token: l.token, expira: l.expira, itens: pend.length };
  });
}

const LINK_ASSIN_DIAS = 15;
function linkAss_(token) {
  token = String(token || '');
  if (!/^[a-f0-9]{32}$/.test(token)) throw new Error('Link inválido.');
  const cache = CacheService.getScriptCache(), ck = 'al_' + token, n = Number(cache.get(ck) || 0);
  if (n >= 60) throw new Error('Muitas tentativas. Aguarde alguns minutos e tente de novo.');
  cache.put(ck, String(n + 1), 600);
  const l = ler_('LinksAssin').filter(function (x) { return x.token === token; })[0];
  if (!l) throw new Error('Link inválido ou expirado.');
  const hoje = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  if (!l.usadoEm && l.expira < hoje) throw new Error('Este link expirou. Peça um novo à Segurança do Trabalho.');
  return l;
}

function assPublico_(req) {
  const l = linkAss_(req.token);
  const f = ler_('Funcionarios').filter(function (x) { return x.id === l.funcId; })[0];
  if (!f) throw new Error('Link inválido.');
  const ids = String(l.epiIds).split(';');
  const itens = ler_('EPIs').filter(function (x) { return x.funcId === f.id && ids.indexOf(x.id) >= 0; }).sort(function (a, b) { return String(a.data).localeCompare(String(b.data)); });
  if (req.acao === 'assGet') {
    return { nome: f.nome, funcao: f.funcao, obra: f.obra, expira: l.expira, jaAssinado: !!l.usadoEm, assinadoEm: l.usadoEm || '',
             itens: itens.map(function (x) { return { data: x.data, epi: x.epi, ca: x.ca, qtd: x.qtd, validade: x.validade, motivo: x.motivo }; }) };
  }
  // assSalvar
  if (l.usadoEm) throw new Error('Esta ficha já foi assinada.');
  const nome = String(req.nome || '').trim().slice(0, 80);
  if (nome.length < 3) throw new Error('Digite o seu nome completo.');
  if (req.aceite !== true) throw new Error('Marque a declaração para assinar.');
  const b64 = String(req.b64 || '');
  if (!b64 || Math.floor(b64.length * 3 / 4) > 400 * 1024) throw new Error('Assinatura inválida ou grande demais. Assine de novo.');
  let bytes;
  try { bytes = Utilities.base64Decode(b64); } catch (e) { throw new Error('Assinatura inválida.'); }
  if (!(bytes.length > 8 && (bytes[0] & 255) === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71)) throw new Error('A assinatura precisa ser uma imagem PNG.');
  const pend = itens.filter(function (x) { return x.assinado !== 'Sim' && !x.assinaturaId; });
  if (!pend.length) throw new Error('Não há itens pendentes de assinatura.');
  const arq = subpasta_(pasta_(), 'Assinaturas EPI').createFile(Utilities.newBlob(bytes, 'image/png', 'assinatura EPI ' + f.id + ' ' + agora_().replace(/[: ]/g, '-') + '.png'));
  CacheService.getScriptCache().put('f_' + arq.getId(), '1', 21600);
  return comLock_(function () {
    const quando = agora_();
    pend.forEach(function (x) {
      const n = Object.assign({}, x, { assinado: 'Sim', assinaturaId: arq.getId(), assinadoEm: quando, assinadoNome: nome });
      salvar_('EPIs', n);
    });
    const l2 = Object.assign({}, l, { usadoEm: quando }); salvar_('LinksAssin', l2);
    return { ok: true, itens: pend.length, assinadoEm: quando };
  });
}

function enviarInspecao_(req, s, admin) {
  const itens = ler_('InspCampo').filter(function (x) { return x.lote === String(req.lote || ''); });
  if (!itens.length) throw new Error('Inspeção não encontrada.');
  const u = ler_('Usuarios').filter(function (x) { return x.email.toLowerCase() === s.email.toLowerCase(); })[0];
  const perm = admin ? null : obrasPerm_(u);
  if (perm && perm.indexOf(itens[0].obra) < 0) throw new Error('Esta obra não está liberada para o seu usuário.');
  const para = String(req.para || '').split(/[;,\s]+/).filter(Boolean);
  if (!para.length || para.length > 3) throw new Error('Informe de 1 a 3 e-mails.');
  para.forEach(function (e) { if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error('E-mail inválido: ' + e); });
  const cache = CacheService.getScriptCache(), ck = 'mail_' + s.email.toLowerCase(), n = Number(cache.get(ck) || 0);
  if (n >= 20) throw new Error('Limite de envios por hora atingido. Tente mais tarde.');
  cache.put(ck, String(n + 1), 3600);
  const it0 = itens[0], br = function (d) { return d ? String(d).split('-').reverse().join('/') : '—'; };
  const imgs = {}; let ni = 0;
  const foto = function (id, rot) {
    if (!id || ni >= 30) return '';
    try { const b = DriveApp.getFileById(id).getBlob(); const cid = 'f' + (ni++); imgs[cid] = b; return '<div style="margin:4px 0"><div style="font-size:11px;color:#666">' + rot + '</div><img src="cid:' + cid + '" style="max-width:260px;border-radius:6px"></div>'; }
    catch (e) { return ''; }
  };
  const abertos = itens.filter(function (x) { return x.status !== 'Concluída'; }).length;
  let h = '<div style="font-family:Arial,sans-serif;font-size:14px;color:#222"><h2 style="color:#1f3d2f;margin:0 0 4px">Relatório de inspeção de campo</h2>'
    + '<p style="margin:0 0 10px">Obra: <b>' + escHtml_(it0.obra) + '</b> • Data: <b>' + br(it0.data) + '</b> • Local: ' + escHtml_(it0.local || '—') + ' • Inspetor: ' + escHtml_(it0.inspetor) + '</p>'
    + '<p style="margin:0 0 12px">' + itens.length + ' item(ns), <b>' + abertos + ' em aberto</b>. Ref.: ' + escHtml_(it0.lote) + '</p>';
  itens.forEach(function (x, i) {
    h += '<table style="border:1px solid #ccc;border-radius:8px;width:100%;margin-bottom:12px;border-collapse:collapse"><tr><td style="padding:10px">'
      + '<b>' + (i + 1) + '. ' + escHtml_(x.achado) + '</b><br>'
      + '<span style="font-size:12px;color:#444">Gravidade: <b>' + escHtml_(x.risco) + '</b> • Por quê: ' + escHtml_(x.porque || '—') + (x.nr ? ' • ' + escHtml_(x.nr) : '') + '<br>'
      + 'Responsável: ' + escHtml_(x.responsavel || '—') + ' • Prazo: <b>' + br(x.prazo) + '</b> • Situação: <b>' + escHtml_(x.status) + '</b>'
      + (x.status === 'Concluída' ? '<br>Solução (' + br(x.dataSolucao) + '): ' + escHtml_(x.solucao) : '') + '</span>'
      + foto(x.fotoAntes, 'Antes') + foto(x.fotoDepois, 'Depois') + '</td></tr></table>';
  });
  h += '<p style="font-size:12px;color:#666">Mensagem enviada pelo sistema QSMS Machine, em nome de ' + escHtml_(s.nome) + '.</p></div>';
  MailApp.sendEmail({ to: para.join(','), cc: s.email, subject: 'Inspeção de campo — ' + it0.obra + ' — ' + br(it0.data) + ' (' + abertos + ' em aberto)', htmlBody: h, inlineImages: imgs, name: 'QSMS Machine' });
  return { enviado: para.length };
}

function semearCampanhas_() {
  if (ler_('Campanhas').length) return 0;
  CAMP27.forEach(function (c) { salvar_('Campanhas', Object.assign({}, c)); });
  return CAMP27.length;
}

function obrasPerm_(u) {
  if (!u) return null;
  const t = String(u.obras || '').trim();
  if (!t || /^todas$/i.test(t)) return null;
  const l = t.split(/[;,]/).map(function (x) { return x.trim(); }).filter(Boolean);
  return l.length ? l : null;
}

function salvarAtividade_(l, s, admin) {
  if (!l || typeof l !== 'object') throw new Error('Dados inválidos.');
  return comLock_(function () {
    const tz = Session.getScriptTimeZone(), hoje = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
    const u = ler_('Usuarios').filter(function (x) { return x.email.toLowerCase() === s.email.toLowerCase(); })[0];
    const perm = admin ? null : obrasPerm_(u);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(l.data || ''))) throw new Error('Informe a data.');
    if (l.data > hoje) throw new Error('Não é possível lançar em data futura.');
    if (ATIV_TIPOS.indexOf(l.tipo) < 0) throw new Error('Atividade inválida.');
    const obras = ler_('Obras').filter(function (o) { return o.ativo !== 'Não'; }).map(function (o) { return o.nome; });
    if (obras.indexOf(String(l.obra)) < 0) throw new Error('Escolha a obra.');
    if (perm && perm.indexOf(String(l.obra)) < 0) throw new Error('Esta obra não está liberada para o seu usuário.');
    const antigoId = l.id ? ler_('Atividades').filter(function (x) { return x.id === String(l.id); })[0] : null;
    if (antigoId && !admin && antigoId.email.toLowerCase() !== s.email.toLowerCase()) throw new Error('Sem permissão para esta ação.');
    if (!admin || !l.email) { l.email = s.email; l.nome = s.nome; }
    if (l.tipo === 'Jornada') {
      if (!/^\d{2}:\d{2}$/.test(String(l.entrada || '')) || !/^\d{2}:\d{2}$/.test(String(l.saida || ''))) throw new Error('Informe os horários de entrada e saída.');
      if (l.saida <= l.entrada) throw new Error('A saída precisa ser depois da entrada.');
      l.qtd = '';
    } else if (l.tipo === 'Relato do dia') {
      // texto livre: o que a pessoa fez no dia (não entra em contagem de indicador)
      l.obs = String(l.obs || '').trim();
      if (l.obs.length < 5) throw new Error('Escreva o relato do dia.');
      l.qtd = ''; l.entrada = ''; l.saida = ''; l.comprovacao = ''; l.arquivoId = ''; l.arquivoNome = '';
    } else if (l.detalhado === 'Sim') {
      // registro detalhado: um evento por linha, com assunto (não deduplica)
      l.assunto = String(l.assunto || '').trim().slice(0, 300);
      if (l.assunto.length < 3) throw new Error('Informe o assunto deste registro (DSS, Pit Stop, notificação, melhoria…).');
      l.qtd = String(Number(l.qtd) > 0 ? Number(l.qtd) : 1);
      l.entrada = ''; l.saida = '';
      if (ATIV_EVID.indexOf(l.tipo) >= 0) {
        l.comprovacao = l.comprovacao === 'Verbal' ? 'Verbal' : 'Anexo';
        if (l.comprovacao === 'Anexo' && !l.arquivoId) throw new Error('Anexe a foto/evidência de ' + l.tipo + ' ou marque como verbal.');
        if (l.comprovacao === 'Verbal') { l.arquivoId = ''; l.arquivoNome = ''; }
      } else { l.comprovacao = ''; }
    } else {
      const q = Number(l.qtd);
      if (!(q > 0)) throw new Error('Informe a quantidade de ' + l.tipo + '.');
      l.entrada = ''; l.saida = '';
      if (ATIV_URG.indexOf(l.tipo) >= 0 && String(l.obs || '').trim().length < 8) throw new Error('Descreva a demanda de "' + l.tipo + '": o que foi, onde e quem atendeu (mínimo de 8 caracteres).');
      if (ATIV_EVID.indexOf(l.tipo) >= 0) {
        // quantidade zero não cobra nada; 1 ou mais só salva com comprovação (anexo ou registro verbal descrito)
        l.comprovacao = l.comprovacao === 'Verbal' ? 'Verbal' : 'Anexo';
        if (l.comprovacao === 'Anexo' && !l.arquivoId) throw new Error('Anexe a comprovação de ' + l.tipo + ' ou marque como verbal e descreva.');
        if (l.comprovacao === 'Verbal') {
          if (String(l.obs || '').trim().length < 8) throw new Error('Descreva o registro verbal de ' + l.tipo + ' (tema e participantes).');
          l.arquivoId = ''; l.arquivoNome = '';
        }
      } else { l.comprovacao = ''; }
    }
    // um registro por pessoa, obra, dia e atividade: substitui o anterior em vez de duplicar (não vale para registros detalhados)
    // Para registros por empresa (APR/PT/DSS/Documento diverso), inclui empresa na chave de dedup
    if (!l.id && l.detalhado !== 'Sim') {
      const temEmp = !!l.empresa;
      const ex = ler_('Atividades').filter(function (x) { return x.data === l.data && x.obra === l.obra && x.tipo === l.tipo && x.email.toLowerCase() === String(l.email).toLowerCase() && (!temEmp || x.empresa === l.empresa); })[0];
      if (ex) l.id = ex.id;
    }
    const antigo = validarArquivos_('Atividades', l);
    const id = salvar_('Atividades', l);
    if (antigo && antigo.arquivoId && antigo.arquivoId !== l.arquivoId) { try { DriveApp.getFileById(antigo.arquivoId).setTrashed(true); } catch (e) {} }
    return id;
  });
}

function upload_(req, s) {
  if (req.tipo === 'audio') return uploadAudio_(req, s);
  const doc = req.tipo === 'doc' || req.tipo === 'terc' || req.tipo === 'ativ';
  if (req.tipo === 'ativ' || req.tipo === 'insp') { /* qualquer perfil anexa a evidência ou a foto do próprio lançamento */ }
  else if (req.tipo === 'doc' ? s.perfil !== 'admin' : s.perfil === 'leitor') throw new Error('Sem permissão para enviar arquivos.');
  const mime = String(req.mime || '');
  if ((doc ? MIME_DOC : MIME_FOTO).indexOf(mime) < 0) throw new Error('Tipo de arquivo não permitido.');
  const b64 = String(req.b64 || '');
  if (!b64) throw new Error('Arquivo vazio.');
  if (Math.floor(b64.length * 3 / 4) > ARQ_MAX_BYTES) throw new Error('O arquivo passa de 8 MB.');
  const nome = String(req.nome || 'arquivo').replace(/[^\w.\-() ]/g, '_').slice(0, 120);
  const file = pastaDestino_(req.obra, req.data).createFile(Utilities.newBlob(Utilities.base64Decode(b64), mime, nome));
  CacheService.getScriptCache().put('f_' + file.getId(), '1', 21600);
  return { id: file.getId(), nome: nome };
}

function obterArquivo_(id, s) {
  id = String(id || '');
  if (!/^[A-Za-z0-9_-]{10,}$/.test(id)) throw new Error('Arquivo inválido.');
  const doc = ler_('Documentos').filter(function (d) { return d.arquivoId === id; })[0];
  if (doc && s.perfil !== 'admin' && doc.visivel !== 'Sim') throw new Error('Sem permissão para este arquivo.');
  if (s.perfil === 'leitor' && (ler_('TercDocs').concat(ler_('DocsEmpresa'), ler_('FuncDocs'))).some(function (d) { return d.arquivoId === id; })) {
    throw new Error('Documentos de terceiros (dados pessoais) só podem ser baixados por administradores e editores.');
  }
  if (s.perfil === 'leitor' && ler_('Provas').some(function (d) { return d.assinaturaId === id; })) throw new Error('Assinaturas só podem ser vistas por administradores e editores.');
  if (s.perfil === 'leitor' && ler_('EPIs').some(function (d) { return d.assinaturaId === id; })) throw new Error('Assinaturas só podem ser vistas por administradores e editores.');
  let file;
  try { file = DriveApp.getFileById(id); } catch (e) { throw new Error('Arquivo não encontrado.'); }
  if (!emPasta_(file)) throw new Error('Arquivo inválido.');
  const blob = file.getBlob();
  return { nome: file.getName(), mime: blob.getContentType(), b64: Utilities.base64Encode(blob.getBytes()) };
}

// Só aceita ids de arquivo que acabaram de ser enviados ou que já estavam no registro.
function validarArquivos_(aba, linha) {
  const antigo = linha.id ? (ler_(aba).filter(function (x) { return x.id === String(linha.id); })[0] || null) : null;
  const cache = CacheService.getScriptCache();
  Object.keys(linha).forEach(function (k) {
    if (!/^foto|^arquivoId$|^audioId$/.test(k)) return;
    const v = String(linha[k] || '');
    if (!v) return;
    if (antigo && antigo[k] === v) return;
    const velhos = antigo ? String(antigo[k] || '').split(';') : [];
    v.split(';').forEach(function (id) {   // fotosExtra guarda vários ids separados por ;
      if (id && velhos.indexOf(id) < 0 && !cache.get('f_' + id)) throw new Error('Arquivo não reconhecido. Envie o arquivo novamente.');
    });
  });
  return antigo;
}

// ================================ ASSISTENTE DE IA ================================
const IA_SISTEMA = [
  'Você é o Assistente SST da Machine, especialista em segurança e saúde no trabalho no Brasil.',
  'Domínio: Normas Regulamentadoras (NR-01 a NR-38), GRO e PGR, PCMSO, LTCAT, APR, PT (permissão de trabalho), ordens de serviço, CIPA e SESMT, EPI e CA, DDS, 5S, pirâmide de segurança, investigação de acidentes e CAT, eSocial SST, Lei 8.213/91, CLT (capítulo V) e noções da ISO 45001.',
  'Regras:',
  '1. Responda em português do Brasil, de forma objetiva e organizada, com tópicos quando ajudar.',
  '2. Ao citar uma NR, informe o número e, só quando tiver segurança, o item. Se não tiver certeza do item, do prazo ou do texto atual, diga isso em vez de inventar. Nunca invente número de CA, lei ou artigo.',
  '3. As normas mudam. Lembre que o texto vigente deve ser conferido no site do Ministério do Trabalho e Emprego antes de decisões formais.',
  '4. Você apoia, mas não substitui o responsável técnico (engenheiro ou técnico de segurança, médico do trabalho). Em perícia, autuação, acidente grave ou fatal e questões jurídicas, recomende validar com o profissional habilitado e o jurídico.',
  '5. Ao redigir APR, PT, procedimentos, checklists, DDS, ordens de serviço ou relatórios, entregue um modelo pronto para uso, com campos a completar, e avise que deve ser adequado à atividade real.',
  '6. Priorize a hierarquia de controles: eliminação, substituição, medidas de engenharia, administrativas e, por último, EPI.',
  '7. Se houver base de conhecimento interna da empresa, use-a como referência. Se ela conflitar com a NR, aponte o conflito.',
  '8. Se faltarem dados para responder bem, faça perguntas curtas antes.'
].join('\n');

function ia_(req, s, admin) {
  if (!PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY')) {
    throw new Error('A IA ainda não foi configurada. O administrador precisa cadastrar a chave GEMINI_API_KEY em Configurações do projeto > Propriedades do script.');
  }
  const msgs = (Array.isArray(req.mensagens) ? req.mensagens : []).slice(-10)
    .filter(function (m) { return m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim(); })
    .map(function (m) { return { role: m.role, content: m.content.slice(0, 4000) }; });
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') throw new Error('Envie uma pergunta.');

  const cota = iaCota_(s, admin, 'chat', IA_LIMITE_DIA);

  let sistema = IA_SISTEMA;
  const base = ler_('BaseIA').filter(function (b) { return b.ativo !== 'Não'; });
  if (base.length) {
    let txt = '';
    base.forEach(function (b) { txt += '\n\n### ' + b.titulo + '\n' + b.texto; });
    sistema += '\n\nBASE DE CONHECIMENTO INTERNA DA EMPRESA (procedimentos e regras da Machine):' + txt.slice(0, IA_BASE_MAX);
  }
  const normas = resumoNormasParaIA_();
  if (normas) sistema += '\n\nÚLTIMAS ATUALIZAÇÕES DAS NRs LIDAS DO SITE OFICIAL DO MINISTÉRIO (use como referência de vigência, sem inventar o conteúdo das alterações):\n' + normas;
  if (req.contexto) sistema += '\n\nDADOS ATUAIS DO PAINEL (use se a pergunta for sobre os números):\n' + String(req.contexto).slice(0, 1500);

  try { return { texto: iaChamar_(sistema, msgs, 2000) || 'Sem resposta.' }; }
  catch (e) { cota.estornar(); throw e; }   // não conta a pergunta que falhou
}


// ============================ COTAS E CHAMADAS DE IA (v8) ============================
// Administrador (Gestor de SST) não tem limite. Demais perfis têm limite diário por tipo de uso.
function iaCota_(s, admin, tipo, limite) {
  const props = PropertiesService.getScriptProperties();
  const hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyyMMdd');
  const k = 'ia_' + hoje + '_' + tipo + '_' + s.email;
  const usadas = Number(props.getProperty(k) || 0);
  if (!admin && usadas >= limite) {
    throw new Error('Você atingiu o limite diário de ' + limite + ' uso(s) desta IA. Ele renova amanhã. O Gestor de SST não tem limite.');
  }
  props.getKeys().forEach(function (x) { if (x.indexOf('ia_') === 0 && x.indexOf('ia_' + hoje) !== 0) props.deleteProperty(x); });
  props.setProperty(k, String(usadas + 1));
  return { usadas: usadas + 1, estornar: function () { props.setProperty(k, String(usadas)); } };
}

function iaCotaInfo_(s, admin) {
  const props = PropertiesService.getScriptProperties();
  const hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyyMMdd');
  const u = function (t) { return Number(props.getProperty('ia_' + hoje + '_' + t + '_' + s.email) || 0); };
  const mk = function (t, l) { return { usadas: u(t), limite: admin ? 0 : l, ilimitado: !!admin }; };
  return { chat: mk('chat', IA_LIMITE_DIA), secretario: mk('sec', IA_LIMITE_SECRETARIO), form: mk('form', IA_LIMITE_FORM), ata: mk('ata', IA_LIMITE_ATA) };
}

// Chamada genérica à IA (Google Gemini). Aceita imagem JPEG opcional (base64) na última mensagem do usuário
// e, opcionalmente, um áudio { mime, b64 } para transcrição/análise.
function iaChamar_(sistema, msgs, maxTokens, imgB64, audio) {
  const props = PropertiesService.getScriptProperties();
  const chave = props.getProperty('GEMINI_API_KEY');
  if (!chave) throw new Error('A IA ainda não foi configurada. O administrador precisa cadastrar a chave GEMINI_API_KEY em Configurações do projeto > Propriedades do script.');
  const modelo = props.getProperty('IA_MODEL') || IA_MODEL;
  const contents = msgs.map(function (m, i) {
    const partes = [{ text: String(m.content) }];
    if (i === msgs.length - 1 && m.role === 'user') {
      if (imgB64) partes.unshift({ inline_data: { mime_type: 'image/jpeg', data: imgB64 } });
      if (audio) partes.unshift({ inline_data: { mime_type: audio.mime, data: audio.b64 } });
    }
    return { role: m.role === 'assistant' ? 'model' : 'user', parts: partes };
  });
  const corpoReq = { contents: contents, generationConfig: { maxOutputTokens: (maxTokens || 1500) + (/2\.5-flash/.test(modelo) ? 0 : 2000), temperature: 0.4 } };   // folga para modelos que gastam parte do limite "pensando"
  if (sistema) corpoReq.systemInstruction = { parts: [{ text: sistema }] };
  // Respostas mais rápidas: reduz o "raciocínio" interno do modelo (propriedade IA_PENSAR = minimal | low | medium | high; padrão minimal).
  // Se o modelo não aceitar o parâmetro, a chamada é repetida sem ele.
  const nivel = props.getProperty('IA_PENSAR') || 'minimal';
  const comPensar = JSON.parse(JSON.stringify(corpoReq));
  if (/2\.5/.test(modelo)) comPensar.generationConfig.thinkingConfig = { thinkingBudget: nivel === 'high' ? -1 : 0 };
  else comPensar.generationConfig.thinkingConfig = { thinkingLevel: nivel };
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modelo) + ':generateContent';
  const envia = function (b) { return UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': chave }, payload: JSON.stringify(b), muteHttpExceptions: true }); };
  let resp = envia(comPensar);
  if (resp.getResponseCode() === 400 && /thinking/i.test(resp.getContentText())) resp = envia(corpoReq);
  const code = resp.getResponseCode();
  let corpo = {};
  try { corpo = JSON.parse(resp.getContentText()); } catch (e) {}
  if (code !== 200) throw new Error('Falha ao consultar a IA (código ' + code + '). ' + ((corpo.error && corpo.error.message) || ''));
  const cand = (corpo.candidates || [])[0];
  if (!cand || !cand.content) throw new Error('A IA não devolveu resposta' + (corpo.promptFeedback && corpo.promptFeedback.blockReason ? ' (bloqueada: ' + corpo.promptFeedback.blockReason + ')' : '') + '. Reformule e tente de novo.');
  return (cand.content.parts || []).map(function (p) { return p.text || ''; }).join('\n');
}

function jsonDe_(txt) {
  const m = String(txt || '').match(/\{[\s\S]*\}/);
  if (!m) throw new Error('A IA não devolveu um resultado utilizável. Tente de novo.');
  try { return JSON.parse(m[0]); } catch (e) { throw new Error('A IA devolveu um formato inválido. Tente de novo.'); }
}

// "Preencher com IA": recebe o tipo de formulário, os campos já digitados e (opcional) uma foto.
// Devolve apenas valores sugeridos; o usuário revisa antes de salvar. Nenhum dado é gravado aqui.
function iaForm_(req, s, admin) {
  if (s.perfil === 'leitor') throw new Error('Sem permissão para esta ação.');
  const campos = Array.isArray(req.campos) ? req.campos.slice(0, 30) : [];
  if (!campos.length) throw new Error('Nada para preencher.');
  const img = req.imagem ? String(req.imagem) : '';
  if (img && (img.length > 3500000 || !/^[A-Za-z0-9+\/=]+$/.test(img))) throw new Error('Imagem inválida ou grande demais.');
  const cota = iaCota_(s, admin, 'form', IA_LIMITE_FORM);
  const lista = campos.map(function (c) {
    return '- ' + String(c.k).slice(0, 30) + ' (' + String(c.l).slice(0, 60) + ', tipo ' + String(c.t || 'text') + (c.opts ? ', opções: ' + c.opts.slice(0, 20).join(' | ') : '') +
      (c.v ? ', valor atual: ' + String(c.v).slice(0, 300) : '') + ')';
  }).join('\n');
  const sistema = 'Você ajuda um técnico de segurança do trabalho (SST) no Brasil a preencher formulários. ' +
    'Responda SOMENTE com um objeto JSON cujas chaves são as chaves dos campos listados. ' +
    'Preencha apenas o que conseguir deduzir com segurança do texto/foto; deixe de fora o que não souber. Nunca invente nomes, matrículas, datas reais de eventos nem números. ' +
    'Para campos com opções, use exatamente uma das opções. Datas no formato AAAA-MM-DD. Não sobrescreva campos que já têm valor, a menos que o texto do usuário peça. ' +
    'Em campos de risco/NR cite a NR aplicável apenas se tiver certeza e escreva em português do Brasil, linguagem técnica e objetiva. ' +
    'Hoje é ' + Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd') + '.';
  const pedido = 'Formulário: ' + String(req.form || 'registro').slice(0, 60) + '\nCampos:\n' + lista +
    '\n\nTexto do usuário: ' + String(req.texto || '(sem texto)').slice(0, 3000) + (img ? '\n\nHá uma foto anexada: descreva o que ela mostra sob a ótica de SST e use isso para preencher.' : '');
  try {
    const out = iaChamar_(sistema, [{ role: 'user', content: pedido }], 1200, img);
    const j = jsonDe_(out), res = {};
    campos.forEach(function (c) { if (j[c.k] !== undefined && j[c.k] !== null && String(j[c.k]).trim() !== '') res[c.k] = String(j[c.k]).slice(0, 1500); });
    return { valores: res };
  } catch (e) { cota.estornar(); throw e; }
}


// ============================ SECRETÁRIO (v8) ============================
function secretarioHist_(s) {
  const dia = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
  return ler_('SecretarioMsgs').filter(function (m) { return m.email.toLowerCase() === s.email.toLowerCase() && m.data === dia; })
    .map(function (m) { return { role: m.role, texto: m.texto, hora: m.hora }; });
}

function secretario_(req, s, admin) {
  if (s.perfil === 'leitor') throw new Error('Sem permissão para esta ação.');
  const texto = String(req.texto || '').trim().slice(0, 2000);
  if (!texto) throw new Error('Escreva uma mensagem.');
  const cota = iaCota_(s, admin, 'sec', IA_LIMITE_SECRETARIO);
  const dia = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
  const hora = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'HH:mm');
  const hist = secretarioHist_(s).slice(-12).map(function (m) { return { role: m.role, content: m.texto }; });
  while (hist.length && hist[0].role !== 'user') hist.shift();
  hist.push({ role: 'user', content: texto });
  const sistema = 'Você é o Secretário pessoal de um profissional de SST da Machine (Brasil). Conversa curta e amigável, em português do Brasil. ' +
    'Objetivos: (1) registrar o que a pessoa diz que fez no dia; (2) lembrar o que ainda falta com base na rotina e pendências informadas; (3) perguntar, uma coisa por vez, o que ficou sem registro. ' +
    'Respostas de no máximo 4 linhas. Não invente fatos. Quando a pessoa disser algo que deve virar registro no sistema, inclua ao final uma linha exatamente neste formato (uma por registro, no máximo 3): ' +
    '[[ACAO|tipo|quantidade|observação curta]] onde tipo é um destes: DSS, Pit Stop, Ação do mês, Inspeção de segurança, PT, APR, Notificação verbal, Visita técnica. ' +
    'Use a ação só quando a pessoa afirmar que realizou. Hoje é ' + dia + '.' +
    (req.contexto ? '\n\nSITUAÇÃO ATUAL DA PESSOA NO SISTEMA:\n' + String(req.contexto).slice(0, 1800) : '');
  try {
    const out = iaChamar_(sistema, hist, 600);
    const salvar = function (role, t) { comLock_(function () { return salvar_('SecretarioMsgs', { email: s.email, data: dia, hora: hora, role: role, texto: t }); }); };
    salvar('user', texto); salvar('assistant', out);
    return { texto: out };
  } catch (e) { cota.estornar(); throw e; }
}

// ============================ REUNIÕES / ATA (v8) ============================
const MIME_AUDIO = ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-m4a', 'audio/aac', 'audio/x-wav'];
function uploadAudio_(req, s) {
  if (s.perfil === 'leitor') throw new Error('Sem permissão para enviar arquivos.');
  const mime = String(req.mime || '').split(';')[0];
  if (MIME_AUDIO.indexOf(mime) < 0) throw new Error('Tipo de áudio não permitido.');
  const b64 = String(req.b64 || '');
  if (!b64) throw new Error('Arquivo vazio.');
  if (Math.floor(b64.length * 3 / 4) > ARQ_AUDIO_MAX) throw new Error('O áudio passa de 20 MB.');
  const nome = String(req.nome || 'reuniao').replace(/[^\w.\-() ]/g, '_').slice(0, 120);
  const file = pasta_().createFile(Utilities.newBlob(Utilities.base64Decode(b64), mime, nome));
  CacheService.getScriptCache().put('f_' + file.getId(), '1', 21600);
  return { id: file.getId(), nome: nome };
}

// Transcrição automática do áudio gravado, feita pelo próprio Gemini (áudio de até ~14 MB).
// Se falhar ou o arquivo for grande, o sistema continua com o ditado ao vivo do navegador e o áudio fica no Drive.
function transcrever_(req, s, admin) {
  if (s.perfil === 'leitor') throw new Error('Sem permissão para esta ação.');
  if (!PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY')) throw new Error('A IA ainda não foi configurada (GEMINI_API_KEY).');
  const id = String(req.audioId || '');
  if (!/^[A-Za-z0-9_-]{10,}$/.test(id)) throw new Error('Áudio inválido.');
  const cota = iaCota_(s, admin, 'ata', IA_LIMITE_ATA * 2);
  try {
    const f = DriveApp.getFileById(id);
    if (!emPasta_(f)) throw new Error('Áudio inválido.');
    if (f.getSize() > 14 * 1024 * 1024) throw new Error('Áudio grande demais para transcrever automaticamente (máx. ~14 MB). Use o ditado ao vivo ou cole o texto.');
    const blob = f.getBlob();
    const mime = String(blob.getContentType() || 'audio/webm').split(';')[0];
    const txt = iaChamar_('Você transcreve áudio de reuniões de obra em português do Brasil. Devolva somente a transcrição fiel, sem comentários, com parágrafos curtos. Se houver trechos inaudíveis, marque [inaudível].',
      [{ role: 'user', content: 'Transcreva o áudio.' }], 8000, null, { mime: mime, b64: Utilities.base64Encode(blob.getBytes()) });
    return { texto: txt || '' };
  } catch (e) { cota.estornar(); throw e; }
}

function gerarAta_(req, s, admin) {
  if (s.perfil === 'leitor') throw new Error('Sem permissão para esta ação.');
  const trans = String(req.transcricao || '').trim();
  if (trans.length < 30) throw new Error('Grave, dite ou cole o conteúdo da reunião (mínimo de algumas frases).');
  const cota = iaCota_(s, admin, 'ata', IA_LIMITE_ATA);
  const sistema = 'Você redige atas de reunião de segurança do trabalho (SST) em português do Brasil, formais e objetivas. ' +
    'Use SOMENTE o que consta na transcrição e nos dados informados; não invente decisões, prazos, nomes ou números. Se faltar responsável ou prazo, escreva "a definir". ' +
    'Estrutura em texto simples (sem markdown, sem asteriscos): ASSUNTOS TRATADOS (itens numerados), DECISÕES, AÇÕES (responsável, prazo), PENDÊNCIAS PARA A PRÓXIMA REUNIÃO. ' +
    'Não repita cabeçalho com data/local/participantes: o sistema já imprime.';
  const dados = 'Título: ' + String(req.titulo || '').slice(0, 150) + '\nTipo: ' + String(req.tipo || '').slice(0, 60) + '\nObra: ' + String(req.obra || '').slice(0, 80) +
    '\nParticipantes: ' + String(req.participantes || '').slice(0, 500) + '\nPauta: ' + String(req.pauta || '').slice(0, 800) + '\n\nTRANSCRIÇÃO:\n' + trans.slice(0, 30000);
  try { return { ata: iaChamar_(sistema, [{ role: 'user', content: dados }], 2500) }; }
  catch (e) { cota.estornar(); throw e; }
}


// ============ CARGA ÚNICA: planilhas de outubro/2026 (rodar UMA vez no editor: importarOutubro) ============
// Cria no Plano de ação (Desvios 5W2H) as pendências/ações de outubro. As não concluídas entram como "Em andamento"
// e seguem cumulativas para novembro. É seguro rodar de novo: itens já existentes (mesma obra, data e texto) são ignorados.
const OUTUBRO_ITENS = [{"data": "2026-10-08", "obra": "True", "tipo": "Outro", "what": "Inspeção da obra True; identificação de resíduos, sobras de madeira/plástico e materiais de terceiros, inclusive Medabil.", "why": "Origem: Visita técnica (planilha de outubro/2026)", "who": "QSMS / Gestão da obra", "when": "2026-11-11", "how": "Ação sugerida: reunir 1 terceiro de cada empresa + o polivalente da Machine, direcionar a retroescavadeira para apoio e realizar a limpeza da obra. Sugere-se agendar esse mutirão para 04/11, quando estarei na obra para acompanhar e orientar a limpeza e organização.", "prioridade": "Alta", "status": "Em andamento", "dataConclusao": ""}, {"data": "2026-10-08", "obra": "True", "tipo": "Outro", "what": "Defeito no ventilador corrigido em campo com Romário", "why": "Origem: Correção (planilha de outubro/2026)", "who": "QSMS / Romário", "when": "2026-10-08", "how": "Ação imediata, ver e agir. Corrigimos o problema e ventilador novo foi instalado.", "prioridade": "Média", "status": "Concluído", "dataConclusao": "2026-10-08"}, {"data": "2026-10-15", "obra": "True", "tipo": "Outro", "what": "Visita e inspeção na True com participação de Paulo da Qualidade; verificados 5S, sinalização e condições de canteiro, sendo encontrados diversos desvios e desordem no canteiro, fugindo do padrão Machine.", "why": "Origem: Visita técnica (planilha de outubro/2026)", "who": "QSMS / Qualidade", "when": "2026-11-11", "how": "Ação sugerida: reunir 1 terceiro de cada empresa + o polivalente da Machine, direcionar a retroescavadeira para apoio e realizar a limpeza da obra. Sugere-se agendar esse mutirão para 04/11, quando estarei na obra para acompanhar e orientar a limpeza e organização.", "prioridade": "Alta", "status": "Em andamento", "dataConclusao": ""}, {"data": "2026-10-15", "obra": "True", "tipo": "Outro", "what": "Placas de sinalização destruídas/danificadas; recompor suportes e fixação com apoio de polivalente", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Gestão obra / Polivalente", "when": "2026-10-30", "how": "placas avaliadas dia 28/10 in loco e recolodas", "prioridade": "Alta", "status": "Concluído", "dataConclusao": "2026-10-28"}, {"data": "2026-10-15", "obra": "True", "tipo": "Outro", "what": "Organização/5S insuficiente: resíduos de obra e materiais da Medabil; mobilizar equipe para limpeza e destinação", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Gestão da obra / Terceiros", "when": "2026-11-11", "how": "Ação sugerida: reunir 1 terceiro de cada empresa + o polivalente da Machine, direcionar a retroescavadeira para apoio e realizar a limpeza da obra. Sugere-se agendar esse mutirão para 04/11, quando estarei na obra para acompanhar e orientar a limpeza e organização.\nEvidência: Evidencia ja sinalizada acima.", "prioridade": "Alta", "status": "Em andamento", "dataConclusao": ""}, {"data": "2026-10-15", "obra": "True", "tipo": "Outro", "what": "Bebedouro com defeito: técnico acionado em 15/10 e equipamento enviado à manutenção em 22/10, dia 26/10 foi a nova data e nao tivemos retorno da manunteção, bebedouro se estende por aproximadamente 2 semanas.", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Manutenção / Gestão obra", "when": "2026-10-29", "how": "Alugar bebedouro urgente enquanto bebedouro passa por manunteção, ação urgente tomada pelo QSMS ILSSO, apos o Uelder do setor de suprimentos conseguir um bebedouro de aluguel na serra, por 300$ 1 mês, foi sinalizado a obra que retirasse o bebedouro e resolvesse o problema, junto com o novo gerente BRUNO autorizando seguir este processo. portanto, previsão de dia 29/10 ter bebedouro na obra.\nEvidência: Evidencias geradas no grupo da TRUE, sobre o tratamento do bebedouro, bebedouro foi acertado e esta ativo na obra novamente.", "prioridade": "Alta", "status": "Concluído", "dataConclusao": "2026-10-29"}, {"data": "2026-10-22", "obra": "True", "tipo": "Outro", "what": "Uso inadequado do refeitório: roupas, bolsas e chinelos; orientação coletiva realizada, adequação a verificar", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Gestão obra / Equipe", "when": "", "how": "Apos DDS, informativo verbal.. situação foi contralado, registro do dia 28/10 in loco nao houve repetição, evidencia do card refere-se ao antes.", "prioridade": "Média", "status": "Concluído", "dataConclusao": "2026-10-22"}, {"data": "2026-10-22", "obra": "True", "tipo": "Outro", "what": "Ramificações e conexões elétricas expostas (tensão informada 220 V): restringir exposição e adequar por profissional habilitado", "why": "Origem: Pendência (planilha de outubro/2026); prioridade original Crítica", "who": "Gestão obra / Eletricista habilitado", "when": "2026-11-11", "how": "existem pontos de risco na eletrica em campo.", "prioridade": "Alta", "status": "Em andamento", "dataConclusao": ""}, {"data": "2026-10-28", "obra": "True", "tipo": "Outro", "what": "Resíduos e materiais de restos de obra da empresa Medabil.", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Gestão obra / Equipe", "when": "2026-11-11", "how": "Alinhar com urgência com a empresa Medabil para realizar a limpeza; caso não haja ação, planejar a limpeza e o descarte dos resíduos.", "prioridade": "Alta", "status": "Em andamento", "dataConclusao": ""}, {"data": "2026-10-28", "obra": "True", "tipo": "Outro", "what": "Canteiro necessitando passar por readequação, organização e manutenção.", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Gestão obra / Equipe", "when": "2026-11-11", "how": "Na data de 28/10, Ilsso iniciou a correção do canteiro, realizando o reparo de cercas e placas e a retirada de lixo, com previsão de concluir o básico ao retornar à obra no dia 04/11.", "prioridade": "Média", "status": "Em andamento", "dataConclusao": ""}, {"data": "2026-10-28", "obra": "True", "tipo": "Outro", "what": "Obra precisando passar por um 5S crítico, literalmente percorrer a obra e iniciar um 5S por parte da Machine. Assim como em todas as obras, precisamos implantar a cultura nos terceiros de cuidar da obra; todos os resíduos, lixos e EPIs espalhados na obra são ocasionados pelos terceiros.", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Gestão obra / Equipe/ Terceiros", "when": "2026-11-11", "how": "Ação sugerida: reunir 1 terceiro de cada empresa + o polivalente da Machine, direcionar a retroescavadeira para apoio e realizar a limpeza da obra. Sugere-se agendar esse mutirão para 04/11, quando estarei na obra para acompanhar e orientar a limpeza e organização.", "prioridade": "Alta", "status": "Em andamento", "dataConclusao": ""}, {"data": "2026-10-28", "obra": "True", "tipo": "Outro", "what": "Buracos de drenagem abertos.", "why": "Origem: Correção (planilha de outubro/2026)", "who": "Gestão de obras - QSMS", "when": "2026-10-28", "how": "Ver e Agir: realizada ação paliativa com materiais existentes na obra; isolado o buraco para torná-lo visível a quem transita.", "prioridade": "Alta", "status": "Concluído", "dataConclusao": "2026-10-28"}, {"data": "2026-10-28", "obra": "True", "tipo": "Outro", "what": "Escadas, rampas, pontas de ferro e espaços abertos sem sinalização.", "why": "Origem: Correção (planilha de outubro/2026)", "who": "Gestão de obras - QSMS", "when": "2026-10-28", "how": "Ver e Agir: realizada ação paliativa com materiais de obra. Foram posicionadas madeiras para fixar fita zebrada, sinalizando e delimitando todos os espaços com risco de queda. No mesmo local, existiam pontas de ferro expostas e, como o único material disponível era fita zebrada, os ferros foram envolvidos com as fitas para torná-los visíveis a quem transita.", "prioridade": "Alta", "status": "Concluído", "dataConclusao": "2026-10-28"}, {"data": "2026-10-28", "obra": "True", "tipo": "Outro", "what": "Empresas entrando na obra para atividades críticas sem conhecimento do setor de segurança; risco identificado na obra: trabalho em altura sobre andaime sem uso de cinto e soldador sem equipamento completo (faltando avental de solda). Atividade de 1 a 2 dias, mas precisa passar pelo setor de segurança, ao menos para orientar a gestão sobre como respaldar a Machine e o cliente.", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Gestão de obras - QSMS", "when": "", "how": "Foi identificada empresa responsável por instalar as portas na área de descarregamento sem comunicar ao setor de segurança; a empresa atua com solda e trabalho em altura.\nEvidência: Visualizado em campo, apos reuniao com equipe da obra e orientado sobre os riscos de nao sinalizar.", "prioridade": "Alta", "status": "Em andamento", "dataConclusao": ""}, {"data": "2026-10-28", "obra": "True", "tipo": "Outro", "what": "Empresa PGS atuando na obra com pendência documental. A empresa sinalizou o envio da documentação pelo setor de contratos em 11/09. Em seguida, em visita de campo, a empresa já estava atuando; continuei a cobrança. No dia 24/09 foi disparado outro e-mail cobrando os documentos, novamente sem resposta. No mesmo dia 24/09 e em 29/09, o diretor da PGS foi cobrado via WhatsApp, mantendo-se a disponibilidade para entender e ajudar. Em 08/10 recebemos os documentos, porém toda a documentação estava incorreta; foi informado e oferecido apoio para regularização. O problema persistiu até 22/10, quando recebi documentos via WhatsApp (NR-06, NR-12 e NR-18 + OS e contrato); contudo, os treinamentos não estavam assinados pelos colaboradores e o contrato era de gaveta. Em 27/10, André (Gestor True) e o diretor da PGS me ligaram para alinhamento definitivo; apresentei soluções para o contrato e documentação de segurança, mas até o fechamento deste relatório nada foi resolvido.", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Gerência - Gestor - QSMS", "when": "2026-11-11", "how": "Sugiro apresentar alinhamento formal junto à PGS para regularização imediata dos itens básicos necessários para atuar na obra.", "prioridade": "Alta", "status": "Em andamento", "dataConclusao": ""}, {"data": "2026-10-28", "obra": "True", "tipo": "Outro", "what": "Durante inspeção em campo, foi indentificado acesso na obra dos colaboradores e terceiro passando acima da mureta para gradil, foi solicitado que criasse uma rampa para acesso, apos reuniao com equipe machine, romario ficou responsavel de regularizar e enviar evidenciar no dia 29-10", "why": "Origem: Ação - Solicitação (planilha de outubro/2026)", "who": "Romario", "when": "2026-11-11", "how": "Criar rampa de acesso.", "prioridade": "Alta", "status": "Em andamento", "dataConclusao": ""}, {"data": "2026-10-13", "obra": "Sotreq", "tipo": "Outro", "what": "BESS/BES: cobrança de assinaturas e conciliação de PGR/PCMSO", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Contratada BESS / Gestão terceiros", "when": "2026-10-23", "how": "documento recebido e ok\nEvidência: Evidencia dos documentos em pasta da empresa contratada", "prioridade": "Alta", "status": "Concluído", "dataConclusao": "2026-10-23"}, {"data": "2026-10-14", "obra": "Sotreq", "tipo": "Outro", "what": "Bebedouro/fornecimento de água potável cobrado na mobilização Sotreq; confirmar solução física", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Gestão obra / Fornecedor", "when": "", "how": "ultima visita dia 27/10, nao havia bebedouro disponivel\nEvidência: Bebedouro em campo, ainda nao temos energia, no entanto a agua esta consumivel pois esta fresca para consumo", "prioridade": "Alta", "status": "Concluído", "dataConclusao": "2026-10-14"}, {"data": "2026-10-14", "obra": "Sotreq", "tipo": "Outro", "what": "Poeira excessiva na raspagem/terraplenagem; caminhão-pipa insuficiente; reavaliar umectação", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Gestão obra / Empreiteiro", "when": "", "how": "devido a chuva, atividade estava parada.\nEvidência: acompanhar proximas atividades.", "prioridade": "Alta", "status": "Concluído", "dataConclusao": "2026-10-14"}, {"data": "2026-10-14", "obra": "Sotreq", "tipo": "Outro", "what": "G4 com atuação anterior à validação documental; exigir bloqueio de mobilizações sem liberação prévia", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Gestão da obra / G4 / QSMS", "when": "", "how": "empresa enviou documentação e foi aprovada.\nEvidência: Evidencia dos documentos em pasta da empresa contratada", "prioridade": "Alta", "status": "Concluído", "dataConclusao": "2026-10-14"}, {"data": "2026-10-14", "obra": "Sotreq", "tipo": "Outro", "what": "Encarregado G4 identificado com EPI inadequado; orientação realizada, adequação a conferir", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "G4 / Mestre / QSMS", "when": "", "how": "cobrança em campo, no ultimo dia 27/10 estava ok.\nEvidência: Nao há foto de evidencia, pois houve orientação verbal.", "prioridade": "Alta", "status": "Concluído", "dataConclusao": "2026-10-14"}, {"data": "2026-10-16", "obra": "Sotreq", "tipo": "Outro", "what": "Trabalhador BESS com calçado inadequado (tênis); exigir calçado apropriado", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "BESS / Gestão da obra", "when": "", "how": "alegou problemas de chuva, no dia seguinte estava corrigido\nEvidência: Nao há foto de evidencia, pois houve orientação verbal.", "prioridade": "Alta", "status": "Concluído", "dataConclusao": "2026-10-17"}, {"data": "2026-10-16", "obra": "Sotreq", "tipo": "Outro", "what": "Solicitadas placas de segurança para implantação da obra; confirmar entrega e instalação", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Gestão obra / Suprimentos", "when": "", "how": "Relato 13–16/10\nEvidência: placas solicitadas, em processo.", "prioridade": "Média", "status": "Concluído", "dataConclusao": "2026-10-16"}, {"data": "2026-10-16", "obra": "Sotreq", "tipo": "Outro", "what": "Negociar TST dedicado para equipe Medabil na montagem de galpão (altura e içamentos)", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Contratos / Diretoria / Medabil", "when": "", "how": "Reunião de planejamento\nEvidência: Conversado com Gisele do suprimentos e orientado a nescessidade de um TST full time para acomapnahr esta atividade.", "prioridade": "Alta", "status": "Concluído", "dataConclusao": "2026-10-16"}, {"data": "2026-10-16", "obra": "Sotreq", "tipo": "Outro", "what": "Empresa executora do muro em atividade sem documentação SST adequada; situação CRÍTICA, ação prevista, treinamento e evidenciar segurança da machine em organizar o documentos de segurança do terceiro, evitando risco para machine.", "why": "Origem: Pendência (planilha de outubro/2026); prioridade original Crítica", "who": "Contratada muro / Gestão obra / QSMS", "when": "2026-10-26", "how": "Ação realizada em campo, bate papo com a equipe em campo sobre NR12, 18 E 06, atividades. alem de cobrança em campo sobre o uso de epi, empresa corrrigiu o uso de epi. no entanto  foi apenas um paleativo para atividade seguir, precisamos ter atenção neste processos.", "prioridade": "Alta", "status": "Concluído", "dataConclusao": "2026-10-26"}, {"data": "2026-10-16", "obra": "Sotreq", "tipo": "Outro", "what": "Treinamentos e registros necessários para empresa do muro: providenciar documentação aplicável", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Empresa do muro / Gestão obra / QSMS", "when": "2026-10-26", "how": "realizado dia 26/10\nEvidência: Evidencia registrada acima.", "prioridade": "Alta", "status": "Concluído", "dataConclusao": "2026-10-26"}, {"data": "2026-10-29", "obra": "Sotreq", "tipo": "Outro", "what": "Acompanhamento das instalaçoes nescessarias para o canteiro, Eletrica e condiçoes de uso dos containers e canteiro em geral, com o quantitativo de pessoas na obra, precisamos aprovar materiais basicos, como: papel higienico, dispenser e sabão liquido para maos, papel toalha, materiais de limpeza e copos descartaveis, alem de lixeiras para o banheiro e sacolas para o banheiro e lixeiras grandes da obra.", "why": "Origem: Visita técnica (planilha de outubro/2026)", "who": "Gestão obra / QSMS / Suprimentos", "when": "2026-11-13", "how": "Dar prioridades a itens basicos de funcionamento do canteiro, evitando desconforto com os terceiros, eliminando um risco de insatisfação, assim mantendo a machine sempre com suas obrigaçoes em dia.. permitindo que possamos cobrar melhor do terceiro.", "prioridade": "Média", "status": "Em andamento", "dataConclusao": ""}, {"data": "2026-10-29", "obra": "Sotreq", "tipo": "Outro", "what": "Acompanhamento das placas de obra, aguardando para ser distribuida na obra conforme a finalização do canteiro", "why": "Origem: Visita técnica (planilha de outubro/2026)", "who": "QSMS / Suprimentos", "when": "2026-11-13", "how": "Pedido criado e seguindo.", "prioridade": "Baixa", "status": "Em andamento", "dataConclusao": ""}, {"data": "2026-10-07", "obra": "Fibrasa", "tipo": "Outro", "what": "Demolição/intervenção em área energizada: intercorrências ao retirar gradis; definir desenergização, isolamento e autorização, aguardando data que atividade sera realizada para elaborar a APR da atividade junto com a fibrasa", "why": "Origem: Pendência (planilha de outubro/2026); prioridade original Crítica", "who": "Fibrasa / Engenharia / Gestão obra", "when": "", "how": "Reunião técnica 07/10\nEvidência: atividade aguardando liberação do gestor.", "prioridade": "Alta", "status": "Aberto", "dataConclusao": ""}, {"data": "2026-10-27", "obra": "Fibrasa", "tipo": "Outro", "what": "Desorganização e 5S inadequado nos cantos, fundos e áreas de apoio; situação persistiu na ronda de 16/10", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Gestão da obra / TST / Terceiros", "when": "2026-10-30", "how": "intensificar 5s na obra, obra limpa garante segurança.", "prioridade": "Alta", "status": "Em andamento", "dataConclusao": ""}, {"data": "2026-10-14", "obra": "Fibrasa", "tipo": "Outro", "what": "Proteção de materiais atingida por caminhão; definir condição de uso e isolamento", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Fibrasa / Gestão obra", "when": "", "how": "local corrigido pelo almoxarife e tst\nEvidência: evidencia in loco", "prioridade": "Alta", "status": "Concluído", "dataConclusao": "2026-10-14"}, {"data": "2026-10-14", "obra": "Fibrasa", "tipo": "Outro", "what": "Organização do almoxarifado e montagem de prateleiras; verificar término e segurança", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Gestão obra / TST", "when": "", "how": "prateleiras de madeira criada e organização do container realizada", "prioridade": "Média", "status": "Concluído", "dataConclusao": "2026-10-14"}, {"data": "2026-10-16", "obra": "Fibrasa", "tipo": "Outro", "what": "Ocorrência de óleo de motor derramado no piso: avaliar contenção, destinação de resíduos e prevenção", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Gestão obra / QSMS", "when": "", "how": "Relato operacional\nEvidência: sem evidencia, pois situação foi corrigido de imediato ja no local", "prioridade": "Alta", "status": "Concluído", "dataConclusao": "2026-10-16"}, {"data": "2026-10-27", "obra": "Fibrasa", "tipo": "Outro", "what": "Durante visita a obra, foram encontradas diversas desvios de 5s na obra, apresentando falta de zelo em pequenos detalhes, foram encontradas luvas velhas jogadas no chão, isopor amaçado entre a lama, madeira em diversos pontos da obra, residuos por tras das colunas, canos retirados e acumulado em cantos, ao lado da escada do mezanino muitas coisas espalhadas, como: escadas de madeira, tambor de ferro, lixeira. Acumulo de residuos de demolição na obra por falta de carrinho para retirar o entulho. despadronização na organização apresentada pelo setor qsms.", "why": "Origem: 5S (planilha de outubro/2026)", "who": "Gestão obra / TST", "when": "", "how": "avaliar fotos salvas na pasta da obra, no caminho S:\\Segurança do Trabalho\\06 - OBRAS\\FIBRASA\\PT - DDS - APR - PLANO DE RIGING\\INSPESÃO E RELATORIO\\OUTUBRO\\27 - 10 - 26\nEvidência: avaliar fotos salvas na pasta da obra, no caminho S:\\Segurança do Trabalho\\06 - OBRAS\\FIBRASA\\PT - DDS - APR - PLANO DE RIGING\\INSPESÃO E RELATORIO\\OUTUBRO\\27 - 10 - 26", "prioridade": "Alta", "status": "Em andamento", "dataConclusao": ""}, {"data": "2026-10-16", "obra": "Atacado SP", "tipo": "Outro", "what": "Locação de contêineres e conferência de condições físicas/estéticas antes do recebimento", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Gestão obra / Suprimentos", "when": "", "how": "", "prioridade": "Média", "status": "Em andamento", "dataConclusao": ""}, {"data": "2026-10-16", "obra": "Corporativo", "tipo": "Outro", "what": "Organizar kits de EPI para visitantes: 3 kits por obra, jugular e identificação pendentes", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "QSMS / Almoxarifado", "when": "2026-11-16", "how": "preparando alteração nas obras, com 3 kits de visitantes por obras. cada kit tera, 1 capacete completo com julgular e adesivos no capacete destacando machine", "prioridade": "Média", "status": "Em andamento", "dataConclusao": ""}, {"data": "2026-10-16", "obra": "Corporativo", "tipo": "Outro", "what": "Manter rotina de gestão de terceiros com análise de PGR, PCMSO e documentos", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "QSMS / Obras / Empreiteiros", "when": "", "how": "ação continua, viculada a obras e escritorio\nEvidência: Material sera evidenciado mensalmente por indicadores", "prioridade": "Alta", "status": "Concluído", "dataConclusao": "2026-10-16"}, {"data": "2026-10-14", "obra": "Corporativo", "tipo": "Outro", "what": "Plano de ação NR-01 e avaliação psicossocial 2026: estruturar medidas simples até dezembro", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "QSMS / Gestão / Diretoria", "when": "", "how": "este plano precisa de apoio do escritorio, especialmente na parte de clareza com a equipe sobre hierarquia.", "prioridade": "Alta", "status": "Em andamento", "dataConclusao": ""}, {"data": "2026-10-08", "obra": "Corporativo", "tipo": "Outro", "what": "Avaliação do POP de mobilização do canteiro e tratamento de sugestões SST", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "QSMS / Engenharia / Processos", "when": "2026-10-30", "how": "documento criado, enviado a diretorio, teve mudanças, apos isso enviado ao setor de qualidade para validação e implatação nas obras", "prioridade": "Média", "status": "Em andamento", "dataConclusao": ""}, {"data": "2026-10-08", "obra": "Corporativo", "tipo": "Outro", "what": "acompanhar PGR e suas atualizaçoes Geral da Machine", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "QSMS / RT competente", "when": "", "how": "ação continua, viculada a obras e escritorio", "prioridade": "Alta", "status": "Em andamento", "dataConclusao": ""}, {"data": "2026-10-16", "obra": "Corporativo", "tipo": "Outro", "what": "Criar e validar SIPOC da Segurança do Trabalho para novo gerente administrativo", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Coordenação QSMS / Gerência", "when": "2026-10-09", "how": "documento criado e enviando ao novo gerente", "prioridade": "Média", "status": "Concluído", "dataConclusao": "2026-10-09"}, {"data": "2026-10-25", "obra": "Corporativo", "tipo": "Outro", "what": "Preparar documento evidenciando historico do setor de segurança da machine, deixando claro ao novo gerente quais mudanças aconteceram na empresa apos eu tomar frente do setor", "why": "Origem: Pendência (planilha de outubro/2026)", "who": "Coordenação QSMS / Gerência", "when": "2026-10-26", "how": "criar documento e enviar ao gerente", "prioridade": "Alta", "status": "Concluído", "dataConclusao": "2026-10-26"}];
function importarOutubro() {
  return comLock_(function () {
    const ex = {};
    ler_('Desvios').forEach(function (d) { ex[d.obra + '|' + d.data + '|' + String(d.what).slice(0, 80)] = 1; });
    let novos = 0, ignorados = 0;
    OUTUBRO_ITENS.forEach(function (it) {
      const k = it.obra + '|' + it.data + '|' + String(it.what).slice(0, 80);
      if (ex[k]) { ignorados++; return; }
      salvar_('Desvios', it); ex[k] = 1; novos++;
    });
    return { novos: novos, ignorados: ignorados };
  });
}


// ============ INTEGRAÇÃO COM AS PLANILHAS DE TERCEIROS (v10) ============
// Uma planilha por obra; cada aba = uma empresa; aba OCULTA = empresa desmobilizada. Sentido único: planilha -> sistema.
// A coluna CPF é IGNORADA (nunca é lida nem gravada). Preencha o ID de cada planilha (o trecho entre /d/ e /edit na URL).
// Também pode cadastrar a propriedade de script PLANILHAS_TERCEIROS com um JSON, ex.: {"True":"ID1","Sotreq":"ID2"}.
const PLANILHAS_TERCEIROS = {
  'Atacado SP': '139ZMcfj3K54KQVcJTaHE_LLhrAJ_3c7terj-RQwr5Zs'
  , 'Sotreq': '1mqVAwAHT5O28lTbTKBgQax_zj0KbAX_QpmOHMxmr7Kw',
  'Boulevard': '1HEaX10bSsLL4GG6lKnz7Gm01yg7oDrgjgp7alyTt6Zs',
  'Tercam': '1rIuf2HlMzLykdNjJfjNCBzf1ngLizivRjAlzKrso-K8',
  'Fibrasa': '1zXACIIndeU9RlWm6-0eHRMEGTS4vzs_glpdXppXt7h8',
  'True': '1piPCvKPI0b-3YVK7hrvLsGAtwtZXAaUvQ-HPt3WjSs4'
};
const TT_DOCS = [
  [/^cnh/, 'CNH / Documento de identificação'], [/^ficha de registro/, 'Ficha de registro'], [/^ctps/, 'CTPS / eSocial / Contrato'],
  [/^aso/, 'ASO'], [/^os$/, 'Ordem de serviço (OS)'], [/^epi|^ficha de epi/, 'Ficha de EPI'],
  [/^treinamento 0?6/, 'Treinamento NR-06'], [/^treinamento 12/, 'Treinamento NR-12'], [/^treinamento 18/, 'Treinamento NR-18'], [/^treinamento 35/, 'Treinamento NR-35']
];
const TT_EMP = [
  [/cnpj/, 'CNPJ'], [/alvar/, 'Alvará de Funcionamento'], [/avcb/, 'AVCB'], [/licenciamento/, 'Licenciamento Ambiental'],
  [/ibama/, 'IBAMA / CTF'], [/^pgr/, 'PGR'], [/^pcmso/, 'PCMSO'], [/certid/, 'Certidões']
];
// proteção LGPD: qualquer sequência com formato de CPF/CNPJ-pessoa digitada em campo de texto é removida antes de gravar
function ttLimpa_(v) { return String(v == null ? '' : v).replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '').replace(/\s{2,}/g, ' ').trim(); }
function ttNorm_(t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }
function ttStatus_(v) {
  const n = ttNorm_(v);
  if (!n || n === '-') return { st: '', just: '' };
  if (n === 'aprovado' || n === 'ok' || n === 'realizado') return { st: 'Aprovado', just: '' };
  if (n === 'aprovado com ressalva') return { st: 'Aprovado com ressalva', just: '' };
  if (n === 'reprovado') return { st: 'Reprovado', just: '' };
  if (n === 'aguardando') return { st: 'Aguardando', just: '' };
  if (n === 'nao se aplica' || n === 'n a' || n === 'na') return { st: 'Não se aplica', just: '' };
  return { st: 'Aguardando', just: ttLimpa_(v).slice(0, 200) };   // texto livre (ex.: "NR18 vencido") vira observação
}
function ttData_(v) {
  const m = String(v || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m) return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '').trim()) ? String(v).trim() : '';
  const y = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]);
  return y + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
}
// grava várias linhas de uma vez (atualiza pelo id ou acrescenta), em uma única escrita
// Ação rápida em lote para trabalhadores e empresas (situação, vínculo, aprovação geral).
function terceirosLote_(req, s) {
  const tipo = req.tipo === 'emp' ? 'emp' : 'trab';
  const ids = (Array.isArray(req.ids) ? req.ids : []).map(function (x) { return String(x).replace(/[^\w-]/g, ''); }).filter(Boolean);
  if (!ids.length || ids.length > 500) throw new Error('Selecione de 1 a 500 itens.');
  const c = req.campos && typeof req.campos === 'object' ? req.campos : {};
  const hoje = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const docsT = (Array.isArray(req.docsTrab) ? req.docsTrab : []).map(function (x) { return String(x).slice(0, 80); }).slice(0, 30);
  const docsE = (Array.isArray(req.docsEmp) ? req.docsEmp : []).map(function (x) { return String(x).slice(0, 80); }).slice(0, 30);
  const quem = s.nome || s.email || '';
  const dv = function (v) { v = String(v || ''); return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''; };
  const dMob = dv(c.dataMobilizacao), dDes = dv(c.dataDesmobilizacao), soVazio = c.soVazio !== false;
  const poe = function (obj, campo, val) { if (val && (!soVazio || !obj[campo])) obj[campo] = val; };
  const set = {}; ids.forEach(function (i) { set[i] = 1; });
  const outT = [], outTD = [], outE = [], outED = [];
  let nT = 0, nE = 0, nD = 0;
  const SIT = ['Ativo', 'Desmobilizado'], VIN = ['CLT', 'PJ/MEI'], ST_T = ['Aprovado', 'Aguardando liberação'], ST_E = ['Ativa', 'Desligada'], TP_E = ['Terceira', 'Própria'];

  function aprovarDocs(aba, chave, refId, lista, existentes, saida) {
    const ex = {}; existentes.forEach(function (d) { if (d[chave] === refId) ex[d.doc] = d; });
    lista.forEach(function (doc) {
      const d = ex[doc];
      if (d && d.status === 'Não se aplica') return;
      if (d && d.status === 'Aprovado') return;
      const n = d ? Object.assign({}, d) : { id: Utilities.getUuid().slice(0, 8), doc: doc };
      n[chave] = refId; n.status = 'Aprovado'; n.dataAvaliacao = n.dataAvaliacao || hoje;
      saida.push(n); nD++;
    });
  }
  function ajustarTrab(t, ops, tdocs) {
    const n = Object.assign({}, t);
    if (ops.situacaoObra && SIT.indexOf(ops.situacaoObra) >= 0) {
      n.situacaoObra = ops.situacaoObra;
    }
    if (ops.datas) poe(n, 'dataMobilizacao', dMob);
    if (ops.datas || (ops.situacaoObra === 'Desmobilizado' && dDes)) poe(n, 'dataDesmobilizacao', dDes);
    if (ops.situacaoObra === 'Desmobilizado' && !n.dataDesmobilizacao) n.dataDesmobilizacao = hoje;
    if (ops.vinculo && VIN.indexOf(ops.vinculo) >= 0) n.vinculo = ops.vinculo;
    if (ops.status && ST_T.indexOf(ops.status) >= 0) { n.status = ops.status; if (ops.status === 'Aprovado') { n.dataAvaliacao = n.dataAvaliacao || hoje; n.dataLiberacao = n.dataLiberacao || hoje; n.avaliador = n.avaliador || quem; } }
    if (ops.aprovarTudo) {
      n.status = 'Aprovado'; n.integracao = 'Realizado'; n.dataAvaliacao = n.dataAvaliacao || hoje; n.dataLiberacao = n.dataLiberacao || hoje; n.avaliador = n.avaliador || quem;
      aprovarDocs('TercDocs', 'trabId', t.id, docsT, tdocs, outTD);
    }
    outT.push(n); nT++;
  }

  if (tipo === 'trab') {
    const ops = { situacaoObra: c.situacaoObra, vinculo: c.vinculo, status: c.status, aprovarTudo: !!c.aprovarTudo, datas: true };
    const tdocs = ops.aprovarTudo ? ler_('TercDocs') : [];
    ler_('Terceiros').forEach(function (t) { if (set[t.id]) ajustarTrab(t, ops, tdocs); });
  } else {
    const edocs = c.aprovarDocs ? ler_('DocsEmpresa') : [], tdocs = c.aprovarTrab ? ler_('TercDocs') : [];
    const emps = ler_('Empresas').filter(function (e) { return set[e.id]; });
    const porEmp = {}; emps.forEach(function (e) { porEmp[e.id] = 1; });
    emps.forEach(function (e) {
      const n = Object.assign({}, e);
      poe(n, 'mobilizacao', dMob); poe(n, 'desmobilizacao', dDes);
      if (c.status && ST_E.indexOf(c.status) >= 0) { n.status = c.status; if (c.status === 'Desligada' && !n.desmobilizacao) n.desmobilizacao = hoje; }
      if (c.tipoEmp && TP_E.indexOf(c.tipoEmp) >= 0) n.tipo = c.tipoEmp;
      outE.push(n); nE++;
      if (c.aprovarDocs) aprovarDocs('DocsEmpresa', 'empresaId', e.id, docsE, edocs, outED);
    });
    if (c.aprovarTrab || (c.status === 'Desligada' && c.desmobTrab)) {
      ler_('Terceiros').forEach(function (t) {
        if (!porEmp[t.empresaId] || t.situacaoObra === 'Desmobilizado') return;
        const ops = { aprovarTudo: !!c.aprovarTrab };
        if (c.status === 'Desligada' && c.desmobTrab) ops.situacaoObra = 'Desmobilizado';
        ajustarTrab(t, ops, tdocs);
      });
    }
  }
  if (outT.length) gravarLote_('Terceiros', outT);
  if (outTD.length) gravarLote_('TercDocs', outTD);
  if (outE.length) gravarLote_('Empresas', outE);
  if (outED.length) gravarLote_('DocsEmpresa', outED);
  return { trabalhadores: nT, empresas: nE, documentos: nD };
}
function gravarLote_(nome, linhas) {
  if (!linhas.length) return 0;
  const sh = aba_(nome), cols = SCHEMA[nome];
  const dados = sh.getDataRange().getDisplayValues(), idx = {};
  for (let i = 1; i < dados.length; i++) idx[dados[i][0]] = i;
  const corpo = dados.slice(1).filter(function (r) { return r[0] !== ''; });
  const pos = {}; corpo.forEach(function (r, i) { pos[r[0]] = i; });
  linhas.forEach(function (l) {
    const arr = cols.map(function (c) { const v = l[c]; return v === undefined || v === null ? '' : String(v).slice(0, 2000); });
    if (l.id && pos[l.id] !== undefined) corpo[pos[l.id]] = arr; else { corpo.push(arr); pos[arr[0]] = corpo.length - 1; }
  });
  const rg = sh.getRange(2, 1, corpo.length, cols.length);
  rg.setNumberFormat('@'); rg.setValues(corpo);
  return linhas.length;
}
function planilhasTerc_() {
  const raw = PropertiesService.getScriptProperties().getProperty('PLANILHAS_TERCEIROS');
  let extra = {}; try { extra = raw ? JSON.parse(raw) : {}; } catch (e) {}
  return Object.assign({}, PLANILHAS_TERCEIROS, extra);
}
function importarTerceiros(obraUnica) {
  const mapa = planilhasTerc_(), obras = obraUnica ? [obraUnica] : Object.keys(mapa), res = [];
  obras.forEach(function (obra) {
    const id = mapa[obra];
    if (!id || /COLE_O_ID/.test(id)) { res.push({ obra: obra, erro: 'Planilha não configurada' }); return; }
    try { res.push(Object.assign({ obra: obra }, importarTercObra_(obra, id))); }
    catch (e) { res.push({ obra: obra, erro: String(e.message || e).slice(0, 200) }); }
  });
  return res;
}
function importarTercObra_(obra, planilhaId) {
  return comLock_(function () {
    const ss = SpreadsheetApp.openById(planilhaId), hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
    const empresas = ler_('Empresas'), trabs = ler_('Terceiros'), tdocs = ler_('TercDocs'), edocs = ler_('DocsEmpresa');
    const eMap = {}; empresas.filter(function (e) { return e.obra === obra; }).forEach(function (e) { eMap[ttNorm_(e.nome)] = e; });
    const tMap = {}; trabs.forEach(function (t) { tMap[t.empresaId + '|' + ttNorm_(t.nome)] = t; });
    const tdMap = {}; tdocs.forEach(function (d) { tdMap[d.trabId + '|' + d.doc] = d; });
    const edMap = {}; edocs.forEach(function (d) { edMap[d.empresaId + '|' + d.doc] = d; });
    const outE = [], outT = [], outTD = [], outED = [];
    let nEmp = 0, nTrab = 0, nNovosTrab = 0;
    ss.getSheets().forEach(function (sh) {
      const oculta = sh.isSheetHidden();
      let nomeEmp = sh.getName().replace(/\s*[-–]\s*(empresa )?desligad[ao]\s*$/i, '').trim();
      const desl = oculta || /desligad[ao]/i.test(sh.getName());
      const v = sh.getDataRange().getDisplayValues();
      let hi = -1; for (let i = 0; i < v.length; i++) { if (/^nome/.test(ttNorm_(v[i][0]))) { hi = i; break; } }
      if (hi < 0) return;
      let e = eMap[ttNorm_(nomeEmp)];
      if (!e && /^machine/i.test(nomeEmp)) e = empresas.filter(function (x) { return x.obra === obra && x.tipo === 'Própria'; })[0];
      if (!e) { e = { id: 'e' + Utilities.getUuid().slice(0, 7), obra: obra, nome: nomeEmp, tipo: /machine/i.test(nomeEmp) ? 'Própria' : 'Terceira', status: 'Ativa' }; eMap[ttNorm_(nomeEmp)] = e; }
      e.status = desl ? 'Desligada' : 'Ativa'; outE.push(e); nEmp++;
      const h = v[hi].map(ttNorm_), col = function (re) { for (let i = 0; i < h.length; i++) if (re.test(h[i])) return i; return -1; };
      const cols2 = function (re) { const o = []; for (let i = 0; i < h.length; i++) if (re.test(h[i])) o.push(i); return o; };
      const cNome = 0, cCargo = col(/^cargo|^funcao/), cMob = col(/mobiliza/), cInt = col(/^integra/), cLib = col(/^liberado/), cMot = col(/^motivo/), cOut = col(/^outros trein/);
      const cDocs = TT_DOCS.map(function (d) { return { doc: d[1], is: cols2(d[0]) }; }).filter(function (x) { return x.is.length; });
      const cAmb = obra === 'Fibrasa' ? col(/integracao fibrasa|ambienta/) : -1;
      // CPF: coluna deliberadamente ignorada
      let fim = v.length;
      for (let i = hi + 1; i < v.length; i++) if (/^docs empresa/.test(ttNorm_(v[i][0]))) { fim = i; break; }
      for (let i = hi + 1; i < fim; i++) {
        const r = v[i], nome = ttLimpa_(r[cNome]); if (!nome) continue;
        const k = e.id + '|' + ttNorm_(nome); let t = tMap[k]; const novo = !t;
        if (!t) { t = { id: 'w' + Utilities.getUuid().slice(0, 7), obra: obra, empresa: e.nome, empresaId: e.id, nome: nome, qtd: '1', status: 'Aguardando liberação', situacaoObra: 'Ativo', integracao: 'Pendente' }; tMap[k] = t; nNovosTrab++; }
        t.obra = obra; t.empresa = e.nome; t.empresaId = e.id; t.qtd = t.qtd || '1';
        if (cCargo >= 0 && r[cCargo]) t.funcao = ttLimpa_(r[cCargo]);
        if (cMob >= 0) { const d = ttData_(r[cMob]); if (d) t.dataMobilizacao = d; }
        if (cInt >= 0) { const n = ttNorm_(r[cInt]); t.integracao = n === 'realizado' ? 'Realizado' : n === 'agendar' ? 'Agendar' : 'Pendente'; }
        if (cAmb >= 0) t.ambientacao = ttNorm_(r[cAmb]) === 'realizado' ? 'Realizada' : 'Pendente';
        if (cLib >= 0) { const s2 = ttStatus_(r[cLib]).st; t.status = s2 === 'Aprovado' || s2 === 'Aprovado com ressalva' || s2 === 'Reprovado' ? s2 : 'Aguardando liberação'; }
        if (cMot >= 0 && r[cMot]) t.motivo = ttLimpa_(r[cMot]).slice(0, 500);
        if (cOut >= 0 && r[cOut]) t.outrosTrein = ttLimpa_(r[cOut]).slice(0, 300);
        if (t.status !== 'Aguardando liberação' && !t.dataAvaliacao) t.dataAvaliacao = hoje;
        if ((t.status === 'Aprovado' || t.status === 'Aprovado com ressalva') && !t.dataLiberacao) t.dataLiberacao = hoje;
        t.situacaoObra = desl ? 'Desmobilizado' : 'Ativo';
        outT.push(t); nTrab++;
        cDocs.forEach(function (c) {
          let s3 = { st: '', just: '' };
          c.is.forEach(function (ix) { const x = ttStatus_(r[ix]); if (x.st) s3 = x; });   // colunas repetidas: vale o último valor preenchido
          if (!s3.st) return;
          const kd = t.id + '|' + c.doc; let d = tdMap[kd];
          if (!d) { d = { id: 't' + Utilities.getUuid().slice(0, 7), trabId: t.id, doc: c.doc }; tdMap[kd] = d; }
          d.status = s3.st; if (s3.just) d.justificativa = s3.just;
          if (s3.st !== 'Aguardando' && !d.dataAvaliacao) d.dataAvaliacao = hoje;
          outTD.push(d);
        });
      }
      // documentos da empresa (bloco DOCS EMPRESA / VALIDAÇÃO)
      for (let i = fim + 1; i < v.length; i++) {
        const nd = ttNorm_(v[i][0]); if (!nd) continue;
        const m = TT_EMP.filter(function (x) { return x[0].test(nd); })[0]; if (!m) continue;
        const s4 = ttStatus_(v[i][1]); if (!s4.st) continue;
        const kd = e.id + '|' + m[1]; let d = edMap[kd];
        if (!d) { d = { id: 'k' + Utilities.getUuid().slice(0, 7), empresaId: e.id, doc: m[1] }; edMap[kd] = d; }
        d.status = s4.st; if (s4.just) d.justificativa = s4.just;
        if (s4.st !== 'Aguardando' && !d.dataAvaliacao) d.dataAvaliacao = hoje;
        outED.push(d);
      }
    });
    gravarLote_('Empresas', outE); gravarLote_('Terceiros', outT); gravarLote_('TercDocs', outTD); gravarLote_('DocsEmpresa', outED);
    return { empresas: nEmp, trabalhadores: nTrab, novos: nNovosTrab, documentos: outTD.length + outED.length };
  });
}

// ============================ NORMAS E LEGISLAÇÃO (verificação automática) ============================
const NR_BASE = 'https://www.gov.br/trabalho-e-emprego/pt-br/acesso-a-informacao/participacao-social/conselhos-e-orgaos-colegiados/comissao-tripartite-partitaria-permanente/normas-regulamentadora/normas-regulamentadoras-vigentes';
const NR_LISTA_URL = NR_BASE;
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; QSMS-Machine/1.0)', 'Accept-Language': 'pt-BR' };

const NR_TITULOS = {
  1: 'Disposições Gerais e Gerenciamento de Riscos Ocupacionais', 2: 'Inspeção Prévia', 3: 'Embargo e Interdição',
  4: 'Serviços Especializados em Segurança e em Medicina do Trabalho',
  5: 'Comissão Interna de Prevenção de Acidentes e de Assédio (CIPA)', 6: 'Equipamento de Proteção Individual – EPI',
  7: 'Programa de Controle Médico de Saúde Ocupacional', 8: 'Edificações',
  9: 'Avaliação e Controle das Exposições Ocupacionais a Agentes Físicos, Químicos e Biológicos',
  10: 'Segurança em Instalações e Serviços em Eletricidade',
  11: 'Transporte, Movimentação, Armazenagem e Manuseio de Materiais',
  12: 'Segurança no Trabalho em Máquinas e Equipamentos',
  13: 'Caldeiras, Vasos de Pressão, Tubulações e Tanques Metálicos de Armazenamento', 14: 'Fornos',
  15: 'Atividades e Operações Insalubres', 16: 'Atividades e Operações Perigosas', 17: 'Ergonomia',
  18: 'Segurança e Saúde no Trabalho na Indústria da Construção', 19: 'Explosivos',
  20: 'Segurança e Saúde no Trabalho com Inflamáveis e Combustíveis', 21: 'Trabalhos a Céu Aberto',
  22: 'Segurança e Saúde Ocupacional na Mineração', 23: 'Proteção Contra Incêndios',
  24: 'Condições Sanitárias e de Conforto nos Locais de Trabalho', 25: 'Resíduos Industriais',
  26: 'Sinalização de Segurança', 27: 'Registro Profissional do Técnico de Segurança do Trabalho',
  28: 'Fiscalização e Penalidades', 29: 'Segurança e Saúde no Trabalho Portuário',
  30: 'Segurança e Saúde no Trabalho Aquaviário',
  31: 'Segurança e Saúde no Trabalho na Agricultura, Pecuária, Silvicultura, Exploração Florestal e Aquicultura',
  32: 'Segurança e Saúde no Trabalho em Serviços de Saúde', 33: 'Segurança e Saúde nos Trabalhos em Espaços Confinados',
  34: 'Condições e Meio Ambiente de Trabalho na Indústria da Construção, Reparação e Desmonte Naval',
  35: 'Trabalho em Altura',
  36: 'Segurança e Saúde no Trabalho em Empresas de Abate e Processamento de Carnes e Derivados',
  37: 'Segurança e Saúde em Plataformas de Petróleo',
  38: 'Segurança e Saúde no Trabalho nas Atividades de Limpeza Urbana e Manejo de Resíduos Sólidos'
};
const NR_REVOGADAS = [2, 27];

const LEIS = [
  ['CLT – Decreto-Lei 5.452/1943', 'https://www.planalto.gov.br/ccivil_03/decreto-lei/del5452.htm', 'Título II, Capítulo V (Da Segurança e da Medicina do Trabalho): obrigações do empregador e do empregado em SST.'],
  ['Lei 6.514/1977', 'https://www.planalto.gov.br/ccivil_03/leis/l6514.htm', 'Alterou o Capítulo V do Título II da CLT. É a base legal das Normas Regulamentadoras.'],
  ['Lei 8.213/1991', 'https://www.planalto.gov.br/ccivil_03/leis/l8213cons.htm', 'Planos de Benefícios da Previdência Social: acidente de trabalho, CAT e benefícios acidentários.'],
  ['Lei 8.212/1991', 'https://www.planalto.gov.br/ccivil_03/leis/l8212cons.htm', 'Organização da Seguridade Social e plano de custeio, incluindo contribuições ligadas ao risco de acidente.'],
  ['Decreto 3.048/1999', 'https://www.planalto.gov.br/ccivil_03/decreto/d3048.htm', 'Regulamento da Previdência Social.'],
  ['Lei 7.410/1985', 'https://www.planalto.gov.br/ccivil_03/leis/l7410.htm', 'Especialização de engenheiros e arquitetos em Engenharia de Segurança do Trabalho e profissão de Técnico de Segurança do Trabalho.'],
  ['Lei 14.457/2022', 'https://www.planalto.gov.br/ccivil_03/_ato2019-2022/2022/lei/l14457.htm', 'Programa Emprega + Mulheres. Inclui a prevenção e o combate ao assédio entre as ações da CIPA.'],
  ['Decreto 10.088/2019', 'https://www.planalto.gov.br/ccivil_03/_ato2019-2022/2019/decreto/D10088.htm', 'Consolida a promulgação das convenções da OIT ratificadas pelo Brasil, entre elas as de segurança e saúde.']
];

function urlNr_(n) {
  if (n === 1) return NR_BASE + '/nr-1';
  if (n === 37) return 'https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/inspecao-do-trabalho/seguranca-e-saude-no-trabalho/ctpp-nrs/norma-regulamentadora-no-37-nr-37';
  return NR_BASE + '/norma-regulamentadora-no-' + n + '-nr-' + n;
}

// Cadastra o que faltar, sem mexer no que já existe.
function semearNormas_() {
  const atual = ler_('Normas');
  const tem = {};
  atual.forEach(function (n) { tem[n.tipo + '|' + n.numero] = true; });
  for (let n = 1; n <= 38; n++) {
    if (tem['NR|' + n]) continue;
    salvar_('Normas', { tipo: 'NR', numero: String(n), titulo: NR_TITULOS[n], url: urlNr_(n),
                        status: NR_REVOGADAS.indexOf(n) >= 0 ? 'Revogada' : 'Vigente' });
  }
  LEIS.forEach(function (l) {
    if (tem['Lei|' + l[0]]) return;
    salvar_('Normas', { tipo: 'Lei', numero: l[0], titulo: l[0], url: l[1], status: 'Vigente', resumo: l[2] });
  });
}

function instalarGatilho_() {
  const meus = ['verificarNormasAuto', 'lembreteDiarioAuto', 'backupDiarioAuto'];
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (meus.indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('backupDiarioAuto').timeBased().everyDays(1).atHour(2).create();
  ScriptApp.newTrigger('verificarNormasAuto').timeBased().everyDays(1).atHour(6).create();
  ScriptApp.newTrigger('lembreteDiarioAuto').timeBased().everyDays(1).atHour(7).create();
}
function verificarNormasAuto() { verificarNormas_(true); }

function textoHtml_(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, function (m, c) { return String.fromCharCode(Number(c)); })
    .replace(/\s+/g, ' ').trim();
}

// Lê, na página de uma NR, a data de atualização da página e a "Última atualização: Portaria ...".
function lerPaginaNr_(html) {
  const t = textoHtml_(html);
  const m1 = t.match(/Atualizado em\s+(\d{2}\/\d{2}\/\d{4})/i);
  const m2 = t.match(/[ÚU]ltima atualiza[çc][ãa]o:\s*([^)]{5,220}?)\s*\)/i);
  return { paginaEm: m1 ? m1[1] : '', ultima: m2 ? m2[1].trim() : '' };
}

// Lê a lista oficial: devolve número, título e endereço de cada NR citada.
function lerListaNr_(html) {
  const out = {};
  const re = /<a\b[^>]*href="([^"]*?(?:norma-regulamentadora-no-(\d+)-nr-\d+|\/nr-(\d+))[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    const n = Number(m[2] || m[3]);
    let url = m[1];
    if (url.charAt(0) === '/') url = 'https://www.gov.br' + url;
    const titulo = textoHtml_(m[4]);
    if (!out[n] || (!out[n].titulo && titulo)) out[n] = { n: n, url: url, titulo: titulo };
  }
  return Object.keys(out).map(function (k) { return out[k]; });
}

function hashBytes_(bytes) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)).slice(0, 16);
}

function normasInfo_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('NORMAS_INFO') || '{}'); } catch (e) { return {}; }
}

// Verifica todas as normas. Primeira leitura só grava a referência, sem alarmar.
function verificarNormas_(auto) {
  return comLock_(function () {
    const fuso = 'America/Sao_Paulo', agora = new Date();
    const quando = Utilities.formatDate(agora, fuso, 'dd/MM/yyyy HH:mm');
    const hoje = Utilities.formatDate(agora, fuso, 'yyyy-MM-dd');
    const info = { quando: quando, auto: !!auto, ok: 0, falhas: 0, alteradas: [], novas: [] };

    // 1) lista oficial: NR nova ou revogada
    try {
      const r = UrlFetchApp.fetch(NR_LISTA_URL, { muteHttpExceptions: true, headers: UA });
      if (r.getResponseCode() === 200) {
        const existentes = {};
        ler_('Normas').forEach(function (n) { if (n.tipo === 'NR') existentes[n.numero] = n; });
        lerListaNr_(r.getContentText('UTF-8')).forEach(function (it) {
          const ex = existentes[String(it.n)];
          const revogada = /revogad/i.test(it.titulo);
          if (!ex) {
            salvar_('Normas', { tipo: 'NR', numero: String(it.n), titulo: it.titulo || ('NR-' + it.n + ' (nova, conferir título)'),
                                url: it.url, status: revogada ? 'Revogada' : 'Vigente', mudou: 'Nova', mudouEm: hoje });
            info.novas.push('NR-' + it.n);
          } else if (revogada && ex.status !== 'Revogada') {
            ex.status = 'Revogada'; ex.mudou = 'Norma'; ex.mudouEm = hoje; ex.anterior = 'Vigente';
            salvar_('Normas', ex); info.alteradas.push('NR-' + it.n + ' (revogada)');
          }
        });
      }
    } catch (e) { info.erroLista = String(e.message || e); }

    // 2) cada página, em lotes
    const linhas = ler_('Normas');
    for (let i = 0; i < linhas.length; i += 10) {
      const lote = linhas.slice(i, i + 10);
      let resp;
      try {
        resp = UrlFetchApp.fetchAll(lote.map(function (n) { return { url: n.url, muteHttpExceptions: true, headers: UA, followRedirects: true }; }));
      } catch (e) {
        lote.forEach(function (n) { n.erro = 'Falha de conexão'; n.verificadoEm = quando; salvar_('Normas', n); info.falhas++; });
        continue;
      }
      lote.forEach(function (n, j) {
        const r = resp[j];
        n.verificadoEm = quando;
        if (r.getResponseCode() !== 200) {
          n.erro = 'Não foi possível acessar (HTTP ' + r.getResponseCode() + ')'; info.falhas++; salvar_('Normas', n); return;
        }
        n.erro = '';
        const rotulo = n.tipo === 'NR' ? 'NR-' + n.numero : n.titulo;
        if (n.tipo === 'NR') {
          const l = lerPaginaNr_(r.getContentText('UTF-8'));
          if (!l.ultima && !l.paginaEm) { n.erro = 'Não foi possível ler a data de atualização na página.'; info.falhas++; salvar_('Normas', n); return; }
          const temBase = !!(n.ultimaAtualizacao || n.paginaEm);
          if (temBase && l.ultima && n.ultimaAtualizacao && l.ultima !== n.ultimaAtualizacao) {
            n.mudou = 'Norma'; n.mudouEm = hoje; n.anterior = n.ultimaAtualizacao; info.alteradas.push(rotulo + ': ' + l.ultima);
          } else if (temBase && l.paginaEm && n.paginaEm && l.paginaEm !== n.paginaEm && n.mudou !== 'Norma') {
            n.mudou = 'Página'; n.mudouEm = hoje;
          }
          if (l.ultima) n.ultimaAtualizacao = l.ultima;
          if (l.paginaEm) n.paginaEm = l.paginaEm;
        } else {
          const h = hashBytes_(r.getContent());
          if (n.hash && n.hash !== h) { n.mudou = 'Texto'; n.mudouEm = hoje; info.alteradas.push(rotulo + ' (texto alterado)'); }
          n.hash = h;
        }
        info.ok++;
        salvar_('Normas', n);
      });
    }

    PropertiesService.getScriptProperties().setProperty('NORMAS_INFO', JSON.stringify(info));
    if ((info.alteradas.length || info.novas.length)) avisarNormas_(info);
    return info;
  });
}

function avisarNormas_(info) {
  try {
    const admins = ler_('Usuarios').filter(function (u) { return u.perfil === 'admin' && u.ativo === 'Sim'; })
      .map(function (u) { return u.email; });
    if (!admins.length) return;
    let corpo = 'O Sistema QSMS detectou mudanças nas normas de segurança do trabalho (' + info.quando + ').\n\n';
    if (info.novas.length) corpo += 'Novas NRs: ' + info.novas.join(', ') + '\n\n';
    if (info.alteradas.length) corpo += 'Alterações:\n- ' + info.alteradas.join('\n- ') + '\n\n';
    corpo += 'Abra a aba "Normas e legislação" no sistema, confira o texto oficial e atualize os documentos afetados.';
    MailApp.sendEmail(admins.join(','), 'QSMS: atualização em normas de SST', corpo);
  } catch (e) { /* e-mail é opcional */ }
}

function resumoNormasParaIA_() {
  const l = ler_('Normas').filter(function (n) { return n.tipo === 'NR' && n.ultimaAtualizacao; })
    .map(function (n) { return 'NR-' + n.numero + ' (' + n.status + '): ' + n.ultimaAtualizacao; });
  return l.length ? l.join('\n').slice(0, 3000) : '';
}


// ================================ ROTINA, LEMBRETES E BACKUP ================================
function semearRotina_() {
  if (ler_('RotinaModelos').length > 0) return;
  [
    ['TST', 'APR do dia', 'APR', 'Diária', 1, 'Sim'],
    ['TST', 'PT do dia', 'PT', 'Diária', 1, 'Sim'],
    ['TST', 'Pit Stop previsto', 'Pit Stop', 'Diária', 1, 'Sim'],
    ['TST', 'DSS semanal', 'DSS', 'Semanal', 1, 'Sim'],
    ['Assistente', 'Conferir documentação do dia (APR e PT)', 'Documentação', 'Diária', 1, 'Sim'],
    ['Assistente', 'Pit Stop previsto', 'Pit Stop', 'Diária', 1, 'Sim'],
    ['Coordenador', 'Visita técnica', 'Visita', 'Semanal', 1, 'Sim'],
    ['Coordenador', 'Tratar desvios abertos', 'Desvios', 'Diária', 1, 'Não'],
    ['Gestor', 'Revisar pendências e indicadores', 'Gestão', 'Diária', 1, 'Não']
  ].forEach(function (m) {
    salvar_('RotinaModelos', { cargo: m[0], tarefa: m[1], tipo: m[2], frequencia: m[3], meta: m[4], porObra: m[5], ativo: 'Sim' });
  });
}

function dias_(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
function somaDias_(iso, n) { const d = new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5); return d.toISOString().slice(0, 10); }

function obrasDoUsuario_(u, ativas) {
  const t = String(u.obras || '').trim();
  if (!t || /^todas$/i.test(t)) return ativas;
  return t.split(/[;,]/).map(function (x) { return x.trim(); }).filter(function (x) { return x && ativas.indexOf(x) >= 0; });
}

// Lista (texto) de documentos vencidos e a vencer em 30 dias, do mais urgente para o menos.
function vencimentos_(hoje) {
  const itens = [];
  const add = function (rot, nome, data) {
    if (!data) return;
    const d = dias_(hoje, data);
    if (d <= 30) itens.push({ d: d, t: (d < 0 ? 'VENCIDO há ' + (-d) + ' dia(s)' : d === 0 ? 'vence HOJE' : 'vence em ' + d + ' dia(s)') + ' — ' + rot + ': ' + nome });
  };
  ler_('Documentos').forEach(function (x) { if (x.status === 'Vigente') add('Documento SST', x.nome, x.validade); });
  ler_('Treinamentos').forEach(function (x) { add('Treinamento ' + x.tipo, x.colaborador, x.vencimento); });
  ler_('Funcionarios').forEach(function (x) { if (x.status !== 'Desligado') add('ASO', x.nome, x.asoVenc); });
  const trab = {}; ler_('Terceiros').forEach(function (t) { trab[t.id] = t; });
  const emp = {}; ler_('Empresas').forEach(function (e) { emp[e.id] = e; });
  ler_('TercDocs').forEach(function (x) {
    const t = trab[x.trabId];
    if (t && t.situacaoObra !== 'Desmobilizado' && /^Aprovado/.test(x.status)) add(x.doc + ' (terceiro)', t.nome + ' / ' + t.obra, x.validade);
  });
  ler_('DocsEmpresa').forEach(function (x) {
    const e = emp[x.empresaId];
    if (e && e.status !== 'Desligada' && /^Aprovado/.test(x.status)) add(x.doc + ' (empresa)', e.nome + ' / ' + e.obra, x.validade);
  });
  ler_('LiberacoesExc').forEach(function (x) { if (x.status === 'Vigente' && x.prazo) add('Liberação por exceção a regularizar', x.empresa + ' / ' + x.obra, x.prazo); });
  ler_('InspCampo').forEach(function (x) { if (x.status !== 'Concluída' && x.prazo) add('Inspeção em aberto', String(x.achado).slice(0, 60) + ' / ' + x.obra, x.prazo); });
  itens.sort(function (a, b) { return a.d - b.d; });
  return itens;
}

function lembreteDiarioAuto() { lembreteDiario_(); }
function lembreteDiario_() {
  const tz = Session.getScriptTimeZone(), agora = new Date();
  const dow = Number(Utilities.formatDate(agora, tz, 'u'));          // 1 = segunda ... 7 = domingo
  if (dow > 5) return 0;                                              // só em dias úteis
  const hoje = Utilities.formatDate(agora, tz, 'yyyy-MM-dd'), seg = somaDias_(hoje, -(dow - 1)), dom = somaDias_(seg, 6);
  const modelos = ler_('RotinaModelos').filter(function (m) { return m.ativo !== 'Não'; });
  const ativas = ler_('Obras').filter(function (o) { return o.ativo !== 'Não'; }).map(function (o) { return o.nome; });
  const regs = ler_('RotinaRegs'), ativ = ler_('Atividades');
  const RT = { 'APR': 'APR realizadas', 'PT': 'PT emitidas', 'Pit Stop': 'Pit Stop', 'DSS': 'DSS realizado', 'Visita': 'Visita técnica' };
  const insp = ler_('InspCampo');
  const nInsp = function (u, o, de, ate) { const l = {}; insp.forEach(function (x) { if (x.inspetorEmail && x.inspetorEmail.toLowerCase() === u.email.toLowerCase() && (!o || x.obra === o) && x.data >= de && x.data <= ate) l[x.lote] = 1; }); return Object.keys(l).length; };
  const venc = vencimentos_(hoje);
  let enviados = 0;
  ler_('Usuarios').filter(function (u) { return u.ativo === 'Sim' && u.email; }).forEach(function (u) {
    const pend = [];
    if (u.cargo) {
      const obras = obrasDoUsuario_(u, ativas);
      modelos.filter(function (m) { return m.cargo === u.cargo; }).forEach(function (m) {
        (m.porObra === 'Sim' ? obras : ['']).forEach(function (o) {
          const qz = m.frequencia === 'Quinzenal (15 dias)', dh = Number(hoje.slice(8, 10)), ultMes = new Date(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)), 0).getDate();
          const de = m.frequencia === 'Semanal' ? seg : qz ? hoje.slice(0, 8) + (dh <= 15 ? '01' : '16') : hoje, ate = m.frequencia === 'Semanal' ? dom : qz ? hoje.slice(0, 8) + (dh <= 15 ? '15' : String(ultMes)) : hoje;
          const feito = m.tipo === 'Inspeção' ? nInsp(u, o, de, ate) : RT[m.tipo]
            ? ativ.filter(function (x) { return x.email.toLowerCase() === u.email.toLowerCase() && x.tipo === RT[m.tipo] && (!o || x.obra === o) && x.data >= de && x.data <= ate; })
                .reduce(function (t, x) { return t + (Number(x.qtd) || 0); }, 0)
            : regs.filter(function (x) {
                return x.email.toLowerCase() === u.email.toLowerCase() && x.modeloId === m.id && (!o || x.obra === o) && x.data >= de && x.data <= ate;
              }).reduce(function (t, x) { return t + (Number(x.qtd) || 1); }, 0);
          const meta = Number(m.meta) || 1;
          const naRot = regs.some(function (x) { return x.email.toLowerCase() === u.email.toLowerCase() && x.modeloId === m.id && (!o || x.obra === o) && x.data >= de && x.data <= ate && /^Não se aplica/i.test(x.obs || ''); });
          if (feito < meta && !naRot) pend.push('• ' + m.tarefa + (o ? ' — ' + o : '') + ' (' + m.frequencia.toLowerCase() + ': ' + feito + '/' + meta + ')');
        });
      });
    }
    // pendências acumulam: o que ficou para trás nos últimos 14 dias aparece junto com as de hoje, até ser lançado
    const atras = [];
    if (u.cargo) {
      const obrasU = obrasDoUsuario_(u, ativas);
      for (let k = 1; k <= 14 && atras.length < 15; k++) {
        const dd = somaDias_(hoje, -k), dw = Number(Utilities.formatDate(new Date(dd + 'T12:00:00'), tz, 'u'));
        if (dw > 5) continue;
        modelos.filter(function (m) { return m.cargo === u.cargo && m.frequencia !== 'Semanal' && m.frequencia !== 'Quinzenal (15 dias)'; }).forEach(function (m) {
          (m.porObra === 'Sim' ? obrasU : ['']).forEach(function (o) {
            const feito = m.tipo === 'Inspeção' ? nInsp(u, o, dd, dd) : RT[m.tipo]
              ? ativ.filter(function (x) { return x.email.toLowerCase() === u.email.toLowerCase() && x.tipo === RT[m.tipo] && (!o || x.obra === o) && x.data === dd; }).reduce(function (t, x) { return t + (Number(x.qtd) || 0); }, 0)
              : regs.filter(function (x) { return x.email.toLowerCase() === u.email.toLowerCase() && x.modeloId === m.id && (!o || x.obra === o) && x.data === dd; }).reduce(function (t, x) { return t + (Number(x.qtd) || 1); }, 0);
            if (feito < (Number(m.meta) || 1) && atras.length < 15) atras.push('• ' + dd.split('-').reverse().join('/') + ' — ' + m.tarefa + (o ? ' — ' + o : ''));
          });
        });
      }
    }
    const obrasInsp = obrasDoUsuario_(u, ativas);
    const insp = ler_('InspCampo').filter(function (x) { return x.status !== 'Concluída' && x.prazo < hoje && obrasInsp.indexOf(x.obra) >= 0; })
      .slice(0, 10).map(function (x) { return '• ' + x.obra + ' — ' + String(x.achado).slice(0, 70) + ' (prazo ' + x.prazo.split('-').reverse().join('/') + ')'; });
    const v = (u.perfil === 'admin' || u.perfil === 'editor') ? venc : [];
    if (!pend.length && !v.length && !atras.length && !insp.length) return;
    let c = 'Bom dia, ' + u.nome + '.\n\n';
    c += pend.length ? 'SUA ROTINA DE HOJE (' + pend.length + ' pendente(s)):\n' + pend.join('\n') + '\n\n' : 'Sua rotina de hoje está completa.\n\n';
    if (atras.length) c += 'PENDÊNCIAS ACUMULADAS (dias anteriores sem lançamento):\n' + atras.join('\n') + '\n\n';
    if (insp.length) c += 'INSPEÇÕES DE CAMPO COM PRAZO VENCIDO:\n' + insp.join('\n') + '\n\n';
    if (v.length) {
      c += 'DOCUMENTOS VENCIDOS OU A VENCER EM 30 DIAS (' + v.length + '):\n' + v.slice(0, 25).map(function (x) { return '• ' + x.t; }).join('\n');
      if (v.length > 25) c += '\n… e mais ' + (v.length - 25) + ' no sistema.';
      c += '\n\n';
    }
    c += 'Abra o sistema e toque em "Lançar o dia".\nMensagem automática do QSMS Machine.';
    try { MailApp.sendEmail(u.email, 'QSMS Machine — rotina de hoje (' + hoje.split('-').reverse().join('/') + ')', c); enviados++; } catch (e) {}
  });
  return enviados;
}

function pastaBackup_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('PASTA_BKP_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder('QSMS - Backups');
  props.setProperty('PASTA_BKP_ID', f.getId());
  return f;
}

function backupDiarioAuto() { backup_(true); }
function backup_(auto) {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), tz = Session.getScriptTimeZone(), pasta = pastaBackup_();
  const quando = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm');
  const nome = 'QSMS backup ' + quando.replace(':', 'h');
  const copia = DriveApp.getFileById(ss.getId()).makeCopy(nome, pasta);
  const info = { quando: quando, nome: nome, url: copia.getUrl(), auto: !!auto };
  PropertiesService.getScriptProperties().setProperty('BACKUP_INFO', JSON.stringify(info));
  const lista = [], it = pasta.getFiles();
  while (it.hasNext()) { const f = it.next(); lista.push({ f: f, t: f.getDateCreated().getTime() }); }
  lista.sort(function (a, b) { return b.t - a.t; });
  lista.slice(BACKUP_MANTER).forEach(function (x) { x.f.setTrashed(true); });
  return info;
}

function armazenamento_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), tz = Session.getScriptTimeZone();
  const pa = pasta_(), pb = pastaBackup_();
  const registros = {}; DADOS.forEach(function (n) { registros[n] = ler_(n).length; });
  let nArq = 0; const ia = pa.getFiles(); while (ia.hasNext()) { ia.next(); nArq++; }
  const bks = [], ib = pb.getFiles();
  while (ib.hasNext()) {
    const f = ib.next();
    bks.push({ nome: f.getName(), quando: Utilities.formatDate(f.getDateCreated(), tz, 'yyyy-MM-dd HH:mm'), url: f.getUrl(), t: f.getDateCreated().getTime() });
  }
  bks.sort(function (a, b) { return b.t - a.t; });
  const gat = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
  let ultimo = null; try { ultimo = JSON.parse(PropertiesService.getScriptProperties().getProperty('BACKUP_INFO') || 'null'); } catch (e) {}
  return {
    planilha: { nome: ss.getName(), url: ss.getUrl() },
    arquivos: { url: pa.getUrl(), qtd: nArq },
    backups: { url: pb.getUrl(), mantem: BACKUP_MANTER, total: bks.length, lista: bks.slice(0, 8).map(function (b) { return { nome: b.nome, quando: b.quando, url: b.url }; }) },
    ultimo: ultimo, registros: registros, fuso: tz,
    automacoes: { backup: gat.indexOf('backupDiarioAuto') >= 0, normas: gat.indexOf('verificarNormasAuto') >= 0, lembrete: gat.indexOf('lembreteDiarioAuto') >= 0 }
  };
}


// ============================== PROVA ONLINE (QR code) ==============================
const LINK_PROVA_DIAS = 30, PROVA_TENTATIVAS = 2;

function cpfValido_(c) {
  c = String(c || '').replace(/\D/g, '');
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  for (let t = 9; t < 11; t++) {
    let soma = 0;
    for (let i = 0; i < t; i++) soma += Number(c[i]) * (t + 1 - i);
    if (((soma * 10) % 11) % 10 !== Number(c[t])) return false;
  }
  return true;
}
function cpfHash_(c) {
  const props = PropertiesService.getScriptProperties();
  let salt = props.getProperty('CPF_SALT');
  if (!salt) { salt = Utilities.getUuid(); props.setProperty('CPF_SALT', salt); }
  const dig = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + String(c).replace(/\D/g, ''));
  return dig.map(function (b) { return ('0' + ((b < 0 ? b + 256 : b)).toString(16)).slice(-2); }).join('');
}
function cpfMask_(c) { c = String(c).replace(/\D/g, ''); return '***.' + c.slice(3, 6) + '.' + c.slice(6, 9) + '-**'; }
function semAcento_(t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }

function provaCriar_(req, s, edita) {
  if (!edita) throw new Error('Sem permissão para esta ação.');
  const q = req.q || req.questoes;
  if (!Array.isArray(q) || q.length < 3 || q.length > 40) throw new Error('A prova precisa de 3 a 40 questões.');
  const lim = [];
  q.forEach(function (x) {
    if (!x || !x.p || !Array.isArray(x.o) || x.o.length < 2 || x.o.length > 6 || typeof x.c !== 'number' || x.c < 0 || x.c >= x.o.length) throw new Error('Questão inválida.');
    lim.push({ p: String(x.p).slice(0, 400), o: x.o.map(function (o) { return String(o).slice(0, 250); }), c: x.c });
  });
  const minimo = Math.min(100, Math.max(50, Number(req.minimo) || 70));
  const tz = Session.getScriptTimeZone();
  const dias = Math.min(60, Math.max(1, Number(req.dias) || LINK_PROVA_DIAS));
  const exp = Utilities.formatDate(new Date(Date.now() + dias * 86400000), tz, 'yyyy-MM-dd');
  return comLock_(function () {
    const l = { token: Utilities.getUuid().replace(/-/g, ''), cursoId: String(req.cursoId || req.curso || '').slice(0, 30), titulo: String(req.titulo || '').slice(0, 150), ref: String(req.ref || '').slice(0, 40), tipo: String(req.tipo || '').slice(0, 60),
                horas: Number(req.horas) || 0, vm: Number(req.vm) || 0, minimo: minimo, questoes: JSON.stringify(lim), obra: String(req.obra || '').slice(0, 80), criadoPor: s.email, criadoEm: agora_(), expira: exp, ativo: 'Sim' };
    salvar_('LinksProva', l);
    return { token: l.token, expira: exp };
  });
}

function linkProva_(token) {
  token = String(token || '');
  if (!/^[a-f0-9]{32}$/.test(token)) throw new Error('Link inválido.');
  const cache = CacheService.getScriptCache(), ck = 'pl_' + token, n = Number(cache.get(ck) || 0);
  if (n >= 200) throw new Error('Muitas tentativas. Aguarde alguns minutos e tente de novo.');
  cache.put(ck, String(n + 1), 600);
  const l = ler_('LinksProva').filter(function (x) { return x.token === token; })[0];
  if (!l || l.ativo === 'Não') throw new Error('Link inválido ou encerrado.');
  const hoje = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  if (l.expira < hoje) throw new Error('Este link da prova expirou. Peça um novo à Segurança do Trabalho.');
  return l;
}

function tentativasProva_(l, hash) {
  const lista = ler_('Provas').filter(function (x) { return x.cursoId === l.cursoId && x.cpfHash === hash && x.liberada !== 'Sim'; });
  return { usadas: lista.length, aprovado: lista.some(function (x) { return x.aprovado === 'Sim'; }), lista: lista };
}

function provaPublica_(req) {
  const l = linkProva_(req.token);
  const qs = JSON.parse(l.questoes || '[]');
  if (req.acao === 'provaGet') {
    const out = { titulo: l.titulo, ref: l.ref, minimo: Number(l.minimo), total: qs.length, expira: l.expira, tentativas: PROVA_TENTATIVAS };
    if (req.cpf) {
      if (!cpfValido_(req.cpf)) throw new Error('CPF inválido. Confira os números.');
      const t = tentativasProva_(l, cpfHash_(req.cpf));
      out.usadas = t.usadas; out.aprovado = t.aprovado;
      if (!t.aprovado && t.usadas < PROVA_TENTATIVAS) out.questoes = qs.map(function (x) { return { p: x.p, o: x.o }; });   // sem o gabarito
    }
    return out;
  }
  // provaEnviar
  const nome = String(req.nome || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (nome.length < 5 || nome.indexOf(' ') < 0) throw new Error('Digite o nome completo.');
  if (!cpfValido_(req.cpf)) throw new Error('CPF inválido. Confira os números.');
  const resp = req.respostas;
  if (!Array.isArray(resp) || resp.length !== qs.length) throw new Error('Responda todas as questões.');
  if (req.aceite !== true) throw new Error('Marque a declaração para concluir.');
  const hash = cpfHash_(req.cpf);
  return comLock_(function () {
    const t = tentativasProva_(l, hash);
    if (t.aprovado) throw new Error('Você já foi aprovado nesta prova.');
    if (t.usadas >= PROVA_TENTATIVAS) throw new Error('Você usou as ' + PROVA_TENTATIVAS + ' tentativas. Procure a Segurança do Trabalho.');
    let ac = 0; const erros = [];
    qs.forEach(function (x, i) { if (Number(resp[i]) === x.c) ac++; else erros.push(i + 1); });
    const nota = Math.round(ac * 1000 / qs.length) / 10, ok = nota >= l.minimo;
    const tz = Session.getScriptTimeZone(), hoje = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
    const assId = '';   // sem assinatura na tela: o registro é impresso e assinado à caneta
    const reg = { linkId: l.id, cursoId: l.cursoId, titulo: l.titulo, tipo: l.tipo, nome: nome, cpfMask: cpfMask_(req.cpf), cpfHash: hash, funcId: '', trabId: '', vinculo: '', obra: l.obra,
                  tentativa: t.usadas + 1, nota: nota, acertos: ac, total: qs.length, aprovado: ok ? 'Sim' : 'Não', data: agora_(), assinaturaId: assId,
                  validade: ok && l.vm ? addMesesISO_(hoje, l.vm) : '', minimo: Number(l.minimo), horas: l.horas || '', liberada: '', respostas: JSON.stringify(resp.map(function (x) { return Number(x); })), cpf: String(req.cpf).replace(/\D/g, '').replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') };
    if (ok) autoVincularProva_(reg, l, hoje);
    reg.id = salvar_('Provas', reg);
    return { aprovado: ok, nota: nota, acertos: ac, total: qs.length, minimo: Number(l.minimo), tentativa: reg.tentativa, restantes: ok ? 0 : PROVA_TENTATIVAS - reg.tentativa, erros: ok ? [] : erros, vinculado: !!(reg.funcId || reg.trabId) };
  });
}

function addMesesISO_(iso, m) {
  const p = String(iso).split('-').map(Number), d = new Date(p[0], p[1] - 1 + Number(m), p[2]);
  return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

// Procura o nome entre os funcionários e os terceiros. Só vincula quando o nome é único.
function autoVincularProva_(reg, l, hoje) {
  const n = semAcento_(reg.nome);
  const fs = ler_('Funcionarios').filter(function (x) { return x.status !== 'Desligado' && semAcento_(x.nome) === n; });
  const ts = ler_('Terceiros').filter(function (x) { return semAcento_(x.nome) === n; });
  if (fs.length + ts.length !== 1) return;
  if (fs.length) {
    const f = fs[0]; reg.funcId = f.id; reg.vinculo = 'Machine'; reg.obra = f.obra || reg.obra;
    if (l.tipo) salvar_('Treinamentos', { obra: f.obra, colaborador: f.nome, vinculo: 'Próprio', empresa: 'Machine', tipo: l.tipo, emissao: hoje, vencimento: reg.validade, obs: 'Aprovado em prova online (nota ' + reg.nota + ')', funcId: f.id, horas: l.horas || '' });
  } else {
    const t = ts[0]; reg.trabId = t.id; reg.vinculo = 'Terceiro'; reg.obra = t.obra || reg.obra;
    if (l.tipo) salvar_('Treinamentos', { obra: t.obra, colaborador: t.nome, vinculo: 'Terceiro', empresa: t.empresa, tipo: l.tipo, emissao: hoje, vencimento: reg.validade, obs: 'Aprovado em prova online (nota ' + reg.nota + ')', funcId: '', horas: l.horas || '' });
  }
}

function provaVincular_(req, s) {
  const p = ler_('Provas').filter(function (x) { return x.id === String(req.id || ''); })[0];
  if (!p) throw new Error('Registro não encontrado.');
  if (p.aprovado !== 'Sim') throw new Error('Só é possível vincular prova aprovada.');
  const hoje = String(p.data).slice(0, 10), obs = 'Aprovado em prova online (nota ' + p.nota + ')';
  if (req.funcId) {
    const f = ler_('Funcionarios').filter(function (x) { return x.id === String(req.funcId); })[0];
    if (!f) throw new Error('Funcionário não encontrado.');
    p.funcId = f.id; p.trabId = ''; p.vinculo = 'Machine'; p.obra = f.obra || p.obra; salvar_('Provas', p);
    if (p.tipo) salvar_('Treinamentos', { obra: f.obra, colaborador: f.nome, vinculo: 'Próprio', empresa: 'Machine', tipo: p.tipo, emissao: hoje, vencimento: p.validade, obs: obs, funcId: f.id, horas: p.horas });
    return true;
  }
  const t = ler_('Terceiros').filter(function (x) { return x.id === String(req.trabId || ''); })[0];
  if (!t) throw new Error('Escolha um funcionário ou um trabalhador terceiro.');
  p.trabId = t.id; p.funcId = ''; p.vinculo = 'Terceiro'; p.obra = t.obra || p.obra; salvar_('Provas', p);
  if (p.tipo) salvar_('Treinamentos', { obra: t.obra, colaborador: t.nome, vinculo: 'Terceiro', empresa: t.empresa, tipo: p.tipo, emissao: hoje, vencimento: p.validade, obs: obs, funcId: '', horas: p.horas });
  return true;
}


// ============================== PERFIL ADMINISTRATIVO ==============================
// Alimenta o cadastro dos funcionários Machine (dados, documentos e treinamentos), mas não aprova nem exclui funcionário.
const ADMTVO_ABAS = ['Funcionarios', 'FuncDocs', 'Treinamentos'];
function admtvoGuarda_(req) {
  const neg = 'O perfil Administrativo só alimenta o cadastro dos funcionários Machine.';
  if (['tudo', 'arquivo', 'upload', 'trocarSenha', 'sair', 'salvar', 'salvarLote', 'excluir', 'provaVer'].indexOf(req.acao) < 0) throw new Error(neg);
  if (req.acao === 'upload' && ['terc', 'foto'].indexOf(String(req.tipo)) < 0) throw new Error(neg);
  if (req.acao === 'arquivo') {
    const id = String(req.id || '');
    const ok = ler_('FuncDocs').some(function (d) { return d.arquivoId === id; }) || CacheService.getScriptCache().get('f_' + id);
    if (!ok) throw new Error('Sem permissão para este arquivo.');
    return;
  }
  if (['salvar', 'salvarLote', 'excluir'].indexOf(req.acao) < 0) return;
  if (ADMTVO_ABAS.indexOf(req.aba) < 0) throw new Error(neg);
  if (req.acao === 'excluir') {
    if (req.aba === 'Funcionarios') throw new Error('Só o TST ou o coordenador exclui um funcionário. Mude a situação para Desligado.');
    if (req.aba === 'FuncDocs') { const d = ler_('FuncDocs').filter(function (x) { return x.id === String(req.id); })[0]; if (d && d.status !== 'Aguardando' && d.status !== 'Pendente') throw new Error('Documento já avaliado: só o TST ou o coordenador exclui.'); }
    return;
  }
  const linhas = req.acao === 'salvar' ? [req.linha] : (req.linhas || []);
  const docs = req.aba === 'FuncDocs' ? ler_('FuncDocs') : [];
  linhas.forEach(function (l) {
    if (!l || typeof l !== 'object') throw new Error('Dados inválidos.');
    if (req.aba === 'FuncDocs') {   // nunca aprova: mantém a avaliação existente ou entra como "Aguardando"
      const ant = docs.filter(function (x) { return (l.id && x.id === String(l.id)) || (x.funcId === String(l.funcId) && x.doc === String(l.doc)); })[0];
      const mudouArq = ant && String(l.arquivoId || '') !== String(ant.arquivoId || '');
      if (ant && !mudouArq) { l.status = ant.status; l.dataAvaliacao = ant.dataAvaliacao; l.justificativa = ant.justificativa; }
      else { l.status = 'Aguardando'; l.dataAvaliacao = ''; l.justificativa = ''; }
      if (ant && !l.id) l.id = ant.id;
    }
    if (req.aba === 'Treinamentos') { if (!l.funcId) throw new Error('Escolha o funcionário Machine deste treinamento.'); l.vinculo = 'Próprio'; }
  });
}

const CONTRATOS_ABAS = ['Empresas', 'Terceiros', 'AcompContratos', 'TercDocs', 'DocsEmpresa'];
function contratosGuarda_(req) {
  const neg = 'O perfil Contratos acessa somente empresas terceiras e acompanhamentos de contratos.';
  if (['tudo', 'arquivo', 'upload', 'trocarSenha', 'sair', 'salvar', 'salvarLote', 'excluir'].indexOf(req.acao) < 0) throw new Error(neg);
  if (['salvar', 'salvarLote', 'excluir'].indexOf(req.acao) >= 0 && CONTRATOS_ABAS.indexOf(req.aba) < 0) throw new Error(neg);
}

const DOCMENSAL_ABAS = ['Empresas', 'Terceiros', 'DocsMensais', 'TercDocs', 'DocsEmpresa'];
function docmensalGuarda_(req) {
  const neg = 'O perfil Documento mensal acessa somente empresas, terceiros e documentação mensal.';
  if (['tudo', 'arquivo', 'upload', 'trocarSenha', 'sair', 'salvar', 'salvarLote', 'excluir', 'portalLinks', 'portalCriar', 'portalRevogar', 'portalAviso', 'portalOkFinal', 'docmJanela', 'docmJanelaEmp', 'docmSolicitar', 'docmItensGet', 'docmItensSalvar'].indexOf(req.acao) < 0) throw new Error(neg);
  if (['salvar', 'salvarLote', 'excluir'].indexOf(req.acao) >= 0 && DOCMENSAL_ABAS.indexOf(req.aba) < 0) throw new Error(neg);
}

// ============================== PORTAL DO TERCEIRO ==============================
// A empresa terceira recebe um link só dela, vê o que falta e envia os documentos. Nada aqui devolve arquivos.
const PORTAL_DIAS = 60, PORTAL_MAX_MB = 10, PORTAL_MAX_TRAB = 300;
const PORTAL_DOCS_EMP = ['CNPJ', 'Alvará de Funcionamento', 'AVCB', 'Licenciamento Ambiental', 'IBAMA / CTF', 'PGR', 'PCMSO', 'Certidões'];
const PORTAL_DOCS_TRAB = ['CNH / Documento de identificação', 'Ficha de registro', 'CTPS / eSocial / Contrato', 'ASO', 'Ordem de serviço (OS)', 'Ficha de EPI', 'Treinamento NR-06', 'Treinamento NR-12', 'Treinamento NR-18', 'Treinamento NR-35'];
// meses de validade a partir da data de realização; "conf" = o TST precisa confirmar antes de liberar (ASO e NR-35)
const PORTAL_VALID = { 'ASO': { m: 12, conf: true }, 'Treinamento NR-35': { m: 24, conf: true }, 'Treinamento NR-06': { m: 12 }, 'Treinamento NR-12': { m: 12 }, 'Treinamento NR-18': { m: 12 }, 'PGR': { m: 24 }, 'PCMSO': { m: 12 } };
const PORTAL_OK = ['Aprovado', 'Aprovado com ressalva', 'Não se aplica'];

function hojeISO_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
function linkPortal_(token) {
  token = String(token || '');
  if (!/^[a-f0-9]{32}$/.test(token)) throw new Error('Link inválido.');
  const cache = CacheService.getScriptCache(), ck = 'pt_' + token, n = Number(cache.get(ck) || 0);
  if (n >= 300) throw new Error('Muitas tentativas. Aguarde alguns minutos e tente de novo.');
  cache.put(ck, String(n + 1), 600);
  const l = ler_('LinksPortal').filter(function (x) { return x.token === token; })[0];
  if (!l || l.ativo === 'Não') throw new Error('Link inválido ou cancelado. Peça um novo à Segurança do Trabalho da Machine.');
  if (l.expira < hojeISO_()) throw new Error('Este link expirou. Peça um novo à Segurança do Trabalho da Machine.');
  const e = ler_('Empresas').filter(function (x) { return x.id === l.empresaId; })[0];
  if (!e) throw new Error('Empresa não encontrada.');
  return { l: l, e: e };
}
function estadoDoc_(d, hoje) {
  if (!d) return 'Pendente';
  if ((d.status === 'Aprovado' || d.status === 'Aprovado com ressalva') && d.validade && d.validade < hoje) return 'Vencido';
  return d.status || 'Pendente';
}
function docPortal_(nome, d, hoje) {
  const est = estadoDoc_(d, hoje), v = PORTAL_VALID[nome];
  return { doc: nome, estado: est, validade: d ? d.validade : '', enviado: !!(d && d.arquivoId), enviadoEm: d ? (d.enviadoEm || '') : '', motivo: d && d.status === 'Reprovado' ? d.justificativa : '', justificativa: d && d.status === 'Não se aplica' ? (d.justificativa || '') : '', pedeData: !!v };
}
function trabsEmpresa_(e) { return ler_('Terceiros').filter(function (t) { return t.empresaId === e.id && t.situacaoObra !== 'Desmobilizado'; }); }
function quadroPortal_(e) {
  const hoje = hojeISO_(), de = ler_('DocsEmpresa').filter(function (d) { return d.empresaId === e.id; }), td = ler_('TercDocs');
  const lista = function (padrao, regs) { const m = {}; regs.forEach(function (d) { m[d.doc] = d; }); return padrao.concat(Object.keys(m).filter(function (k) { return padrao.indexOf(k) < 0; })).map(function (k) { return docPortal_(k, m[k], hoje); }); };
  const trabs = trabsEmpresa_(e).sort(function (a, b) { return a.nome.localeCompare(b.nome); }).map(function (t) {
    return { id: t.id, nome: t.nome, funcao: t.funcao, liberado: (t.status === 'Aprovado' || t.status === 'Aprovado com ressalva') ? 'Sim' : 'Não', docs: lista(PORTAL_DOCS_TRAB, td.filter(function (d) { return d.trabId === t.id; })) };
  });
  const desmob = ler_('Terceiros').filter(function (t) { return t.empresaId === e.id && t.situacaoObra === 'Desmobilizado'; }).sort(function (a, b) { return String(b.dataDesmobilizacao).localeCompare(String(a.dataDesmobilizacao)); }).map(function (t) { return { nome: t.nome, funcao: t.funcao, data: t.dataDesmobilizacao || '', motivo: t.motivoDesmob || '' }; });
  return { empresa: { nome: e.nome, cnpj: e.cnpj, obra: e.obra, ok: e.portalOk === 'Sim' }, docs: lista(PORTAL_DOCS_EMP, de), trabs: trabs, desmob: desmob, max: PORTAL_MAX_TRAB, usados: trabs.length, maxMb: PORTAL_MAX_MB };
}
function pendPortal_(e) {   // o que impede o "tudo ok"
  const q = quadroPortal_(e), p = [];
  q.docs.forEach(function (d) { if (PORTAL_OK.indexOf(d.estado) < 0) p.push('Empresa — ' + d.doc + ': ' + d.estado + (d.motivo ? ' (' + d.motivo + ')' : '')); });
  q.trabs.forEach(function (t) { t.docs.forEach(function (d) { if (PORTAL_OK.indexOf(d.estado) < 0) p.push(t.nome + ' — ' + d.doc + ': ' + d.estado + (d.motivo ? ' (' + d.motivo + ')' : '')); }); });
  return p;
}

var DOCM_ITENS_PADRAO = ['Relação de efetivo', 'Acordo coletivo válido', 'Folha de pagamento e comprovante de pagamento', 'DCTFWeb e comprovantes', 'FGTS e comprovante', 'Férias e comprovante', 'Rescisão e comprovante', 'Benefícios e comprovantes', 'CNDs válidas', 'Outros'];
function docMensalItens_() {
  var cfg = ler_('ConfigSistema').filter(function (c) { return c.chave === 'docMensalItens'; })[0];
  if (cfg && cfg.valor) { try { var arr = JSON.parse(cfg.valor); if (Array.isArray(arr) && arr.length) return arr.map(function (it) { return it.nome; }); } catch (x) {} }
  return DOCM_ITENS_PADRAO;
}
function portalPublico_(req) {
  const ctx = linkPortal_(req.token), e = ctx.e;
  if (req.acao === 'portalGet') return quadroPortal_(e);
  if (req.acao === 'portalTrab') {
    const nome = String(req.nome || '').trim().replace(/\s+/g, ' ').slice(0, 80), funcao = String(req.funcao || '').trim().slice(0, 60);
    if (nome.length < 5 || nome.indexOf(' ') < 0) throw new Error('Digite o nome completo do trabalhador.');
    if (!funcao) throw new Error('Informe a função.');
    return comLock_(function () {
      const at = ler_('Terceiros').filter(function (t) { return t.empresaId === e.id; });
      if (at.length >= PORTAL_MAX_TRAB) throw new Error('Limite de trabalhadores atingido. Fale com a Segurança do Trabalho.');
      if (at.some(function (t) { return semAcento_(t.nome) === semAcento_(nome); })) throw new Error('Este trabalhador já está na lista.');
      salvar_('Terceiros', { obra: e.obra, empresa: e.nome, empresaId: e.id, nome: nome, funcao: funcao, qtd: '1', status: 'Aguardando liberação', integracao: 'Pendente', situacaoObra: 'Ativo', obs: 'Cadastrado pela empresa no portal em ' + agora_() });
      return quadroPortal_(e);
    });
  }
  if (req.acao === 'portalNA') {
    const doc = String(req.doc || ''), alvo = req.alvo === 'trab' ? 'trab' : 'emp';
    const justificativa = String(req.justificativa || '').trim().slice(0, 500);
    if (justificativa.length < 5) throw new Error('Justifique por que este documento não se aplica (mínimo de 5 letras).');
    return comLock_(function () {
      var aba, chave, id, ant;
      if (alvo === 'emp') {
        aba = 'DocsEmpresa'; chave = 'empresaId'; id = e.id;
        ant = ler_(aba).filter(function (d) { return d.empresaId === e.id && d.doc === doc; })[0];
      } else {
        var t = trabsEmpresa_(e).filter(function (x) { return x.id === String(req.trabId || ''); })[0];
        if (!t) throw new Error('Trabalhador não encontrado nesta empresa.');
        aba = 'TercDocs'; chave = 'trabId'; id = t.id;
        ant = ler_(aba).filter(function (d) { return d.trabId === t.id && d.doc === doc; })[0];
      }
      var linha = Object.assign({}, ant || {}, { doc: doc, status: 'Não se aplica', justificativa: justificativa, origem: 'Portal', enviadoEm: agora_(), conferido: 'Não' });
      linha[chave] = id;
      salvar_(aba, linha);
      return quadroPortal_(e);
    });
  }
  // ---- Documentação mensal via portal ----
  if (req.acao === 'portalDocMensalGet') {
    var hojeDM = hojeISO_(), mesPadrao = addMesesISO_(hojeDM, -1).slice(0, 7);
    // busca janela por empresa, senão geral, senão mês anterior
    var janela = mesPadrao;
    var janelaEmp = ler_('ConfigSistema').filter(function (c) { return c.chave === 'janelaDocMensal:' + e.id; })[0];
    if (janelaEmp && /^\d{4}-\d{2}$/.test(janelaEmp.valor)) { janela = janelaEmp.valor; }
    else { var janelaReg = ler_('ConfigSistema').filter(function (c) { return c.chave === 'janelaDocMensal'; })[0]; if (janelaReg && /^\d{4}-\d{2}$/.test(janelaReg.valor)) janela = janelaReg.valor; }
    var catsDM = docMensalItens_();
    var docsDM = ler_('DocsMensais').filter(function (d) { return d.empresaId === e.id && d.mes === janela; });
    var listaDM = catsDM.map(function (cat) {
      var d = docsDM.filter(function (x) { return x.categoria === cat; })[0];
      return { categoria: cat, status: d ? d.status : 'Pendente', arquivoNome: d ? (d.arquivoNome || '') : '', enviadoEm: d ? (d.dataEnvio || '') : '', justificativa: d && (d.status === 'Reprovado' || d.status === 'Não se aplica') ? (d.justificativa || '') : '' };
    });
    // inclui docs já existentes que não estejam mais na lista (retrocompatibilidade)
    docsDM.forEach(function (d) { if (catsDM.indexOf(d.categoria) < 0) listaDM.push({ categoria: d.categoria, status: d.status, arquivoNome: d.arquivoNome || '', enviadoEm: d.dataEnvio || '', justificativa: (d.status === 'Reprovado' || d.status === 'Não se aplica') ? (d.justificativa || '') : '' }); });
    return { empresa: e.nome, obra: e.obra, mes: janela, docs: listaDM, maxMb: PORTAL_MAX_MB };
  }
  if (req.acao === 'portalDocMensalNA') {
    var catNA = String(req.categoria || '');
    var catsPerm2 = docMensalItens_();
    var docExist2 = ler_('DocsMensais').filter(function (d) { return d.empresaId === e.id && d.categoria === catNA; }).length > 0;
    if (catsPerm2.indexOf(catNA) < 0 && !docExist2) throw new Error('Categoria inválida.');
    var mesNA = String(req.mes || '');
    if (!/^\d{4}-\d{2}$/.test(mesNA)) throw new Error('Mês de referência inválido.');
    var justNA = String(req.justificativa || '').trim().slice(0, 300);
    if (justNA.length < 3) throw new Error('Informe o motivo (mínimo 3 caracteres).');
    return comLock_(function () {
      var antNA = ler_('DocsMensais').filter(function (d) { return d.empresaId === e.id && d.mes === mesNA && d.categoria === catNA; })[0];
      var linhaNA = Object.assign({}, antNA || {}, { mes: mesNA, obra: e.obra, empresaId: e.id, empresa: e.nome, categoria: catNA, status: 'Não se aplica', justificativa: justNA, dataEnvio: agora_(), origem: 'Portal' });
      salvar_('DocsMensais', linhaNA);
      var janelaNA = ler_('ConfigSistema').filter(function (c) { return c.chave === 'janelaDocMensal:' + e.id; })[0];
      var janNA = janelaNA && /^\d{4}-\d{2}$/.test(janelaNA.valor) ? janelaNA.valor : '';
      if (!janNA) { var jg = ler_('ConfigSistema').filter(function (c) { return c.chave === 'janelaDocMensal'; })[0]; janNA = jg && /^\d{4}-\d{2}$/.test(jg.valor) ? jg.valor : addMesesISO_(hojeISO_(), -1).slice(0, 7); }
      var docsNA = ler_('DocsMensais').filter(function (d) { return d.empresaId === e.id && d.mes === janNA; });
      var catsNA = docMensalItens_();
      var listaNA = catsNA.map(function (c2) { var d2 = docsNA.filter(function (x) { return x.categoria === c2; })[0]; return { categoria: c2, status: d2 ? d2.status : 'Pendente', arquivoNome: d2 ? (d2.arquivoNome || '') : '', enviadoEm: d2 ? (d2.dataEnvio || '') : '', justificativa: d2 ? (d2.justificativa || '') : '' }; });
      docsNA.forEach(function (d2) { if (catsNA.indexOf(d2.categoria) < 0) listaNA.push({ categoria: d2.categoria, status: d2.status, arquivoNome: d2.arquivoNome || '', enviadoEm: d2.dataEnvio || '', justificativa: d2.justificativa || '' }); });
      return { empresa: e.nome, obra: e.obra, mes: janNA, docs: listaNA, maxMb: PORTAL_MAX_MB };
    });
  }
  if (req.acao === 'portalDocMensalEnviar') {
    var cat = String(req.categoria || '');
    var catsPerm = docMensalItens_();
    // aceita qualquer doc que exista na lista OU que já tenha registro (retrocompatibilidade)
    var docExistente = ler_('DocsMensais').filter(function (d) { return d.empresaId === e.id && d.categoria === cat; }).length > 0;
    if (catsPerm.indexOf(cat) < 0 && !docExistente) throw new Error('Categoria inválida.');
    var mesRef = String(req.mes || '');
    if (!/^\d{4}-\d{2}$/.test(mesRef)) throw new Error('Mês de referência inválido.');
    var mime2 = String(req.mime || ''), b642 = String(req.b64 || '');
    if (['application/pdf', 'image/jpeg', 'image/png'].indexOf(mime2) < 0) throw new Error('Envie em PDF, JPG ou PNG.');
    if (!b642 || Math.floor(b642.length * 3 / 4) > PORTAL_MAX_MB * 1024 * 1024) throw new Error('Arquivo vazio ou maior que ' + PORTAL_MAX_MB + ' MB.');
    var bytes2; try { bytes2 = Utilities.base64Decode(b642); } catch (x) { throw new Error('Arquivo inválido.'); }
    var u82 = function (i) { return bytes2[i] & 255; };
    var okTipo2 = mime2 === 'application/pdf' ? (u82(0) === 37 && u82(1) === 80) : mime2 === 'image/png' ? (u82(0) === 137 && u82(1) === 80) : (u82(0) === 255 && u82(1) === 216);
    if (bytes2.length < 100 || !okTipo2) throw new Error('Arquivo inválido.');
    return comLock_(function () {
      var ext2 = mime2 === 'application/pdf' ? '.pdf' : mime2 === 'image/png' ? '.png' : '.jpg';
      var nomeArq2 = (e.nome + ' - DocMensal - ' + cat + ' - ' + mesRef + ext2).replace(/[\\/:*?"<>|]/g, ' ').slice(0, 120);
      var arq2 = subpasta_(subpasta_(pasta_(), 'Documentação mensal'), e.nome.replace(/[\\/:*?"<>|]/g, ' ').slice(0, 60)).createFile(Utilities.newBlob(bytes2, mime2, nomeArq2));
      var ant = ler_('DocsMensais').filter(function (d) { return d.empresaId === e.id && d.mes === mesRef && d.categoria === cat; })[0];
      var linha = Object.assign({}, ant || {}, { mes: mesRef, obra: e.obra, empresaId: e.id, empresa: e.nome, categoria: cat, status: 'Enviado', dataEnvio: agora_(), arquivoId: arq2.getId(), arquivoNome: nomeArq2 });
      salvar_('DocsMensais', linha);
      // retorna quadro atualizado
      var janelaReg2 = ler_('ConfigSistema').filter(function (c) { return c.chave === 'janelaDocMensal'; })[0];
      var jan = janelaReg2 && /^\d{4}-\d{2}$/.test(janelaReg2.valor) ? janelaReg2.valor : addMesesISO_(hojeISO_(), -1).slice(0, 7);
      var docs2 = ler_('DocsMensais').filter(function (d) { return d.empresaId === e.id && d.mes === jan; });
      var cats3 = docMensalItens_();
      var lista2 = cats3.map(function (c2) { var d2 = docs2.filter(function (x) { return x.categoria === c2; })[0]; return { categoria: c2, status: d2 ? d2.status : 'Pendente', arquivoNome: d2 ? (d2.arquivoNome || '') : '', enviadoEm: d2 ? (d2.dataEnvio || '') : '', justificativa: d2 && d2.status === 'Reprovado' ? (d2.justificativa || '') : '' }; });
      docs2.forEach(function (d2) { if (cats3.indexOf(d2.categoria) < 0) lista2.push({ categoria: d2.categoria, status: d2.status, arquivoNome: d2.arquivoNome || '', enviadoEm: d2.dataEnvio || '', justificativa: d2.status === 'Reprovado' ? (d2.justificativa || '') : '' }); });
      return { empresa: e.nome, obra: e.obra, mes: jan, docs: lista2, maxMb: PORTAL_MAX_MB };
    });
  }
  if (req.acao === 'portalDesmob') {
    const motivo = String(req.motivo || '').trim().slice(0, 300), data = String(req.data || '');
    if (motivo.length < 5) throw new Error('Explique o motivo da desmobilização (mínimo de 5 letras).');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error('Informe a data de desmobilização.');
    if (data > hojeISO_()) throw new Error('A data de desmobilização não pode ser futura.');
    return comLock_(function () {
      const t = ler_('Terceiros').filter(function (x) { return x.id === String(req.trabId || '') && x.empresaId === e.id; })[0];
      if (!t) throw new Error('Trabalhador não encontrado nesta empresa.');
      if (t.situacaoObra === 'Desmobilizado') throw new Error('Este trabalhador já está desmobilizado.');
      t.situacaoObra = 'Desmobilizado'; t.dataDesmobilizacao = data; t.motivoDesmob = motivo;
      t.obs = (t.obs ? t.obs + ' | ' : '') + 'Desmobilizado pela empresa no portal em ' + agora_() + ': ' + motivo;
      salvar_('Terceiros', t);
      return quadroPortal_(e);
    });
  }
  if (req.acao === 'portalConvencao') {
    var ccNome = String(req.convencaoColetiva || '').trim().slice(0, 200);
    var ccVal = String(req.convencaoValidade || '').trim();
    if (!ccNome) throw new Error('Informe o nome ou número da convenção.');
    if (ccVal && !/^\d{4}-\d{2}-\d{2}$/.test(ccVal)) ccVal = '';
    return comLock_(function () {
      var emp = ler_('Empresas').filter(function (x) { return x.id === e.id; })[0];
      if (!emp) throw new Error('Empresa não encontrada.');
      emp.convencaoColetiva = ccNome;
      emp.convencaoValidade = ccVal;
      salvar_('Empresas', emp);
      return { ok: true };
    });
  }
  // portalEnviar
  const alvo = req.alvo === 'trab' ? 'trab' : 'emp', doc = String(req.doc || '');
  const mime = String(req.mime || ''), b64 = String(req.b64 || '');
  if (['application/pdf', 'image/jpeg', 'image/png'].indexOf(mime) < 0) throw new Error('Envie o documento em PDF, JPG ou PNG.');
  if (!b64 || Math.floor(b64.length * 3 / 4) > PORTAL_MAX_MB * 1024 * 1024) throw new Error('Arquivo vazio ou maior que ' + PORTAL_MAX_MB + ' MB.');
  let bytes;
  try { bytes = Utilities.base64Decode(b64); } catch (x) { throw new Error('Arquivo inválido.'); }
  const u8 = function (i) { return bytes[i] & 255; };
  const okTipo = mime === 'application/pdf' ? (u8(0) === 37 && u8(1) === 80 && u8(2) === 68 && u8(3) === 70) : mime === 'image/png' ? (u8(0) === 137 && u8(1) === 80) : (u8(0) === 255 && u8(1) === 216);
  if (bytes.length < 100 || !okTipo) throw new Error('O arquivo não corresponde ao tipo informado. Envie um PDF, JPG ou PNG válido.');
  const hoje = hojeISO_(), regra = PORTAL_VALID[doc];
  let real = '', validade = '';
  if (regra) {
    real = String(req.dataRealizacao || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(real)) throw new Error('Informe a data de realização/emissão deste documento.');
    if (real > hoje) throw new Error('A data de realização não pode ser futura.');
    validade = addMesesISO_(real, regra.m);
    if (validade < hoje) throw new Error('Pela data informada, este documento está vencido desde ' + validade.split('-').reverse().join('/') + '. Envie um documento válido.');
  }
  return comLock_(function () {
    let aba, chave, id, ant;
    if (alvo === 'emp') {
      aba = 'DocsEmpresa'; chave = 'empresaId'; id = e.id;
      const regs = ler_(aba).filter(function (d) { return d.empresaId === e.id; });
      if (PORTAL_DOCS_EMP.indexOf(doc) < 0 && !regs.some(function (d) { return d.doc === doc; })) throw new Error('Documento não previsto.');
      ant = regs.filter(function (d) { return d.doc === doc; })[0];
    } else {
      const t = trabsEmpresa_(e).filter(function (x) { return x.id === String(req.trabId || ''); })[0];
      if (!t) throw new Error('Trabalhador não encontrado nesta empresa.');
      aba = 'TercDocs'; chave = 'trabId'; id = t.id;
      const regs = ler_(aba).filter(function (d) { return d.trabId === t.id; });
      if (PORTAL_DOCS_TRAB.indexOf(doc) < 0 && !regs.some(function (d) { return d.doc === doc; })) throw new Error('Documento não previsto.');
      ant = regs.filter(function (d) { return d.doc === doc; })[0];
    }
    if (ant && ant.status === 'Não se aplica') throw new Error('Este documento foi marcado como “não se aplica”. Não é preciso enviar.');
    const ext = mime === 'application/pdf' ? '.pdf' : mime === 'image/png' ? '.png' : '.jpg';
    const nomeArq = (e.nome + ' - ' + doc + ' - ' + agora_().replace(/[: ]/g, '-')).replace(/[\\/:*?"<>|]/g, ' ').slice(0, 120) + ext;
    const arq = subpasta_(subpasta_(pasta_(), 'Portal de terceiros'), e.nome.replace(/[\\/:*?"<>|]/g, ' ').slice(0, 60)).createFile(Utilities.newBlob(bytes, mime, nomeArq));
    // regra mista: com data e dentro da validade aprova na hora (fica "não conferido"); ASO e NR-35 esperam o clique do TST; sem data vai para a fila
    const auto = regra && !regra.conf;
    const linha = Object.assign({}, ant || {}, { doc: doc, status: auto ? 'Aprovado' : 'Aguardando', dataAvaliacao: auto ? hoje : '', validade: validade, justificativa: '', arquivoId: arq.getId(), arquivoNome: nomeArq,
                                                 dataRealizacao: real, origem: 'Portal', enviadoEm: agora_(), conferido: 'Não' });
    linha[chave] = id;
    salvar_(aba, linha);
    if (e.portalOk === 'Sim') { e.portalOk = ''; salvar_('Empresas', e); }
    return { estado: linha.status, validade: validade, quadro: quadroPortal_(e) };
  });
}

function emailValido_(m) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(m || '')); }
function portalInterno_(req, s) {
  if (req.acao === 'portalLinks') {
    const hoje = hojeISO_(), m = {};
    ler_('LinksPortal').forEach(function (l) { if (l.ativo !== 'Não' && l.expira >= hoje) m[l.empresaId] = { expira: l.expira, token: l.token }; });
    return m;
  }
  const e = ler_('Empresas').filter(function (x) { return x.id === String(req.empresaId || ''); })[0];
  if (!e) throw new Error('Empresa não encontrada.');
  const u = ler_('Usuarios').filter(function (x) { return x.email.toLowerCase() === s.email.toLowerCase(); })[0];
  const perm = s.perfil === 'admin' ? null : obrasPerm_(u);
  if (perm && perm.indexOf(e.obra) < 0) throw new Error('Esta obra não está liberada para o seu usuário.');
  const url = String(req.url || '');
  const mandar = function (assunto, corpo) {
    if (!emailValido_(e.email)) throw new Error('Cadastre o e-mail da empresa antes de enviar.');
    MailApp.sendEmail({ to: e.email, cc: s.email, subject: assunto, body: corpo + '\n\nSegurança do Trabalho — Machine\n(mensagem automática do sistema QSMS)' });
  };
  if (req.acao === 'portalCriar') {
    if (req.email !== undefined) { const em = String(req.email || '').trim().toLowerCase(); if (em && !emailValido_(em)) throw new Error('E-mail inválido.'); e.email = em; }
    return comLock_(function () {
      const hoje = hojeISO_(), exp = Utilities.formatDate(new Date(Date.now() + PORTAL_DIAS * 86400000), Session.getScriptTimeZone(), 'yyyy-MM-dd');
      let l = ler_('LinksPortal').filter(function (x) { return x.empresaId === e.id && x.ativo !== 'Não' && x.expira >= hoje; })[0];
      if (l) l.expira = exp; else l = { token: Utilities.getUuid().replace(/-/g, ''), empresaId: e.id, criadoPor: s.email, criadoEm: agora_(), expira: exp, ativo: 'Sim' };
      salvar_('LinksPortal', l); salvar_('Empresas', e);
      return { token: l.token, expira: exp, email: e.email };
    });
  }
  if (req.acao === 'portalRevogar') {
    return comLock_(function () { ler_('LinksPortal').filter(function (x) { return x.empresaId === e.id && x.ativo !== 'Não'; }).forEach(function (l) { l.ativo = 'Não'; salvar_('LinksPortal', l); }); return true; });
  }
  const link = /^https:\/\/[^\s]+$/.test(url) ? '\n\nAcesse o portal para enviar ou corrigir: ' + url : '';
  if (req.acao === 'portalAviso') {
    const p = pendPortal_(e);
    if (req.tipo === 'convite') { mandar('Machine — envio de documentos de ' + e.nome, 'Olá,\n\nPara a mobilização na obra ' + e.obra + ', envie os documentos da empresa e dos trabalhadores pelo portal da Machine. O link é exclusivo da sua empresa: não compartilhe.' + link); return { enviados: 1 }; }
    if (!p.length) throw new Error('Não há pendências: use “Dar OK final”.');
    mandar('Machine — pendências de documentação de ' + e.nome, 'Olá,\n\nHá ' + p.length + ' pendência(s) na documentação:\n\n- ' + p.slice(0, 80).join('\n- ') + (p.length > 80 ? '\n(e mais ' + (p.length - 80) + ')' : '') + link);
    return { enviados: 1, pendencias: p.length };
  }
  // portalOkFinal
  return comLock_(function () {
    const p = pendPortal_(e);
    if (p.length) throw new Error('Ainda há ' + p.length + ' pendência(s). Exemplo: ' + p[0]);
    const naoLib = trabsEmpresa_(e).filter(function (t) { return t.status !== 'Aprovado' && t.status !== 'Aprovado com ressalva'; });
    if (naoLib.length) throw new Error(naoLib.length + ' trabalhador(es) ainda sem liberação (situação diferente de Aprovado). Exemplo: ' + naoLib[0].nome);
    e.portalOk = 'Sim'; e.portalOkEm = agora_(); salvar_('Empresas', e);
    let mail = false;
    if (emailValido_(e.email)) { try { mandar('Machine — documentação aprovada: ' + e.nome, 'Olá,\n\nA documentação da empresa ' + e.nome + ' e dos ' + trabsEmpresa_(e).length + ' trabalhador(es) cadastrados para a obra ' + e.obra + ' está completa e aprovada.\n\nLembrete: a integração de segurança continua sendo obrigatória antes do início das atividades, e os documentos com validade serão cobrados antes do vencimento.'); mail = true; } catch (x) {} }
    return { ok: true, email: mail };
  });
}


// ============================== LINK POR PONTO DA VISTORIA ==============================
// Cada item da vistoria pode gerar um link público. O responsável abre, descreve o que fez e anexa a foto da solução.
// A solução entra como "Aguardando conferência"; o TST ou o inspetor que lançou confere, e essa conferência é a palavra final.
const PONTO_DIAS = 45, PONTO_MAX_MB = 10;
const ST_CONF = 'Aguardando conferência';

function linkPonto_(token) {
  token = String(token || '');
  if (!/^[a-f0-9]{32}$/.test(token)) throw new Error('Link inválido.');
  const cache = CacheService.getScriptCache(), ck = 'pto_' + token, n = Number(cache.get(ck) || 0);
  if (n >= 300) throw new Error('Muitas tentativas. Aguarde alguns minutos e tente de novo.');
  cache.put(ck, String(n + 1), 600);
  const l = ler_('LinksPonto').filter(function (x) { return x.token === token; })[0];
  if (!l || l.ativo === 'Não') throw new Error('Link inválido ou cancelado. Peça um novo à Segurança do Trabalho.');
  if (l.expira < hojeISO_()) throw new Error('Este link expirou. Peça um novo à Segurança do Trabalho.');
  const it = ler_('InspCampo').filter(function (x) { return x.id === l.itemId; })[0];
  if (!it) throw new Error('Item não encontrado.');
  return { l: l, it: it };
}

function pontoPublico_(req) {
  const ctx = linkPonto_(req.token), it = ctx.it;
  if (req.acao === 'pontoGet') {
    const fotos = [it.fotoAntes].concat(String(it.fotosExtra || '').split(';')).filter(Boolean);
    return { achado: it.achado, obra: it.obra, local: it.local || '', tipo: it.tipo || 'Desvio', nr: it.nr || '', risco: it.risco || '',
      porque: it.porque || '', solucaoProposta: it.solucaoProposta || '', responsavel: it.responsavel || '', prazo: it.prazo || '', data: it.data || '',
      status: it.status, resolvido: it.status === 'Concluída', conferir: it.status === ST_CONF, fotosAntes: fotos.length, maxMb: PONTO_MAX_MB,
      solucaoAtual: it.status === ST_CONF ? (it.solucao || '') : '' };
  }
  // pontoEnviar
  if (it.status === 'Concluída') throw new Error('Este item já foi resolvido e conferido. Não é preciso enviar de novo.');
  const nome = String(req.nome || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (nome.length < 5 || nome.indexOf(' ') < 0) throw new Error('Digite o seu nome completo.');
  const solucao = String(req.solucao || '').trim().slice(0, 1500);
  if (solucao.length < 5) throw new Error('Descreva o que foi feito para resolver.');
  let fotoId = '';
  const b64 = String(req.b64 || '');
  if (b64) {
    const mime = String(req.mime || '');
    if (['application/pdf', 'image/jpeg', 'image/png'].indexOf(mime) < 0) throw new Error('A foto deve ser JPG, PNG ou PDF.');
    if (Math.floor(b64.length * 3 / 4) > PONTO_MAX_MB * 1024 * 1024) throw new Error('Arquivo maior que ' + PONTO_MAX_MB + ' MB.');
    let bytes;
    try { bytes = Utilities.base64Decode(b64); } catch (e) { throw new Error('Arquivo inválido.'); }
    const u8 = function (i) { return bytes[i] & 255; };
    const okTipo = mime === 'application/pdf' ? (u8(0) === 37 && u8(1) === 80) : mime === 'image/png' ? (u8(0) === 137 && u8(1) === 80) : (u8(0) === 255 && u8(1) === 216);
    if (bytes.length < 100 || !okTipo) throw new Error('O arquivo não corresponde ao tipo. Envie uma foto JPG ou PNG.');
    const ext = mime === 'application/pdf' ? '.pdf' : mime === 'image/png' ? '.png' : '.jpg';
    const arq = subpasta_(subpasta_(pasta_(), 'Vistorias'), 'Solucoes').createFile(Utilities.newBlob(bytes, mime, (it.obra + ' - ' + it.achado + ' - solucao ' + agora_().replace(/[: ]/g, '-')).replace(/[\\/:*?"<>|]/g, ' ').slice(0, 110) + ext));
    CacheService.getScriptCache().put('f_' + arq.getId(), '1', 21600);
    fotoId = arq.getId();
  }
  return comLock_(function () {
    const x = ler_('InspCampo').filter(function (y) { return y.id === it.id; })[0];
    if (!x) throw new Error('Item não encontrado.');
    if (x.status === 'Concluída') throw new Error('Este item já foi conferido.');
    x.status = ST_CONF; x.solucao = solucao; x.resolvidoPor = nome; x.dataSolucao = hojeISO_(); x.solFonte = 'Link';
    if (fotoId) x.fotoDepois = fotoId;
    salvar_('InspCampo', x);
    return { ok: true };
  });
}

function pontoInterno_(req, s, real) {
  if (req.acao === 'pontoLinks') {
    const hoje = hojeISO_(), m = {};
    ler_('LinksPonto').forEach(function (l) { if (l.ativo !== 'Não' && l.expira >= hoje) m[l.itemId] = l.token; });
    return m;
  }
  const it = ler_('InspCampo').filter(function (x) { return x.id === String(req.itemId || req.id || ''); })[0];
  if (!it) throw new Error('Item não encontrado.');
  if (req.acao === 'pontoCriar') {
    return comLock_(function () {
      const hoje = hojeISO_(), exp = Utilities.formatDate(new Date(Date.now() + PONTO_DIAS * 86400000), Session.getScriptTimeZone(), 'yyyy-MM-dd');
      let l = ler_('LinksPonto').filter(function (x) { return x.itemId === it.id && x.ativo !== 'Não' && x.expira >= hoje; })[0];
      if (l) l.expira = exp; else l = { token: Utilities.getUuid().replace(/-/g, ''), itemId: it.id, criadoPor: s.email, criadoEm: agora_(), expira: exp, ativo: 'Sim' };
      salvar_('LinksPonto', l);
      return { token: l.token, expira: exp };
    });
  }
  if (req.acao === 'pontoRevogar') {
    return comLock_(function () { ler_('LinksPonto').filter(function (x) { return x.itemId === it.id && x.ativo !== 'Não'; }).forEach(function (l) { l.ativo = 'Não'; salvar_('LinksPonto', l); }); return true; });
  }
  // pontoConferir — só TST (editor), admin, ou o inspetor que lançou. Esta conferência é a palavra final.
  const ehInspetor = String(it.inspetorEmail || '').toLowerCase() === s.email.toLowerCase();
  if (!(real === 'admin' || real === 'editor' || ehInspetor)) throw new Error('Só o TST ou o inspetor que lançou pode conferir.');
  return comLock_(function () {
    const x = ler_('InspCampo').filter(function (y) { return y.id === it.id; })[0];
    if (!x) throw new Error('Item não encontrado.');
    if (x.status !== ST_CONF) throw new Error('Este item não está aguardando conferência.');
    const hoje = hojeISO_();
    if (req.aprovar === false) {   // conferência reprovada: volta para aberto e marca reincidência
      const n = (Number(x.reincN) || 0) + 1;
      x.status = 'Aberta'; x.reincN = String(n); x.reincData = hoje;
      x.reincLog = (x.reincLog ? x.reincLog + ' | ' : '') + hoje + ': conferência reprovada' + (req.obs ? ' — ' + String(req.obs).slice(0, 200) : '');
      x.dataSolucao = ''; salvar_('InspCampo', x);
      return { ok: true, aprovado: false };
    }
    x.status = 'Concluída'; x.dataSolucao = x.dataSolucao || hoje; x.confPor = s.nome; x.confEm = agora_();   // conferência final
    salvar_('InspCampo', x);
    return { ok: true, aprovado: true };
  });
}

/* ========== IMPORTAÇÃO DE FUNCIONÁRIOS (rodar UMA VEZ pelo editor de script) ========== */
function importarFuncionarios() {
  var dados = [
    // CLT
    {nome:"Andressa Candeiras Miranda", funcao:"Analista de Engenharia Pl.", obra:"Corporativo", centroCusto:"Obra - Fibrasa", admissao:"2026-07-20", status:"Ativo", vinculo:"CLT", asoVenc:"2026-07-16"},
    {nome:"Claudmir Ferreira Do Nascimento", funcao:"Encarregado de Obras Sr.", obra:"Corporativo", centroCusto:"Obra - Fibrasa", admissao:"2026-01-05", status:"Ativo", vinculo:"CLT", asoVenc:"2026-12-29"},
    {nome:"Damille Campos Baldan", funcao:"Analista Adm. Sr.", obra:"Corporativo", centroCusto:"Escritório", admissao:"2026-03-09", status:"Ativo", vinculo:"CLT", asoVenc:"2026-03-04"},
    {nome:"Deyvison Borges Pinto", funcao:"Técnico em Segurança do Trabalho Jr.", obra:"Corporativo", centroCusto:"Obra - Fibrasa", admissao:"2026-09-23", status:"Ativo", vinculo:"CLT", asoVenc:"2026-09-18"},
    {nome:"Edmilson Santos da Costa", funcao:"Oficial Polivalente (Sindicato)", obra:"Corporativo", centroCusto:"Obra - True", admissao:"2026-10-22", status:"Ativo", vinculo:"CLT", asoVenc:"2026-09-28"},
    {nome:"Gabriel Battisti Vianna", funcao:"Auxiliar de Engenharia Jr.", obra:"Corporativo", centroCusto:"Obra - Fonte", admissao:"2025-12-19", status:"Ativo", vinculo:"CLT", asoVenc:"2026-11-30"},
    {nome:"Ivo Oliveira Almeida", funcao:"Oficial Pleno", obra:"Corporativo", centroCusto:"Escritório", admissao:"2023-09-04", status:"Afastado", vinculo:"CLT", asoVenc:""},
    {nome:"Jessica Fernanda Souza", funcao:"Analista Adm. Jr.", obra:"Corporativo", centroCusto:"Escritório", admissao:"2024-07-08", status:"Ativo", vinculo:"CLT", asoVenc:"2026-02-10"},
    {nome:"Luiza Miranda dos Santos", funcao:"Estagiária", obra:"Corporativo", centroCusto:"Escritório", admissao:"2026-06-01", status:"Ativo", vinculo:"CLT", asoVenc:"2026-05-22", obs:"Estagiária (contrato)"},
    {nome:"Marcelo Pires Da Silva", funcao:"Oficial Polivalente", obra:"Corporativo", centroCusto:"Obra - Fonte", admissao:"2025-10-27", status:"Afastado", vinculo:"CLT", asoVenc:""},
    {nome:"Marinaldo Jose Joaquim", funcao:"Auxiliar de Obra", obra:"Corporativo", centroCusto:"Escritório", admissao:"2024-05-20", status:"Afastado", vinculo:"CLT", asoVenc:""},
    {nome:"Mirlene Santana Rodrigues", funcao:"Analista Adm. Jr.", obra:"Corporativo", centroCusto:"Escritório", admissao:"2023-10-16", status:"Ativo", vinculo:"CLT", asoVenc:"2026-07-02"},
    {nome:"Romildo Pereira Dos Santos", funcao:"Oficial Polivalente", obra:"Corporativo", centroCusto:"Escritório", admissao:"2024-12-30", status:"Afastado", vinculo:"CLT", asoVenc:""},
    {nome:"Thierri Santos Silva", funcao:"Almoxarife Jr.", obra:"Corporativo", centroCusto:"Obra - Fibrasa", admissao:"2026-06-15", status:"Ativo", vinculo:"CLT", asoVenc:"2026-06-11"},
    {nome:"Tiago Melo Dos Santos", funcao:"Encarregado de Obras Sr.", obra:"Corporativo", centroCusto:"Obra - Fonte", admissao:"2026-02-11", status:"Ativo", vinculo:"CLT", asoVenc:"2026-02-06"},
    {nome:"Valdenito Dias Pereira", funcao:"Oficial Pleno", obra:"Corporativo", centroCusto:"Escritório", admissao:"2022-05-09", status:"Afastado", vinculo:"CLT", asoVenc:""},
    {nome:"Vinicius Rodrigues Dos Reis", funcao:"Analista de Engenharia Jr.", obra:"Corporativo", centroCusto:"Escritório", admissao:"2025-12-10", status:"Ativo", vinculo:"CLT", asoVenc:"2026-11-23"},
    // PJ
    {nome:"Allan Souza Santiago", funcao:"Supervisor de Obras", obra:"Corporativo", centroCusto:"Obra - Hebrom", admissao:"2026-02-18", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"Armando Barçante de Figueiredo", funcao:"Gerente Administrativo Financeiro", obra:"Corporativo", centroCusto:"Escritório", admissao:"2026-09-21", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"Beatriz Emanuelly Sarmento", funcao:"Analista de Engenharia", obra:"Corporativo", centroCusto:"Obra - Fonte", admissao:"2024-07-29", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"Bruno Ferrare de Assis Oliveira", funcao:"Gerente Geral Administrativo", obra:"Corporativo", centroCusto:"Escritório", admissao:"2026-10-26", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"David Mariano de Azevedo", funcao:"Comprador", obra:"Corporativo", centroCusto:"Escritório", admissao:"2026-07-20", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"Elaine Leao Dias Carneiro", funcao:"Assessoria Administrativa", obra:"Corporativo", centroCusto:"Escritório", admissao:"2025-04-07", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"Fabrício Chiqueto", funcao:"Head de RH", obra:"Corporativo", centroCusto:"Escritório", admissao:"2024-05-27", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"Fernando Correa Vieira", funcao:"Gestor de Obras", obra:"Corporativo", centroCusto:"Obra - Fibrasa", admissao:"2026-05-21", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"Geraldo André Oliveira de Almeida", funcao:"Gestor de Obras", obra:"Corporativo", centroCusto:"Obra - True", admissao:"2026-07-08", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"Gisele Macedo de Freitas", funcao:"Especialista em Suprimentos", obra:"Corporativo", centroCusto:"Escritório", admissao:"2026-10-22", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"Hilberto Catunda", funcao:"Gestor de Obras", obra:"Corporativo", centroCusto:"", admissao:"2026-11-03", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"Ilsso Jose De Freitas Neto", funcao:"Assessoria em SMS", obra:"Corporativo", centroCusto:"Escritório", admissao:"2024-12-04", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"Jandyrley Carlos Castro Chagas", funcao:"Engenheiro de Planejamento", obra:"Corporativo", centroCusto:"Escritório", admissao:"2025-06-29", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"Maria Fernanda Nonato Araujo", funcao:"Analista de Engenharia", obra:"Corporativo", centroCusto:"Obra - Fonte", admissao:"2026-02-18", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"Marlon Felipe Silva", funcao:"Arquiteto", obra:"Corporativo", centroCusto:"Escritório", admissao:"2025-12-01", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"Paulo Henrique Leal", funcao:"Analista da Qualidade Jr.", obra:"Corporativo", centroCusto:"Escritório", admissao:"2026-09-28", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"Pedro Julio Silva", funcao:"Gestor de Obras", obra:"Corporativo", centroCusto:"Obra - Hebrom", admissao:"2026-02-04", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"Romário Alvarenga Dos Santos", funcao:"Supervisor de Obras", obra:"Corporativo", centroCusto:"Obra - True", admissao:"2025-10-14", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"Sthefany Araújo", funcao:"Arquiteto", obra:"Corporativo", centroCusto:"Escritório", admissao:"2021-10-18", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"Tathiana Oliveira Soares", funcao:"Gestor de Obras", obra:"Corporativo", centroCusto:"Obra - Fonte", admissao:"2025-08-04", status:"Ativo", vinculo:"PJ/MEI"},
    {nome:"Uelder Tancredo de Souza Marback", funcao:"Comprador", obra:"Corporativo", centroCusto:"Escritório", admissao:"2026-06-15", status:"Ativo", vinculo:"PJ/MEI"}
  ];
  var n = 0;
  for (var i = 0; i < dados.length; i++) {
    salvar_('Funcionarios', dados[i]);
    n++;
  }
  Logger.log('Importados ' + n + ' funcionários.');
  return n;
}
