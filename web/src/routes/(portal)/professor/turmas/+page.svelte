<script lang="ts">
  // Turmas do professor: listagem via ListaDados com busca, filtros por situação
  // (Ativas / Todas / Encerradas), seleção de período e matéria, e modal de criação.
  import type { ComponentProps } from "svelte";
  import { goto } from "$app/navigation";
  import ListaDados from "#lib/components/ListaDados.svelte";
  import type { Turma } from "#lib/server/ensino";
  import {
    formatarQuantidadeAlunos,
    tituloCardTurma,
  } from "#lib/turmas-professor";
  import type { PageProps } from "./$types";

  type ListaTurmasProps = ComponentProps<typeof ListaDados<Turma>>;

  let { data, form }: PageProps = $props();

  const turmasAtivas = $derived(data.turmas);
  const turmasEncerradas = $derived(data.turmasEncerradas);
  const todasTurmas = $derived([...turmasAtivas, ...turmasEncerradas]);
  const materias = $derived(data.materias);
  const periodos = $derived(data.periodos);
  const filtroMateria = $derived(data.filtroMateria);
  const filtroPeriodo = $derived(data.filtroPeriodo);
  const semPeriodos = $derived(data.semPeriodos);

  let modalCriarAberto = $state(false);

  $effect(() => {
    if (form?.erro) {
      modalCriarAberto = true;
    }
  });

  function abrirModalCriar() {
    if (semPeriodos) return;
    modalCriarAberto = true;
  }

  function fecharModalCriar() {
    modalCriarAberto = false;
  }

  const colunas: ListaTurmasProps["columns"] = [
    {
      key: "turma",
      label: "Turma",
      sortable: true,
      primary: true,
      value: (t) => tituloCardTurma(t),
      sub: (t) => `${t.materia.codigo} — ${t.materia.nome}`,
    },
    {
      key: "periodo",
      label: "Período",
      sortable: true,
      value: (t) => `${t.trimestre}T/${t.ano}`,
    },
    {
      key: "alunos",
      label: "Alunos",
      sortable: true,
      custom: true,
      value: (t) => t.total_alunos ?? 0,
    },
    {
      key: "situacao",
      label: "Situação",
      sortable: true,
      custom: true,
      value: (t) => (t.encerrado_em ? "Encerrada" : "Ativa"),
    },
  ];

  const filtros: ListaTurmasProps["filters"] = [
    {
      id: "ativas",
      label: "Ativas",
      predicate: (t) => !t.encerrado_em,
    },
    { id: "todas", label: "Todas" },
    {
      id: "encerradas",
      label: "Encerradas",
      predicate: (t) => Boolean(t.encerrado_em),
    },
  ];

  const acoes: ListaTurmasProps["actions"] = [
    {
      id: "open",
      label: "Abrir",
      onselect: (t) => goto(`/professor/turmas/${t.id}`),
    },
  ];
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === "Escape" && modalCriarAberto) fecharModalCriar();
  }}
/>

