// Cliente server-side do domínio de ensino (/v1/materias, /v1/periodos,
// /v1/turmas, /v1/matriculas, /v1/alunos) para os +page.server.ts dos
// portais professor/admin.
import { apiFetch } from "./api";
import { comBearer } from "./sessao";
import type { Usuario } from "#lib/tipos";

// Tipos espelhando a API (JSON em português).
export interface Materia {
  id: number;
  codigo: string;
  nome: string;
}

export interface Periodo {
  id: number;
  trimestre: number;
  ano: number;
}

export interface Professor {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
}

export interface Turma {
  id: number;
  materia: Materia;
  trimestre: number;
  ano: number;
  titulo?: string;
  total_alunos?: number;
  professor: Professor;
  encerrado_em?: string | null;
  created_at: string;
}

export interface ListaTurmas {
  total: number;
  pagina: number;
  por: number;
  turmas: Turma[];
}

export interface Aluno {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  status: string;
  convite_expirado?: boolean;
}

export interface AlunoExistenteConferencia {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  status: string;
  convite_expirado?: boolean;
  ja_matriculado: boolean;
  pode_matricular: boolean;
  motivo_bloqueio?: string;
}

export interface AlunoNovoConferencia {
  email: string;
  first_name: string;
  last_name: string;
  pode_convidar: boolean;
  motivo_pendencia?: string;
}

export interface ConferenciaMatriculas {
  existentes: AlunoExistenteConferencia[];
  novos: AlunoNovoConferencia[];
}

export interface Matricula {
  id: number;
  aluno: Aluno;
  entrada_em: string;
  saida_em?: string | null;
}

export interface ListaMatriculas {
  total: number;
  matriculas: Matricula[];
}

export interface Resultado {
  ok: boolean;
  status: number;
  body: unknown;
}

/** Extrai a mensagem do envelope único de erros da API. */
export function mensagemDaApi(
  body: unknown,
  padrao = "Erro inesperado na API.",
): string {
  const erro = (body as { erro?: { mensagem?: string } } | null)?.erro;
  return erro?.mensagem ?? padrao;
}

/** Lista de matérias de uma resposta. */
export function listaDeMaterias(r: Resultado): Materia[] {
  return (r.body as { materias?: Materia[] } | null)?.materias ?? [];
}

/** Lista de períodos de uma resposta. */
export function listaDePeriodos(r: Resultado): Periodo[] {
  return (r.body as { periodos?: Periodo[] } | null)?.periodos ?? [];
}

/** Listagem paginada de turmas de uma resposta. */
export function turmasDe(r: Resultado): ListaTurmas | null {
  return r.body as ListaTurmas | null;
}

// -----------------------------------------------------------------------

export async function listarTurmas(
  request: Request,
  token: string,
  filtros: {
    encerradas?: string;
    materia_id?: number;
    periodo_id?: number;
    pagina?: number;
  },
): Promise<Resultado> {
  const qs = new URLSearchParams();
  if (filtros.encerradas) qs.set("encerradas", filtros.encerradas);
  if (filtros.materia_id) qs.set("materia_id", String(filtros.materia_id));
  if (filtros.periodo_id) qs.set("periodo_id", String(filtros.periodo_id));
  if (filtros.pagina && filtros.pagina > 1)
    qs.set("pagina", String(filtros.pagina));
  return chamar(request, token, `/v1/turmas${param(qs)}`, { method: "GET" });
}

export async function criarTurma(
  request: Request,
  token: string,
  cad: { materia_id: number; periodo_id: number; titulo?: string },
): Promise<Resultado> {
  return chamar(request, token, "/v1/turmas", {
    method: "POST",
    body: JSON.stringify({
      materia_id: cad.materia_id,
      periodo_id: cad.periodo_id,
      titulo: cad.titulo ?? "",
    }),
  });
}

export async function verTurma(
  request: Request,
  token: string,
  id: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/turmas/${id}`, { method: "GET" });
}

export async function renomearTurma(
  request: Request,
  token: string,
  id: number,
  titulo: string,
): Promise<Resultado> {
  return chamar(request, token, `/v1/turmas/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ titulo }),
  });
}

/** Ações por turma: encerrar (POST /encerrar) ou excluir (DELETE). */
export async function acaoTurma(
  request: Request,
  token: string,
  id: number,
  acao: "encerrar" | "excluir",
): Promise<Resultado> {
  if (acao === "excluir") {
    return chamar(request, token, `/v1/turmas/${id}`, {
      method: "DELETE",
      body: "{}",
    });
  }
  return chamar(request, token, `/v1/turmas/${id}/encerrar`, {
    method: "POST",
    body: "{}",
  });
}

