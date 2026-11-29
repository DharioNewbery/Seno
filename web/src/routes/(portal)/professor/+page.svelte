<script lang="ts">
  import { dataHora, prazoRelativo } from "#lib/formato";
  import {
    atividadeEmAndamentoAgora,
    resumirDashboardProfessor,
  } from "#lib/professor-dashboard";
  import {
    formatarQuantidadeAlunos,
    tituloCardTurma,
  } from "#lib/turmas-professor";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();

  const resumo = $derived(
    resumirDashboardProfessor(data.turmasAtivas, data.atribuicoes),
  );

  const proximoPrazo = $derived(resumo.proximasAtribuicoes[0] ?? null);
  const relProximoPrazo = $derived(
    proximoPrazo?.prazo ? prazoRelativo(proximoPrazo.prazo) : null,
  );
</script>

<section class="prof-dashboard">
  {#if data.erro}
    <p class="aviso erro" role="alert">{data.erro}</p>
  {/if}

  <header class="cabecalho">
    <div>
      <h1>Olá, {data.usuario.first_name}</h1>
      <p class="sub">Visão geral das suas turmas, prazos e banco de questões.</p>
    </div>
  </header>

  <!-- Faixa de métricas principais -->
  <div class="destaques">
    <a class="destaque" href="/professor/turmas">
      <span class="rotulo">Turmas ativas</span>
      <strong class="valor">{data.totalTurmasAtivas}</strong>
      <span class="nota">{formatarQuantidadeAlunos(resumo.totalAlunos)} no total</span>
    </a>

    <div class="destaque">
      <span class="rotulo">Atribuições em aberto</span>
      <strong class="valor">{resumo.proximasAtribuicoes.length}</strong>
      <span class="nota">
        {#if relProximoPrazo}
          Próximo prazo: {relProximoPrazo.rotulo.toLowerCase()}
        {:else if proximoPrazo}
          Sem prazo definido
        {:else}
          Nenhum prazo em aberto
        {/if}
      </span>
    </div>

    <a class="destaque" href="/professor/atividades">
      <span class="rotulo">Atividades</span>
      <strong class="valor">{data.totalAtividades}</strong>
      <span class="nota">
        {data.atividadesEmUso} {data.atividadesEmUso === 1 ? "em uso" : "em uso"}
      </span>
    </a>

    <a class="destaque" href="/professor/tarefas">
      <span class="rotulo">Tarefas</span>
      <strong class="valor">{data.totalTarefas}</strong>
      <span class="nota">no banco de questões</span>
    </a>
  </div>

  <!-- Grade principal: Prazos + Turmas ativas -->
  <div class="paineis">
    <!-- Painel esquerdo: Próximos prazos e encerradas recentemente -->
    <section class="painel" aria-label="Prazos e entregas">
      <div class="painel-topo">
        <h2>Próximos prazos</h2>
      </div>

      {#if resumo.proximasAtribuicoes.length > 0}
        <ul class="linhas">
          {#each resumo.proximasAtribuicoes as a (a.id)}
            {@const rel = a.prazo ? prazoRelativo(a.prazo) : null}
            {@const emCurso = atividadeEmAndamentoAgora(a)}
            <li class="linha-row">
              <a class="linha-link" href={`/professor/atribuicoes/${a.id}/entregas`}>
                <div class="linha-principal">
                  <strong class="linha-titulo">
                    {a.atividade_nome || `Atividade #${a.atividade_id}`}
                  </strong>
                  <span class="linha-sub">
                    {a.turma_titulo || `Turma #${a.turma_id}`}
                  </span>
                </div>
                <div class="linha-direita">
                  <span class="linha-data">
                    {a.prazo ? dataHora(a.prazo) : "Sem prazo"}
                  </span>
                  {#if rel}
                    <span class="rel {rel.tom}">{rel.rotulo}</span>
                  {/if}
                </div>
              </a>
              {#if emCurso}
                <a
                  class="btn-monitorar"
                  href={`/professor/atribuicoes/${a.id}/monitoramento`}
                >
                  <span class="ponto-ao-vivo" aria-hidden="true"></span>
                  Monitorar
                </a>
              {/if}
            </li>
          {/each}
        </ul>
      {:else}
        <p class="vazio-painel">Nenhuma atribuição com prazo em aberto.</p>
      {/if}

      {#if resumo.encerradasRecentes.length > 0}
        <div class="subsecao">
          <h3>Encerradas recentemente</h3>
          <ul class="linhas">
            {#each resumo.encerradasRecentes as a (a.id)}
              <li>
                <a class="linha-link" href={`/professor/atribuicoes/${a.id}/entregas`}>
                  <div class="linha-principal">
                    <strong class="linha-titulo">
                      {a.atividade_nome || `Atividade #${a.atividade_id}`}
                    </strong>
                    <span class="linha-sub">
                      {a.turma_titulo || `Turma #${a.turma_id}`}
                    </span>
                  </div>
                  <div class="linha-direita">
                    <span class="linha-data">
                      {a.prazo ? dataHora(a.prazo) : ""}
                    </span>
                    <span class="ver-entregas">Ver entregas →</span>
                  </div>
                </a>
              </li>
            {/each}
          </ul>
        </div>
      {/if}
    </section>

    <!-- Painel direito: Turmas ativas -->
    <section class="painel" aria-label="Turmas ativas">
      <div class="painel-topo">
        <h2>Turmas ativas</h2>
        <a class="link-ver-todas" href="/professor/turmas">Ver todas →</a>
      </div>

      {#if resumo.turmasDestaque.length > 0}
        <ul class="linhas">
          {#each resumo.turmasDestaque as t (t.id)}
            <li>
              <a class="linha-link" href={`/professor/turmas/${t.id}`}>
                <div class="linha-principal">
                  <strong class="linha-titulo">{tituloCardTurma(t)}</strong>
                  <span class="linha-sub">
                    {t.materia.codigo} — {t.materia.nome} · {t.trimestre}T/{t.ano}
                  </span>
                </div>
                <span class="linha-qtd">
                  {formatarQuantidadeAlunos(t.total_alunos)}
                </span>
              </a>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="vazio-painel">Nenhuma turma ativa no momento.</p>
      {/if}
    </section>
  </div>
</section>

<style>
  .prof-dashboard {
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
  }

  .cabecalho h1 {
    margin: 0;
  }

  .sub {
    margin: 0.2rem 0 0;
    color: var(--seno-gray-500);
    font-size: 0.92rem;
  }

  /* KPIs */
  .destaques {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
    gap: 1rem;
  }

  .destaque {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    padding: 1.1rem 1.25rem;
    background: var(--seno-white);
    border: 1px solid var(--seno-line);
    border-radius: var(--raio-lg);
    text-decoration: none;
    color: inherit;
    transition: border-color 0.12s ease;
  }

  a.destaque:hover {
    border-color: var(--seno-blue-300);
    color: inherit;
  }

  .rotulo {
    color: var(--seno-gray-500);
    font-size: 0.84rem;
    font-weight: 500;
  }

  .valor {
    font-size: 2.1rem;
    line-height: 1.15;
    font-weight: 600;
    color: var(--seno-blue-900);
  }

  .nota {
    font-size: 0.82rem;
    color: var(--seno-gray-500);
  }

  /* Painéis inferiores */
  .paineis {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
    gap: 1.25rem;
    align-items: start;
  }

  .painel {
    padding: 1.25rem;
    background: var(--seno-white);
    border: 1px solid var(--seno-line);
    border-radius: var(--raio-lg);
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
    min-width: 0;
  }

  .painel-topo {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .painel h2 {
    margin: 0;
    font-size: 1rem;
    color: var(--seno-blue-900);
  }

  .link-ver-todas {
    font-size: 0.83rem;
    font-weight: 500;
    color: var(--seno-blue-700);
    text-decoration: none;
    white-space: nowrap;
  }

  .link-ver-todas:hover {
    text-decoration: underline;
  }

  .subsecao {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--seno-line);
  }

  .subsecao h3 {
    margin: 0;
    font-size: 0.88rem;
    font-weight: 600;
    color: var(--seno-gray-700);
  }

  .linhas {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .linha-link {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.85rem;
    padding: 0.55rem 0.65rem;
    margin: 0 -0.65rem;
    border-radius: var(--raio-md);
    text-decoration: none;
    color: inherit;
    transition: background-color 0.12s ease;
  }

  .linha-link:hover {
    background: var(--seno-gray-50);
    color: inherit;
  }

  .linha-principal {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    min-width: 0;
  }

  .linha-titulo {
    font-size: 0.92rem;
    font-weight: 600;
    color: var(--seno-gray-900);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .linha-link:hover .linha-titulo {
    color: var(--seno-blue-700);
  }

  .linha-sub {
    font-size: 0.8rem;
    color: var(--seno-gray-500);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .linha-direita {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.1rem;
    flex-shrink: 0;
  }

  .linha-data {
    font-size: 0.8rem;
    color: var(--seno-gray-700);
    white-space: nowrap;
  }

  .linha-qtd {
    font-size: 0.82rem;
    font-weight: 500;
    color: var(--seno-gray-500);
    white-space: nowrap;
    flex-shrink: 0;
  }

  .rel {
    font-size: 0.76rem;
    font-weight: 600;
    white-space: nowrap;
  }

  .rel.folga {
    color: var(--seno-gray-500);
  }

  .rel.breve {
    color: var(--seno-amber);
  }

  .rel.vencido {
    color: var(--seno-red);
  }

  .ver-entregas {
    font-size: 0.76rem;
    font-weight: 600;
    color: var(--seno-blue-700);
    white-space: nowrap;
  }

  .linha-row {
    display: flex;
    align-items: center;
    gap: 0.65rem;
  }

  .linha-row .linha-link {
    flex: 1;
    min-width: 0;
  }

  .btn-monitorar {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.35rem 0.7rem;
    border-radius: var(--raio-md);
    background: var(--seno-blue-600);
    color: var(--seno-white);
    font-size: 0.78rem;
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
    flex-shrink: 0;
    transition: background-color 0.12s ease;
  }

  .btn-monitorar:hover {
    background: var(--seno-blue-700);
    color: var(--seno-white);
  }

  .ponto-ao-vivo {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #86efac;
  }

  .vazio-painel {
    margin: 0;
    padding: 0.75rem 0;
    font-size: 0.88rem;
    color: var(--seno-gray-500);
  }

  @media (max-width: 860px) {
    .paineis {
      grid-template-columns: 1fr;
    }
  }
</style>