<section class="turmas">
  {#if data.erro}
    <p class="aviso erro" role="alert">{data.erro}</p>
  {/if}

  {#if semPeriodos}
    <p class="aviso" role="status">
      Nenhum período letivo cadastrado pelo administrador. Assim que um período
      for cadastrado, suas turmas aparecerão aqui.
    </p>
  {:else}
    <ListaDados
      title="Turmas"
      subtitle={`${todasTurmas.length} ${todasTurmas.length === 1 ? "turma" : "turmas"} no período`}
      columns={colunas}
      rows={todasTurmas}
      rowKey={(t) => t.id}
      filters={filtros}
      actions={acoes}
      searchPlaceholder="Buscar turma ou matéria..."
      onrowclick={(t) => goto(`/professor/turmas/${t.id}`)}
      emptyTitle="Nenhuma turma encontrada neste período"
      emptyText="Crie sua primeira turma para organizar alunos e atribuir atividades."
    >
      {#snippet header()}
        <button
          type="button"
          class="nova"
          onclick={abrirModalCriar}
          disabled={semPeriodos}
          title={semPeriodos
            ? "Cadastre um período letivo antes de criar uma turma"
            : "Criar nova turma"}
        >
          Criar turma +
        </button>
      {/snippet}

      {#snippet toolbar()}
        <form method="GET" class="filtros" aria-label="Filtrar turmas">
          <select
            name="periodo_id"
            aria-label="Período letivo"
            onchange={(e) => e.currentTarget.form?.requestSubmit()}
          >
            {#each periodos as p (p.id)}
              <option value={p.id} selected={filtroPeriodo === p.id}>
                {p.trimestre}T/{p.ano}
              </option>
            {/each}
          </select>

          <select
            name="materia_id"
            aria-label="Matéria"
            onchange={(e) => e.currentTarget.form?.requestSubmit()}
          >
            <option value="" selected={!filtroMateria}>Todas as matérias</option>
            {#each materias as m (m.id)}
              <option value={m.id} selected={filtroMateria === m.id}>
                {m.codigo} — {m.nome}
              </option>
            {/each}
          </select>
        </form>
      {/snippet}

      {#snippet cell(row, col)}
        {#if col.key === "alunos"}
          <span>{formatarQuantidadeAlunos(row.total_alunos)}</span>
        {:else if col.key === "situacao"}
          <span
            class="dl-badge"
            data-tone={row.encerrado_em ? undefined : "success"}
          >
            {row.encerrado_em ? "Encerrada" : "Ativa"}
          </span>
        {/if}
      {/snippet}
    </ListaDados>
  {/if}
</section>

{#if modalCriarAberto}
  <div
    class="modal-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) fecharModalCriar();
    }}
  >
    <div
      class="modal-card"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-criar-turma-titulo"
    >
      <div class="modal-cabeca">
        <h3 id="modal-criar-turma-titulo">Criar turma</h3>
        <button
          type="button"
          class="btn-fechar"
          onclick={fecharModalCriar}
          aria-label="Fechar janela"
        >
          ✕
        </button>
      </div>

      <form method="POST" action="?/criar" class="modal-form">
        {#if form?.erro}
          <p class="aviso erro" role="alert">{form.erro}</p>
        {/if}

        <label class="campo-modal">
          <span>Matéria</span>
          <select name="materia_id" required>
            <option
              value=""
              disabled
              selected={!form?.materia_id && !filtroMateria}
            >
              Escolha a matéria
            </option>
            {#each materias as m (m.id)}
              <option
                value={m.id}
                selected={Number(form?.materia_id || filtroMateria) === m.id}
              >
                {m.codigo} — {m.nome}
              </option>
            {/each}
          </select>
        </label>

        <label class="campo-modal">
          <span>Período letivo</span>
          <select name="periodo_id" required>
            {#each periodos as p (p.id)}
              <option
                value={p.id}
                selected={Number(form?.periodo_id || filtroPeriodo) === p.id}
              >
                {p.trimestre}T/{p.ano}
              </option>
            {/each}
          </select>
        </label>

        <label class="campo-modal">
          <span>Título (opcional)</span>
          <input
            name="titulo"
            value={form?.titulo ?? ""}
            placeholder="T1, noturna..."
          />
        </label>

        <div class="modal-acoes">
          <button
            type="button"
            class="btn-cancelar"
            onclick={fecharModalCriar}
          >
            Cancelar
          </button>
          <button
            type="submit"
            class="nova"
            disabled={materias.length === 0 || periodos.length === 0}
          >
            Criar turma
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}

<style>
  .turmas {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }

  .filtros {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .filtros select {
    min-height: 36px;
    padding: 0.35rem 0.65rem;
    font-size: 0.85rem;
  }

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

  .modal-card {
    width: 100%;
    max-width: 28rem;
    background: var(--seno-white);
    border: 1px solid var(--seno-gray-200);
    border-radius: var(--raio-lg);
    padding: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
    box-shadow: 0 18px 40px rgba(15, 23, 42, 0.2);
  }

  .modal-cabeca {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .modal-cabeca h3 {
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

  .modal-form {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }

  .campo-modal {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }

  .campo-modal span {
    font-size: 0.84rem;
    font-weight: 600;
    color: var(--seno-gray-700);
  }

  .modal-acoes {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 0.5rem;
  }

  .btn-cancelar {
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

  .btn-cancelar:hover {
    background: var(--seno-gray-50);
    border-color: var(--seno-gray-500);
  }
</style>
