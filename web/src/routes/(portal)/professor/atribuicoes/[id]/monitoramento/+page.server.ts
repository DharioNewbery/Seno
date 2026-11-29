import { redirect } from "@sveltejs/kit";
import {
  mensagemDaApi,
  obterDashboardAtividade,
  type DashboardAtividade,
} from "#lib/server/ensino";
import { tokenDaSessao } from "#lib/server/sessao";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({
  locals,
  cookies,
  request,
  params,
}) => {
  if (!locals.usuario) redirect(303, "/");
  const token = tokenDaSessao(cookies);
  const id = Number(params.id);
  if (!Number.isInteger(id) || id < 1) redirect(303, "/professor");

  try {
    const r = await obterDashboardAtividade(request, token, id);
    if (r.status === 401 || r.status === 403) redirect(303, "/");
    if (r.status === 404) redirect(303, "/professor");
    return {
      id,
      dashboard: r.ok ? (r.body as DashboardAtividade) : null,
      erro: r.ok ? null : mensagemDaApi(r.body),
    };
  } catch {
    return {
      id,
      dashboard: null as DashboardAtividade | null,
      erro: "Sem comunicação com a API.",
    };
  }
};