export async function listarMatriculas(
  request: Request,
  token: string,
  turmaID: number,
  incluirEncerradas = false,
): Promise<Resultado> {
  return chamar(
    request,
    token,
    `/v1/turmas/${turmaID}/matriculas${incluirEncerradas ? "?incluir_encerradas=true" : ""}`,
    { method: "GET" },
  );
}

export async function matricular(
  request: Request,
  token: string,
  turmaID: number,
  cad: { email: string; first_name?: string; last_name?: string },
): Promise<Resultado> {
  return chamar(request, token, `/v1/turmas/${turmaID}/matriculas`, {
    method: "POST",
    body: JSON.stringify(cad),
  });
}

export async function conferirMatriculas(
  request: Request,
  token: string,
  turmaID: number,
  alunos: { email: string; first_name?: string; last_name?: string }[],
): Promise<Resultado> {
  return chamar(request, token, `/v1/turmas/${turmaID}/matriculas/conferir`, {
    method: "POST",
    body: JSON.stringify({ alunos }),
  });
}

export async function reenviarConviteAluno(
  request: Request,
  token: string,
  turmaID: number,
  alunoID: number,
): Promise<Resultado> {
  return chamar(
    request,
    token,
    `/v1/turmas/${turmaID}/alunos/${alunoID}/reenviar-convite`,
    {
      method: "POST",
      body: "{}",
    },
  );
}

export async function encerrarMatricula(
  request: Request,
  token: string,
  id: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/matriculas/${id}`, {
    method: "DELETE",
    body: "{}",
  });
}

/** Busca de alunos (professor+staff): GET /v1/alunos?busca&pagina. */
export async function listarAlunos(
  request: Request,
  token: string,
  busca: string,
  pagina = 1,
): Promise<Resultado> {
  const qs = new URLSearchParams();
  if (busca) qs.set("busca", busca);
  if (pagina > 1) qs.set("pagina", String(pagina));
  return chamar(request, token, `/v1/alunos${param(qs)}`, { method: "GET" });
}

// --------------------------- tarefas -----------------------------------

export type TipoTarefa = "programacao" | "arquivo_submissao";

export interface ConfigTarefaArquivo {
  extensoes_permitidas: string[];
  max_bytes: number;
}

export interface ArquivoSubmissaoMeta {
  tarefa_ordem?: number;
  nome_arquivo: string;
  mime_type: string;
  tamanho_bytes: number;
  sha256: string;
  enviado_em?: string;
}

export interface Tarefa {
  id: number;
  professor_id?: number;
  nome: string;
  enunciado?: string;
  tipo?: TipoTarefa;
  config_arquivo?: ConfigTarefaArquivo | null;
  tempo_cpu_ms?: number;
  tempo_total_ms?: number;
  memoria_mb?: number;
  created_at?: string;
}

export interface Teste {
  id: number;
  tarefa_id?: number;
  stdin: string;
  stdout_esperado: string;
  publico: boolean;
}

export async function listarTarefas(
  request: Request,
  token: string,
): Promise<Resultado> {
  return chamar(request, token, "/v1/tarefas", { method: "GET" });
}

/** Lista de tarefas de uma resposta. */
export function listaDeTarefas(r: Resultado): Tarefa[] {
  return (r.body as { tarefas?: Tarefa[] } | null)?.tarefas ?? [];
}

/**
 * Extrai e valida um limite de execução a partir do FormData.
 * Se o campo não estiver presente (null), utiliza o valor padrão fornecido.
 * Se o campo estiver vazio, não numérico ou menor/igual a zero, retorna undefined (padrão global).
 */
export function extrairLimite(
  form: FormData,
  campo: string,
  padrao?: number,
): number | undefined {
  const bruto = form.get(campo);
  if (bruto === null) return padrao;
  if (String(bruto).trim() === "") return undefined;
  const n = Number(bruto);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  const v = Math.floor(n);
  return v > 0 ? v : undefined;
}

export async function criarTarefa(
  request: Request,
  token: string,
  cad: {
    nome: string;
    enunciado: string;
    tipo?: TipoTarefa;
    config_arquivo?: ConfigTarefaArquivo;
    tempo_cpu_ms?: number;
    tempo_total_ms?: number;
    memoria_mb?: number;
    testes?: { stdin: string; stdout_esperado: string; publico: boolean }[];
  },
): Promise<Resultado> {
  return chamar(request, token, "/v1/tarefas", {
    method: "POST",
    body: JSON.stringify(cad),
  });
}

export async function verTarefaBruta(
  request: Request,
  token: string,
  id: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/tarefas/${id}`, { method: "GET" });
}

/** Detalhe da tarefa: {tarefa, testes}. */
export function detalhesDoVerTarefa(r: Resultado): {
  tarefa: Tarefa | null;
  testes: Teste[];
} {
  const corpo = r.body as { tarefa?: Tarefa; testes?: Teste[] } | null;
  return { tarefa: corpo?.tarefa ?? null, testes: corpo?.testes ?? [] };
}

