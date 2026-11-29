import { describe, it, expect } from "vitest";
import {
  calcularTotalPontos,
  chaveRascunhoAtividade,
  reordenarItens,
  rotuloTipoTarefa,
  serializarItensParaSalvar,
  snapshotEstadoAtividade,
  validarRascunhoAtividade,
  type ItemTarefaAtividade,
} from "../src/lib/atividade-editor";

describe("Editor de atividades", () => {
  describe("calcularTotalPontos", () => {
    it("soma corretamente a pontuação das tarefas ignorando valores inválidos ou negativos", () => {
      expect(
        calcularTotalPontos([
          { valor_pts: 10 },
          { valor_pts: 25 },
          { valor_pts: -5 },
          { valor_pts: NaN },
          { valor_pts: 5.9 },
        ]),
      ).toBe(40);
    });

    it("retorna 0 para lista vazia", () => {
      expect(calcularTotalPontos([])).toBe(0);
    });
  });

  describe("reordenarItens", () => {
    it("reordena tarefas ao arrastar pela barra lateral", () => {
      expect(reordenarItens(["a", "b", "c"], 0, 2)).toEqual(["b", "a", "c"]);
      expect(reordenarItens(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
      expect(reordenarItens(["a", "b", "c"], 0, 3)).toEqual(["b", "c", "a"]);
    });
  });

  describe("serializarItensParaSalvar", () => {
    it("serializa tarefas existentes do banco e tarefas novas inline juntas na ordem", () => {
      const itens: ItemTarefaAtividade[] = [
        {
          chave: "banco-4",
          tarefa_id: 4,
          doBanco: true,
          nome: "Existente",
          enunciado: "Enunciado existente",
          tipo: "programacao",
          valor_pts: 15,
          linguagem: "cpp",
        },
        {
          chave: "nova-1",
          tarefa_id: null,
          doBanco: false,
          nome: "  Nova questão  ",
          enunciado: "  Calcule a soma  ",
          tipo: "programacao",
          valor_pts: 20,
          linguagem: "python",
        },
        {
          chave: "nova-2",
          tarefa_id: null,
          doBanco: false,
          nome: "Relatório",
          enunciado: "Envie o PDF",
          tipo: "arquivo_submissao",
          valor_pts: 30,
          linguagem: "python",
        },
      ];

      expect(JSON.parse(serializarItensParaSalvar(itens))).toEqual([
        { nova: false, tarefa_id: 4, valor_pts: 15, linguagem: "cpp" },
        {
          nova: true,
          nome: "Nova questão",
          enunciado: "Calcule a soma",
          tipo: "programacao",
          valor_pts: 20,
          linguagem: "python",
        },
        {
          nova: true,
          nome: "Relatório",
          enunciado: "Envie o PDF",
          tipo: "arquivo_submissao",
          valor_pts: 30,
          linguagem: "",
        },
      ]);
    });
  });

  describe("rotuloTipoTarefa", () => {
    it("formata os tipos corretamente", () => {
      expect(rotuloTipoTarefa("programacao")).toBe("Programação");
      expect(rotuloTipoTarefa("arquivo_submissao")).toBe(
        "Submissão de arquivo",
      );
      expect(rotuloTipoTarefa(undefined)).toBe("Programação");
    });
  });

  describe("snapshotEstadoAtividade e persistência de rascunho", () => {
    const baseItens: ItemTarefaAtividade[] = [
      {
        chave: "banco-1",
        tarefa_id: 1,
        doBanco: true,
        nome: "Soma",
        enunciado: "Some dois números",
        tipo: "programacao",
        valor_pts: 10,
        linguagem: "python",
      },
    ];

    it("detecta diferenças ao mudar nome, pontos, ordem ou tarefas", () => {
      const s1 = snapshotEstadoAtividade("Prova 1", baseItens);
      const s2 = snapshotEstadoAtividade("Prova 1", [...baseItens]);
      const s3 = snapshotEstadoAtividade("Prova 2", baseItens);
      const s4 = snapshotEstadoAtividade("Prova 1", [
        { ...baseItens[0]!, valor_pts: 20 },
      ]);

      expect(s1).toBe(s2);
      expect(s1).not.toBe(s3);
      expect(s1).not.toBe(s4);
    });

    it("gera chave única por atividade e valida rascunho salvo", () => {
      expect(chaveRascunhoAtividade(42)).toBe("seno:atividade-rascunho:42");
      expect(
        validarRascunhoAtividade({
          nome: "Prova 1",
          itens: baseItens,
          seqNova: 3,
        }),
      ).toEqual({
        nome: "Prova 1",
        itens: baseItens,
        seqNova: 3,
      });
      expect(validarRascunhoAtividade({ nome: 123 })).toBeNull();
      expect(validarRascunhoAtividade(null)).toBeNull();
    });
  });
});
