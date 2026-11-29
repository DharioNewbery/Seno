import { json, type RequestHandler } from "@sveltejs/kit";
import { obterTentativaAlunoMonitor } from "#lib/server/ensino";
import { tokenDaSessao } from "#lib/server/sessao";

export const GET: RequestHandler = async ({ cookies, request, params }) => {
  const token = tokenDaSessao(cookies);
  if (!token) {
    return json(
      { erro: { codigo: "NAO_AUTENTICADO", mensagem: "Sessão encerrada." } },
      { status: 401 },
    );
  }
  const id = Number(params.id);
  const alunoId = Number(params.aluno_id);
  if (
    !Number.isInteger(id) ||
    id < 1 ||
    !Number.isInteger(alunoId) ||
    alunoId < 1
  ) {
    return json(
      { erro: { codigo: "VALIDACAO", mensagem: "Parâmetros inválidos." } },
      { status: 400 },
    );
  }
  try {
    const r = await obterTentativaAlunoMonitor(request, token, id, alunoId);
    return json(r.body ?? {}, { status: r.status || 500 });
  } catch {
    return json(
      {
        erro: {
          codigo: "INDISPONIVEL",
          mensagem: "Sem comunicação com a API.",
        },
      },
      { status: 503 },
    );
  }
};