export async function verTarefa(
  request: Request,
  token: string,
  id: number,
): Promise<{ tarefa: Tarefa | null; testes: Teste[] }> {
  return detalhesDoVerTarefa(await verTarefaBruta(request, token, id));
}

export async function editarTarefa(
  request: Request,
  token: string,
  id: number,
  cad: {
    nome: string;
    enunciado: string;
    tipo?: TipoTarefa;
    config_arquivo?: ConfigTarefaArquivo;
    tempo_cpu_ms?: number;
    tempo_total_ms?: number;
    memoria_mb?: number;
    testes?: { stdin: string; stdout_esperado: string; publico: boolean }[];
  },
): Promise<Resultado> {
  return chamar(request, token, `/v1/tarefas/${id}`, {
    method: "PATCH",
    body: JSON.stringify(cad),
  });
}

export async function duplicarTarefa(
  request: Request,
  token: string,
  id: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/tarefas/${id}/duplicar`, {
    method: "POST",
    body: "{}",
  });
}

export async function excluirTarefa(
  request: Request,
  token: string,
  id: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/tarefas/${id}`, {
    method: "DELETE",
    body: "{}",
  });
}

// --------------------------- atividades --------------------------------

export interface Atividade {
  id: number;
  professor_id?: number;
  nome: string;
  conteudo?: unknown;
  tarefas?: TarefaAtividade[];
  bloqueada?: boolean;
  created_at?: string;
}

export interface TarefaAtividade {
  tarefa_id: number;
  ordem: number;
  valor_pts: number;
  linguagem: string;
  tarefa_nome?: string;
  tarefa_enunciado?: string;
  tarefa_tipo?: TipoTarefa;
  config_arquivo?: ConfigTarefaArquivo | null;
  tarefa_excluida?: string;
}

export async function listarAtividades(
  request: Request,
  token: string,
): Promise<Resultado> {
  return chamar(request, token, "/v1/atividades", { method: "GET" });
}

/** Lista de atividades de uma resposta (sem tarefas). */
export function listaDeAtividades(r: Resultado): Atividade[] {
  return (r.body as { atividades?: Atividade[] } | null)?.atividades ?? [];
}

/** Monta o JSON pré-hidratação (schema_version 1) a partir das tarefas
 * escolhidas pelo professor: título grande + task_default por tarefa. */
export function montarConteudo(
  nome: string,
  tarefas: { id: number; valor_pts: number; linguagem: string }[],
): unknown {
  return {
    schema_version: 1,
    components: [
      { type: "large_text", text: nome },
      ...tarefas.map((t) => ({
        type: "task_default" as const,
        id: t.id,
        value_pts: t.valor_pts,
        language: t.linguagem,
      })),
    ],
  };
}

export async function criarAtividade(
  request: Request,
  token: string,
  cad: {
    nome: string;
    conteudo: unknown;
    tarefas: {
      tarefa_id: number;
      ordem: number;
      valor_pts: number;
      linguagem: string;
    }[];
  },
): Promise<Resultado> {
  return chamar(request, token, "/v1/atividades", {
    method: "POST",
    body: JSON.stringify(cad),
  });
}

export async function editarAtividade(
  request: Request,
  token: string,
  id: number,
  cad: {
    nome: string;
    conteudo: unknown;
    tarefas: {
      tarefa_id: number;
      ordem: number;
      valor_pts: number;
      linguagem: string;
    }[];
  },
): Promise<Resultado> {
  return chamar(request, token, `/v1/atividades/${id}`, {
    method: "PATCH",
    body: JSON.stringify(cad),
  });
}

export async function duplicarAtividade(
  request: Request,
  token: string,
  id: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/atividades/${id}/duplicar`, {
    method: "POST",
    body: "{}",
  });
}

/**
 * Ver detalhado (professor+staff): corpo já decodificado em
 * {atividade, tarefas}.
 */
export async function verAtividadePorId(
  request: Request,
  token: string,
  id: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/atividades/${id}`, { method: "GET" });
}

