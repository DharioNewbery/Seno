// Package estado — consolida o quadro de uma atividade para a API principal
// (spec §6, Fase 7 do plano): leitura pura, snapshot integral por chamada.
// A API chama por job periódico (HMAC) e PERSISTE o snapshot local — o
// Monitor não mantém nada além do fluxo de realização; ao Monitor offline
// a listagem do aluno continua da própria API.
package estado

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/seno-project/seno/contract"
)

var ErrNaoEncontrado = errors.New("atividade não encontrada")

type Service struct {
	pool *pgxpool.Pool
}

func New(pool *pgxpool.Pool) *Service { return &Service{pool: pool} }

// Estado devolve o snapshot consolidado da atividade (§6), incluindo progresso
// resumido das tentativas em andamento e métricas da fila de correção automática.
func (s *Service) Estado(ctx context.Context, mid string) (*contract.EstadoAtividade, error) {
	var status string
	var carga []byte
	err := s.pool.QueryRow(ctx, `SELECT status, carga FROM atividade WHERE monitor_id = $1`,
		mid).Scan(&status, &carga)
	if err != nil {
		return nil, ErrNaoEncontrado
	}

	totalTarefas := contarTarefasDaCarga(carga)
	out := &contract.EstadoAtividade{
		MonitorID:    mid,
		Status:       status,
		TotalTarefas: totalTarefas,
	}

	// Arquivos anexados por aluno em tentativas em andamento (contagem por ordem distinta).
	arquivosPorAluno := map[int64]map[string]bool{}
	if aRows, errA := s.pool.Query(ctx, `
		SELECT aluno_api_id, tarefa_ordem
		FROM tentativa_arquivo
		WHERE monitor_id = $1`, mid); errA == nil {
		for aRows.Next() {
			var al int64
			var ord int
			if aRows.Scan(&al, &ord) == nil {
				if arquivosPorAluno[al] == nil {
					arquivosPorAluno[al] = map[string]bool{}
				}
				arquivosPorAluno[al][fmt.Sprintf("%d", ord)] = true
			}
		}
		aRows.Close()
	}

	// Tudo via um único SELECT com LATERAL para o estado do aluno: tentativa (aberta),
	// último snapshot (autosave), última submissão (entregue/atrasada) e correção.
	rows, err := s.pool.Query(ctx, `SELECT
	    aa.aluno_api_id,
	    (t.monitor_id IS NOT NULL),
	    t.aberta_em,
	    t.fim_real,
	    COALESCE(t.revisao, 0),
	    t.dados,
	    rp.fixado_em,
	    sb.n_t,
	    sb.entregue_em,
	    COALESCE(sb.atrasada, false),
	    sb.dados,
	    c.status,
	    c.nota_auto
	  FROM atividade_aluno aa
	  LEFT JOIN tentativa t
	    ON t.monitor_id = aa.monitor_id AND t.aluno_api_id = aa.aluno_api_id
	  LEFT JOIN LATERAL (
	    SELECT fixado_em FROM rascunho_ponto r
	    WHERE r.monitor_id = aa.monitor_id AND r.aluno_api_id = aa.aluno_api_id
	    ORDER BY fixado_em DESC LIMIT 1
	  ) rp ON true
	  LEFT JOIN LATERAL (
	    SELECT id, n_t, entregue_em, atrasada, dados FROM submissao s
	    WHERE s.monitor_id = aa.monitor_id AND s.aluno_api_id = aa.aluno_api_id
	    ORDER BY n_t DESC LIMIT 1
	  ) sb ON true
	  LEFT JOIN correcao c ON c.submissao_id = sb.id
	  WHERE aa.monitor_id = $1
	  ORDER BY aa.aluno_api_id`, mid)
	if err != nil {
		return nil, fmt.Errorf("estado: alunos: %w", err)
	}
	defer rows.Close()

	for rows.Next() {
		var alunoAPI int64
		var temTentativa bool
		var abertaEm *time.Time
		var fimReal *time.Time
		var revisao int
		var tentativaDados []byte
		var ultimoAutosave *time.Time
		var nT *int
		var entregueEm *time.Time
		var atrasada bool
		var submissaoDados []byte
		var corrStatus *string
		var notaAuto *float64
		if err := rows.Scan(&alunoAPI, &temTentativa, &abertaEm, &fimReal, &revisao,
			&tentativaDados, &ultimoAutosave, &nT, &entregueEm, &atrasada,
			&submissaoDados, &corrStatus, &notaAuto); err != nil {
			return nil, fmt.Errorf("estado: scan: %w", err)
		}
		e := contract.EstadoAluno{
			AlunoAPIID:       alunoAPI,
			CorrecaoStatus:   "pendente",
			Estado:           "pendente",
			AbertaEm:         abertaEm,
			Revisao:          revisao,
			UltimoAutosaveEm: ultimoAutosave,
			Atrasada:         atrasada,
		}
		switch {
		case nT != nil:
			e.Estado = "entregue"
			e.NT = *nT
			e.UltimaSubmissao = entregueEm
			e.TarefasRespondidas = contarRespostasPreenchidas(submissaoDados, arquivosPorAluno[alunoAPI])
		case temTentativa:
			e.Estado = "aberta"
			e.TarefasRespondidas = contarRespostasPreenchidas(tentativaDados, arquivosPorAluno[alunoAPI])
		}
		switch {
		case temTentativa && fimReal != nil:
			e.PrazoEfetivo = fimReal
		case !temTentativa:
			if prazo, ok := prazoSemAtividade(carga); ok {
				e.PrazoEfetivo = &prazo
			}
		}
		if corrStatus != nil {
			e.CorrecaoStatus = *corrStatus
		}
		e.NotaAuto = notaAuto

		out.Alunos = append(out.Alunos, e)
		switch {
		case nT != nil && atrasada:
			out.Agregados.Atrasos++
			out.Agregados.Entregues++
		case nT != nil:
			out.Agregados.Entregues++
		case temTentativa:
			out.Agregados.Abertas++
		}
		out.Agregados.Total++
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("estado: alunos: %w", err)
	}

	out.Fila = s.resumirFila(ctx, mid)
	return out, nil
}

