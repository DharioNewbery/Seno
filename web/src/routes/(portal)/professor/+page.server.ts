import { redirect } from "@sveltejs/kit";
import {
  listaDeAtividades,
  listarAtividades,
  listarAtribuicoes,
  listarTarefas,
  listarTurmas,
  mensagemDaApi,
  turmasDe,
  type Atribuicao,
} from "#lib/server/ensino";
import { tokenDaSessao } from "#lib/server/sessao";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, cookies, request }) => {
  if (!locals.usuario) redirect(303, "/");
  const token = tokenDaSessao(cookies);

  try {
    const [rTurmas, rAtribuicoes, rAtividades, rTarefas] = await Promise.all([
      listarTurmas(request, token, { encerradas: "" }),
      listarAtribuicoes(request, token, {}),
      listarAtividades(request, token),
      listarTarefas(request, token),
    ]);

    if (
      rTurmas.status === 401 ||
      rAtribuicoes.status === 401 ||
      rAtividades.status === 401 ||
      rTarefas.status === 401
    ) {
      redirect(303, "/");
    }

    const dadosTurmas = rTurmas.ok ? turmasDe(rTurmas) : null;
    const turmasAtivas = dadosTurmas?.turmas ?? [];
    const totalTurmasAtivas = dadosTurmas?.total ?? turmasAtivas.length;

    const atribuicoes = rAtribuicoes.ok
      ? ((rAtribuicoes.body as { atribuicoes?: Atribuicao[] } | null)
          ?.atribuicoes ?? [])
      : [];

    const atividades = rAtividades.ok ? listaDeAtividades(rAtividades) : [];
    const totalAtividades = rAtividades.ok
      ? ((rAtividades.body as { total?: number } | null)?.total ??
        atividades.length)
      : 0;
    const atividadesEmUso = atividades.filter((a) =>
      Boolean(a.bloqueada),
    ).length;

    const totalTarefas = rTarefas.ok
      ? ((rTarefas.body as { total?: number; tarefas?: unknown[] } | null)
          ?.total ??
        (rTarefas.body as { tarefas?: unknown[] } | null)?.tarefas?.length ??
        0)
      : 0;

    const primeiroErro = !rTurmas.ok
      ? mensagemDaApi(rTurmas.body)
      : !rAtribuicoes.ok
        ? mensagemDaApi(rAtribuicoes.body)
        : !rAtividades.ok
          ? mensagemDaApi(rAtividades.body)
          : !rTarefas.ok
            ? mensagemDaApi(rTarefas.body)
            : null;

    return {
      turmasAtivas,
      totalTurmasAtivas,
      atribuicoes,
      totalAtividades,
      atividadesEmUso,
      totalTarefas,
      erro: primeiroErro,
    };
  } catch {
    return {
      turmasAtivas: [],
      totalTurmasAtivas: 0,
      atribuicoes: [] as Atribuicao[],
      totalAtividades: 0,
      atividadesEmUso: 0,
      totalTarefas: 0,
      erro: "Sem comunicação com a API.",
    };
  }
};