export async function excluirAtividade(
  request: Request,
  token: string,
  id: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/atividades/${id}`, {
    method: "DELETE",
    body: "{}",
  });
}

// --------------------------- atribuições -------------------------------

export interface Atribuicao {
  id: number;
  turma_id: number;
  atividade_id: number;
  autocomplete: boolean;
  inicio?: string | null;
  prazo?: string | null;
  duracao_seg?: number | null;
  pode_atrasado: boolean;
  turma_titulo?: string;
  atividade_nome?: string;
}

export async function listarAtribuicoes(
  request: Request,
  token: string,
  filtro: { turma_id?: number; atividade_id?: number },
): Promise<Resultado> {
  const qs = new URLSearchParams();
  if (filtro.turma_id) qs.set("turma_id", String(filtro.turma_id));
  if (filtro.atividade_id) qs.set("atividade_id", String(filtro.atividade_id));
  return chamar(request, token, `/v1/atribuicoes${param(qs)}`, {
    method: "GET",
  });
}

export async function criarAtribuicao(
  request: Request,
  token: string,
  cad: {
    turma_id: number;
    atividade_id: number;
    autocomplete?: boolean;
    inicio?: string | null;
    prazo: string;
    duracao_seg?: number | null;
    pode_atrasado?: boolean;
  },
): Promise<Resultado> {
  return chamar(request, token, "/v1/atribuicoes", {
    method: "POST",
    body: JSON.stringify(cad),
  });
}

export async function verAtribuicao(
  request: Request,
  token: string,
  id: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/atribuicoes/${id}`, { method: "GET" });
}

export async function editarAtribuicao(
  request: Request,
  token: string,
  id: number,
  cad: {
    autocomplete?: boolean;
    inicio?: string | null;
    prazo?: string | null;
    duracao_seg?: number | null;
    pode_atrasado?: boolean;
  },
): Promise<Resultado> {
  return chamar(request, token, `/v1/atribuicoes/${id}`, {
    method: "PATCH",
    body: JSON.stringify(cad),
  });
}

export async function excluirAtribuicao(
  request: Request,
  token: string,
  id: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/atribuicoes/${id}`, {
    method: "DELETE",
    body: "{}",
  });
}

// --------------------- tentativa (fluxo do aluno) ----------------------

export interface VisaoAluno {
  atribuicao: {
    id: number;
    prazo?: string | null;
    pode_atrasado: boolean;
  };
  atividade: {
    id: number;
    nome: string;
    tarefas: {
      id: number;
      ordem: number;
      valor_pts: number;
      linguagem: string;
      nome: string;
      enunciado: string;
      excluida: boolean;
    }[];
  };
  tentativa?: {
    revisao: number;
    snapshot: { tasks?: { id: number; text: string }[] };
  };
}

export async function visaoAluno(
  request: Request,
  token: string,
  id: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/atribuicoes/${id}/aluno`, {
    method: "GET",
  });
}

// ---------------------- portal aluno (v1/me) ---------------------------

export interface TurmaDoAluno {
  id: number;
  titulo?: string;
  materia_codigo: string;
  materia_nome: string;
  trimestre: number;
  ano: number;
  professor: string;
  professor_email: string;
  ativa: boolean;
  created_at: string;
}

export interface AtribuicaoDoAluno {
  id: number;
  turma_id: number;
  atividade_id: number;
  autocomplete: boolean;
  inicio?: string;
  prazo?: string;
  duracao_seg?: number;
  pode_atrasado: boolean;
  materia_codigo: string;
  materia_nome?: string;
  turma_titulo?: string;
  turma_ativa: boolean;
  atividade_nome: string;
  pontuacao_maxima?: number;
  em_andamento: boolean;
  iniciada_em?: string;
  minha_revisao?: number;
  gravado_em?: string;
  entregue: boolean;
  entregue_em?: string;
  atrasada: boolean;
  submissao_id?: number;
  publicada_em?: string;
  nota_final?: number;
}

export interface ColegaTurma {
  first_name: string;
  last_name: string;
}

export interface DetalhesTurmaAluno {
  turma: TurmaDoAluno;
  colegas: ColegaTurma[];
  atribuicoes: AtribuicaoDoAluno[];
}

export async function listarMinhasTurmas(
  request: Request,
  token: string,
): Promise<Resultado> {
  return chamar(request, token, "/v1/me/turmas", { method: "GET" });
}

export async function obterMinhaTurma(
  request: Request,
  token: string,
  turmaID: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/me/turmas/${turmaID}`, { method: "GET" });
}

export async function listarMinhasAtribuicoes(
  request: Request,
  token: string,
  turmaID?: number,
): Promise<Resultado> {
  const qs = new URLSearchParams();
  if (turmaID) qs.set("turma_id", String(turmaID));
  return chamar(request, token, `/v1/me/atribuicoes${param(qs)}`, {
    method: "GET",
  });
}

/** Abre (idempotente) a tentativa — POST /atribuicoes/:id/tentativa. */
export async function abrirTentativa(
  request: Request,
  token: string,
  id: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/atribuicoes/${id}/tentativa`, {
    method: "POST",
    body: "{}",
  });
}