func (s *Service) resumirFila(ctx context.Context, mid string) *contract.EstadoFilaMonitor {
	f := &contract.EstadoFilaMonitor{}
	var maisAntigo *time.Time
	_ = s.pool.QueryRow(ctx, `
		SELECT
			COUNT(*) FILTER (WHERE status = 'agendado')::int,
			COUNT(*) FILTER (WHERE status = 'executando')::int,
			COUNT(*) FILTER (WHERE status = 'falhou' AND updated_at > now() - interval '5 minutes')::int,
			MIN(created_at) FILTER (WHERE status = 'agendado'),
			MAX(updated_at) FILTER (WHERE status = 'concluido')
		FROM jobs`).Scan(
		&f.Agendados,
		&f.Executando,
		&f.Falhou5m,
		&maisAntigo,
		&f.UltimaExecucaoEm,
	)
	if maisAntigo != nil {
		if idade := int64(time.Since(*maisAntigo).Seconds()); idade > 0 {
			f.IdadeMaisAntigoSeg = idade
		}
	}
	_ = s.pool.QueryRow(ctx, `
		SELECT
			COUNT(*) FILTER (WHERE c.status = 'pendente')::int,
			COUNT(*) FILTER (WHERE c.status = 'executando')::int
		FROM correcao c
		JOIN submissao s ON s.id = c.submissao_id
		WHERE s.monitor_id = $1`, mid).Scan(&f.CorrecoesPendentes, &f.CorrecoesExecutando)
	return f
}

func contarTarefasDaCarga(carga []byte) int {
	var env struct {
		Carga struct {
			Tarefas []json.RawMessage `json:"tarefas"`
		} `json:"carga"`
	}
	if err := json.Unmarshal(carga, &env); err != nil {
		return 0
	}
	return len(env.Carga.Tarefas)
}

func contarRespostasPreenchidas(dados []byte, arquivos map[string]bool) int {
	respondidas := map[string]bool{}
	for k := range arquivos {
		respondidas[k] = true
	}
	if len(dados) > 0 {
		var mapa map[string]any
		if err := json.Unmarshal(dados, &mapa); err == nil {
			// Suporta {"respostas": {"1": "..."}} e {"1": "..."} diretamente.
			fonte := mapa
			if sub, ok := mapa["respostas"].(map[string]any); ok {
				fonte = sub
			}
			for k, v := range fonte {
				if s, ok := v.(string); ok && strings.TrimSpace(s) != "" {
					respondidas[k] = true
				}
			}
		}
	}
	return len(respondidas)
}

// prazoSemAtividade extrai o prazo efetivo (fim fixo §5.1) da carga para
// alunos que ainda não abriram (sem tentativa para ler fim_real).
func prazoSemAtividade(carga []byte) (time.Time, bool) {
	var t struct {
		Janela contract.Janela `json:"janela"`
	}
	if err := json.Unmarshal(carga, &t); err != nil {
		return time.Time{}, false
	}
	j := t.Janela
	if j.Prazo.IsZero() {
		return time.Time{}, false
	}
	if j.DuracaoSeg != nil {
		if d := j.Inicio.Add(time.Duration(*j.DuracaoSeg) * time.Second); d.Before(j.Prazo) {
			return d, true
		}
	}
	return j.Prazo, true
}
