import {
  criarTarefa,
  duplicarAtividade,
  editarAtividade,
  excluirAtividade,
  listarTarefas,
  mensagemDaApi,
  montarConteudo,
  verAtividadePorId,
  type TarefaAtividade,
  type TipoTarefa,
} from "#lib/server/ensino";
import type { PayloadTarefaSalvar } from "#lib/atividade-editor";
import { fail, redirect, type Actions } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

import { tokenDaSessao } from "#lib/server/sessao";

const EXTENSOES_PADRAO_ARQUIVO = [
  ".pdf",
  ".zip",
  ".txt",
  ".md",
  ".py",
  ".c",
  ".cpp",
  ".png",
  ".jpg",
];
const MAX_BYTES_PADRAO_ARQUIVO = 10 * 1024 * 1024;

export const load: PageServerLoad = async ({
  locals,
  cookies,
  request,
  params,
}) => {
  if (!locals.usuario) redirect(303, "/");
  const token = tokenDaSessao(cookies);
  const id = Number(params.id);
  if (!Number.isInteger(id) || id < 1) redirect(303, "/professor/atividades");
  try {
    const ra = await verAtividadePorId(request, token, id);
    if (ra.status === 401) redirect(303, "/");
    if (ra.status === 404) redirect(303, "/professor/atividades");
    const rt = await listarTarefas(request, token);
    if (rt.status === 401) redirect(303, "/");
    return {
      id,
      atividade:
        (ra.body as {
          id?: number;
          nome?: string;
          bloqueada?: boolean;
          tarefas?: TarefaAtividade[];
        } | null) ?? null,
      tarefas:
        (
          rt.body as {
            tarefas?: {
              id: number;
              nome: string;
              enunciado?: string;
              tipo?: TipoTarefa;
            }[];
          } | null
        )?.tarefas ?? [],
      erro: ra.ok ? null : mensagemDaApi(ra.body),
    };
  } catch {
    redirect(303, "/professor/atividades");
  }
};

export const actions: Actions = {
  salvar: async (evento) => {
    const token = tokenDaSessao(evento.cookies);
    if (!token) return fail(401, { erro: "Sessão encerrada." });
    const id = Number(evento.params.id);
    const form = await evento.request.formData();
    const nome = String(form.get("nome") ?? "").trim();
    if (!nome) return fail(422, { erro: "Informe o nome da atividade." });

    let itens: PayloadTarefaSalvar[];
    try {
      itens = JSON.parse(String(form.get("tarefas") ?? "[]"));
    } catch {
      return fail(422, { erro: "Lista de tarefas inválida." });
    }

    if (!Array.isArray(itens) || itens.length === 0) {
      return fail(422, {
        erro: "Adicione pelo menos uma tarefa antes de salvar a atividade.",
      });
    }

    // Validação prévia de todos os itens antes de criar qualquer tarefa nova no banco.
    for (let i = 0; i < itens.length; i++) {
      const item = itens[i];
      if (!item || !Number.isInteger(item.valor_pts) || item.valor_pts < 0) {
        return fail(422, {
          erro: `Pontuação inválida na tarefa #${i + 1}.`,
        });
      }
      if (!["python", "c", "cpp", ""].includes(item.linguagem ?? "")) {
        return fail(422, {
          erro: `Linguagem inválida na tarefa #${i + 1}.`,
        });
      }
      if (item.nova) {
        const nomeTarefa = String(item.nome ?? "").trim();
        const enunciado = String(item.enunciado ?? "").trim();
        if (!nomeTarefa) {
          return fail(422, {
            erro: `Informe o título da nova tarefa #${i + 1}.`,
          });
        }
        if (nomeTarefa.length > 128) {
          return fail(422, {
            erro: `Título da tarefa #${i + 1} excede 128 caracteres.`,
          });
        }
        if (!enunciado) {
          return fail(422, {
            erro: `Informe o enunciado da nova tarefa #${i + 1}.`,
          });
        }
      } else {
        if (!Number.isInteger(item.tarefa_id) || (item.tarefa_id ?? 0) < 1) {
          return fail(422, {
            erro: `Referência inválida na tarefa #${i + 1}.`,
          });
        }
      }
    }

    const ordemAtributos: {
      tarefa_id: number;
      ordem: number;
      valor_pts: number;
      linguagem: string;
    }[] = [];

    for (let i = 0; i < itens.length; i++) {
      const item = itens[i]!;
      let tarefaId: number;
      let linguagem = item.linguagem;

      if (item.nova) {
        const tipo: TipoTarefa =
          item.tipo === "arquivo_submissao"
            ? "arquivo_submissao"
            : "programacao";
        const rNova = await criarTarefa(evento.request, token, {
          nome: String(item.nome ?? "").trim(),
          enunciado: String(item.enunciado ?? "").trim(),
          tipo,
          ...(tipo === "arquivo_submissao"
            ? {
                config_arquivo: {
                  extensoes_permitidas: EXTENSOES_PADRAO_ARQUIVO,
                  max_bytes: MAX_BYTES_PADRAO_ARQUIVO,
                },
                testes: [],
              }
            : { testes: [] }),
        });
        if (rNova.status === 401) redirect(303, "/");
        if (!rNova.ok) {
          return fail(rNova.status || 500, {
            erro: mensagemDaApi(
              rNova.body,
              `Não foi possível salvar a nova tarefa #${i + 1}.`,
            ),
          });
        }
        const novaId = (rNova.body as { id?: number } | null)?.id;
        if (!novaId || !Number.isInteger(novaId)) {
          return fail(500, {
            erro: `Resposta inválida ao criar a tarefa #${i + 1}.`,
          });
        }
        tarefaId = novaId;
        linguagem = tipo === "arquivo_submissao" ? "" : linguagem || "python";
      } else {
        tarefaId = item.tarefa_id!;
      }

      ordemAtributos.push({
        tarefa_id: tarefaId,
        ordem: i + 1,
        valor_pts: item.valor_pts,
        linguagem,
      });
    }

    const r = await editarAtividade(evento.request, token, id, {
      nome,
      conteudo: montarConteudo(
        nome,
        ordemAtributos.map((a) => ({
          id: a.tarefa_id,
          valor_pts: a.valor_pts,
          linguagem: a.linguagem,
        })),
      ),
      tarefas: ordemAtributos,
    });
    if (r.status === 401) redirect(303, "/");
    if (!r.ok) return fail(r.status || 500, { erro: mensagemDaApi(r.body) });
    return { ok: "Atividade atualizada." };
  },
  duplicar: async (evento) => {
    const token = tokenDaSessao(evento.cookies);
    if (!token) return fail(401, { erro: "Sessão encerrada." });
    const r = await duplicarAtividade(
      evento.request,
      token,
      Number(evento.params.id),
    );
    if (r.status === 401) redirect(303, "/");
    if (r.ok) {
      redirect(
        303,
        `/professor/atividades/${(r.body as { id?: number } | null)?.id}`,
      );
    }
    return fail(r.status || 500, {
      erro: mensagemDaApi(r.body, "Não foi possível duplicar."),
    });
  },
  excluir: async (evento) => {
    const token = tokenDaSessao(evento.cookies);
    if (!token) return fail(401, { erro: "Sessão encerrada." });
    const r = await excluirAtividade(
      evento.request,
      token,
      Number(evento.params.id),
    );
    if (r.status === 401) redirect(303, "/");
    if (r.ok) redirect(303, "/professor/atividades");
    return fail(r.status || 500, {
      erro: mensagemDaApi(r.body, "Não foi possível excluir."),
    });
  },
};
