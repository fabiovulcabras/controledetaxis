// Roteirização Maxtour: monta os roteiros de ônibus/van a partir dos endereços da planilha de ativos.
// Só funções puras: a localização no mapa (Google) vem da API; aqui se agrupa, ordena e desenha.
import { distanciaReta, type Ponto } from "./distancia";
import type { Ativo } from "./importacao-ativos";

export type PontoColab = { id: string; codigo: string; nome: string; endereco: string; bairro: string | null; cidade: string | null; uf: string | null; ponto: Ponto; /** Horário de trabalho (coluna Horario da planilha de ativos). */ horario?: string | null };
export type Roteiro = { numero: number; pessoas: PontoColab[]; km: number; /** Horário de trabalho de quem vai neste roteiro; null se o cadastro não tem horário. */ horario: string | null };

const FATOR_RUA = 1.3;
/** Máximo de pontos no link do Google Maps (origem + paradas). */
export const MAX_PONTOS_LINK = 25;

/** Texto enviado ao Google para achar a casa: endereço, bairro, cidade/UF. */
export function textoParaMapa(a: Pick<Ativo, "endereco" | "bairro" | "cidade" | "uf">): string {
  return [a.endereco, a.bairro, [a.cidade, a.uf].filter(Boolean).join(" - "), "Brasil"].filter(Boolean).join(", ");
}

const rumo = (o: Ponto, p: Ponto) => Math.atan2(p.lat - o.lat, (p.lng - o.lng) * Math.cos((o.lat * Math.PI) / 180));
const kmRua = (a: Ponto, b: Ponto) => distanciaReta(a, b) * FATOR_RUA;

/** Ordem de menor deslocamento saindo da origem: sempre a casa mais próxima da última. */
function ordenar(origem: Ponto, pessoas: PontoColab[]): PontoColab[] {
  const resto = [...pessoas];
  const ordem: PontoColab[] = [];
  let atual = origem;
  while (resto.length) {
    let m = 0;
    for (let i = 1; i < resto.length; i++) if (distanciaReta(atual, resto[i].ponto) < distanciaReta(atual, resto[m].ponto)) m = i;
    const [p] = resto.splice(m, 1);
    ordem.push(p); atual = p.ponto;
  }
  return ordem;
}

/** Rótulo de quem não tem horário no cadastro. */
export const SEM_HORARIO = "Sem horário";

/** Hora inicial de um texto de horário ("07:00 AS 16:48" → 420 minutos), para ordenar os grupos; sem hora, vai para o fim. */
const minutoInicial = (h: string) => { const m = /(\d{1,2})[:h.]?(\d{2})?/.exec(h); return m ? Number(m[1]) * 60 + Number(m[2] ?? 0) : Infinity; };

/**
 * Monta os roteiros: primeiro separa as pessoas pelo horário de trabalho (ninguém de horário diferente divide ônibus),
 * depois, dentro de cada horário, agrupa por localização (ver montarGrupo). Os roteiros saem em ordem de horário.
 */
export function montarRoteiros(origem: Ponto, pessoas: PontoColab[], capacidade: number, destino: Ponto = origem): Roteiro[] {
  const porHorario = new Map<string, PontoColab[]>();
  for (const p of pessoas) {
    const h = (p.horario ?? "").trim().replace(/\s+/g, " ");
    porHorario.set(h, [...(porHorario.get(h) ?? []), p]);
  }
  const horarios = [...porHorario.keys()].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : minutoInicial(a) - minutoInicial(b) || a.localeCompare(b)));
  const roteiros: Roteiro[] = [];
  for (const h of horarios) {
    for (const r of montarGrupo(origem, porHorario.get(h)!, capacidade, destino)) roteiros.push({ ...r, numero: roteiros.length + 1, horario: h || null });
  }
  return roteiros;
}

/**
 * Divide as pessoas de um mesmo horário em roteiros de até `capacidade` lugares. Varre ao redor do destino (por ângulo),
 * então cada roteiro fica numa região só; dentro de cada um, a ordem é a do vizinho mais próximo, da origem para fora.
 */
function montarGrupo(origem: Ponto, pessoas: PontoColab[], capacidade: number, destino: Ponto): Roteiro[] {
  const cap = Math.max(1, Math.floor(capacidade));
  // Todos convergem para o destino (CD): a varredura por ângulo é feita ao redor dele
  const porAngulo = [...pessoas].sort((a, b) => rumo(destino, a.ponto) - rumo(destino, b.ponto));
  const grupos = Math.ceil(porAngulo.length / cap);
  const tam = grupos ? Math.ceil(porAngulo.length / grupos) : cap; // grupos de tamanho parecido
  const roteiros: Roteiro[] = [];
  for (let i = 0; i < porAngulo.length; i += tam) {
    const ordem = ordenar(origem, porAngulo.slice(i, i + tam));
    let km = 0, ant = origem;
    for (const p of ordem) { km += kmRua(ant, p.ponto); ant = p.ponto; }
    km += kmRua(ant, destino);
    roteiros.push({ numero: roteiros.length + 1, pessoas: ordem, km: Math.round(km * 10) / 10, horario: null });
  }
  return roteiros;
}

/** Link do Google Maps com o percurso (saída → casas → destino). Passa de MAX_PONTOS_LINK, o link leva só as primeiras casas. */
export function linkGoogleMaps(origem: Ponto, r: Roteiro, destino: Ponto = origem): { url: string; cortado: boolean } {
  const casas = r.pessoas.slice(0, MAX_PONTOS_LINK - 2);
  const pts = [origem, ...casas.map((p) => p.ponto), destino].map((p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`);
  return { url: `https://www.google.com/maps/dir/${pts.join("/")}`, cortado: r.pessoas.length > casas.length };
}

/** Projeta os pontos (equirretangular) numa caixa de largura x altura, com margem. */
export function projetar(pontos: Ponto[], largura: number, altura: number, margem = 24): (p: Ponto) => { x: number; y: number } {
  if (!pontos.length) return () => ({ x: largura / 2, y: altura / 2 });
  const lat0 = pontos.reduce((s, p) => s + p.lat, 0) / pontos.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xs = pontos.map((p) => p.lng * k), ys = pontos.map((p) => p.lat);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const escala = Math.min((largura - 2 * margem) / Math.max(x1 - x0, 1e-6), (altura - 2 * margem) / Math.max(y1 - y0, 1e-6));
  const dx = (largura - (x1 - x0) * escala) / 2, dy = (altura - (y1 - y0) * escala) / 2;
  return (p) => ({ x: dx + (p.lng * k - x0) * escala, y: altura - (dy + (p.lat - y0) * escala) });
}
