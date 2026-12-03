// Catálogo de fornecedores de recebimento (t-rec, etapa 1).
// Cada fornecedor real (TEF house, Pix de banco, link de cartão) entra aqui como UM item a mais, com o
// módulo que traduz a API dele para o contrato (contrato.ts). As telas leem este catálogo: nada muda nelas.
import type { Capacidade, Conector } from "./contrato.ts";
import { criarSimulado } from "./simulado.ts";

export type Campo = { nome: string; rotulo: string; segredo: boolean; obrigatorio: boolean };
export type Fornecedor = {
  id: string;
  nome: string;
  capacidades: Capacidade[];
  campos: Campo[];
  terminal?: { rotulo: string };
  fabrica(publicos: Record<string, string>, segredos: Record<string, string>, ambiente: "teste" | "producao"): Conector;
};

// Estado do simulado por conector, enquanto a função está quente (só bancada).
const estadosSimulado = new Map<string, Map<string, never>>();

const SIMULADO: Fornecedor = {
  id: "simulado",
  nome: "Simulado (bancada de teste)",
  capacidades: ["pix", "link_cartao", "maquininha"],
  campos: [
    { nome: "token", rotulo: "Token", segredo: true, obrigatorio: true },
    { nome: "loja", rotulo: "Código da loja", segredo: false, obrigatorio: false },
  ],
  terminal: { rotulo: "Código do terminal" },
  fabrica(publicos, segredos) {
    const chave = String(publicos.loja || "") + "|" + String(segredos.token || "");
    let estado = estadosSimulado.get(chave);
    if (!estado) { estado = new Map(); estadosSimulado.set(chave, estado); }
    return criarSimulado(segredos, estado as Map<string, never>);
  },
};

// Fornecedores reais: nenhum na etapa 1 (cada um é uma tarefa da etapa 5).
const REAIS: Fornecedor[] = [];

export function catalogo(env: { simulado: boolean }): Fornecedor[] {
  return env.simulado ? [...REAIS, SIMULADO] : [...REAIS];
}
export function fornecedor(id: string, env: { simulado: boolean }): Fornecedor | null {
  return catalogo(env).find((f) => f.id === id) || null;
}
