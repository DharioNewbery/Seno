export type TipoTarefaEditor = "programacao" | "arquivo_submissao";

export interface ItemTarefaAtividade {
  chave: string;
  tarefa_id: number | null;
  doBanco: boolean;
  nome: string;
  enunciado: string;
  tipo: TipoTarefaEditor;
  valor_pts: number;
  linguagem: string;
}

export interface PayloadTarefaSalvar {
  nova: boolean;
  tarefa_id?: number;
  nome?: string;
  enunciado?: string;
  tipo?: TipoTarefaEditor;
  valor_pts: number;
  linguagem: string;
}

export function calcularTotalPontos(
  itens: Pick<ItemTarefaAtividade, "valor_pts">[],
): number {
  return itens.reduce((acc, item) => {
    const n = Number(item.valor_pts);
    return acc + (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  }, 0);
}

export function reordenarItens<T>(
  itens: T[],
  fromIndex: number,
  targetIndex: number,
): T[] {
  if (
    fromIndex < 0 ||
    fromIndex >= itens.length ||
    fromIndex === targetIndex
  ) {
    return itens;
  }
  const item = itens[fromIndex];
  if (item === undefined) return itens;

  const copia = [...itens];
  copia.splice(fromIndex, 1);

  let dest = targetIndex;
  if (fromIndex < targetIndex) {
    dest = targetIndex - 1;
  }
  dest = Math.max(0, Math.min(dest, copia.length));
  copia.splice(dest, 0, item);
  return copia;
}

export function serializarItensParaSalvar(
  itens: ItemTarefaAtividade[],
): string {
  const payload: PayloadTarefaSalvar[] = itens.map((item) => {
    const numPts = Number(item.valor_pts);
    const safePts =
      Number.isFinite(numPts) && numPts >= 0 ? Math.floor(numPts) : 0;
    const safeLing =
      item.tipo === "arquivo_submissao"
        ? ""
        : ["python", "c", "cpp"].includes(item.linguagem)
          ? item.linguagem
          : "python";

    if (!item.doBanco && item.tarefa_id == null) {
      return {
        nova: true,
        nome: item.nome.trim(),
        enunciado: item.enunciado.trim(),
        tipo: item.tipo,
        valor_pts: safePts,
        linguagem: safeLing,
      };
    }

    return {
      nova: false,
      tarefa_id: item.tarefa_id ?? 0,
      valor_pts: safePts,
      linguagem: safeLing,
    };
  });

  return JSON.stringify(payload);
}

export function rotuloTipoTarefa(tipo: string | undefined): string {
  return tipo === "arquivo_submissao" ? "Submissão de arquivo" : "Programação";
}

export function snapshotEstadoAtividade(
  nome: string,
  itens: ItemTarefaAtividade[],
): string {
  return JSON.stringify({
    nome,
    itens: itens.map((item) => ({
      tarefa_id: item.tarefa_id,
      doBanco: item.doBanco,
      nome: item.nome,
      enunciado: item.enunciado,
      tipo: item.tipo,
      valor_pts: Number(item.valor_pts) || 0,
      linguagem: item.tipo === "arquivo_submissao" ? "" : item.linguagem,
    })),
  });
}

export interface RascunhoAtividade {
  nome: string;
  itens: ItemTarefaAtividade[];
  seqNova: number;
}

export function chaveRascunhoAtividade(id: number): string {
  return `seno:atividade-rascunho:${id}`;
}

export function validarRascunhoAtividade(
  raw: unknown,
): RascunhoAtividade | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.nome !== "string" || !Array.isArray(obj.itens)) return null;

  const itens: ItemTarefaAtividade[] = [];
  for (const entry of obj.itens) {
    if (!entry || typeof entry !== "object") return null;
    const e = entry as Record<string, unknown>;
    if (
      typeof e.chave !== "string" ||
      typeof e.doBanco !== "boolean" ||
      typeof e.nome !== "string" ||
      typeof e.enunciado !== "string" ||
      (e.tipo !== "programacao" && e.tipo !== "arquivo_submissao") ||
      typeof e.valor_pts !== "number" ||
      typeof e.linguagem !== "string"
    ) {
      return null;
    }
    const tarefaId =
      e.tarefa_id === null
        ? null
        : typeof e.tarefa_id === "number" && Number.isInteger(e.tarefa_id)
          ? e.tarefa_id
          : undefined;
    if (tarefaId === undefined) return null;

    itens.push({
      chave: e.chave,
      tarefa_id: tarefaId,
      doBanco: e.doBanco,
      nome: e.nome,
      enunciado: e.enunciado,
      tipo: e.tipo,
      valor_pts: e.valor_pts,
      linguagem: e.linguagem,
    });
  }

  const seqNova =
    typeof obj.seqNova === "number" &&
    Number.isInteger(obj.seqNova) &&
    obj.seqNova > 0
      ? obj.seqNova
      : itens.length + 1;

  return { nome: obj.nome, itens, seqNova };
}
