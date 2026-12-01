/* ============================================================================
   CONFIG — tudo que é ajustável fica aqui
   ============================================================================ */
window.CONFIG = {
  SUPABASE_URL:  'https://vylffnxkpucsbzkrqxsf.supabase.co',
  // Chave "anon" é pública por natureza; quem protege os dados é o RLS
  // (supabase/migrations/001_perfis_permissoes.sql).
  SUPABASE_ANON: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ5bGZmbnhrcHVjc2J6a3JxeHNmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzcyOTY3NDgsImV4cCI6MjA5Mjg3Mjc0OH0.TNj17jr6Es43aueOIGZgLNci6emEY_gP75xE1mBdEuI',

  TABELAS: {
    expAnd:  'expedicao_andamento',
    expHist: 'expedicao_historico',
    recAnd:  'recebimento_andamento',
    recHist: 'recebimento_historico',
  },

  // Regra de atraso: horas máximas entre "OC enviada" e a chegada/carregamento
  LIMITE_ATRASO_H: 3,

  // Atualização automática do histórico no painel (o "em andamento" é em tempo real)
  AUTO_REFRESH_MIN: 10,

  TIPOS_CARREGAMENTO: ['Fracionado', 'Dedicado', 'Retira', 'Transferência'],

  UFS: ['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB',
        'PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO'],

  // Categorias padronizadas de erro → viram ranking no painel
  CATEGORIAS_ERRO_EXP: [
    'Produto trocado / invertido', 'Quantidade divergente', 'Lote / validade incorreto',
    'Avaria', 'Erro de documentação / NF', 'Carregamento incorreto',
    'Atraso na separação', 'Outro',
  ],
  CATEGORIAS_ERRO_REC: [
    'Quantidade divergente', 'Produto diferente da NF', 'Lote / validade incorreto',
    'Avaria', 'NF com erro / sem pedido', 'Lançado no armazém errado',
    'Atraso no lançamento', 'Outro',
  ],

  // Etapas da expedição, na ordem em que normalmente acontecem
  ETAPAS_EXP: [
    { campo: 'data_empenho',           curto: 'Emp',  nome: 'Empenho' },
    { campo: 'sep_inicio',             curto: 'Sep▶', nome: 'Início da separação' },
    { campo: 'sep_fim',                curto: 'Sep✓', nome: 'Fim da separação' },
    { campo: 'oc_enviada',             curto: 'OC',   nome: 'OC enviada / Agenda RC' },
    { campo: 'chegada_transportadora', curto: 'Cheg', nome: 'Chegada da transportadora' },
    { campo: 'data_carregamento',      curto: 'Carr', nome: 'Carregamento' },
  ],

  // Todos os papéis veem o Painel de todas as filiais (só leitura).
  PAPEIS: {
    master:       { nome: 'Master',       desc: 'Edita tudo em todas as filiais, gerencia usuários e filiais' },
    supervisor:   { nome: 'Supervisor',   desc: 'Lança e edita os dados da própria filial' },
    visualizador: { nome: 'Visualizador', desc: 'Só consulta o painel' },
  },
};
