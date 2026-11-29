package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/seno-project/seno/contract"
)

type dashboardAtribuicaoInfo struct {
	ID              int64      `json:"id"`
	TurmaID         int64      `json:"turma_id"`
	TurmaTitulo     string     `json:"turma_titulo"`
	MateriaCodigo   string     `json:"materia_codigo"`
	MateriaNome     string     `json:"materia_nome"`
	AtividadeID     int64      `json:"atividade_id"`
	AtividadeNome   string     `json:"atividade_nome"`
	Inicio          *time.Time `json:"inicio,omitempty"`
	Prazo           *time.Time `json:"prazo,omitempty"`
	DuracaoSeg      *int32     `json:"duracao_seg,omitempty"`
	PodeAtrasado    bool       `json:"pode_atrasado"`
	TotalTarefas    int        `json:"total_tarefas"`
	PontuacaoMaxima int        `json:"pontuacao_maxima"`
	MonitorAtivo    bool       `json:"monitor_ativo"`
}

type dashboardResumoContagem struct {
	TotalAlunos  int `json:"total_alunos"`
	NaoIniciaram int `json:"nao_iniciaram"`
	EmAndamento  int `json:"em_andamento"`
	Entregues    int `json:"entregues"`
	Atrasadas    int `json:"atrasadas"`
	Corrigidas   int `json:"corrigidas"`
}

type dashboardAlunoItem struct {
	AlunoID            int64      `json:"aluno_id"`
	Nome               string     `json:"nome"`
	Email              string     `json:"email"`
	Estado             string     `json:"estado"` // pendente | aberta | entregue
	IniciadaEm         *time.Time `json:"iniciada_em,omitempty"`
	Revisao            int        `json:"revisao,omitempty"`
	TarefasRespondidas int        `json:"tarefas_respondidas"`
	TotalTarefas       int        `json:"total_tarefas"`
	UltimoAutosaveEm   *time.Time `json:"ultimo_autosave_em,omitempty"`
	PrazoEfetivo       *time.Time `json:"prazo_efetivo,omitempty"`
	EntregueEm         *time.Time `json:"entregue_em,omitempty"`
	Atrasada           bool       `json:"atrasada,omitempty"`
	SubmissaoID        *int64     `json:"submissao_id,omitempty"`
	CorrecaoStatus     string     `json:"correcao_status,omitempty"`
	NotaAuto           *float64   `json:"nota_auto,omitempty"`
	NotaFinal          *float64   `json:"nota_final,omitempty"`
	Publicada          bool       `json:"publicada,omitempty"`
	DoMonitor          bool       `json:"do_monitor,omitempty"`
}

type dashboardFilaInfo struct {
	Origem              string     `json:"origem"` // monitor | api
	Agendados           int        `json:"agendados"`
	Executando          int        `json:"executando"`
	Falhou5m            int        `json:"falhou_5m"`
	IdadeMaisAntigoSeg  int64      `json:"idade_mais_antigo_seg"`
	CorrecoesPendentes  int        `json:"correcoes_pendentes"`
	CorrecoesExecutando int        `json:"correcoes_executando"`
	UltimaExecucaoEm    *time.Time `json:"ultima_execucao_em,omitempty"`
}

type dashboardSaudeInfo struct {
	MonitorStatus     string    `json:"monitor_status"` // ok | indisponivel | desligado
	MonitorLatenciaMs int64     `json:"monitor_latencia_ms,omitempty"`
	MonitorErro       string    `json:"monitor_erro,omitempty"`
	Judge0Status      string    `json:"judge0_status"` // ok | alerta | desligado
	Judge0Detalhe     string    `json:"judge0_detalhe"`
	AtualizadoEm      time.Time `json:"atualizado_em"`
}

type dashboardAtividadeResp struct {
	Atribuicao dashboardAtribuicaoInfo `json:"atribuicao"`
	Resumo     dashboardResumoContagem `json:"resumo"`
	Alunos     []dashboardAlunoItem    `json:"alunos"`
	Fila       dashboardFilaInfo       `json:"fila"`
	Saude      dashboardSaudeInfo      `json:"saude"`
}

