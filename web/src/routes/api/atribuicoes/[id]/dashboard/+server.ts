import { json, type RequestHandler } from "@sveltejs/kit";
import { obterDashboardAtividade } from "#lib/server/ensino";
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
  if (!Number.isInteger(id) || id < 1) {
    return json(
      { erro: { codigo: "VALIDACAO", mensagem: "ID inválido." } },
      { status: 400 },
    );
  }
  try {
    const r = await obterDashboardAtividade(request, token, id);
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
