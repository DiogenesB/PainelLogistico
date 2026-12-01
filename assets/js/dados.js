/* ============================================================================
   DADOS — regras de negócio compartilhadas (atraso, tempos, status)
   Cada linha recebe campos calculados com "_" na frente, uma única vez ao
   carregar (antes eram recalculados a cada filtro/tecla).
   ============================================================================ */
const ATRASO = {
  TRANSP: { txt: 'Atraso Transp.',    badge: 'b-warn', icone: 'fa-truck',              linha: 'row-atr-transp', ajuda: 'Transportadora chegou mais de {h}h depois da OC' },
  EXP:    { txt: 'Atraso Expedição',  badge: 'b-err',  icone: 'fa-warehouse',          linha: 'row-atr-exp',    ajuda: 'Carregamento terminou mais de {h}h depois da OC' },
  INDEF:  { txt: 'Atraso s/ chegada', badge: 'b-purple', icone: 'fa-question-circle',  linha: '',               ajuda: 'Passou de {h}h, mas falta a hora de chegada da transportadora para saber de quem foi' },
  PRAZO:  { txt: 'No prazo',          badge: 'b-ok',   icone: 'fa-check',              linha: '',               ajuda: 'Carregado em até {h}h depois da OC' },
  SEM:    { txt: 'Sem dados',         badge: 'b-gray', icone: 'fa-minus',              linha: '',               ajuda: 'Falta OC enviada ou data de carregamento' },
};
const SEP_STATUS = {
  ok:  { txt: 'Concluída',     badge: 'b-ok' },
  ini: { txt: 'Em separação',  badge: 'b-warn' },
  no:  { txt: 'Não iniciada',  badge: 'b-gray' },
};

const Dados = {
  calcAtraso(r) {
    const L = CONFIG.LIMITE_ATRASO_H;
    if (!r.oc_enviada || !r.data_carregamento) return 'SEM';
    const ocCheg = U.diffH(r.oc_enviada, r.chegada_transportadora);
    const ocCarr = U.diffH(r.oc_enviada, r.data_carregamento);
    if (ocCheg !== null && ocCheg > L) return 'TRANSP';
    if (ocCarr > L) return ocCheg === null ? 'INDEF' : 'EXP';
    return 'PRAZO';
  },

  sepStatus(r) { return r.sep_inicio && r.sep_fim ? 'ok' : r.sep_inicio ? 'ini' : 'no'; },

  /** Problemas de ordem das datas (ex.: fim da separação antes do início) */
  REGRAS_ORDEM: [
    ['sep_inicio', 'sep_fim', 'Fim da separação antes do início'],
    ['data_empenho', 'sep_inicio', 'Separação começou antes do empenho'],
    ['sep_fim', 'data_carregamento', 'Carregamento antes do fim da separação'],
    ['chegada_transportadora', 'data_carregamento', 'Carregamento antes da chegada da transportadora'],
  ],
  /** Lista detalhada [{a, b, msg}] dos pares de datas fora de ordem */
  problemasOrdem(r) {
    return Dados.REGRAS_ORDEM
      .filter(([a, b]) => { const d = U.diffH(r[a], r[b]); return d !== null && d < 0; })
      .map(([a, b, msg]) => ({ a, b, msg }));
  },
  inconsistencias(r) { return Dados.problemasOrdem(r).map(p => p.msg); },

  prepExp(r) {
    r._tipo = U.normTipo(r.tipo_carregamento);
    r._atraso = Dados.calcAtraso(r);
    r._sep = Dados.sepStatus(r);
    r._erro = r.houve_erro === 'Sim';
    const pos = h => (h !== null && h >= 0 ? h : null);       // negativo = dado inconsistente → ignora
    r._tSep  = pos(U.diffH(r.sep_inicio, r.sep_fim));
    r._tCarr = pos(U.diffH(r.chegada_transportadora, r.data_carregamento));
    r._lead  = pos(U.diffH(r.data_empenho, r.data_carregamento));
    r._inc = Dados.inconsistencias(r);
    r._dCarr = U.parseDT(r.data_carregamento);
    r._dFin = U.parseDT(r.finalizado_em);
    r._busca = U.semAcento([r.pedidos, r.cliente, r.transportadora, r.nota_fiscal, r.cidade].join(' '));
    return r;
  },

  prepRec(r) {
    r._erro = r.houve_erro === 'Sim';
    r._lancado = !!r.data_lancamento;
    const dias = (r.data_recebimento && r.data_lancamento)
      ? Math.round((new Date(r.data_lancamento + 'T12:00') - new Date(r.data_recebimento + 'T12:00')) / 864e5) : null;
    r._diasLanc = dias !== null && dias >= 0 ? dias : null;
    r._dFin = U.parseDT(r.finalizado_em);
    r._busca = U.semAcento([r.nf, r.cliente_filial, r.transportadora, r.armazem].join(' '));
    return r;
  },

  badgeAtraso(k) {
    const a = ATRASO[k] || ATRASO.SEM;
    return `<span class="badge ${a.badge}" title="${U.esc(a.ajuda.replace('{h}', CONFIG.LIMITE_ATRASO_H))}"><i class="fas ${a.icone}"></i> ${a.txt}</span>`;
  },
  badgeErro(r, campoDesc = 'tipo_erro') {
    if (r.houve_erro !== 'Sim') return '<span class="badge b-ok"><i class="fas fa-check"></i> OK</span>';
    const tit = [r.categoria_erro, r[campoDesc]].filter(Boolean).join(' — ');
    return `<span class="badge b-err" title="${U.esc(tit)}"><i class="fas fa-times"></i> Erro</span>`;
  },
  badgeSep(k) { const s = SEP_STATUS[k]; return `<span class="badge ${s.badge}">${s.txt}</span>`; },

  /** Lista de valores distintos (para selects de filtro e sugestões) */
  distintos(rows, campo) {
    const s = new Set();
    rows.forEach(r => { const v = String(r[campo] ?? '').trim(); if (v) s.add(v); });
    return [...s].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  },
};