export async function gravarTentativa(
  request: Request,
  token: string,
  id: number,
  grav: {
    revisao: number;
    snapshot: { tasks: { id: number; text: string }[] };
  },
): Promise<Resultado> {
  return chamar(request, token, `/v1/atribuicoes/${id}/tentativa`, {
    method: "PUT",
    body: JSON.stringify(grav),
  });
}

/** Entrega final (PROJETO §Submissão): snapshot corrente da tentativa. */
export async function entregarAtividade(
  request: Request,
  token: string,
  id: number,
  observacao?: string,
): Promise<Resultado> {
  return chamar(request, token, `/v1/atribuicoes/${id}/submissao`, {
    method: "POST",
    body: JSON.stringify({ observacao: observacao ?? "" }),
  });
}

export interface Entrega {
  id: number;
  aluno_id?: number;
  aluno: string;
  aluno_email: string;
  comecou_em?: string;
  entregue_em: string;
  atrasada: boolean;
  estado?: "entregue" | "rascunho";
  pode_coletar?: boolean;
  /** Entrega feita no Monitor (espelho do /estado): sem submissão na API. */
  do_monitor?: boolean;
  correcao_status?: string;
  nota_auto?: number;
  nota_final?: number;
  confirmada?: boolean;
  publicada?: boolean;
  nota_monitor?: number;
  correcao_monitor?: string;
}

/** Entregas da atribuição (professor dono|staff). */
export async function listarEntregas(
  request: Request,
  token: string,
  id: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/atribuicoes/${id}/submissoes`, {
    method: "GET",
  });
}

export function entregasDe(r: Resultado): Entrega[] {
  return (r.body as { submissoes?: Entrega[] } | null)?.submissoes ?? [];
}

/** Excluir submissão (professor dono|staff). */
export async function excluirSubmissao(
  request: Request,
  token: string,
  submissaoID: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/submissoes/${submissaoID}`, {
    method: "DELETE",
    body: "{}",
  });
}

/** Coletar rascunho de aluno atrasado (professor dono|staff). */
export async function coletarRascunho(
  request: Request,
  token: string,
  atribuicaoID: number,
  alunoID: number,
): Promise<Resultado> {
  return chamar(
    request,
    token,
    `/v1/atribuicoes/${atribuicaoID}/coletar/${alunoID}`,
    { method: "POST", body: "{}" },
  );
}

/** Reexecutar correção no Monitor (professor dono|staff). */
export async function reexecutarMonitor(
  request: Request,
  token: string,
  atribuicaoID: number,
  alunoID: number,
): Promise<Resultado> {
  return chamar(
    request,
    token,
    `/v1/atribuicoes/${atribuicaoID}/monitor/alunos/${alunoID}/reexecutar`,
    { method: "POST", body: "{}" },
  );
}

/** Excluir submissão no Monitor (professor dono|staff). */
export async function excluirMonitor(
  request: Request,
  token: string,
  atribuicaoID: number,
  alunoID: number,
): Promise<Resultado> {
  return chamar(
    request,
    token,
    `/v1/atribuicoes/${atribuicaoID}/monitor/alunos/${alunoID}/submissao`,
    { method: "DELETE", body: "{}" },
  );
}

export interface DetalhesSubmissaoMonitor {
  submissao: {
    aluno_id: number;
    entregue_em: string;
    atrasada: boolean;
    respostas: Record<string, string>;
    arquivos?: ArquivoSubmissaoMeta[];
  };
  correcao?: {
    status: string;
    nota_auto?: number;
    concluida_em?: string;
    resultados?: {
      tarefas?: {
        ordem: number;
        veredito: string;
        nota_auto: number;
        testes: {
          ordem: number;
          status: string;
          tempo?: number;
          memoria?: number;
          privado?: boolean;
          stdout?: string;
          stderr?: string;
          compile_output?: string;
        }[];
      }[];
    };
  };
  atividade: {
    nome: string;
    tarefas: {
      ordem: number;
      nome: string;
      tipo?: TipoTarefa;
      config_arquivo?: ConfigTarefaArquivo | null;
      enunciado: string;
      linguagem: string;
      valor_pts: number;
    }[];
  };
}

/** Obter detalhes da submissão no Monitor (professor dono|staff). */
export async function obterSubmissaoMonitor(
  request: Request,
  token: string,
  atribuicaoID: number,
  alunoID: number,
): Promise<Resultado> {
  return chamar(
    request,
    token,
    `/v1/atribuicoes/${atribuicaoID}/monitor/alunos/${alunoID}/submissao`,
    { method: "GET" },
  );
}

// ------------------------- correção ------------------------------------

export interface ResultadoTeste {
  teste_id: number;
  status?: string;
  stdout?: string;
  stderr?: string;
  compile_output?: string;
  tempo?: string;
  memoria?: string;
  cpu?: string;
  stdin?: string;
  stdout_esperado?: string;
  publico: boolean;
}

