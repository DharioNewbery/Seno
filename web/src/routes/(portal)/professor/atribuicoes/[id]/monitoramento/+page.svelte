<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { goto } from "$app/navigation";
  import ListaDados from "#lib/components/ListaDados.svelte";
  import { dataHora, prazoRelativo } from "#lib/formato";
  import type {
    DashboardAlunoItem,
    DashboardAtividade,
    TentativaAlunoMonitor,
  } from "#lib/server/ensino";
  import type { PageProps } from "./$types";

  type ListaAlunosProps = ComponentProps<typeof ListaDados<DashboardAlunoItem>>;

  let { data }: PageProps = $props();

  let liveDashboard = $state<DashboardAtividade | null>(null);
  let erroPoll = $state<string | null>(null);
  let atualizando = $state(false);
  let autoRefresh = $state(true);

  const dash = $derived(liveDashboard ?? data.dashboard);
  const alunos = $derived(dash?.alunos ?? []);
  const atrib = $derived(dash?.atribuicao ?? null);
  const resumo = $derived(dash?.resumo ?? null);
  const fila = $derived(dash?.fila ?? null);
  const saude = $derived(dash?.saude ?? null);
  const relPrazo = $derived(atrib?.prazo ? prazoRelativo(atrib.prazo) : null);

  // Modal de visualização ao vivo da tentativa de um aluno
  let alunoInspecionado = $state<DashboardAlunoItem | null>(null);
  let tentativaCarregada = $state<TentativaAlunoMonitor | null>(null);
  let carregandoTentativa = $state(false);
  let erroTentativa = $state<string | null>(null);

  async function atualizarDashboard() {
    if (atualizando) return;
    atualizando = true;
    try {
      const res = await fetch(`/api/atribuicoes/${data.id}/dashboard`);
      if (res.status === 401 || res.status === 403) {
        await goto("/");
        return;
      }
      if (!res.ok) {
        erroPoll = "Não foi possível atualizar os dados em tempo real.";
        return;
      }
      liveDashboard = (await res.json()) as DashboardAtividade;
      erroPoll = null;
    } catch {
      erroPoll = "Sem comunicação com a API durante a atualização.";
    } finally {
      atualizando = false;
    }
  }

  $effect(() => {
    if (!autoRefresh) return;
    const idTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void atualizarDashboard();
      }
    }, 5000);
    return () => window.clearInterval(idTimer);
  });

  async function inspecionarAluno(al: DashboardAlunoItem) {
    if (al.estado === "entregue") {
      if (al.submissao_id) {
        await goto(`/professor/submissoes/${al.submissao_id}`);
        return;
      }
      if (al.do_monitor) {
        await goto(
          `/professor/atribuicoes/${data.id}/entregas/monitor/${al.aluno_id}`,
        );
        return;
      }
    }
    if (al.estado !== "aberta") return;

    alunoInspecionado = al;
    tentativaCarregada = null;
    erroTentativa = null;
    await carregarTentativaAluno(al.aluno_id);
  }

  async function carregarTentativaAluno(alunoId: number) {
    carregandoTentativa = true;
    erroTentativa = null;
    try {
      const res = await fetch(
        `/api/atribuicoes/${data.id}/alunos/${alunoId}/tentativa`,
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          erro?: { mensagem?: string };
        };
        erroTentativa =
          body.erro?.mensagem ?? "Não foi possível carregar o rascunho do aluno.";
        return;
      }
      tentativaCarregada = (await res.json()) as TentativaAlunoMonitor;
    } catch {
      erroTentativa = "Sem comunicação com o servidor ao consultar o rascunho.";
    } finally {
      carregandoTentativa = false;
    }
  }

  function fecharModalInspecao() {
    alunoInspecionado = null;
    tentativaCarregada = null;
    erroTentativa = null;
  }

  function rotuloEstado(al: DashboardAlunoItem): string {
    if (al.estado === "entregue") {
      return al.atrasada ? "Entregue atrasada" : "Entregue";
    }
    if (al.estado === "aberta") return "Em andamento";
    return "Não iniciou";
  }

  function tomEstado(
    al: DashboardAlunoItem,
  ): "success" | "info" | "warning" | undefined {
    if (al.estado === "entregue") {
      return al.atrasada ? "warning" : "success";
    }
    if (al.estado === "aberta") return "info";
    return undefined;
  }

  function rotuloCorrecao(al: DashboardAlunoItem): string {
    if (al.estado !== "entregue") return "—";
    if (al.publicada && al.nota_final != null) {
      return `Publicada · ${al.nota_final} pts`;
    }
    if (al.correcao_status === "executando") return "Corrigindo...";
    if (al.correcao_status === "concluida") {
      return al.nota_auto != null
        ? `Corrigida · ${al.nota_auto} pts`
        : "Corrigida";
    }
    return "Na fila / pendente";
  }

  function rotuloSaudeMonitor(s: string | undefined): string {
    if (s === "ok") return "Operacional";
    if (s === "indisponivel") return "Indisponível";
    return "Desligado";
  }

  function rotuloSaudeJudge(s: string | undefined): string {
    if (s === "ok") return "Operacional";
    if (s === "alerta") return "Atenção";
    return "Desligado";
  }

  const colunas: ListaAlunosProps["columns"] = [
    {
      key: "nome",
      label: "Aluno",
      sortable: true,
      primary: true,
      value: (al) => al.nome,
      sub: (al) => al.email,
    },
    {
      key: "estado",
      label: "Situação",
      sortable: true,
      custom: true,
      value: (al) => rotuloEstado(al),
    },
    {
      key: "progresso",
      label: "Progresso",
      sortable: true,
      custom: true,
      value: (al) => al.tarefas_respondidas,
    },
    {
      key: "horario",
      label: "Início / Entrega",
      sortable: true,
      custom: true,
      value: (al) => al.entregue_em ?? al.iniciada_em ?? "",
    },
    {
      key: "correcao",
      label: "Correção",
      sortable: true,
      value: (al) => rotuloCorrecao(al),
    },
  ];

  const filtros: ListaAlunosProps["filters"] = [
    { id: "todos", label: "Todos" },
    {
      id: "aberta",
      label: "Em andamento",
      predicate: (al) => al.estado === "aberta",
    },
    {
      id: "entregue",
      label: "Entregues",
      predicate: (al) => al.estado === "entregue",
    },
    {
      id: "pendente",
      label: "Não iniciaram",
      predicate: (al) => al.estado === "pendente",
    },
  ];

  const acoes: ListaAlunosProps["actions"] = [
    {
      id: "view",
      label: "Visualizar atividade do aluno",
      hidden: (al) => al.estado === "pendente",
      onselect: (al) => void inspecionarAluno(al),
    },
  ];
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === "Escape" && alunoInspecionado) {
      fecharModalInspecao();
    }
  }}