// DashboardAtividade: GET /v1/atribuicoes/:id/dashboard — painel em tempo real
// para o professor dono da turma (ou staff) acompanhar progresso, entregas, fila
// de correção automática e saúde do Monitor/Judge0.
func (d *Dependencies) DashboardAtividade(c *gin.Context) {
	user, _ := currentUser(c)
	atribuicaoID, ok := idDaRota(c)
	if !ok {
		return
	}
	ctx := c.Request.Context()

	var (
		info      dashboardAtribuicaoInfo
		profID    int64
		turmaTit  *string
		monitorID *string
	)
	err := d.Store.Pool.QueryRow(ctx, `
		SELECT a.id, a.turma_id, t.titulo, m.codigo, m.nome,
		       a.atividade_id, atv.nome, a.inicio, a.prazo, a.duracao_seg,
		       a.pode_atrasado, t.professor_id, a.monitor_id,
		       (SELECT COUNT(*)::int FROM atividade_tarefas at WHERE at.atividade_id = atv.id),
		       (SELECT COALESCE(SUM(at.valor_pts), 0)::int FROM atividade_tarefas at WHERE at.atividade_id = atv.id)
		FROM atribuicoes a
		JOIN turmas t ON t.id = a.turma_id
		JOIN materias m ON m.id = t.materia_id
		JOIN atividades atv ON atv.id = a.atividade_id
		WHERE a.id = $1`, atribuicaoID).Scan(
		&info.ID, &info.TurmaID, &turmaTit, &info.MateriaCodigo, &info.MateriaNome,
		&info.AtividadeID, &info.AtividadeNome, &info.Inicio, &info.Prazo, &info.DuracaoSeg,
		&info.PodeAtrasado, &profID, &monitorID,
		&info.TotalTarefas, &info.PontuacaoMaxima,
	)
	if err != nil || (!user.IsStaff() && user.ID != profID) {
		c.AbortWithStatusJSON(http.StatusNotFound, gin.H{
			"erro": gin.H{"codigo": "NAO_ENCONTRADO", "mensagem": "Atribuição não encontrada."},
		})
		return
	}
	if turmaTit != nil {
		info.TurmaTitulo = *turmaTit
	}
	monitorLigado := d.Monitor != nil && d.Monitor.Ligado() && monitorID != nil && *monitorID != ""
	info.MonitorAtivo = monitorLigado

	// Carrega todos os alunos ativos matriculados na turma + estado local (tentativa, submissão, correção, espelho monitor).
	rows, err := d.Store.Pool.Query(ctx, `
		SELECT
			u.id,
			TRIM(COALESCE(p.first_name, '') || ' ' || COALESCE(p.last_name, '')),
			u.email,
			te.comecou_em,
			COALESCE(te.revisao, 0),
			te.gravado_em,
			te.snapshot,
			s.id,
			s.comecou_em,
			s.entregue_em,
			COALESCE(s.atrasada, false),
			c.status,
			(SELECT SUM(ct.nota_auto)::float8 FROM correcao_tarefas ct WHERE ct.correcao_id = c.id),
			(SELECT SUM(COALESCE(ct.nota_final, ct.nota_auto))::float8 FROM correcao_tarefas ct WHERE ct.correcao_id = c.id),
			(c.publicada_em IS NOT NULL),
			mea.estado,
			mea.iniciada_em,
			mea.entregue_em,
			mea.correcao_status,
			mea.nota_auto
		FROM matriculas mt
		JOIN users u ON u.id = mt.aluno_id
		JOIN persons p ON p.id = u.person_id
		LEFT JOIN tentativas te ON te.atribuicao_id = $1 AND te.aluno_id = u.id
		LEFT JOIN submissoes s ON s.atribuicao_id = $1 AND s.aluno_id = u.id
		LEFT JOIN correcoes c ON c.submissao_id = s.id
		LEFT JOIN monitor_estado_aluno mea ON mea.atribuicao_id = $1 AND mea.aluno_id = u.id
		WHERE mt.turma_id = $2 AND mt.saida_em IS NULL
		ORDER BY p.first_name, p.last_name, u.id`, atribuicaoID, info.TurmaID)
	if err != nil {
		c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{
			"erro": gin.H{"codigo": "ERRO_INTERNO", "mensagem": "Falha ao carregar alunos da turma."},
		})
		return
	}
	defer rows.Close()

	alunos := make([]dashboardAlunoItem, 0)
	indicePorAluno := map[int64]int{}
	for rows.Next() {
		var (
			id           int64
			nome, email  string
			teComecou    *time.Time
			teRevisao    int
			teGravado    *time.Time
			teSnap       []byte
			subID        *int64
			subComecou   *time.Time
			subEntregue  *time.Time
			subAtrasada  bool
			corStatus    *string
			notaAuto     *float64
			notaFinal    *float64
			publicada    bool
			meaEstado    *string
			meaIniciada  *time.Time
			meaEntregue  *time.Time
			meaCorStatus *string
			meaNotaAuto  *float64
		)
		if err := rows.Scan(
			&id, &nome, &email,
			&teComecou, &teRevisao, &teGravado, &teSnap,
			&subID, &subComecou, &subEntregue, &subAtrasada,
			&corStatus, &notaAuto, &notaFinal, &publicada,
			&meaEstado, &meaIniciada, &meaEntregue, &meaCorStatus, &meaNotaAuto,
		); err != nil {
			continue
		}
		item := dashboardAlunoItem{
			AlunoID:      id,
			Nome:         nome,
			Email:        email,
			Estado:       "pendente",
			TotalTarefas: info.TotalTarefas,
			SubmissaoID:  subID,
			Publicada:    publicada,
		}
		if subID != nil {
			item.Estado = "entregue"
			item.IniciadaEm = subComecou
			item.EntregueEm = subEntregue
			item.Atrasada = subAtrasada
			if corStatus != nil {
				item.CorrecaoStatus = *corStatus
			}
			item.NotaAuto = notaAuto
			item.NotaFinal = notaFinal
		} else if teComecou != nil {
			item.Estado = "aberta"
			item.IniciadaEm = teComecou
			item.Revisao = teRevisao
			item.UltimoAutosaveEm = teGravado
			item.TarefasRespondidas = contarSnapshotLocal(teSnap)
		} else if meaEstado != nil {
			item.DoMonitor = true
			if *meaEstado == "entregue" {
				item.Estado = "entregue"
				item.IniciadaEm = meaIniciada
				item.EntregueEm = meaEntregue
				if meaCorStatus != nil {
					item.CorrecaoStatus = *meaCorStatus
				}
				item.NotaAuto = meaNotaAuto
			} else if *meaEstado == "aberta" {
				item.Estado = "aberta"
				item.IniciadaEm = meaIniciada
			}
		}
		indicePorAluno[id] = len(alunos)
		alunos = append(alunos, item)
	}

	saude := dashboardSaudeInfo{
		AtualizadoEm: time.Now(),
	}
	var filaInfo dashboardFilaInfo

	// Consulta o Monitor ao vivo (com cache curto de 4s) se ligado.
	if monitorLigado {
		est, latMs, errMon := d.Monitor.EstadoAoVivo(ctx, *monitorID)
		saude.MonitorLatenciaMs = latMs
		if errMon != nil {
			saude.MonitorStatus = "indisponivel"
			saude.MonitorErro = "Monitor temporariamente indisponível — exibindo último estado sincronizado."
			filaInfo = d.resumirFilaAPI(ctx, atribuicaoID)
		} else {
			saude.MonitorStatus = "ok"
			if est.TotalTarefas > 0 {
				info.TotalTarefas = est.TotalTarefas
			}
			for _, al := range est.Alunos {
				idx, existe := indicePorAluno[al.AlunoAPIID]
				if !existe {
					continue
				}
				cur := &alunos[idx]
				cur.DoMonitor = true
				cur.TotalTarefas = info.TotalTarefas
				if al.PrazoEfetivo != nil {
					cur.PrazoEfetivo = al.PrazoEfetivo
				}
				if al.AbertaEm != nil {
					cur.IniciadaEm = al.AbertaEm
				}
				if al.Revisao > 0 {
					cur.Revisao = al.Revisao
				}
				if al.UltimoAutosaveEm != nil {
					cur.UltimoAutosaveEm = al.UltimoAutosaveEm
				}
				if al.TarefasRespondidas > 0 || al.Estado != "pendente" {
					cur.TarefasRespondidas = al.TarefasRespondidas
				}
				switch al.Estado {
				case "entregue":
					cur.Estado = "entregue"
					if al.UltimaSubmissao != nil {
						cur.EntregueEm = al.UltimaSubmissao
					}
					if al.Atrasada {
						cur.Atrasada = true
					}
					if cur.CorrecaoStatus == "" || cur.CorrecaoStatus == "pendente" {
						cur.CorrecaoStatus = al.CorrecaoStatus
					}
					if cur.NotaAuto == nil && al.NotaAuto != nil {
						cur.NotaAuto = al.NotaAuto
					}
				case "aberta":
					if cur.Estado != "entregue" {
						cur.Estado = "aberta"
					}
				}
			}
			if est.Fila != nil {
				filaInfo = dashboardFilaInfo{
					Origem:              "monitor",
					Agendados:           est.Fila.Agendados,
					Executando:          est.Fila.Executando,
					Falhou5m:            est.Fila.Falhou5m,
					IdadeMaisAntigoSeg:  est.Fila.IdadeMaisAntigoSeg,
					CorrecoesPendentes:  est.Fila.CorrecoesPendentes,
					CorrecoesExecutando: est.Fila.CorrecoesExecutando,
					UltimaExecucaoEm:    est.Fila.UltimaExecucaoEm,
				}
			} else {
				filaInfo = d.resumirFilaAPI(ctx, atribuicaoID)
			}
		}
	} else {
		saude.MonitorStatus = "desligado"
		filaInfo = d.resumirFilaAPI(ctx, atribuicaoID)
	}

	// Avaliação passiva da saúde do Judge0 (zero carga extra sobre o Judge0 durante a prova).
	judgeLigado := d.Cfg != nil && strings.TrimSpace(d.Cfg.Judge0URL) != ""
	if !judgeLigado && !monitorLigado {
		saude.Judge0Status = "desligado"
		saude.Judge0Detalhe = "Execução automática desativada nesta instalação."
	} else if filaInfo.Falhou5m > 0 {
		saude.Judge0Status = "alerta"
		saude.Judge0Detalhe = strconv.Itoa(filaInfo.Falhou5m) + " falha(s) na fila nos últimos 5 min."
	} else if filaInfo.IdadeMaisAntigoSeg > 90 && filaInfo.Agendados > 0 {
		saude.Judge0Status = "alerta"
		saude.Judge0Detalhe = "Fila com atraso superior a 90s."
	} else if saude.MonitorStatus == "indisponivel" {
		saude.Judge0Status = "alerta"
		saude.Judge0Detalhe = "Sem telemetria recente (Monitor indisponível)."
	} else {
		saude.Judge0Status = "ok"
		if filaInfo.Agendados > 0 || filaInfo.Executando > 0 {
			saude.Judge0Detalhe = "Processando execuções normalmente."
		} else {
			saude.Judge0Detalhe = "Operacional e sem acúmulo na fila."
		}
	}

	// Calcula contadores agregados.
	resumo := dashboardResumoContagem{TotalAlunos: len(alunos)}
	for _, al := range alunos {
		switch al.Estado {
		case "entregue":
			resumo.Entregues++
			if al.Atrasada {
				resumo.Atrasadas++
			}
			if al.CorrecaoStatus == "concluida" || al.Publicada {
				resumo.Corrigidas++
			}
		case "aberta":
			resumo.EmAndamento++
		default:
			resumo.NaoIniciaram++
		}
	}

	c.JSON(http.StatusOK, dashboardAtividadeResp{
		Atribuicao: info,
		Resumo:     resumo,
		Alunos:     alunos,
		Fila:       filaInfo,
		Saude:      saude,
	})
}

