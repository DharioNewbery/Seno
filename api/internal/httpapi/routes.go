// Package httpapi concentra as rotas Gin, handlers e middlewares
// (autenticação, RBAC) da API, conforme ARQUITETURA §3.
package httpapi

import (
	"log/slog"
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/seno-project/seno/api/internal/domain"
	"github.com/seno-project/seno/api/internal/platform"
)

// RegisterRoutes monta o roteador da API com o envelope de erros, as rotas
// da fundação e as rotas de autenticação (ARQUITETURA §5).
func RegisterRoutes(r *gin.Engine, deps *Dependencies) {
	r.Use(gin.CustomRecovery(func(c *gin.Context, recovered any) {
		slog.Error("api: panic recuperado em handler HTTP", "panic", recovered, "path", c.Request.URL.Path)
		platform.ErrorBody(c, platform.NewAPIError(
			http.StatusInternalServerError, platform.CodeInternal, "Erro interno do servidor."))
	}))
	r.Use(RequestLog())

	// Rota interna Monitor -> API (autenticada por HMAC, bypassa OriginGuard do frontend)
	r.POST("/v1/interna/monitor/submissoes", deps.ingerirSubmissaoMonitor)

	r.Use(OriginGuard(deps.Cfg.WebOrigin))

	r.GET("/healthz", deps.Healthz)

	v1 := r.Group("/v1")
	v1.GET("/healthz", deps.Healthz)

	auth := v1.Group("/auth")
	auth.POST("/login", deps.Login)
	auth.POST("/invite/accept", deps.AcceptInvite)
	auth.POST("/password/reset-request", deps.RequestPasswordReset)
	auth.POST("/password/reset", deps.ResetPassword)

	autenticado := auth.Group("")
	autenticado.Use(deps.RequireAuth())
	autenticado.POST("/logout", deps.Logout)
	autenticado.GET("/me", deps.Me)

	// Gestão de usuários (portal admin): criação pendente sem cargos,
	// listagem, inspeção, cargos e ações de conta.
	gestao := v1.Group("/users")
	gestao.Use(deps.RequireAuth(), deps.RequireCargo(domain.RoleAdmin, domain.RoleSuper))
	gestao.GET("", deps.ListarUsuarios)
	gestao.POST("", deps.CriarUsuario)
	gestao.GET("/:id", deps.VerUsuario)
	gestao.PUT("/:id/cargos", deps.AlterarCargosUsuario)
	gestao.PATCH("/:id", deps.AtualizarUsuario)
	gestao.POST("/:id/desativar", deps.BloquearUsuario)
	gestao.POST("/:id/ativar", deps.DesbloquearUsuario)
	gestao.POST("/:id/resetar-senha", deps.ResetarSenhaUsuario)

	// Ensino: matérias, períodos, turmas e matrículas (PROJETO §Organização).
	materias := v1.Group("/materias")
	materias.Use(
		deps.RequireAuth(),
		deps.RequireCargo(domain.RoleProfessor, domain.RoleAdmin, domain.RoleSuper),
	)
	materias.GET("", deps.ListarMaterias)
	escrita := materias.Group("")
	escrita.Use(deps.RequireCargo(domain.RoleAdmin, domain.RoleSuper))
	escrita.POST("", deps.CriarMateria)
	escrita.PATCH("/:id", deps.EditarMateria)
	escrita.DELETE("/:id", deps.ExcluirMateria)

	periodos := v1.Group("/periodos")
	periodos.Use(
		deps.RequireAuth(),
		deps.RequireCargo(domain.RoleProfessor, domain.RoleAdmin, domain.RoleSuper),
	)
	periodos.GET("", deps.ListarPeriodos)
	escritaPer := periodos.Group("")
	escritaPer.Use(deps.RequireCargo(domain.RoleAdmin, domain.RoleSuper))
	escritaPer.POST("", deps.CriarPeriodo)
	escritaPer.DELETE("/:id", deps.ExcluirPeriodo)

	turmas := v1.Group("/turmas")
	turmas.Use(
		deps.RequireAuth(),
		deps.RequireCargo(domain.RoleProfessor, domain.RoleAdmin, domain.RoleSuper),
	)
	turmas.GET("", deps.ListarTurmas)
	turmas.POST("", deps.CriaTurma)
	turmas.GET("/:id", deps.VerTurma)
	turmas.PATCH("/:id", deps.EditarTurma)
	turmas.POST("/:id/encerrar", deps.EncerrarTurma)
	turmas.DELETE("/:id", deps.ExcluirTurma)
	turmas.GET("/:id/matriculas", deps.ListarMatriculasTurma)
	turmas.POST("/:id/matriculas", deps.MatricularTurma)
	turmas.POST("/:id/matriculas/conferir", deps.ConferirMatriculasTurma)
	turmas.POST("/:id/alunos/:aluno_id/reenviar-convite", deps.ReenviarConviteAlunoTurma)
	turmas.GET("/:id/analytics", deps.TurmaAnalytics)
	turmas.GET("/:id/alunos/:aluno_id/analytics", deps.AlunoTurmaAnalytics)

	matriculas := v1.Group("/matriculas")
	matriculas.Use(
		deps.RequireAuth(),
		deps.RequireCargo(domain.RoleProfessor, domain.RoleAdmin, domain.RoleSuper),
	)
	matriculas.DELETE("/:id", deps.EncerrarMatricula)

	// Busca de alunos para a matrícula (professor+staff).
	alunos := v1.Group("/alunos")
	alunos.Use(
		deps.RequireAuth(),
		deps.RequireCargo(domain.RoleProfessor, domain.RoleAdmin, domain.RoleSuper),
	)
	alunos.GET("", deps.ListarAlunos)

	// Banco de tarefas (professor dono; staff tudo — PROJETO §Tarefas).
	tarefas := v1.Group("/tarefas")
	tarefas.Use(
		deps.RequireAuth(),
		deps.RequireCargo(domain.RoleProfessor, domain.RoleAdmin, domain.RoleSuper),
	)
	tarefas.GET("", deps.ListarTarefas)
	tarefas.POST("", deps.CriarTarefa)
	tarefas.GET("/:id", deps.VerTarefa)
	tarefas.PATCH("/:id", deps.EditarTarefa)
	tarefas.POST("/:id/duplicar", deps.DuplicarTarefa)
	tarefas.DELETE("/:id", deps.ExcluirTarefa)
	tarefas.GET("/:id/analytics", deps.TarefaAnalytics)

	// Banco de atividades (PROJETO §Atividades).
	atividades := v1.Group("/atividades")
	atividades.Use(
		deps.RequireAuth(),
		deps.RequireCargo(domain.RoleProfessor, domain.RoleAdmin, domain.RoleSuper),
	)
	atividades.GET("", deps.ListarAtividades)
	atividades.POST("", deps.CriarAtividade)
	atividades.GET("/:id", deps.VerAtividade)
	atividades.PATCH("/:id", deps.EditarAtividade)
	atividades.POST("/:id/duplicar", deps.DuplicarAtividade)
	atividades.DELETE("/:id", deps.ExcluirAtividade)

	// Atribuições: turma ← atividade (PROJETO §Atribuição).
	atribuicoes := v1.Group("/atribuicoes")
	atribuicoes.Use(
		deps.RequireAuth(),
		deps.RequireCargo(domain.RoleProfessor, domain.RoleAdmin, domain.RoleSuper),
	)
	atribuicoes.GET("", deps.ListarAtribuicoes)
	atribuicoes.POST("", deps.CriarAtribuicao)
	atribuicoes.GET("/:id", deps.VerAtribuicao)
	atribuicoes.PATCH("/:id", deps.EditarAtribuicao)
	atribuicoes.DELETE("/:id", deps.ExcluirAtribuicao)
	atribuicoes.GET("/:id/analytics", deps.AtribuicaoAnalytics)
	atribuicoes.GET("/:id/dashboard", deps.DashboardAtividade)
	atribuicoes.GET("/:id/monitor/alunos/:aluno_id/tentativa", deps.MonitorObterTentativa)

	// Tentativa: rascunho do aluno por atribuição (PROJETO §Tentativa);
	// aqui vai só RequireAuth — o serviço exige cargo student e matrícula
	// ativa (professor/admin são 403; sem matrícula é 404).
	tent := v1.Group("/atribuicoes/:id/tentativa")
	tent.Use(deps.RequireAuth())
	tent.POST("", deps.AbrirTentativa)
	tent.GET("", deps.LerTentativa)
	tent.PUT("", deps.GravarTentativa)

	// Submissão: entrega final do aluno + entregas do professor
	// (regras no serviço — student + matrícula; dono|staff na listagem).
	sub := v1.Group("/atribuicoes/:id")
	sub.Use(deps.RequireAuth())
	sub.POST("/submissao", deps.EntregarSubmissao)
	sub.GET("/submissoes", deps.ListarSubmissoes)
	sub.POST("/coletar/:aluno_id", deps.ColetarRascunho)
	sub.POST("/correcoes/publicar", deps.publicarCorrecoesLote)
	sub.POST("/monitor/alunos/:aluno_id/reexecutar", deps.MonitorReexecutar)
	sub.DELETE("/monitor/alunos/:aluno_id/submissao", deps.MonitorExcluir)
	sub.GET("/monitor/alunos/:aluno_id/submissao", deps.MonitorObterSubmissao)
	sub.GET("/monitor/alunos/:aluno_id/tarefas/:ordem/arquivo", deps.MonitorBaixarArquivo)

	// Correção: professor dono|staff no serviço (§5.4); aluno vê o
	// enviado depois de publicar (§Visibilidade).
	submissoesCorrecao := v1.Group("/submissoes/:id")
	submissoesCorrecao.Use(deps.RequireAuth())
	submissoesCorrecao.GET("", deps.MinhaSubmissao) // própria submissão (aluno)
	submissoesCorrecao.DELETE("", deps.ExcluirSubmissao)
	submissoesCorrecao.GET("/correcao", deps.verCorrecao)
	submissoesCorrecao.PATCH("/correcao", deps.editarCorrecao)
	submissoesCorrecao.POST("/correcao/confirmar", deps.confirmarCorrecao)
	submissoesCorrecao.POST("/correcao/publicar", deps.publicarCorrecao)
	submissoesCorrecao.POST("/correcao/reexecutar", deps.reexecutarCorrecao)
	submissoesCorrecao.GET("/minha", deps.minhaCorrecao)
	submissoesCorrecao.GET("/tarefas/:tarefa_id/arquivo", deps.baixarArquivoSubmissao)

	// Callback do Judge0 (rede interna; chave compartilhada validada no
	// handler — config em SENO_JUDGE0_CALLBACK_KEY). Judge0 1.13 envia PUT;
	// mantemos POST também por compatibilidade.
	r.PUT("/v1/judge0/callback", deps.callbackJudge0)
	r.POST("/v1/judge0/callback", deps.callbackJudge0)

	// Execução de teste (PROJETO §Execução de teste): aluno "testar"
	// (com histórico 7d e limite 5/min no serviço) e testar do professor
	// no banco de tarefas (sem histórico). Escopo por regras no serviço.
	testes := v1.Group("/atribuicoes/:id/testar")
	testes.Use(deps.RequireAuth())
	testes.POST("", deps.TestarTarefa)

	historico := v1.Group("/me/testes")
	historico.Use(deps.RequireAuth())
	historico.GET("", deps.HistoricoTestes)

	tarefasTestar := v1.Group("/tarefas/:id/testar")
	tarefasTestar.Use(deps.RequireAuth())
	tarefasTestar.POST("", deps.TestarTarefaProfessor)

	// Visão do aluno na atribuição (RequireAuth só; regras no serviço —
	// student + matrícula ativa).
	aluno := v1.Group("/atribuicoes/:id/aluno")
	aluno.Use(deps.RequireAuth())
	aluno.GET("", deps.ViewAluno)

	// Entrar no Monitor (Fase 9.1): aluno autenticado recebe `st` curto +
	// URL de entrada; regras (student, matrícula, transferido) no serviço.
	sub.GET("/entrar", deps.EntrarMonitor)

	// Portal aluno: turmas e atribuições do próprio usuário (§Portal
	// Aluno); cargo student exigido no serviço.
	me := v1.Group("/me")
	me.Use(deps.RequireAuth())
	me.GET("/turmas", deps.MinhasTurmas)
	me.GET("/turmas/:id", deps.MinhaTurma)
	me.GET("/atribuicoes", deps.MinhasAtribuicoes)

	// Administração: métricas globais da plataforma (staff: admin ou super).
	admin := v1.Group("/admin")
	admin.Use(
		deps.RequireAuth(),
		deps.RequireCargo(domain.RoleAdmin, domain.RoleSuper),
	)
	admin.GET("/metricas", deps.AdminMetricas)
}