export interface CorrecaoTarefa {
  id: number;
  tarefa_id: number;
  ordem?: number;
  linguagem?: string;
  tarefa_nome: string;
  tarefa_tipo?: TipoTarefa;
  config_arquivo?: ConfigTarefaArquivo | null;
  enunciado?: string;
  codigo?: string;
  arquivo?: ArquivoSubmissaoMeta | null;
  valor_pts: number;
  nota_auto?: number;
  nota_final?: number;
  feedback?: string;
  resultados: ResultadoTeste[];
}

export interface Correcao {
  id: number;
  submissao_id: number;
  status: string;
  feedback?: string;
  confirmada_em?: string;
  publicada_em?: string;
  tarefas: CorrecaoTarefa[];
}

export interface VisaoCorrecaoProfessor {
  submissao: {
    id: number;
    atribuicao_id: number;
    aluno: string;
    aluno_email: string;
    atividade_nome: string;
    entregue_em: string;
    atrasada: boolean;
  };
  correcao: Correcao | null;
}

export async function verCorrecao(
  request: Request,
  token: string,
  submissaoID: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/submissoes/${submissaoID}/correcao`, {
    method: "GET",
  });
}

export async function editarCorrecao(
  request: Request,
  token: string,
  submissaoID: number,
  cad: {
    feedback?: string;
    tarefas?: { id: number; nota_final?: number; feedback?: string }[];
  },
): Promise<Resultado> {
  return chamar(request, token, `/v1/submissoes/${submissaoID}/correcao`, {
    method: "PATCH",
    body: JSON.stringify(cad),
  });
}

/** Correção publicada da própria submissão (§Visibilidade). */
export interface VisaoCorrecaoAluno {
  publicada: boolean;
  publicada_em?: string;
  confirmada?: boolean;
  atribuicao_id?: number;
  atividade_nome?: string;
  correcao: Correcao | null;
}

/** A própria submissão do aluno: metadados + snapshot do que foi entregue. */
export interface SubmissaoAluno {
  id: number;
  atribuicao_id: number;
  aluno_id: number;
  comecou_em: string;
  entregue_em: string;
  atrasada: boolean;
  observacao?: string;
  snapshot: { tasks?: { id: number; text: string }[] };
}

/** A própria submissão do aluno (o dono lê; os demais recebem 404). */
export async function minhaSubmissao(
  request: Request,
  token: string,
  submissaoID: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/submissoes/${submissaoID}`, {
    method: "GET",
  });
}

export async function minhaCorrecao(
  request: Request,
  token: string,
  submissaoID: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/submissoes/${submissaoID}/minha`, {
    method: "GET",
  });
}

/** Publica de uma vez as correções confirmadas da atribuição. */
export async function publicarCorrecoesLote(
  request: Request,
  token: string,
  atribuicaoID: number,
): Promise<Resultado> {
  return chamar(
    request,
    token,
    `/v1/atribuicoes/${atribuicaoID}/correcoes/publicar`,
    { method: "POST", body: "{}" },
  );
}

/** Ações: confirmar | publicar | reexecutar. */
export async function acaoCorrecao(
  request: Request,
  token: string,
  submissaoID: number,
  acao: "confirmar" | "publicar" | "reexecutar",
): Promise<Resultado> {
  return chamar(
    request,
    token,
    `/v1/submissoes/${submissaoID}/correcao/${acao}`,
    { method: "POST", body: "{}" },
  );
}

// ------------------ Execução de teste (§ modalidade) -------------------

export interface ResultadoExec {
  teste_id: number;
  publico: boolean;
  status?: string;
  stdout?: string;
  stderr?: string;
  compile_output?: string;
  tempo?: string;
  memoria?: string;
  cpu?: string;
}

/** Aluno testa (§Execução de teste): código do editor, testes públicos. */
export async function testarTarefa(
  request: Request,
  token: string,
  atribuicaoID: number,
  cad: { tarefa_id: number; codigo: string },
): Promise<Resultado> {
  return chamar(request, token, `/v1/atribuicoes/${atribuicaoID}/testar`, {
    method: "POST",
    body: JSON.stringify(cad),
  });
}

/** Histórico do aluno nos últimos 7 dias (todas ou por atribuição). */
export async function historicoTestes(
  request: Request,
  token: string,
  atribuicaoID?: number,
): Promise<Resultado> {
  const qs = new URLSearchParams();
  if (atribuicaoID) qs.set("atribuicao_id", String(atribuicaoID));
  return chamar(request, token, `/v1/me/testes${param(qs)}`, { method: "GET" });
}

export interface Execucao {
  id: number;
  atribuicao_id: number;
  tarefa_id: number;
  atividade_nome?: string;
  linguagem: string;
  resultados?: ResultadoExec[];
  criado_em: string;
}

export function execucoesDe(r: Resultado): Execucao[] {
  return (r.body as { execucoes?: Execucao[] } | null)?.execucoes ?? [];
}

/** Professor: testar no banco (linguagem livre, sem histórico). */
export async function testarTarefaProfessor(
  request: Request,
  token: string,
  tarefaID: number,
  cad: { linguagem: string; codigo: string },
): Promise<Resultado> {
  return chamar(request, token, `/v1/tarefas/${tarefaID}/testar`, {
    method: "POST",
    body: JSON.stringify(cad),
  });
}

// ------------------------- matérias e períodos -------------------------

export async function listarMaterias(
  request: Request,
  token: string,
): Promise<Resultado> {
  return chamar(request, token, "/v1/materias", { method: "GET" });
}

export async function criarMateria(
  request: Request,
  token: string,
  cad: { codigo: string; nome: string },
): Promise<Resultado> {
  return chamar(request, token, "/v1/materias", {
    method: "POST",
    body: JSON.stringify(cad),
  });
}

export async function editarMateria(
  request: Request,
  token: string,
  id: number,
  cad: { codigo: string; nome: string },
): Promise<Resultado> {
  return chamar(request, token, `/v1/materias/${id}`, {
    method: "PATCH",
    body: JSON.stringify(cad),
  });
}

export async function excluirMateria(
  request: Request,
  token: string,
  id: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/materias/${id}`, {
    method: "DELETE",
    body: "{}",
  });
}