func (d *Dependencies) resumirFilaAPI(ctx context.Context, atribuicaoID int64) dashboardFilaInfo {
	f := dashboardFilaInfo{Origem: "api"}
	var maisAntigo *time.Time
	_ = d.Store.Pool.QueryRow(ctx, `
		SELECT
			COUNT(*) FILTER (WHERE status = 'scheduled')::int,
			COUNT(*) FILTER (WHERE status = 'running')::int,
			COUNT(*) FILTER (WHERE status = 'failed' AND updated_at > now() - interval '5 minutes')::int,
			MIN(created_at) FILTER (WHERE status = 'scheduled'),
			MAX(updated_at) FILTER (WHERE status = 'done')
		FROM jobs`).Scan(
		&f.Agendados, &f.Executando, &f.Falhou5m, &maisAntigo, &f.UltimaExecucaoEm,
	)
	if maisAntigo != nil {
		if idade := int64(time.Since(*maisAntigo).Seconds()); idade > 0 {
			f.IdadeMaisAntigoSeg = idade
		}
	}
	_ = d.Store.Pool.QueryRow(ctx, `
		SELECT
			COUNT(*) FILTER (WHERE c.status = 'pendente')::int,
			COUNT(*) FILTER (WHERE c.status = 'executando')::int
		FROM correcoes c
		JOIN submissoes s ON s.id = c.submissao_id
		WHERE s.atribuicao_id = $1`, atribuicaoID).Scan(&f.CorrecoesPendentes, &f.CorrecoesExecutando)
	return f
}

