<script lang="ts">
  import { enhance } from "$app/forms";
  import { tick } from "svelte";
  import type { PageProps } from "./$types";
  import {
    calcularTotalPontos,
    chaveRascunhoAtividade,
    reordenarItens,
    rotuloTipoTarefa,
    serializarItensParaSalvar,
    snapshotEstadoAtividade,
    validarRascunhoAtividade,
    type ItemTarefaAtividade,
    type TipoTarefaEditor,
  } from "#lib/atividade-editor";
  import { filtrarTarefas, paginar } from "#lib/atividade-workspace";

  let { data, form }: PageProps = $props();

  const atividade = $derived(data.atividade);
  const bloqueada = $derived(Boolean(atividade?.bloqueada));

  let atividadeCarregadaId = $state<number | null>(null);
  let salvando = $state(false);

  let nome = $state("");
  let itens = $state<ItemTarefaAtividade[]>([]);
  let seqNova = $state(1);
  let snapshotBase = $state("");

  // Edição inline do nome da atividade na sidebar
  let editandoNomeAtividade = $state(false);

  // Edição inline de título ou enunciado de uma tarefa nova
  let editandoCampo = $state<{
    chave: string;
    campo: "nome" | "enunciado";
  } | null>(null);

  // Formulários ocultos para ações confirmadas via popup
  let formDuplicar = $state<HTMLFormElement | null>(null);
  let formExcluir = $state<HTMLFormElement | null>(null);

  // Popup de confirmação antes de ações que perdem progresso
  let modalConfirmacao = $state<{
    titulo: string;
    mensagem: string;
    textoConfirmar: string;
    perigo?: boolean;
    aoConfirmar: () => void;
  } | null>(null);

  // Destaque temporário ao clicar em uma tarefa na barra lateral
  let tarefaDestacada = $state<string | null>(null);
  let timerDestaque: number | null = null;

  // Modal "Adicionar tarefa existente"
  let modalExistenteAberto = $state(false);
  let buscaModal = $state("");
  let paginaModal = $state(1);
  let selecionadasModal = $state<number[]>([]);
  const porPagina = 8;

  // Drag-and-drop na barra lateral esquerda
  let draggingIndex = $state<number | null>(null);
  let dropTargetIndex = $state<number | null>(null);

  const totalPontos = $derived(calcularTotalPontos(itens));
  const tarefasJSON = $derived(serializarItensParaSalvar(itens));
  const snapshotAtual = $derived(snapshotEstadoAtividade(nome, itens));
  const modificada = $derived(
    atividadeCarregadaId === data.id &&
      snapshotBase !== "" &&
      snapshotAtual !== snapshotBase,
  );

  const tarefasBanco = $derived(data.tarefas ?? []);
  const tarefasFiltradas = $derived(filtrarTarefas(tarefasBanco, buscaModal));
  const paginacao = $derived(
    paginar(tarefasFiltradas, paginaModal, porPagina),
  );

  function lerRascunho(id: number) {
    if (typeof window === "undefined") return null;
    try {
      const bruto = window.localStorage.getItem(chaveRascunhoAtividade(id));
      if (!bruto) return null;
      return validarRascunhoAtividade(JSON.parse(bruto));
    } catch {
      return null;
    }
  }

  function salvarRascunho(id: number) {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        chaveRascunhoAtividade(id),
        JSON.stringify({ nome, itens, seqNova }),
      );
    } catch {
      // Ignora erro de cota/modo privado no armazenamento local.
    }
  }

  function limparRascunho(id: number) {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(chaveRascunhoAtividade(id));
    } catch {
      // Ignora erro de armazenamento local.
    }
  }

  function hidratarDaAtividade(ignorarRascunho = false) {
    if (!atividade) return;
    const nomeServidor = atividade.nome ?? "";
    const lista = atividade.tarefas ?? [];
    const itensServidor: ItemTarefaAtividade[] = lista.map((t) => {
      const refBanco = tarefasBanco.find((x) => x.id === t.tarefa_id);
      const tipo: TipoTarefaEditor =
        (t.tarefa_tipo ?? refBanco?.tipo) === "arquivo_submissao"
          ? "arquivo_submissao"
          : "programacao";
      return {
        chave: `banco-${t.tarefa_id}`,
        tarefa_id: t.tarefa_id,
        doBanco: true,
        nome: t.tarefa_nome ?? refBanco?.nome ?? `Tarefa #${t.tarefa_id}`,
        enunciado: t.tarefa_enunciado ?? refBanco?.enunciado ?? "",
        tipo,
        valor_pts: t.valor_pts ?? 0,
        linguagem: tipo === "arquivo_submissao" ? "" : (t.linguagem || "python"),
      };
    });

    snapshotBase = snapshotEstadoAtividade(nomeServidor, itensServidor);

    const rascunho =
      !ignorarRascunho && !bloqueada ? lerRascunho(data.id) : null;
    if (rascunho) {
      nome = rascunho.nome;
      itens = rascunho.itens;
      seqNova = rascunho.seqNova;
    } else {
      nome = nomeServidor;
      itens = itensServidor;
      seqNova = 1;
    }

    editandoNomeAtividade = false;
    editandoCampo = null;
    modalConfirmacao = null;
    atividadeCarregadaId = data.id;
  }

  $effect(() => {
    if (!atividade) return;
    if (atividadeCarregadaId !== data.id) {
      hidratarDaAtividade(false);
    }
  });

  // Persiste rascunho localmente enquanto houver modificações não salvas
  $effect(() => {
    if (atividadeCarregadaId !== data.id || bloqueada) return;
    void snapshotAtual;
    if (modificada) {
      salvarRascunho(data.id);
    } else {
      limparRascunho(data.id);
    }
  });

  function solicitarCancelar() {
    if (!modificada) return;
    modalConfirmacao = {
      titulo: "Descartar alterações?",
      mensagem:
        "Você tem alterações não salvas. Ao cancelar, todo o progresso de edição será perdido.",
      textoConfirmar: "Descartar alterações",
      perigo: true,
      aoConfirmar: () => {
        limparRascunho(data.id);
        hidratarDaAtividade(true);
      },
    };
  }

  function solicitarDuplicar() {
    if (!modificada) {
      limparRascunho(data.id);
      formDuplicar?.requestSubmit();
      return;
    }
    modalConfirmacao = {
      titulo: "Duplicar sem salvar?",
      mensagem:
        "Existem alterações não salvas nesta atividade. Se continuar, o progresso de edição atual será perdido e a cópia usará a última versão salva.",
      textoConfirmar: "Duplicar e perder alterações",
      perigo: true,
      aoConfirmar: () => {
        modalConfirmacao = null;
        limparRascunho(data.id);
        formDuplicar?.requestSubmit();
      },
    };
  }

  function solicitarExcluir() {
    modalConfirmacao = {
      titulo: "Excluir atividade?",
      mensagem: modificada
        ? "Existem alterações não salvas e todo o progresso de edição será perdido. Deseja excluir definitivamente esta atividade?"
        : "Deseja excluir definitivamente esta atividade? Esta ação não pode ser desfeita.",
      textoConfirmar: "Excluir",
      perigo: true,
      aoConfirmar: () => {
        modalConfirmacao = null;
        limparRascunho(data.id);
        formExcluir?.requestSubmit();
      },
    };
  }

  function focar(node: { focus: () => void; select?: () => void; tagName?: string }) {
    node.focus();
    if (node.tagName === "INPUT" && node.select) {
      node.select();
    }
  }

  function ajustarAlturaTextarea(node: {
    style: { height: string };
    scrollHeight: number;
  }) {
    node.style.height = "auto";
    node.style.height = `${node.scrollHeight}px`;
  }

  function autoExpandir(node: {
    style: { height: string };
    scrollHeight: number;
  }) {
    ajustarAlturaTextarea(node);
  }

  // ---- Nome da atividade (sidebar) ----
  function iniciarEdicaoNomeAtividade() {
    if (bloqueada) return;
    editandoNomeAtividade = true;
  }

  function finalizarEdicaoNomeAtividade() {
    editandoNomeAtividade = false;
  }

  // ---- Tarefas inline ----
  async function criarTarefaNova() {
    if (bloqueada) return;
    const chave = `nova-${seqNova++}`;
    itens = [
      ...itens,
      {
        chave,
        tarefa_id: null,
        doBanco: false,
        nome: "",
        enunciado: "",
        tipo: "programacao",
        valor_pts: 10,
        linguagem: "python",
      },
    ];
    editandoCampo = { chave, campo: "nome" };
    await tick();
    document
      .getElementById(`tarefa-${chave}`)
      ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function iniciarEdicaoCampo(
    item: ItemTarefaAtividade,
    campo: "nome" | "enunciado",
  ) {
    if (bloqueada || item.doBanco) return;
    editandoCampo = { chave: item.chave, campo };
  }

  function finalizarEdicaoCampo() {
    editandoCampo = null;
  }

  function alterarTipoTarefa(item: ItemTarefaAtividade, novoTipo: TipoTarefaEditor) {
    if (bloqueada || item.doBanco) return;
    item.tipo = novoTipo;
    if (novoTipo === "arquivo_submissao") {
      item.linguagem = "";
    } else if (!["python", "c", "cpp"].includes(item.linguagem)) {
      item.linguagem = "python";
    }
  }

  function removerTarefa(index: number) {
    if (bloqueada) return;
    const removida = itens[index];
    itens = itens.filter((_, i) => i !== index);
    if (removida && editandoCampo?.chave === removida.chave) {
      editandoCampo = null;
    }
  }

  async function rolarParaTarefa(chave: string) {
    document
      .getElementById(`tarefa-${chave}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });

    if (timerDestaque) {
      window.clearTimeout(timerDestaque);
      timerDestaque = null;
    }
    tarefaDestacada = null;
    await tick();
    tarefaDestacada = chave;
    timerDestaque = window.setTimeout(() => {
      tarefaDestacada = null;
      timerDestaque = null;
    }, 1500);
  }

  // ---- Modal "Adicionar tarefa existente" ----
  function abrirModalExistente() {
    if (bloqueada) return;
    modalExistenteAberto = true;
    buscaModal = "";
    paginaModal = 1;
    selecionadasModal = [];
  }

  function fecharModalExistente() {
    modalExistenteAberto = false;
    selecionadasModal = [];
  }

  function toggleSelecaoModal(id: number) {
    if (selecionadasModal.includes(id)) {
      selecionadasModal = selecionadasModal.filter((x) => x !== id);
    } else {
      selecionadasModal = [...selecionadasModal, id];
    }
  }

  function confirmarAdicionarExistentes() {
    const idsExistentes = new Set(
      itens.map((i) => i.tarefa_id).filter((id): id is number => id != null),
    );
    const novos: ItemTarefaAtividade[] = [];
    for (const id of selecionadasModal) {
      if (idsExistentes.has(id)) continue;
      const t = tarefasBanco.find((x) => x.id === id);
      if (!t) continue;
      const tipo: TipoTarefaEditor =
        t.tipo === "arquivo_submissao" ? "arquivo_submissao" : "programacao";
      novos.push({
        chave: `banco-${t.id}`,
        tarefa_id: t.id,
        doBanco: true,
        nome: t.nome,
        enunciado: t.enunciado ?? "",
        tipo,
        valor_pts: 10,
        linguagem: tipo === "arquivo_submissao" ? "" : "python",
      });
    }
    if (novos.length > 0) {
      itens = [...itens, ...novos];
    }
    fecharModalExistente();
  }

  // ---- Drag & Drop na barra lateral esquerda ----
  function onDragStartSidebar(e: DragEvent, index: number) {
    if (bloqueada) return;
    draggingIndex = index;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", String(index));
    }
  }

  function onDragOverSidebarItem(e: DragEvent, index: number) {
    if (bloqueada || draggingIndex === null) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement | null;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const offsetY = e.clientY - rect.top;
    dropTargetIndex = offsetY < rect.height / 2 ? index : index + 1;
  }

  function onDragOverSidebarLista(e: DragEvent) {
    if (bloqueada || draggingIndex === null) return;
    e.preventDefault();
    if (dropTargetIndex === null) {
      dropTargetIndex = itens.length;
    }
  }

  function onDropSidebar(e: DragEvent) {
    if (bloqueada || draggingIndex === null) return;
    e.preventDefault();
    e.stopPropagation();
    const target = dropTargetIndex ?? itens.length;
    itens = reordenarItens(itens, draggingIndex, target);
    onDragEndSidebar();
  }

  function onDragEndSidebar() {
    draggingIndex = null;
    dropTargetIndex = null;
  }

  function labelLinguagem(l: string): string {
    switch (l) {
      case "python":
        return "Python";
      case "c":
        return "C";
      case "cpp":
        return "C++";
      default:
        return l;
    }
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === "Escape") {
      if (modalConfirmacao) {
        modalConfirmacao = null;
      } else if (modalExistenteAberto) {
        fecharModalExistente();
      }
    }
  }}
/>

{#if data.erro}
  <p class="aviso erro" role="alert">{data.erro}</p>
{:else if atividade}
  <div class="editor-atividade">
    <!-- Barra lateral esquerda -->
    <aside class="sidebar" aria-label="Resumo e ordem das tarefas">
      <div class="sidebar-fixa">
        <!-- 1. Nome da atividade + status de salvamento alinhado à direita -->
        <div class="bloco-titulo">
          <div class="titulo-linha">
            <div class="titulo-wrap">
              {#if editandoNomeAtividade && !bloqueada}
                <input
                  type="text"
                  class="input-titulo-sidebar"
                  bind:value={nome}
                  maxlength="128"
                  placeholder="Nome da atividade"
                  use:focar
                  onblur={finalizarEdicaoNomeAtividade}
                  onkeydown={(e) => {
                    if (e.key === "Enter" || e.key === "Escape") {
                      e.preventDefault();
                      finalizarEdicaoNomeAtividade();
                    }
                  }}
                />
              {:else if !bloqueada}
                <button
                  type="button"
                  class="titulo-sidebar editavel"
                  onclick={iniciarEdicaoNomeAtividade}
                  title="Clique para editar o nome"
                >
                  {nome || "Sem título"}
                </button>
              {:else}
                <h1 class="titulo-sidebar">{nome || "Sem título"}</h1>
              {/if}
            </div>

            {#if !bloqueada}
              <span
                class="status-salvamento"
                class:nao-salvo={modificada}
                class:salvo={!modificada}
                aria-live="polite"
              >
                {#if modificada}
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="9" />
                    <line x1="12" y1="8" x2="12" y2="12.5" />
                    <circle cx="12" cy="16" r="0.8" fill="currentColor" stroke="none" />
                  </svg>
                  <span>Não salvo</span>
                {:else}
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="9" />
                    <polyline points="8.5 12.5 11 15 15.5 9.5" />
                  </svg>
                  <span>Salvo</span>
                {/if}
              </span>
            {/if}
          </div>

          {#if bloqueada}
            <p class="nota-bloqueio">Em uso · Somente leitura</p>
          {/if}
        </div>

        <!-- 2. Lista de todas as tarefas na ordem (drag-and-drop para reordenar) -->
        <div
          class="sidebar-tarefas"
          role="list"
          aria-label="Ordem das tarefas"
          ondragover={onDragOverSidebarLista}
          ondrop={onDropSidebar}
        >
          {#if itens.length === 0}
            <p class="sidebar-vazio">Nenhuma tarefa ainda.</p>
          {:else}
            {#each itens as item, i (item.chave)}
              {#if dropTargetIndex === i}
                <div class="indicador-drop" role="presentation"></div>
              {/if}

              <div
                class="sidebar-item"
                class:arrastando={draggingIndex === i}
                class:arrastavel={!bloqueada}
                role="listitem"
                draggable={!bloqueada}
                ondragstart={(e) => onDragStartSidebar(e, i)}
                ondragover={(e) => onDragOverSidebarItem(e, i)}
                ondragend={onDragEndSidebar}
              >
                {#if !bloqueada}
                  <span class="puxador" aria-hidden="true" title="Arraste para reordenar">⋮⋮</span>
                {/if}
                <button
                  type="button"
                  class="sidebar-item-btn"
                  onclick={() => rolarParaTarefa(item.chave)}
                >
                  <span class="sidebar-ordem">{i + 1}.</span>
                  <span class="sidebar-nome">{item.nome.trim() || "Nova tarefa"}</span>
                </button>
                <span class="sidebar-pts">{item.valor_pts}</span>
              </div>

              {#if i === itens.length - 1 && dropTargetIndex === itens.length}
                <div class="indicador-drop" role="presentation"></div>
              {/if}
            {/each}
          {/if}
        </div>

        <!-- 3. Pontuação máxima alinhada com as pontuações individuais -->
        <div class="pontuacao-maxima">
          <span class="rotulo-ptos">Pontuação máxima</span>
          <strong class="valor-ptos">{totalPontos}</strong>
        </div>

        <!-- Ações da atividade -->
        <div class="sidebar-acoes">
          {#if !bloqueada}
            <form
              method="POST"
              action="?/salvar"
              use:enhance={() => {
                salvando = true;
                return async ({ result, update }) => {
                  if (result.type === "success") {
                    limparRascunho(data.id);
                  }
                  await update({ reset: false });
                  await tick();
                  salvando = false;
                  if (result.type === "success") {
                    hidratarDaAtividade(true);
                  }
                };
              }}
            >
              <input type="hidden" name="nome" value={nome} />
              <input type="hidden" name="tarefas" value={tarefasJSON} />
              <button
                type="submit"
                class="nova btn-salvar"
                disabled={salvando || !modificada || itens.length === 0}
              >
                {salvando ? "Salvando..." : "Salvar atividade"}
              </button>
            </form>

            <button
              type="button"
              class="btn-secundario btn-cancelar-sidebar"
              disabled={salvando || !modificada}
              onclick={solicitarCancelar}
            >
              Cancelar
            </button>
          {/if}

          <div class="acoes-secundarias">
            <form method="POST" action="?/duplicar" bind:this={formDuplicar} hidden></form>
            <button type="button" class="acao-texto" onclick={solicitarDuplicar}>
              Duplicar
            </button>

            {#if !bloqueada}
              <form method="POST" action="?/excluir" bind:this={formExcluir} hidden></form>
              <button
                type="button"
                class="acao-texto perigo"
                onclick={solicitarExcluir}
              >
                Excluir
              </button>
            {/if}
          </div>
        </div>
      </div>
    </aside>

    <!-- Área principal no meio -->
    <section class="principal" aria-label="Tarefas da atividade">
      {#if form?.erro}
        <p class="aviso erro" role="alert">{form.erro}</p>
      {/if}
      {#if bloqueada}
        <p class="aviso" role="status">
          Esta atividade já foi aberta por um aluno e está em modo somente leitura. Utilize
          <strong>Duplicar</strong> para criar uma cópia editável.
        </p>
      {/if}

      {#if !bloqueada}
        <div class="barra-topo-lista">
          <button type="button" class="nova" onclick={criarTarefaNova}>
            Criar tarefa nova
          </button>
          <button
            type="button"
            class="btn-secundario"
            onclick={abrirModalExistente}
          >
            Adicionar tarefa existente
          </button>
        </div>
      {/if}

      {#if itens.length === 0}
        <div class="lista-vazia">
          <p class="vazio-titulo">Nenhuma tarefa nesta atividade</p>
          <p class="dica">
            Crie uma tarefa nova diretamente aqui ou adicione uma tarefa existente do banco.
          </p>
        </div>
      {:else}
        <div class="lista-tarefas" role="list">
          {#each itens as item, i (item.chave)}
            {@const editandoNome =
              editandoCampo?.chave === item.chave &&
              editandoCampo.campo === "nome"}
            {@const editandoEnunciado =
              editandoCampo?.chave === item.chave &&
              editandoCampo.campo === "enunciado"}

            <article
              id={`tarefa-${item.chave}`}
              class="tarefa-bloco"
              class:destacada={tarefaDestacada === item.chave}
              role="listitem"
            >
              <!-- Linha 1: TÍTULO | TIPO (+ controles sutis) -->
              <div class="tarefa-cabecalho">
                <div class="tarefa-titulo-grupo">
                  {#if editandoNome && !item.doBanco && !bloqueada}
                    <input
                      type="text"
                      class="input-inline-titulo"
                      bind:value={item.nome}
                      maxlength="128"
                      placeholder="Título da tarefa"
                      use:focar
                      onblur={finalizarEdicaoCampo}
                      onkeydown={(e) => {
                        if (e.key === "Enter" || e.key === "Escape") {
                          e.preventDefault();
                          finalizarEdicaoCampo();
                        }
                      }}
                    />
                  {:else if !item.doBanco && !bloqueada}
                    <button
                      type="button"
                      class="titulo-texto editavel"
                      class:placeholder={!item.nome.trim()}
                      onclick={() => iniciarEdicaoCampo(item, "nome")}
                      title="Clique para editar o título"
                    >
                      {item.nome.trim() || "Sem título"}
                    </button>
                  {:else}
                    <h2 class="titulo-texto">{item.nome}</h2>
                  {/if}

                  {#if item.doBanco}
                    <span
                      class="icone-cadeado"
                      title="Tarefa do banco de tarefas. Não pode ser editada aqui"
                      aria-label="Tarefa do banco de tarefas. Não pode ser editada aqui"
                      data-tooltip="Tarefa do banco de tarefas. Não pode ser editada aqui"
                    >
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        aria-hidden="true"
                      >
                        <rect x="4" y="11" width="16" height="10" rx="2" />
                        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                      </svg>
                    </span>
                  {/if}

                  <span class="separador-pipe" aria-hidden="true">|</span>

                  {#if !item.doBanco && !bloqueada}
                    <select
                      class="select-inline-tipo"
                      aria-label="Tipo da tarefa"
                      value={item.tipo}
                      onchange={(e) =>
                        alterarTipoTarefa(
                          item,
                          e.currentTarget.value as TipoTarefaEditor,
                        )}
                    >
                      <option value="programacao">Programação</option>
                      <option value="arquivo_submissao">Submissão de arquivo</option>
                    </select>
                  {:else}
                    <span class="tipo-texto">{rotuloTipoTarefa(item.tipo)}</span>
                  {/if}
                </div>

                <div class="tarefa-meta">
                  {#if item.tipo !== "arquivo_submissao"}
                    {#if !bloqueada}
                      <select
                        class="select-meta"
                        aria-label="Linguagem permitida"
                        bind:value={item.linguagem}
                      >
                        <option value="python">Python</option>
                        <option value="c">C</option>
                        <option value="cpp">C++</option>
                      </select>
                    {:else}
                      <span class="meta-texto">{labelLinguagem(item.linguagem)}</span>
                    {/if}
                  {/if}

                  {#if !bloqueada}
                    <label class="campo-pts-inline">
                      <input
                        type="number"
                        class="input-pts"
                        min="0"
                        step="1"
                        bind:value={item.valor_pts}
                        aria-label="Pontos da tarefa"
                      />
                      <span>pts</span>
                    </label>

                    <button
                      type="button"
                      class="btn-remover"
                      title="Remover tarefa da atividade"
                      aria-label="Remover tarefa da atividade"
                      onclick={() => removerTarefa(i)}
                    >
                      ✕
                    </button>
                  {:else}
                    <span class="meta-texto">{item.valor_pts} pts</span>
                  {/if}
                </div>
              </div>

              <!-- Linha 2: ENUNCIADO -->
              <div class="tarefa-enunciado-area">
                {#if editandoEnunciado && !item.doBanco && !bloqueada}
                  <textarea
                    class="textarea-inline-enunciado"
                    rows="5"
                    bind:value={item.enunciado}
                    placeholder="Escreva o enunciado da tarefa..."
                    use:focar
                    use:autoExpandir
                    oninput={(e) => ajustarAlturaTextarea(e.currentTarget)}
                    onblur={finalizarEdicaoCampo}
                    onkeydown={(e) => {
                      if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
                        e.preventDefault();
                        finalizarEdicaoCampo();
                      }
                    }}
                  ></textarea>
                {:else if !item.doBanco && !bloqueada}
                  <button
                    type="button"
                    class="enunciado-texto editavel"
                    class:placeholder={!item.enunciado.trim()}
                    onclick={() => iniciarEdicaoCampo(item, "enunciado")}
                    title="Clique para editar o enunciado"
                  >
                    {item.enunciado.trim() || "Clique para adicionar o enunciado..."}
                  </button>
                {:else}
                  <p class="enunciado-texto">
                    {item.enunciado.trim() || "Sem enunciado."}
                  </p>
                {/if}
              </div>
            </article>
          {/each}
        </div>
      {/if}
    </section>
  </div>
{/if}

<!-- Modal: Adicionar tarefa existente -->
{#if modalExistenteAberto}
  <div
    class="modal-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) fecharModalExistente();
    }}
  >
    <div
      class="modal-janela"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-existente-titulo"
    >
      <div class="modal-cabecalho">
        <h3 id="modal-existente-titulo">Adicionar tarefa existente</h3>
        <button
          type="button"
          class="btn-fechar"
          onclick={fecharModalExistente}
          aria-label="Fechar"
        >
          ✕
        </button>
      </div>

      <input
        type="search"
        placeholder="Buscar por nome ou ID..."
        bind:value={buscaModal}
        oninput={() => {
          paginaModal = 1;
        }}
      />

      <div class="modal-lista">
        {#each paginacao.itens as t (t.id)}
          {@const jaNaAtividade = itens.some((item) => item.tarefa_id === t.id)}
          {@const marcada = selecionadasModal.includes(t.id)}
          <label
            class="modal-item"
            class:selecionado={marcada}
            class:desabilitado={jaNaAtividade}
          >
            <input
              type="checkbox"
              checked={marcada}
              disabled={jaNaAtividade}
              onchange={() => toggleSelecaoModal(t.id)}
            />
            <span class="modal-item-nome">{t.nome}</span>
            <span class="modal-item-tipo">{rotuloTipoTarefa(t.tipo)}</span>
            {#if jaNaAtividade}
              <span class="modal-item-status">Já adicionada</span>
            {/if}
          </label>
        {:else}
          <p class="dica">Nenhuma tarefa encontrada.</p>
        {/each}
      </div>

      {#if paginacao.totalPaginas > 1}
        <div class="modal-paginacao">
          <button
            type="button"
            class="btn-secundario-sm"
            disabled={paginacao.paginaAtual <= 1}
            onclick={() => (paginaModal = paginacao.paginaAtual - 1)}
          >
            ← Anterior
          </button>
          <span class="meta">
            Página {paginacao.paginaAtual} de {paginacao.totalPaginas}
          </span>
          <button
            type="button"
            class="btn-secundario-sm"
            disabled={paginacao.paginaAtual >= paginacao.totalPaginas}
            onclick={() => (paginaModal = paginacao.paginaAtual + 1)}
          >
            Próxima →
          </button>
        </div>
      {/if}

      <div class="modal-rodape">
        <button
          type="button"
          class="btn-secundario"
          onclick={fecharModalExistente}
        >
          Cancelar
        </button>
        <button
          type="button"
          class="nova"
          disabled={selecionadasModal.length === 0}
          onclick={confirmarAdicionarExistentes}
        >
          Adicionar{selecionadasModal.length > 0 ? ` (${selecionadasModal.length})` : ""}
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- Popup de confirmação para ações que perdem progresso -->
{#if modalConfirmacao}
  <div
    class="modal-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) modalConfirmacao = null;
    }}
  >
    <div
      class="modal-janela modal-confirmacao"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="modal-confirmacao-titulo"
      aria-describedby="modal-confirmacao-msg"
    >
      <div class="modal-cabecalho">
        <h3 id="modal-confirmacao-titulo">{modalConfirmacao.titulo}</h3>
        <button
          type="button"
          class="btn-fechar"
          onclick={() => (modalConfirmacao = null)}
          aria-label="Fechar"
        >
          ✕
        </button>
      </div>

      <p id="modal-confirmacao-msg" class="modal-confirmacao-msg">
        {modalConfirmacao.mensagem}
      </p>

      <div class="modal-rodape">
        <button
          type="button"
          class="btn-secundario"
          onclick={() => (modalConfirmacao = null)}
        >
          Voltar
        </button>
        <button
          type="button"
          class={modalConfirmacao.perigo ? "btn-perigo-modal" : "nova"}
          onclick={() => modalConfirmacao?.aoConfirmar()}
        >
          {modalConfirmacao.textoConfirmar}
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .editor-atividade {
    display: grid;
    grid-template-columns: 280px minmax(0, 1fr);
    gap: 1.5rem;
    align-items: start;
  }

  /* ---- Sidebar esquerda ---- */
  .sidebar {
    min-width: 0;
  }

  .sidebar-fixa {
    position: sticky;
    top: 5.25rem;
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
    background: var(--seno-white);
    border: 1px solid var(--seno-line);
    border-radius: var(--raio-lg);
    padding: 1.25rem;
  }

  .bloco-titulo {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .titulo-linha {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.6rem;
  }

  .titulo-wrap {
    flex: 1;
    min-width: 0;
  }

  .titulo-sidebar {
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    font-family: inherit;
    font-size: 1.35rem;
    font-weight: 600;
    line-height: 1.25;
    color: var(--seno-blue-900);
    text-align: left;
    word-break: break-word;
  }

  .titulo-sidebar.editavel {
    cursor: text;
    border-radius: var(--raio-sm);
    transition: color 0.12s;
  }

  .titulo-sidebar.editavel:hover {
    color: var(--seno-blue-600);
  }

  .input-titulo-sidebar {
    width: 100%;
    padding: 0.2rem 0.35rem;
    margin: -0.2rem -0.35rem;
    font-size: 1.35rem;
    font-weight: 600;
    line-height: 1.25;
    color: var(--seno-blue-900);
    background: var(--seno-white);
    min-height: auto;
  }

  .status-salvamento {
    display: inline-flex;
    align-items: center;
    gap: 0.28rem;
    font-size: 0.76rem;
    font-weight: 500;
    line-height: 1;
    white-space: nowrap;
    flex-shrink: 0;
    margin-top: 0.35rem;
  }

  .status-salvamento.salvo {
    color: var(--seno-green);
  }

  .status-salvamento.nao-salvo {
    color: var(--seno-amber);
  }

  .pontuacao-maxima {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.9rem;
    color: var(--seno-gray-700);
  }

  .rotulo-ptos {
    color: var(--seno-gray-500);
  }

  .valor-ptos {
    font-weight: 600;
    color: var(--seno-gray-900);
    text-align: right;
  }

  .nota-bloqueio {
    margin: 0.2rem 0 0;
    font-size: 0.8rem;
    font-weight: 500;
    color: var(--seno-amber);
  }

  /* Lista de tarefas na sidebar */
  .sidebar-tarefas {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .sidebar-vazio {
    margin: 0;
    font-size: 0.86rem;
    color: var(--seno-gray-500);
  }

  .sidebar-item {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.35rem 0.4rem;
    margin: 0 -0.4rem;
    border-radius: var(--raio-sm);
    transition: background-color 0.12s, opacity 0.12s;
  }

  .sidebar-item:hover {
    background: rgba(15, 23, 42, 0.04);
  }

  .sidebar-item.arrastavel {
    cursor: grab;
  }

  .sidebar-item.arrastavel:active {
    cursor: grabbing;
  }

  .sidebar-item.arrastando {
    opacity: 0.4;
  }

  .puxador {
    color: var(--seno-gray-300);
    font-size: 0.85rem;
    line-height: 1;
    user-select: none;
    flex-shrink: 0;
    transition: color 0.12s;
  }

  .sidebar-item:hover .puxador {
    color: var(--seno-gray-500);
  }

  .sidebar-item-btn {
    display: flex;
    align-items: baseline;
    gap: 0.35rem;
    flex: 1;
    min-width: 0;
    padding: 0;
    border: none;
    background: transparent;
    font-family: inherit;
    font-size: 0.88rem;
    color: var(--seno-gray-700);
    text-align: left;
    cursor: pointer;
  }

  .sidebar-item-btn:hover {
    color: var(--seno-blue-700);
  }

  .sidebar-ordem {
    color: var(--seno-gray-500);
    font-size: 0.8rem;
    flex-shrink: 0;
  }

  .sidebar-nome {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sidebar-pts {
    font-size: 0.78rem;
    color: var(--seno-gray-500);
    flex-shrink: 0;
  }

  .indicador-drop {
    height: 2px;
    background: var(--seno-blue-500);
    border-radius: var(--raio-pill);
    margin: 0.1rem 0;
  }

  /* Ações da sidebar */
  .sidebar-acoes {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .btn-salvar {
    width: 100%;
    padding: 0.55rem 1rem;
  }

  .btn-salvar:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .btn-cancelar-sidebar {
    width: 100%;
    padding: 0.5rem 1rem;
  }

  .btn-cancelar-sidebar:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .acoes-secundarias {
    display: flex;
    align-items: center;
    gap: 1rem;
    flex-wrap: wrap;
    padding-top: 0.25rem;
  }

  .acao-texto {
    padding: 0;
    border: none;
    background: transparent;
    font-family: inherit;
    font-size: 0.84rem;
    font-weight: 500;
    color: var(--seno-gray-500);
    cursor: pointer;
  }

  .acao-texto:hover {
    color: var(--seno-gray-900);
    text-decoration: underline;
  }

  .acao-texto.perigo {
    color: var(--seno-red);
  }

  /* ---- Área principal ---- */
  .principal {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2rem;
    background: var(--seno-white);
    border: 1px solid var(--seno-line);
    border-radius: var(--raio-lg);
    padding: 1.5rem;
  }

  .barra-topo-lista {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    flex-wrap: wrap;
  }

  .btn-secundario {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: var(--seno-white);
    color: var(--seno-gray-700);
    border: 1px solid var(--seno-gray-300);
    border-radius: var(--raio-md);
    padding: 0.45rem 0.9rem;
    font-family: inherit;
    font-size: 0.9rem;
    font-weight: 500;
    line-height: 1.4;
    cursor: pointer;
    transition:
      background-color 0.12s,
      border-color 0.12s;
  }

  .btn-secundario:hover {
    background: var(--seno-gray-50);
    border-color: var(--seno-gray-500);
  }

  .btn-secundario-sm {
    background: var(--seno-white);
    color: var(--seno-gray-700);
    border: 1px solid var(--seno-gray-300);
    border-radius: var(--raio-md);
    padding: 0.3rem 0.7rem;
    font-family: inherit;
    font-size: 0.82rem;
    font-weight: 500;
    cursor: pointer;
  }

  .btn-secundario-sm:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .lista-vazia {
    padding: 2.5rem 0;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .vazio-titulo {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 600;
    color: var(--seno-gray-700);
  }

  /* Lista de tarefas (sem containers, separadas por espaçamento) */
  .lista-tarefas {
    display: flex;
    flex-direction: column;
    gap: 2.75rem;
  }

  .tarefa-bloco {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    scroll-margin-top: 5.5rem;
    padding: 0.6rem 0.85rem;
    margin: -0.6rem -0.85rem;
    border-radius: var(--raio-md);
  }

  .tarefa-bloco.destacada {
    animation: destacar-tarefa 1.5s ease-out;
  }

  @keyframes destacar-tarefa {
    0% {
      background: var(--seno-blue-100);
    }
    40% {
      background: var(--seno-blue-100);
    }
    100% {
      background: transparent;
    }
  }

  .tarefa-cabecalho {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
  }

  .tarefa-titulo-grupo {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    flex-wrap: wrap;
    min-width: 0;
    flex: 1 1 280px;
  }

  .titulo-texto {
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    font-family: inherit;
    font-size: 1.12rem;
    font-weight: 600;
    line-height: 1.3;
    color: var(--seno-gray-900);
    text-align: left;
    word-break: break-word;
  }

  .titulo-texto.editavel {
    cursor: text;
    border-radius: var(--raio-sm);
    transition: color 0.12s;
  }

  .titulo-texto.editavel:hover {
    color: var(--seno-blue-700);
  }

  .titulo-texto.placeholder {
    color: var(--seno-gray-500);
    font-weight: 500;
  }

  .input-inline-titulo {
    font-size: 1.12rem;
    font-weight: 600;
    line-height: 1.3;
    padding: 0.2rem 0.45rem;
    min-height: auto;
    min-width: 14rem;
    flex: 1 1 14rem;
    max-width: 28rem;
  }

  .separador-pipe {
    color: var(--seno-gray-300);
    user-select: none;
  }

  .tipo-texto {
    font-size: 0.86rem;
    font-weight: 500;
    color: var(--seno-gray-500);
    white-space: nowrap;
  }

  .select-inline-tipo {
    padding: 0.15rem 0.4rem;
    min-height: auto;
    font-size: 0.86rem;
    font-weight: 500;
    color: var(--seno-gray-700);
    background: transparent;
    border-color: transparent;
    border-radius: var(--raio-sm);
    cursor: pointer;
  }

  .select-inline-tipo:hover,
  .select-inline-tipo:focus {
    background: var(--seno-white);
    border-color: var(--seno-gray-300);
  }

  /* Ícone de cadeado com tooltip */
  .icone-cadeado {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--seno-gray-500);
    cursor: help;
    flex-shrink: 0;
  }

  .icone-cadeado::after {
    content: attr(data-tooltip);
    position: absolute;
    bottom: calc(100% + 6px);
    left: 50%;
    transform: translateX(-50%);
    padding: 0.35rem 0.6rem;
    background: var(--seno-gray-900);
    color: var(--seno-white);
    font-size: 0.76rem;
    font-weight: 500;
    line-height: 1.35;
    white-space: nowrap;
    border-radius: var(--raio-sm);
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.12s ease;
    z-index: 30;
  }

  .icone-cadeado:hover::after,
  .icone-cadeado:focus-visible::after {
    opacity: 1;
  }

  /* Controles sutis de pontuação, linguagem e remoção */
  .tarefa-meta {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    flex-shrink: 0;
  }

  .select-meta {
    padding: 0.18rem 0.45rem;
    min-height: auto;
    font-size: 0.82rem;
    color: var(--seno-gray-700);
    background: transparent;
    border-color: transparent;
    border-radius: var(--raio-sm);
    cursor: pointer;
  }

  .select-meta:hover,
  .select-meta:focus {
    background: var(--seno-white);
    border-color: var(--seno-gray-300);
  }

  .campo-pts-inline {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.82rem;
    color: var(--seno-gray-500);
  }

  .input-pts {
    width: 3.6rem;
    padding: 0.18rem 0.35rem;
    min-height: auto;
    font-size: 0.84rem;
    text-align: right;
    background: transparent;
    border-color: transparent;
    border-radius: var(--raio-sm);
  }

  .input-pts:hover,
  .input-pts:focus {
    background: var(--seno-white);
    border-color: var(--seno-gray-300);
  }

  .meta-texto {
    font-size: 0.84rem;
    color: var(--seno-gray-500);
  }

  .btn-remover {
    padding: 0.15rem 0.35rem;
    border: none;
    background: transparent;
    color: var(--seno-gray-500);
    font-size: 0.85rem;
    border-radius: var(--raio-sm);
    cursor: pointer;
    line-height: 1;
  }

  .btn-remover:hover {
    color: var(--seno-red);
    background: var(--seno-red-50);
  }

  /* Enunciado */
  .tarefa-enunciado-area {
    display: flex;
    flex-direction: column;
  }

  .enunciado-texto {
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    font-family: inherit;
    font-size: 0.95rem;
    line-height: 1.6;
    color: var(--seno-gray-700);
    white-space: pre-wrap;
    word-break: break-word;
    text-align: left;
  }

  .enunciado-texto.editavel {
    cursor: text;
    border-radius: var(--raio-sm);
    transition: color 0.12s;
  }

  .enunciado-texto.editavel:hover {
    color: var(--seno-gray-900);
  }

  .enunciado-texto.placeholder {
    color: var(--seno-gray-500);
    font-style: italic;
  }

  .textarea-inline-enunciado {
    width: 100%;
    font-size: 0.95rem;
    line-height: 1.6;
    min-height: calc(5 * 1.6em + 1.1rem);
    overflow-y: hidden;
    resize: none;
  }

  /* ---- Modal de adicionar tarefa existente ---- */
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(15, 23, 42, 0.45);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    z-index: 60;
  }

  .modal-janela {
    width: 100%;
    max-width: 34rem;
    max-height: 85vh;
    background: var(--seno-white);
    border: 1px solid var(--seno-gray-200);
    border-radius: var(--raio-lg);
    padding: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
    box-shadow: 0 18px 40px rgba(15, 23, 42, 0.2);
  }

  .modal-cabecalho {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .modal-cabecalho h3 {
    margin: 0;
  }

  .btn-fechar {
    background: transparent;
    border: none;
    color: var(--seno-gray-500);
    font-size: 1rem;
    cursor: pointer;
    padding: 0.2rem 0.4rem;
  }

  .modal-lista {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    overflow-y: auto;
    max-height: 22rem;
  }

  .modal-item {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.55rem 0.7rem;
    border-radius: var(--raio-md);
    cursor: pointer;
    transition: background-color 0.12s;
  }

  .modal-item:hover:not(.desabilitado) {
    background: var(--seno-gray-50);
  }

  .modal-item.selecionado {
    background: var(--seno-blue-100);
  }

  .modal-item.desabilitado {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .modal-item-nome {
    flex: 1;
    min-width: 0;
    font-size: 0.92rem;
    font-weight: 500;
    color: var(--seno-gray-900);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .modal-item-tipo {
    font-size: 0.78rem;
    color: var(--seno-gray-500);
    white-space: nowrap;
  }

  .modal-item-status {
    font-size: 0.75rem;
    color: var(--seno-gray-500);
    white-space: nowrap;
  }

  .modal-paginacao {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .modal-rodape {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 0.55rem;
  }

  .modal-confirmacao {
    max-width: 27rem;
  }

  .modal-confirmacao-msg {
    margin: 0;
    font-size: 0.92rem;
    line-height: 1.5;
    color: var(--seno-gray-700);
  }

  .btn-perigo-modal {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: var(--seno-red);
    color: var(--seno-white);
    border: none;
    border-radius: var(--raio-md);
    padding: 0.45rem 0.9rem;
    font-family: inherit;
    font-size: 0.9rem;
    font-weight: 600;
    line-height: 1.4;
    cursor: pointer;
    transition: background-color 0.12s;
  }

  .btn-perigo-modal:hover {
    background: var(--seno-red-700);
  }

  @media (max-width: 860px) {
    .editor-atividade {
      grid-template-columns: 1fr;
      gap: 1.25rem;
    }

    .sidebar-fixa {
      position: static;
    }
  }
</style>