export async function listarPeriodos(
  request: Request,
  token: string,
): Promise<Resultado> {
  return chamar(request, token, "/v1/periodos", { method: "GET" });
}

export async function criarPeriodo(
  request: Request,
  token: string,
  cad: { trimestre: number; ano: number },
): Promise<Resultado> {
  return chamar(request, token, "/v1/periodos", {
    method: "POST",
    body: JSON.stringify(cad),
  });
}

/** Ações de período: excluir. */
export async function acaoPeriodo(
  request: Request,
  token: string,
  id: number,
  _acao: "excluir",
): Promise<Resultado> {
  return chamar(request, token, `/v1/periodos/${id}`, {
    method: "DELETE",
    body: "{}",
  });
}

// -----------------------------------------------------------------------

function param(qs: URLSearchParams): string {
  return qs.size ? `?${qs.toString()}` : "";
}

/** Chamada comum: tolerante a falha de rede (ver Resultado). */
async function chamar(
  request: Request,
  token: string,
  path: string,
  init: { method: string; body?: string },
): Promise<Resultado> {
  let res: Response;
  try {
    res = await apiFetch(path, request, {
      method: init.method,
      headers: comBearer(token),
      ...(init.body !== undefined ? { body: init.body } : {}),
    });
  } catch {
    return { ok: false, status: 502, body: null };
  }
  let body: unknown = null;
  if (res.status !== 204) {
    try {
      body = await res.json();
    } catch {
      body = null;
    }
  }
  return { ok: res.ok, status: res.status, body };
}

// ------------------------------ Analytics ------------------------------

export interface AtribuicaoAnalyticsItem {
  atribuicao_id: number;
  atividade_nome: string;
  prazo?: string;
  total_entregas: number;
  taxa_entrega: number;
  total_atrasos: number;
  taxa_atraso: number;
  nota_media?: number;
  nota_mediana?: number;
  tempo_medio_seg?: number;
}

export interface TurmaAnalytics {
  turma_id: number;
  total_matriculados: number;
  atribuicoes: AtribuicaoAnalyticsItem[];
}

export interface VereditoCount {
  status: string;
  contagem: number;
}

export interface TarefaAtribuicaoAnalytics {
  tarefa_id: number;
  tarefa_nome: string;
  ordem: number;
  valor_pts: number;
  total_avaliadas: number;
  taxa_acerto: number;
  nota_media?: number;
  vereditos_comuns: VereditoCount[];
}

export interface AtribuicaoAnalytics {
  atribuicao_id: number;
  atividade_nome: string;
  tarefas: TarefaAtribuicaoAnalytics[];
}

export interface AlunoAtribuicaoLinhaTempo {
  atribuicao_id: number;
  atividade_nome: string;
  prazo?: string;
  estado: string;
  entregue_em?: string;
  atrasada: boolean;
  tempo_gasto_seg?: number;
  nota_publicada?: number;
}

export interface AlunoTurmaAnalytics {
  aluno_id: number;
  nome_completo: string;
  email: string;
  atribuicoes: AlunoAtribuicaoLinhaTempo[];
}

export interface TarefaAnalytics {
  tarefa_id: number;
  nome: string;
  linguagem: string;
  total_atividades: number;
  total_atribuicoes: number;
  total_submissoes_avaliadas: number;
  taxa_acerto_geral: number;
  nota_media_geral?: number;
}