func contarSnapshotLocal(raw []byte) int {
	if len(raw) == 0 {
		return 0
	}
	var snap struct {
		Tasks []struct {
			ID   int64  `json:"id"`
			Text string `json:"text"`
		} `json:"tasks"`
	}
	if json.Unmarshal(raw, &snap) != nil {
		return 0
	}
	n := 0
	for _, t := range snap.Tasks {
		if strings.TrimSpace(t.Text) != "" {
			n++
		}
	}
	return n
}

// MonitorObterTentativa: GET /v1/atribuicoes/:id/monitor/alunos/:aluno_id/tentativa
// Permite ao professor dono da turma (ou staff) inspecionar sob demanda o rascunho
// em andamento de um aluno (do Monitor ou do rascunho local da API).
func (d *Dependencies) MonitorObterTentativa(c *gin.Context) {
	user, _ := currentUser(c)
	atribuicaoID, ok := idDaRota(c)
	if !ok {
		return
	}
	alunoID, err := strconv.ParseInt(c.Param("aluno_id"), 10, 64)
	if err != nil || alunoID < 1 {
		c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{
			"erro": gin.H{"codigo": "VALIDACAO", "mensagem": "aluno_id inválido."},
		})
		return
	}
	ctx := c.Request.Context()

	var (
		profID      int64
		atividadeID int64
		ativNome    string
		mid         *string
	)
	err = d.Store.Pool.QueryRow(ctx, `
		SELECT t.professor_id, a.atividade_id, atv.nome, a.monitor_id
		FROM atribuicoes a
		JOIN turmas t ON t.id = a.turma_id
		JOIN atividades atv ON atv.id = a.atividade_id
		WHERE a.id = $1`, atribuicaoID).Scan(&profID, &atividadeID, &ativNome, &mid)
	if err != nil || (!user.IsStaff() && user.ID != profID) {
		c.AbortWithStatusJSON(http.StatusNotFound, gin.H{
			"erro": gin.H{"codigo": "NAO_ENCONTRADO", "mensagem": "Atribuição não encontrada."},
		})
		return
	}

	if mid != nil && *mid != "" && d.Monitor != nil && d.Monitor.Ligado() {
		det, errMon := d.Monitor.ObterTentativa(ctx, *mid, alunoID)
		if errMon == nil {
			c.JSON(http.StatusOK, det)
			return
		}
		// Se não existe no Monitor (ou Monitor desligado), tenta fallback local abaixo.
	}

	var (
		comecouEm time.Time
		revisao   int
		snapshot  []byte
	)
	err = d.Store.Pool.QueryRow(ctx, `
		SELECT comecou_em, revisao, snapshot
		FROM tentativas
		WHERE atribuicao_id = $1 AND aluno_id = $2`, atribuicaoID, alunoID).Scan(&comecouEm, &revisao, &snapshot)
	if err != nil {
		c.AbortWithStatusJSON(http.StatusNotFound, gin.H{
			"erro": gin.H{"codigo": "NAO_ENCONTRADO", "mensagem": "Nenhuma tentativa em andamento encontrada para este aluno."},
		})
		return
	}

	// Monta a resposta no mesmo formato de TentativaMonitorDetalhes.
	tRows, _ := d.Store.Pool.Query(ctx, `
		SELECT at.ordem, at.tarefa_id, ta.nome, ta.enunciado, ta.tipo, at.linguagem, at.valor_pts
		FROM atividade_tarefas at
		JOIN tarefas ta ON ta.id = at.tarefa_id
		WHERE at.atividade_id = $1
		ORDER BY at.ordem`, atividadeID)
	tarefas := []contract.TarefaInfoMonitor{}
	ordemPorID := map[int64]int{}
	if tRows != nil {
		defer tRows.Close()
		for tRows.Next() {
			var t contract.TarefaInfoMonitor
			var vPts int
			if tRows.Scan(&t.Ordem, &t.TarefaAPIID, &t.Nome, &t.Enunciado, &t.Tipo, &t.Linguagem, &vPts) == nil {
				t.Tipo = contract.NormalizarTipoTarefa(t.Tipo)
				t.ValorPts = float64(vPts)
				ordemPorID[t.TarefaAPIID] = t.Ordem
				tarefas = append(tarefas, t)
			}
		}
	}

	respostas := map[string]string{}
	var snap struct {
		Tasks []struct {
			ID   int64  `json:"id"`
			Text string `json:"text"`
		} `json:"tasks"`
	}
	if json.Unmarshal(snapshot, &snap) == nil {
		for _, tk := range snap.Tasks {
			if ord, ok := ordemPorID[tk.ID]; ok {
				respostas[strconv.Itoa(ord)] = tk.Text
			}
		}
	}

	c.JSON(http.StatusOK, contract.TentativaMonitorDetalhes{
		AtribuicaoAPIID: atribuicaoID,
		AlunoAPIID:      alunoID,
		AbertaEm:        comecouEm,
		Revisao:         revisao,
		Respostas:       respostas,
		Atividade: contract.AtividadeInfoMonitor{
			Nome:    ativNome,
			Tarefas: tarefas,
		},
	})
}