/>

<section class="monitoramento">
  {#if data.erro}
    <p class="aviso erro" role="alert">{data.erro}</p>
  {:else if dash && atrib && resumo && fila && saude}
    <header class="topo">
      <div class="topo-esq">
        <div class="migalha">
          <a href="/professor">Início</a>
          <span>/</span>
          <a href={`/professor/turmas/${atrib.turma_id}`}>
            {atrib.turma_titulo || `Turma #${atrib.turma_id}`}
          </a>
          <span>/</span>
          <span>Monitoramento ao vivo</span>
        </div>
        <h1>{atrib.atividade_nome}</h1>
        <p class="sub">
          {atrib.materia_codigo} — {atrib.materia_nome}
          {#if atrib.prazo}
            · Prazo: <strong>{dataHora(atrib.prazo)}</strong>
            {#if relPrazo}
              <span class="rel {relPrazo.tom}">({relPrazo.rotulo})</span>
            {/if}
          {/if}
        </p>
      </div>

      <div class="topo-acoes">
        <button
          type="button"
          class="btn-secundario"
          aria-pressed={autoRefresh}
          onclick={() => (autoRefresh = !autoRefresh)}
        >
          <span class="ponto-vivo" class:ativo={autoRefresh} aria-hidden="true"></span>
          {autoRefresh ? "Ao vivo (5s)" : "Pausado"}
        </button>
        <button
          type="button"
          class="btn-secundario"
          disabled={atualizando}
          onclick={() => void atualizarDashboard()}
        >
          {atualizando ? "Atualizando..." : "Atualizar"}
        </button>
        <a class="nova" href={`/professor/atribuicoes/${atrib.id}/entregas`}>
          Ver entregas
        </a>
      </div>
    </header>

    {#if erroPoll}
      <p class="aviso erro" role="alert">{erroPoll}</p>
    {/if}
    {#if saude.monitor_erro}
      <p class="aviso erro" role="alert">{saude.monitor_erro}</p>
    {/if}

    <!-- Saúde dos sistemas + Fila de correção automática -->
    <div class="grade-infra">
      <div class="card-infra">
        <div class="infra-topo">
          <span class="infra-rotulo">Monitor</span>
          <span
            class="dl-badge"
            data-tone={saude.monitor_status === "ok"
              ? "success"
              : saude.monitor_status === "indisponivel"
                ? "danger"
                : undefined}
          >
            {rotuloSaudeMonitor(saude.monitor_status)}
          </span>
        </div>
        <p class="infra-detalhe">
          {#if saude.monitor_status === "ok"}
            Respondendo em <strong>{saude.monitor_latencia_ms ?? 0} ms</strong>
          {:else if saude.monitor_status === "indisponivel"}
            Falha de comunicação com o serviço de prova.
          {:else}
            Realização direta via API principal.
          {/if}
        </p>
      </div>

      <div class="card-infra">
        <div class="infra-topo">
          <span class="infra-rotulo">Judge0 (Correção automática)</span>
          <span
            class="dl-badge"
            data-tone={saude.judge0_status === "ok"
              ? "success"
              : saude.judge0_status === "alerta"
                ? "warning"
                : undefined}
          >
            {rotuloSaudeJudge(saude.judge0_status)}
          </span>
        </div>
        <p class="infra-detalhe">{saude.judge0_detalhe}</p>
      </div>

      <div class="card-infra">
        <div class="infra-topo">
          <span class="infra-rotulo">Fila de correção ({fila.origem})</span>
          <span class="meta-hora">
            Atualizado às {dataHora(saude.atualizado_em).split(" ").pop()}
          </span>
        </div>
        <div class="fila-nums">
          <span>Na fila: <strong>{fila.agendados}</strong></span>
          <span>Executando: <strong>{fila.executando}</strong></span>
          <span>Correções pendentes: <strong>{fila.correcoes_pendentes + fila.correcoes_executando}</strong></span>
          <span class:alerta-texto={fila.falhou_5m > 0}>
            Falhas (5m): <strong>{fila.falhou_5m}</strong>
          </span>
        </div>
      </div>
    </div>

    <!-- Métricas de participação -->
    <div class="destaques">
      <div class="destaque">
        <span class="rotulo">Total de alunos</span>
        <strong class="valor">{resumo.total_alunos}</strong>
      </div>
      <div class="destaque">
        <span class="rotulo">Em andamento</span>
        <strong class="valor info">{resumo.em_andamento}</strong>
      </div>
      <div class="destaque">
        <span class="rotulo">Entregues</span>
        <strong class="valor sucesso">{resumo.entregues}</strong>
        {#if resumo.atrasadas > 0}
          <span class="nota">{resumo.atrasadas} atrasada(s)</span>
        {/if}
      </div>
      <div class="destaque">
        <span class="rotulo">Não iniciaram</span>
        <strong class="valor">{resumo.nao_iniciaram}</strong>
      </div>
      <div class="destaque">
        <span class="rotulo">Corrigidas</span>
        <strong class="valor">{resumo.corrigidas}</strong>
      </div>
    </div>

    <!-- Tabela ao vivo de alunos -->
    <ListaDados
      title="Progresso dos alunos"
      subtitle={`${alunos.length} ${alunos.length === 1 ? "aluno matriculado" : "alunos matriculados"} · ${atrib.total_tarefas} ${atrib.total_tarefas === 1 ? "tarefa" : "tarefas"} (${atrib.pontuacao_maxima} pts)`}
      columns={colunas}
      rows={alunos}
      rowKey={(al) => al.aluno_id}
      filters={filtros}
      actions={acoes}
      pageSize={25}
      searchPlaceholder="Buscar aluno por nome ou e-mail..."
      onrowclick={(al) => {
        if (al.estado !== "pendente") void inspecionarAluno(al);
      }}
      emptyTitle="Nenhum aluno matriculado nesta turma"
    >
      {#snippet cell(row, col)}
        {#if col.key === "estado"}
          <span class="dl-badge" data-tone={tomEstado(row)}>
            {rotuloEstado(row)}
          </span>
        {:else if col.key === "progresso"}
          {#if row.estado === "pendente"}
            <span class="meta">—</span>
          {:else}
            <div class="prog-celula">
              <strong>
                {row.tarefas_respondidas}/{row.total_tarefas || atrib.total_tarefas}
              </strong>
              {#if row.revisao && row.estado === "aberta"}
                <span class="meta">rev. {row.revisao}</span>
              {/if}
            </div>
          {/if}
        {:else if col.key === "horario"}
          {#if row.entregue_em}
            <span>Entregue {dataHora(row.entregue_em)}</span>
          {:else if row.iniciada_em}
            <span>Iniciou {dataHora(row.iniciada_em)}</span>
          {:else}
            <span class="meta">—</span>
          {/if}
        {/if}
      {/snippet}
    </ListaDados>
  {/if}
</section>

<!-- Modal de inspeção do rascunho em andamento -->
{#if alunoInspecionado}
  <div
    class="modal-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) fecharModalInspecao();
    }}
  >
    <div
      class="modal-dialog modal-largo"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-inspecao-aluno"
    >
      <div class="modal-topo">
        <div>
          <h3 id="titulo-inspecao-aluno">{alunoInspecionado.nome}</h3>
          <span class="meta">{alunoInspecionado.email} · Em andamento</span>
        </div>
        <button
          type="button"
          class="btn-fechar"
          aria-label="Fechar"
          onclick={fecharModalInspecao}
        >
          ✕
        </button>
      </div>

      {#if carregandoTentativa}
        <p class="dica">Carregando rascunho atual do aluno...</p>
      {:else if erroTentativa}
        <p class="aviso erro" role="alert">{erroTentativa}</p>
      {:else if tentativaCarregada}
        <div class="inspecao-meta">
          <span>Iniciada em <strong>{dataHora(tentativaCarregada.aberta_em)}</strong></span>
          {#if tentativaCarregada.fim_real}
            <span>· Prazo efetivo: <strong>{dataHora(tentativaCarregada.fim_real)}</strong></span>
          {/if}
          <span>· Revisão <strong>#{tentativaCarregada.revisao}</strong></span>
        </div>

        <div class="lista-respostas">
          {#each tentativaCarregada.atividade.tarefas as t (t.ordem)}
            {@const codigo = tentativaCarregada.respostas[String(t.ordem)] ?? ""}
            {@const arquivo = tentativaCarregada.arquivos?.[String(t.ordem)]}
            <div class="resposta-bloco">
              <div class="resposta-topo">
                <strong>{t.ordem}. {t.nome}</strong>
                <span class="meta">
                  {t.tipo === "arquivo_submissao"
                    ? "Submissão de arquivo"
                    : t.linguagem || "Programação"} · {t.valor_pts} pts
                </span>
              </div>

              {#if t.tipo === "arquivo_submissao"}
                {#if arquivo}
                  <p class="dica">
                    Arquivo anexado: <strong>{arquivo.nome_arquivo}</strong>
                    ({Math.max(1, Math.round(arquivo.tamanho_bytes / 1024))} KB)
                  </p>
                {:else}
                  <p class="dica">Nenhum arquivo anexado ainda.</p>
                {/if}
              {:else if codigo.trim()}
                <pre class="codigo-vivo">{codigo}</pre>
              {:else}
                <p class="dica">Sem código salvo nesta questão ainda.</p>
              {/if}
            </div>
          {/each}
        </div>
      {/if}

      <div class="modal-acoes">
        <button
          type="button"
          class="btn-secundario"
          disabled={carregandoTentativa}
          onclick={() =>
            alunoInspecionado &&
            void carregarTentativaAluno(alunoInspecionado.aluno_id)}
        >
          Atualizar rascunho
        </button>
        <button
          type="button"
          class="btn-secundario"
          onclick={fecharModalInspecao}
        >
          Fechar
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .monitoramento {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  .topo {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
  }

  .topo-esq {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    min-width: 0;
  }

  .migalha {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.82rem;
    color: var(--seno-gray-500);
    flex-wrap: wrap;
  }

  .migalha a {
    color: var(--seno-blue-700);
    text-decoration: none;
  }

  .migalha a:hover {
    text-decoration: underline;
  }

  .topo h1 {
    margin: 0;
  }

  .sub {
    margin: 0;
    font-size: 0.9rem;
    color: var(--seno-gray-500);
  }

  .topo-acoes {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    flex-wrap: wrap;
  }

  .ponto-vivo {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--seno-gray-300);
    display: inline-block;
  }

  .ponto-vivo.ativo {
    background: var(--seno-green);
  }

  .btn-secundario {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    background: var(--seno-white);
    color: var(--seno-gray-700);
    border: 1px solid var(--seno-gray-300);
    border-radius: var(--raio-md);
    padding: 0.45rem 0.85rem;
    font-family: inherit;
    font-size: 0.86rem;
    font-weight: 500;
    line-height: 1.4;
    cursor: pointer;
    transition:
      background-color 0.12s,
      border-color 0.12s;
  }

  .btn-secundario:hover:not(:disabled) {
    background: var(--seno-gray-50);
    border-color: var(--seno-gray-500);
  }

  .btn-secundario:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  /* Saúde + fila */
  .grade-infra {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
    gap: 0.9rem;
  }

  .card-infra {
    background: var(--seno-white);
    border: 1px solid var(--seno-line);
    border-radius: var(--raio-lg);
    padding: 0.95rem 1.1rem;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .infra-topo {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .infra-rotulo {
    font-size: 0.82rem;
    font-weight: 600;
    color: var(--seno-gray-700);
  }

  .infra-detalhe {
    margin: 0;
    font-size: 0.84rem;
    color: var(--seno-gray-500);
  }

  .meta-hora {
    font-size: 0.76rem;
    color: var(--seno-gray-500);
  }

  .fila-nums {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem 0.9rem;
    font-size: 0.84rem;
    color: var(--seno-gray-700);
  }

  .alerta-texto {
    color: var(--seno-red);
  }

  /* KPIs */
  .destaques {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
    gap: 0.9rem;
  }

  .destaque {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    padding: 0.95rem 1.1rem;
    background: var(--seno-white);
    border: 1px solid var(--seno-line);
    border-radius: var(--raio-lg);
  }

  .rotulo {
    color: var(--seno-gray-500);
    font-size: 0.82rem;
    font-weight: 500;
  }

  .valor {
    font-size: 1.8rem;
    line-height: 1.15;
    font-weight: 600;
    color: var(--seno-blue-900);
  }

  .valor.info {
    color: var(--seno-blue-600);
  }

  .valor.sucesso {
    color: var(--seno-green);
  }

  .nota {
    font-size: 0.78rem;
    color: var(--seno-amber);
  }

  .prog-celula {
    display: inline-flex;
    align-items: baseline;
    gap: 0.45rem;
  }

  .rel {
    font-weight: 600;
    font-size: 0.84rem;
  }

  .rel.folga {
    color: var(--seno-gray-700);
  }

  .rel.breve {
    color: var(--seno-amber);
  }

  .rel.vencido {
    color: var(--seno-red);
  }

  /* Modal */
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(15, 23, 42, 0.45);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    z-index: 100;
  }

  .modal-dialog {
    background: var(--seno-white);
    border-radius: var(--raio-lg);
    border: 1px solid var(--seno-gray-200);
    box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.15);
    width: 100%;
    max-height: 88vh;
    overflow-y: auto;
    padding: 1.35rem 1.5rem;
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .modal-largo {
    max-width: 760px;
  }

  .modal-topo {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .modal-topo h3 {
    margin: 0;
    font-size: 1.15rem;
    color: var(--seno-blue-900);
  }

  .btn-fechar {
    background: none;
    border: none;
    font-size: 1rem;
    color: var(--seno-gray-500);
    cursor: pointer;
    padding: 0.2rem 0.4rem;
  }

  .inspecao-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    font-size: 0.85rem;
    color: var(--seno-gray-700);
  }

  .lista-respostas {
    display: flex;
    flex-direction: column;
    gap: 1.15rem;
  }

  .resposta-bloco {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .resposta-topo {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .codigo-vivo {
    margin: 0;
    padding: 0.75rem 0.9rem;
    background: var(--seno-gray-50);
    border: 1px solid var(--seno-line);
    border-radius: var(--raio-md);
    font-family: var(--fonte-mono);
    font-size: 0.82rem;
    line-height: 1.5;
    overflow-x: auto;
    max-height: 18rem;
  }

  .modal-acoes {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 0.55rem;
  }
</style>
