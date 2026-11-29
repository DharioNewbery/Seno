import type {
  AtribuicaoDoAluno,
  CorrecaoTarefa,
  SubmissaoAluno,
} from "#lib/server/ensino";

/**
 * Calcula a nota obtida e o total de pontos possíveis de uma lista de tarefas corrigidas.
 */
export function calcularTotaisCorrecao(
  tarefas: CorrecaoTarefa[] | null | undefined,
): {
  notaObtida: number;
  valorTotal: number;
} {
  let notaObtida = 0;
  let valorTotal = 0;
  for (const t of tarefas ?? []) {
    notaObtida += t.nota_final ?? t.nota_auto ?? 0;
    valorTotal += t.valor_pts ?? 0;
  }
  return { notaObtida, valorTotal };
}

/**
 * Obtém o código-fonte submetido pelo aluno em uma tarefa, priorizando `t.codigo`
 * retornado na correção e recorrendo ao snapshot da entrega como fallback.
 */
export function extrairCodigoRespostaAluno(
  t: CorrecaoTarefa,
  entrega: SubmissaoAluno | null | undefined,
): string {
  if (typeof t.codigo === "string" && t.codigo.length > 0) {
    return t.codigo;
  }
  const snapTask = entrega?.snapshot?.tasks?.find(
    (tk) => tk.id === t.tarefa_id,
  );
  return snapTask?.text ?? "";
}

/**
 * Determina o rótulo e a classe visual do estado de uma atribuição para o aluno.
 * Quando corrigida e publicada, exibe a nota obtida.
 */
export function resumirEstadoAtribuicaoAluno(
  a:
    | Pick<
        AtribuicaoDoAluno,
        | "entregue"
        | "atrasada"
        | "publicada_em"
        | "nota_final"
        | "em_andamento"
        | "prazo"
        | "pode_atrasado"
      >
    | null
    | undefined,
): {
  rotulo: string;
  classe: "nota" | "entregue" | "andamento" | "encerrada" | "nao";
} {
  if (!a) return { rotulo: "Não começou", classe: "nao" };
  if (a.entregue) {
    if (a.publicada_em) {
      return { rotulo: "Corrigida", classe: "nota" };
    }
    return a.atrasada
      ? { rotulo: "Entregue atrasada", classe: "entregue" }
      : { rotulo: "Entregue", classe: "entregue" };
  }
  if (a.em_andamento) {
    return { rotulo: "Em andamento", classe: "andamento" };
  }
  if (a.prazo && new Date(a.prazo) < new Date() && !a.pode_atrasado) {
    return { rotulo: "Prazo encerrado", classe: "encerrada" };
  }
  return { rotulo: "Não começou", classe: "nao" };
}

/**
 * Formata uma duração em segundos para exibição amigável ("1 hora", "2 horas", "1h 30min", "45 min").
 */
export function formatarDuracao(
  duracaoSeg: number | null | undefined,
): string | null {
  if (!duracaoSeg || duracaoSeg <= 0) return null;
  const totalMin = Math.round(duracaoSeg / 60);
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (m === 0) return h === 1 ? "1 hora" : `${h} horas`;
  return `${h}h ${m}min`;
}

/**
 * Calcula o prazo efetivo de uma tentativa em andamento seguindo a regra do servidor:
 * min(iniciada_em + duracao_seg, prazo).
 */
export function calcularPrazoEfetivo(
  iniciadaEm: string | null | undefined,
  duracaoSeg: number | null | undefined,
  prazo: string | null | undefined,
): string | null {
  const prazoMs = prazo ? new Date(prazo).getTime() : NaN;
  const temPrazo = Number.isFinite(prazoMs);

  if (iniciadaEm && duracaoSeg && duracaoSeg > 0) {
    const inicioMs = new Date(iniciadaEm).getTime();
    if (Number.isFinite(inicioMs)) {
      const fimDuracaoMs = inicioMs + duracaoSeg * 1000;
      if (!temPrazo || fimDuracaoMs < prazoMs) {
        return new Date(fimDuracaoMs).toISOString();
      }
    }
  }
  return temPrazo ? new Date(prazoMs).toISOString() : null;
}
