import { describe, it, expect } from "vitest";
import {
  atividadeEmAndamentoAgora,
  resumirDashboardProfessor,
} from "#lib/professor-dashboard";
import type { Atribuicao, Turma } from "#lib/server/ensino";

const prof = {
  id: 1,
  email: "prof@seno.dev",
  first_name: "Ana",
  last_name: "Silva",
};

function turma(
  id: number,
  ano: number,
  trimestre: number,
  alunos: number,
): Turma {
  return {
    id,
    materia: { id: 1, codigo: "COMP01", nome: "Algoritmos" },
    trimestre,
    ano,
    titulo: `T${id}`,
    total_alunos: alunos,
    professor: prof,
    created_at: "2026-01-01T00:00:00Z",
  };
}

function atrib(id: number, turma_id: number, prazo: string | null): Atribuicao {
  return {
    id,
    turma_id,
    atividade_id: id,
    autocomplete: true,
    prazo,
    pode_atrasado: false,
    turma_titulo: `T${turma_id}`,
    atividade_nome: `Atividade ${id}`,
  };
}

describe("Dashboard do professor (resumirDashboardProfessor)", () => {
  it("soma alunos, ordena próximos prazos e separa encerradas dos últimos 14 dias", () => {
    const agora = new Date("2026-11-29T18:00:00Z");
    const turmas = [turma(1, 2026, 2, 25), turma(2, 2026, 3, 30)];
    const atribuicoes = [
      atrib(10, 1, "2026-12-05T23:59:00Z"),
      atrib(11, 2, "2026-12-01T23:59:00Z"),
      atrib(12, 1, "2026-11-25T23:59:00Z"), // encerrada há 4 dias
      atrib(13, 1, "2026-10-01T23:59:00Z"), // encerrada há mais de 14 dias (ignorada)
      atrib(14, 99, "2026-12-02T23:59:00Z"), // turma não ativa (ignorada)
    ];

    const res = resumirDashboardProfessor(turmas, atribuicoes, agora);

    expect(res.totalAlunos).toBe(55);
    expect(res.proximasAtribuicoes.map((a) => a.id)).toEqual([11, 10]);
    expect(res.encerradasRecentes.map((a) => a.id)).toEqual([12]);
    expect(res.turmasDestaque.map((t) => t.id)).toEqual([2, 1]);
  });

  it("identifica corretamente atividades em andamento (inicio <= agora <= prazo)", () => {
    const agora = new Date("2026-11-29T18:00:00Z");

    expect(
      atividadeEmAndamentoAgora(
        { inicio: "2026-11-29T17:00:00Z", prazo: "2026-11-29T19:00:00Z" },
        agora,
      ),
    ).toBe(true);

    // Ainda não começou
    expect(
      atividadeEmAndamentoAgora(
        { inicio: "2026-11-29T18:30:00Z", prazo: "2026-11-29T20:00:00Z" },
        agora,
      ),
    ).toBe(false);

    // Já encerrou
    expect(
      atividadeEmAndamentoAgora(
        { inicio: "2026-11-29T15:00:00Z", prazo: "2026-11-29T17:30:00Z" },
        agora,
      ),
    ).toBe(false);

    // Sem início definido, antes do prazo
    expect(
      atividadeEmAndamentoAgora(
        { inicio: null, prazo: "2026-11-29T20:00:00Z" },
        agora,
      ),
    ).toBe(true);
  });
});