export interface AdminMetricas {
  usuarios_por_cargo: Record<string, number>;
  usuarios_por_status: Record<string, number>;
  total_turmas_ativas: number;
  submissoes_por_status: Record<string, number>;
  fila_judge0: Record<string, number>;
  falhas_ultimos_7_dias: number;
}

export async function obterAnalyticsTurma(
  request: Request,
  token: string,
  turmaID: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/turmas/${turmaID}/analytics`, {
    method: "GET",
  });
}

export async function obterAnalyticsAtribuicao(
  request: Request,
  token: string,
  atribuicaoID: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/atribuicoes/${atribuicaoID}/analytics`, {
    method: "GET",
  });
}

export async function obterAnalyticsAlunoTurma(
  request: Request,
  token: string,
  turmaID: number,
  alunoID: number,
): Promise<Resultado> {
  return chamar(
    request,
    token,
    `/v1/turmas/${turmaID}/alunos/${alunoID}/analytics`,
    { method: "GET" },
  );
}

export async function obterAnalyticsTarefa(
  request: Request,
  token: string,
  tarefaID: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/tarefas/${tarefaID}/analytics`, {
    method: "GET",
  });
}

export async function obterAdminMetricas(
  request: Request,
  token: string,
): Promise<Resultado> {
  return chamar(request, token, `/v1/admin/metricas`, { method: "GET" });
}

// ------------------ Dashboard em tempo real da atividade ----------------

export interface DashboardAlunoItem {
  aluno_id: number;
  nome: string;
  email: string;
  estado: "pendente" | "aberta" | "entregue";
  iniciada_em?: string | null;
  revisao?: number;
  tarefas_respondidas: number;
  total_tarefas: number;
  ultimo_autosave_em?: string | null;
  prazo_efetivo?: string | null;
  entregue_em?: string | null;
  atrasada?: boolean;
  submissao_id?: number | null;
  correcao_status?: string;
  nota_auto?: number | null;
  nota_final?: number | null;
  publicada?: boolean;
  do_monitor?: boolean;
}

export interface DashboardAtividade {
  atribuicao: {
    id: number;
    turma_id: number;
    turma_titulo: string;
    materia_codigo: string;
    materia_nome: string;
    atividade_id: number;
    atividade_nome: string;
    inicio?: string | null;
    prazo?: string | null;
    duracao_seg?: number | null;
    pode_atrasado: boolean;
    total_tarefas: number;
    pontuacao_maxima: number;
    monitor_ativo: boolean;
  };
  resumo: {
    total_alunos: number;
    nao_iniciaram: number;
    em_andamento: number;
    entregues: number;
    atrasadas: number;
    corrigidas: number;
  };
  alunos: DashboardAlunoItem[];
  fila: {
    origem: "monitor" | "api";
    agendados: number;
    executando: number;
    falhou_5m: number;
    idade_mais_antigo_seg: number;
    correcoes_pendentes: number;
    correcoes_executando: number;
    ultima_execucao_em?: string | null;
  };
  saude: {
    monitor_status: "ok" | "indisponivel" | "desligado";
    monitor_latencia_ms?: number;
    monitor_erro?: string;
    judge0_status: "ok" | "alerta" | "desligado";
    judge0_detalhe: string;
    atualizado_em: string;
  };
}

export interface TentativaAlunoMonitor {
  monitor_id?: string;
  atribuicao_api_id: number;
  aluno_api_id: number;
  aberta_em: string;
  fim_real?: string;
  revisao: number;
  respostas: Record<string, string>;
  arquivos?: Record<string, ArquivoSubmissaoMeta>;
  atividade: {
    nome: string;
    tarefas: {
      ordem: number;
      tarefa_api_id?: number;
      nome: string;
      enunciado: string;
      tipo?: TipoTarefa;
      config_arquivo?: ConfigTarefaArquivo | null;
      linguagem: string;
      valor_pts: number;
    }[];
  };
}

export async function obterDashboardAtividade(
  request: Request,
  token: string,
  atribuicaoID: number,
): Promise<Resultado> {
  return chamar(request, token, `/v1/atribuicoes/${atribuicaoID}/dashboard`, {
    method: "GET",
  });
}

export async function obterTentativaAlunoMonitor(
  request: Request,
  token: string,
  atribuicaoID: number,
  alunoID: number,
): Promise<Resultado> {
  return chamar(
    request,
    token,
    `/v1/atribuicoes/${atribuicaoID}/monitor/alunos/${alunoID}/tentativa`,
    { method: "GET" },
  );
}

/** Guarda de tipos reexportada para o portal professor. */
export type { Usuario };
