import type { Atribuicao, Turma } from "#lib/server/ensino";

const QUATORZE_DIAS_MS = 14 * 24 * 60 * 60 * 1000;

export interface ResumoDashboardProfessor {
  totalAlunos: number;
  proximasAtribuicoes: Atribuicao[];
  encerradasRecentes: Atribuicao[];
  turmasDestaque: Turma[];
}

/**
 * Indica se a atribuição está acontecendo neste momento:
 * inicio <= agora <= prazo (se inicio não estiver definido, considera aberta até o prazo).
 */
export function atividadeEmAndamentoAgora(
  a: Pick<Atribuicao, "inicio" | "prazo">,
  agora: Date = new Date(),
): boolean {
  if (!a.prazo) return false;
  const agoraMs = agora.getTime();
  const prazoMs = new Date(a.prazo).getTime();
  if (!Number.isFinite(prazoMs) || agoraMs > prazoMs) return false;
  if (a.inicio) {
    const inicioMs = new Date(a.inicio).getTime();
    if (Number.isFinite(inicioMs) && agoraMs < inicioMs) return false;
  }
  return true;
}

export function resumirDashboardProfessor(
  turmasAtivas: Turma[],
  atribuicoes: Atribuicao[],
  agora: Date = new Date(),
): ResumoDashboardProfessor {
  const agoraMs = agora.getTime();
  const turmasAtivasIds = new Set(turmasAtivas.map((t) => t.id));

  const totalAlunos = turmasAtivas.reduce(
    (acc, t) => acc + (t.total_alunos ?? 0),
    0,
  );

  // Considera apenas atribuições de turmas ativas (ou todas se não houver filtro de turma)
  const atribuicoesRelevantes = atribuicoes.filter(
    (a) => turmasAtivasIds.size === 0 || turmasAtivasIds.has(a.turma_id),
  );

  const proximasAtribuicoes = atribuicoesRelevantes
    .filter((a) => {
      if (!a.prazo) return true;
      const ms = new Date(a.prazo).getTime();
      return Number.isFinite(ms) && ms >= agoraMs;
    })
    .sort((a, b) => {
      const ma = a.prazo
        ? new Date(a.prazo).getTime()
        : Number.POSITIVE_INFINITY;
      const mb = b.prazo
        ? new Date(b.prazo).getTime()
        : Number.POSITIVE_INFINITY;
      return ma - mb;
    })
    .slice(0, 6);

  const encerradasRecentes = atribuicoesRelevantes
    .filter((a) => {
      if (!a.prazo) return false;
      const ms = new Date(a.prazo).getTime();
      return (
        Number.isFinite(ms) && ms < agoraMs && agoraMs - ms <= QUATORZE_DIAS_MS
      );
    })
    .sort((a, b) => {
      const ma = new Date(a.prazo!).getTime();
      const mb = new Date(b.prazo!).getTime();
      return mb - ma;
    })
    .slice(0, 4);

  const turmasDestaque = [...turmasAtivas]
    .sort((a, b) => {
      if (b.ano !== a.ano) return b.ano - a.ano;
      if (b.trimestre !== a.trimestre) return b.trimestre - a.trimestre;
      return b.id - a.id;
    })
    .slice(0, 6);

  return {
    totalAlunos,
    proximasAtribuicoes,
    encerradasRecentes,
    turmasDestaque,
  };
}
