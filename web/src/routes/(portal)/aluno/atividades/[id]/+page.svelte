<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import {
    calcularPrazoEfetivo,
    calcularTotaisCorrecao,
    formatarDuracao,
  } from "#lib/correcao-aluno";
  import { dataHora, prazoRelativo } from "#lib/formato";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();

  const a = $derived(data.a);
  const visao = $derived(data.visao);
  const publicada = $derived(Boolean(a?.publicada_em || visao?.publicada));
  const cor = $derived(visao?.publicada ? (visao.correcao ?? null) : null);
  const totais = $derived(cor ? calcularTotaisCorrecao(cor.tarefas) : null);

  let mostrarNota = $state(false);
  let modalConfirmarInicio = $state(false);
  let iniciadaLocal = $state<string | null>(null);

  const emAndamento = $derived(
    Boolean(a && !a.entregue && (a.em_andamento || iniciadaLocal)),
  );
  const iniciadaEm = $derived(
    a?.iniciada_em ?? a?.gravado_em ?? iniciadaLocal ?? null,
  );
  const tempoLimite = $derived(formatarDuracao(a?.duracao_seg));

  const prazoEfetivo = $derived(
    emAndamento && a?.duracao_seg
      ? calcularPrazoEfetivo(iniciadaEm, a.duracao_seg, a.prazo)
      : null,
  );
  const relPrazo = $derived(
    a && !a.entregue ? prazoRelativo(a.prazo) : null,
  );
  const relPrazoEfetivo = $derived(
    prazoEfetivo ? prazoRelativo(prazoEfetivo) : null,
  );

  const aindaNaoComecou = $derived(
    Boolean(a?.inicio && new Date(a.inicio) > new Date()),
  );
  const encerrada = $derived(
    Boolean(a?.prazo && new Date(a.prazo) < new Date() && !a.pode_atrasado),
  );
  const podeIniciar = $derived(
    Boolean(
      a &&
        a.turma_ativa &&
        !a.entregue &&
        !encerrada &&
        !aindaNaoComecou,
    ),
  );

  const statusAtividade = $derived.by(() => {
    if (!a) return { rotulo: "", tom: "neutro" as const };
    if (a.entregue) {
      if (publicada) return { rotulo: "Corrigida", tom: "sucesso" as const };
      return a.atrasada
        ? { rotulo: "Entregue atrasada", tom: "alerta" as const }
        : { rotulo: "Entregue", tom: "info" as const };
    }
    if (emAndamento) return { rotulo: "Em andamento", tom: "info" as const };
    if (!a.turma_ativa) return { rotulo: "Turma encerrada", tom: "neutro" as const };
    if (encerrada) return { rotulo: "Prazo encerrado", tom: "erro" as const };
    if (aindaNaoComecou) return { rotulo: "Agendada", tom: "neutro" as const };
    return { rotulo: "Disponível", tom: "sucesso" as const };
  });

  function confirmarInicioAtividade() {
    if (!a) return;
    window.open(`/aluno/monitor/${a.id}`, "_blank", "noopener");
    modalConfirmarInicio = false;
    if (!iniciadaLocal) {
      iniciadaLocal = new Date().toISOString();
    }
    window.setTimeout(() => {
      void invalidateAll();
    }, 800);
  }

  function labelLinguagem(l: string | undefined): string {
    switch (l) {
      case "python":
        return "Python";
      case "c":
        return "C";
      case "cpp":
        return "C++";
      default:
        return l ?? "";
    }
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === "Escape" && modalConfirmarInicio) {
      modalConfirmarInicio = false;
    }
  }}
/>

<section class="atividade-aluno">
  {#if data.aviso}
    <p class="aviso erro" role="alert">{data.aviso}</p>
  {/if}
  {#if data.erro}
    <p class="aviso erro" role="alert">{data.erro}</p>
  {:else if a}
    <div class="grade-atividade">
      <!-- Container esquerdo: resumo, regras e ação principal -->
      <aside class="sidebar" aria-label="Resumo da atividade">
        <div class="container painel-resumo">
          <div class="cabeca-resumo">
            <span class="badge-status" data-tom={statusAtividade.tom}>
              {statusAtividade.rotulo}
            </span>
            <h1 class="titulo-atividade">{a.atividade_nome}</h1>
            <p class="materia-turma">
              <span>{a.materia_codigo}{a.materia_nome ? ` · ${a.materia_nome}` : ""}</span>
              <a class="link-turma" href={`/aluno/turmas/${a.turma_id}`}>
                {a.turma_titulo || `Turma ${a.turma_id}`}
              </a>
            </p>
          </div>

          <dl class="fatos">
            {#if a.pontuacao_maxima !== undefined}
              <div class="fato">
                <dt>Pontuação máxima</dt>
                <dd>{a.pontuacao_maxima} pts</dd>
              </div>
            {/if}
            <div class="fato">
              <dt>Tempo limite</dt>
              <dd>{tempoLimite ?? "Sem limite"}</dd>
            </div>
            <div class="fato">
              <dt>Autocomplete</dt>
              <dd>{a.autocomplete ? "Habilitado" : "Desabilitado"}</dd>
            </div>
            <div class="fato">
              <dt>Entrega atrasada</dt>
              <dd>{a.pode_atrasado ? "Permitida" : "Não permitida"}</dd>
            </div>
          </dl>

          <div class="acoes-sidebar">
            {#if !a.entregue}
              {#if podeIniciar}
                {#if emAndamento}
                  <a
                    class="nova btn-cheio"
                    href={`/aluno/monitor/${a.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Continuar atividade →
                  </a>
                {:else}
                  <button
                    type="button"
                    class="nova btn-cheio"
                    onclick={() => (modalConfirmarInicio = true)}
                  >
                    Iniciar atividade →
                  </button>
                {/if}
              {:else if encerrada}
                <p class="bloqueio-msg erro">O prazo de entrega foi encerrado.</p>
              {:else if aindaNaoComecou && a.inicio}
                <p class="bloqueio-msg">Disponível a partir de {dataHora(a.inicio)}.</p>
              {:else if !a.turma_ativa}
                <p class="bloqueio-msg">Esta turma foi encerrada.</p>
              {/if}
            {:else if a.submissao_id}
              <a class="nova btn-cheio" href={`/aluno/submissao/${a.submissao_id}`}>
                {publicada ? "Detalhes da correção" : "Comprovante de entrega"}
              </a>
            {/if}
          </div>
        </div>
      </aside>

      <!-- Container direito: prazos, andamento e entrega/correção -->
      <div class="container painel-detalhes">
        <!-- Seção 1: Prazos e realização -->
        <div class="secao">
          <h2 class="secao-titulo">Prazos e realização</h2>

          <div class="info-linhas">
            <div class="info-bloco">
              <span class="info-rotulo">Prazo de entrega</span>
              <div class="info-valor-linha">
                <strong class="info-valor">
                  {a.prazo ? dataHora(a.prazo) : "Sem prazo definido"}
                </strong>
                {#if relPrazo}
                  <span class="rel {relPrazo.tom}">{relPrazo.rotulo}</span>
                {/if}
              </div>
            </div>

            {#if a.inicio}
              <div class="info-bloco">
                <span class="info-rotulo">Abertura</span>
                <strong class="info-valor">{dataHora(a.inicio)}</strong>
              </div>
            {/if}

            {#if emAndamento}
              <div class="info-bloco destaque-andamento">
                <span class="info-rotulo">Tentativa em andamento</span>
                {#if iniciadaEm}
                  <strong class="info-valor">Iniciada em {dataHora(iniciadaEm)}</strong>
                {:else}
                  <strong class="info-valor">Em progresso</strong>
                {/if}
                {#if prazoEfetivo}
                  <span class="info-nota">
                    Prazo efetivo desta tentativa: <strong>{dataHora(prazoEfetivo)}</strong>
                    {#if relPrazoEfetivo}
                      <span class="rel {relPrazoEfetivo.tom}">({relPrazoEfetivo.rotulo})</span>
                    {/if}
                  </span>
                {/if}
              </div>
            {:else if tempoLimite && !a.entregue}
              <p class="dica">
                Ao iniciar, o cronômetro de <strong>{tempoLimite}</strong> começará a contar imediatamente.
              </p>
            {/if}
          </div>
        </div>

        <!-- Seção 2: Sua entrega e correção -->
        <div class="secao">
          <div class="secao-topo">
            <h2 class="secao-titulo">Sua entrega</h2>
            {#if publicada && cor}
              <button
                type="button"
                class="btn-secundario"
                onclick={() => (mostrarNota = !mostrarNota)}
              >
                {mostrarNota ? "Ocultar nota" : "Mostrar nota"}
              </button>
            {/if}
          </div>

          {#if a.entregue}
            <div class="entrega-resumo">
              <p class="entrega-linha">
                Entregue em <strong>{a.entregue_em ? dataHora(a.entregue_em) : "—"}</strong>
                {#if a.atrasada}
                  <span class="rel vencido">(atrasada)</span>
                {/if}
              </p>

              {#if publicada}
                <p class="publicacao-info">
                  Correção publicada em {dataHora((visao?.publicada_em ?? a.publicada_em) || "")}
                </p>
              {:else if visao?.confirmada}
                <p class="dica">Atividade corrigida — aguardando publicação pelo professor.</p>
              {:else}
                <p class="dica">Aguardando correção e publicação pelo professor.</p>
              {/if}
            </div>

            {#if mostrarNota && cor}
              <div class="resumo-notas">
                {#if cor.feedback?.trim()}
                  <div class="feedback-geral">
                    <span class="info-rotulo">Feedback geral</span>
                    <p class="feedback-texto">{cor.feedback}</p>
                  </div>
                {/if}

                <ul class="lista-notas">
                  {#each cor.tarefas ?? [] as t, idx (t.id)}
                    {@const notaQ = t.nota_final ?? t.nota_auto ?? 0}
                    <li class="nota-item">
                      <div class="nota-item-topo">
                        <div class="questao-info">
                          <span class="questao-nome">
                            {t.ordem ?? idx + 1}. {t.tarefa_nome}
                          </span>
                          <span class="questao-tipo">
                            {t.tarefa_tipo === "arquivo_submissao"
                              ? "Submissão de arquivo"
                              : labelLinguagem(t.linguagem) || "Programação"}
                          </span>
                        </div>
                        <strong class="questao-nota">{notaQ}/{t.valor_pts}</strong>
                      </div>
                      {#if t.feedback?.trim()}
                        <p class="questao-feedback">{t.feedback}</p>
                      {/if}
                    </li>
                  {/each}
                </ul>

                {#if totais}
                  <div class="nota-total">
                    <span>Nota total</span>
                    <strong>{totais.notaObtida}/{totais.valorTotal} pts</strong>
                  </div>
                {/if}
              </div>
            {/if}
          {:else}
            <p class="dica">Nenhuma entrega registrada ainda.</p>
          {/if}
        </div>
      </div>
    </div>

    {#if modalConfirmarInicio}
      <div
        class="modal-backdrop"
        role="presentation"
        onclick={(e) => {
          if (e.target === e.currentTarget) modalConfirmarInicio = false;
        }}
      >
        <div
          class="modal-janela"
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-modal-iniciar"
        >
          <div class="modal-cabecalho">
            <h3 id="titulo-modal-iniciar">Iniciar atividade?</h3>
            <button
              type="button"
              class="btn-fechar"
              onclick={() => (modalConfirmarInicio = false)}
              aria-label="Fechar"
            >
              ✕
            </button>
          </div>

          <p class="modal-texto">
            Ao confirmar, <strong>{a.atividade_nome}</strong> será aberta em uma nova aba para realização.
          </p>

          {#if tempoLimite}
            <p class="modal-aviso">
              Esta atividade possui tempo limite de <strong>{tempoLimite}</strong>, contado a partir do início.
            </p>
          {/if}

          {#if a.prazo}
            <p class="dica">Prazo de entrega: {dataHora(a.prazo)}</p>
          {/if}

          <div class="modal-acoes">
            <button
              type="button"
              class="btn-secundario"
              onclick={() => (modalConfirmarInicio = false)}
            >
              Cancelar
            </button>
            <button
              type="button"
              class="nova"
              onclick={confirmarInicioAtividade}
            >
              Confirmar e iniciar →
            </button>
          </div>
        </div>
      </div>
    {/if}
  {/if}
</section>

<style>
  .atividade-aluno {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .grade-atividade {
    display: grid;
    grid-template-columns: 300px minmax(0, 1fr);
    gap: 1.5rem;
    align-items: start;
  }

  .container {
    background: var(--seno-white);
    border: 1px solid var(--seno-line);
    border-radius: var(--raio-lg);
  }

  /* ---- Sidebar esquerda ---- */
  .sidebar {
    min-width: 0;
  }

  .painel-resumo {
    position: sticky;
    top: 5.25rem;
    padding: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
  }

  .cabeca-resumo {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .badge-status {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    width: fit-content;
    padding: 0.18rem 0.6rem;
    border-radius: var(--raio-pill);
    font-size: 0.76rem;
    font-weight: 600;
    line-height: 1.4;
    background: var(--seno-gray-100);
    color: var(--seno-gray-700);
  }

  .badge-status::before {
    content: "";
    width: 0.4rem;
    height: 0.4rem;
    border-radius: 50%;
    background: currentColor;
  }

  .badge-status[data-tom="sucesso"] {
    background: var(--seno-green-50);
    color: var(--seno-green);
  }

  .badge-status[data-tom="info"] {
    background: var(--seno-blue-100);
    color: var(--seno-blue-700);
  }

  .badge-status[data-tom="alerta"] {
    background: var(--seno-amber-50);
    color: var(--seno-amber);
  }

  .badge-status[data-tom="erro"] {
    background: var(--seno-red-50);
    color: var(--seno-red);
  }

  .titulo-atividade {
    margin: 0;
    font-size: 1.35rem;
    font-weight: 600;
    line-height: 1.25;
    color: var(--seno-blue-900);
    word-break: break-word;
  }

  .materia-turma {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    font-size: 0.85rem;
    color: var(--seno-gray-500);
  }

  .link-turma {
    color: var(--seno-blue-700);
    text-decoration: none;
    font-weight: 500;
    width: fit-content;
  }

  .link-turma:hover {
    text-decoration: underline;
  }

  .fatos {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .fato {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.75rem;
    font-size: 0.88rem;
  }

  .fato dt {
    color: var(--seno-gray-500);
  }

  .fato dd {
    margin: 0;
    font-weight: 600;
    color: var(--seno-gray-900);
    text-align: right;
  }

  .acoes-sidebar {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .btn-cheio {
    width: 100%;
    padding: 0.55rem 1rem;
  }

  .bloqueio-msg {
    margin: 0;
    font-size: 0.85rem;
    color: var(--seno-gray-500);
  }

  .bloqueio-msg.erro {
    color: var(--seno-red);
    font-weight: 500;
  }

  /* ---- Painel direito ---- */
  .painel-detalhes {
    min-width: 0;
    padding: 1.5rem;
    display: flex;
    flex-direction: column;
    gap: 2.25rem;
  }

  .secao {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }

  .secao-topo {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .secao-titulo {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 600;
    color: var(--seno-blue-900);
  }

  .info-linhas {
    display: flex;
    flex-direction: column;
    gap: 1.15rem;
  }

  .info-bloco {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .info-rotulo {
    font-size: 0.78rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: var(--seno-gray-500);
  }

  .info-valor-linha {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
    flex-wrap: wrap;
  }

  .info-valor {
    font-size: 1rem;
    font-weight: 600;
    color: var(--seno-gray-900);
  }

  .info-nota {
    font-size: 0.86rem;
    color: var(--seno-gray-700);
  }

  .destaque-andamento {
    padding: 0.8rem 1rem;
    background: var(--seno-blue-100);
    border-radius: var(--raio-md);
  }

  .rel {
    font-weight: 600;
    font-size: 0.85rem;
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

  /* Entrega e correção */
  .entrega-resumo {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }

  .entrega-linha {
    margin: 0;
    font-size: 0.94rem;
    color: var(--seno-gray-900);
    display: flex;
    align-items: baseline;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .publicacao-info {
    margin: 0;
    font-size: 0.88rem;
    font-weight: 600;
    color: var(--seno-green);
  }

  .resumo-notas {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding-top: 0.25rem;
  }

  .feedback-geral {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    padding: 0.75rem 0.95rem;
    background: var(--seno-gray-50);
    border-radius: var(--raio-md);
  }

  .feedback-texto {
    margin: 0;
    font-size: 0.9rem;
    color: var(--seno-gray-900);
    white-space: pre-wrap;
  }

  .lista-notas {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .nota-item {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .nota-item-topo {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .questao-info {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    flex-wrap: wrap;
    min-width: 0;
  }

  .questao-nome {
    font-size: 0.92rem;
    font-weight: 500;
    color: var(--seno-gray-900);
  }

  .questao-tipo {
    font-size: 0.78rem;
    color: var(--seno-gray-500);
  }

  .questao-nota {
    font-size: 0.92rem;
    color: var(--seno-blue-900);
    white-space: nowrap;
  }

  .questao-feedback {
    margin: 0;
    font-size: 0.84rem;
    color: var(--seno-gray-700);
    white-space: pre-wrap;
  }

  .nota-total {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.75rem;
    padding-top: 0.65rem;
    border-top: 1px solid var(--seno-line);
    font-size: 0.95rem;
    color: var(--seno-blue-900);
  }

  .btn-secundario {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: var(--seno-white);
    color: var(--seno-gray-700);
    border: 1px solid var(--seno-gray-300);
    border-radius: var(--raio-md);
    padding: 0.42rem 0.85rem;
    font-family: inherit;
    font-size: 0.86rem;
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

  /* ---- Modal de confirmação ---- */
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(15, 23, 42, 0.45);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    z-index: 80;
  }

  .modal-janela {
    width: 100%;
    max-width: 27rem;
    background: var(--seno-white);
    border: 1px solid var(--seno-gray-200);
    border-radius: var(--raio-lg);
    padding: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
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

  .modal-texto {
    margin: 0;
    font-size: 0.92rem;
    color: var(--seno-gray-700);
    line-height: 1.5;
  }

  .modal-aviso {
    margin: 0;
    background: var(--seno-amber-50);
    border: 1px solid var(--seno-amber-200);
    color: var(--seno-amber);
    border-radius: var(--raio-md);
    padding: 0.6rem 0.8rem;
    font-size: 0.85rem;
    line-height: 1.45;
  }

  .modal-acoes {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 0.55rem;
    flex-wrap: wrap;
  }

  @media (max-width: 860px) {
    .grade-atividade {
      grid-template-columns: 1fr;
      gap: 1.25rem;
    }

    .painel-resumo {
      position: static;
    }
  }
</style>
