// Roteirização Maxtour: monta os roteiros de ônibus/van a partir dos endereços da planilha de ativos.
// Só funções puras: a localização no mapa (Google) vem da API; aqui se agrupa, ordena e desenha.
import { distanciaReta, type Ponto } from "./distancia";
import type { Ativo } from "./importacao-ativos";

export type PontoColab = { id: string; codigo: string; nome: string; endereco: string; bairro: string | null; cidade: string | null; uf: string | null; ponto: Ponto; /** Horário de trabalho (horario_fixo do cadastro, ou a coluna Horario da planilha de ativos). */ horario?: string | null; /** Transporte próprio definido no cadastro: fica fora dos roteiros. */ proprio?: boolean; /** Cargo do cadastro (coluna Cargo da planilha de ativos). */ cargo?: string | null };
export type Roteiro = { numero: number; pessoas: PontoColab[]; km: number; /** Turno (início-fim, ex.: "05:00-14:24") de quem vai neste roteiro; null se o cadastro não tem horário de turno. */ horario: string | null; /** Região atendida (id de REGIOES). */ regiao: string };

const FATOR_RUA = 1.3;
/** Máximo de pontos no link do Google Maps (origem + paradas). */
export const MAX_PONTOS_LINK = 25;

/** Texto enviado ao Google para achar a casa: endereço, bairro, cidade/UF. */
export function textoParaMapa(a: Pick<Ativo, "endereco" | "bairro" | "cidade" | "uf">): string {
  return [a.endereco, a.bairro, [a.cidade, a.uf].filter(Boolean).join(" - "), "Brasil"].filter(Boolean).join(", ");
}

const rumo = (o: Ponto, p: Ponto) => Math.atan2(p.lat - o.lat, (p.lng - o.lng) * Math.cos((o.lat * Math.PI) / 180));
const kmRua = (a: Ponto, b: Ponto) => distanciaReta(a, b) * FATOR_RUA;

/** Ordem do percurso: começa pela casa mais longe do destino e segue sempre para a casa mais próxima da última (converge para o CD). */
function ordenar(destino: Ponto, pessoas: PontoColab[]): PontoColab[] {
  const resto = [...pessoas];
  const ordem: PontoColab[] = [];
  let m = 0;
  for (let i = 1; i < resto.length; i++) if (distanciaReta(destino, resto[i].ponto) > distanciaReta(destino, resto[m].ponto)) m = i;
  while (resto.length) {
    const [p] = resto.splice(m, 1);
    ordem.push(p);
    m = 0;
    for (let i = 1; i < resto.length; i++) if (distanciaReta(p.ponto, resto[i].ponto) < distanciaReta(p.ponto, resto[m].ponto)) m = i;
  }
  return ordem;
}

/** Rótulo de quem não tem horário de turno no cadastro. */
export const SEM_HORARIO = "Sem horário";

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/**
 * Regiões atendidas. Cada região tem os próprios ônibus: Extrema e Toledo/Munhoz são dedicadas (não levam gente de outras
 * cidades); Bragança Paulista sai de lá no sentido de Extrema. Cidade fora desta lista não é roteirizada até alguém decidir.
 */
export const REGIOES: { id: string; nome: string; cidades: string[] }[] = [
  { id: "extrema", nome: "Extrema", cidades: ["extrema"] },
  { id: "toledo-munhoz", nome: "Toledo / Munhoz", cidades: ["toledo", "munhoz"] },
  { id: "braganca", nome: "Bragança Paulista / Vargem", cidades: ["braganca paulista", "vargem"] },
];
/** Cidades de quem usa transporte próprio: ficam fora dos roteiros e não geram pergunta. */
export const CIDADES_TRANSPORTE_PROPRIO = ["itapeva", "pedra bela", "embu"];
export const transportePropio = (cidade: string | null | undefined) => CIDADES_TRANSPORTE_PROPRIO.includes(semAcento(cidade ?? ""));
export const regiaoDaCidade = (cidade: string | null | undefined): string | null => {
  const c = semAcento(cidade ?? "");
  return REGIOES.find((r) => r.cidades.includes(c))?.id ?? null;
};
/** Cargos que não entram na roteirização (Menor Aprendiz). */
export const menorAprendiz = (cargo: string | null | undefined) => semAcento(cargo ?? "").includes("menor aprendiz");
/** Terceiro turno (20:28 às 05:00): não entra na roteirização. */
export const TURNO_FORA_ROTEIRO = "20:28-05:00";
export const terceiroTurno = (horario: string | null | undefined) => turnoDoHorario(horario) === TURNO_FORA_ROTEIRO;
/** Quem a regra tira da roteirização, sem depender de endereço: Menor Aprendiz e terceiro turno. */
export const foraPorRegra = (p: Pick<PontoColab, "cargo" | "horario">) => menorAprendiz(p.cargo) || terceiroTurno(p.horario);
export const nomeDaRegiao = (id: string | null) => REGIOES.find((r) => r.id === id)?.nome ?? "";

/** Só o início e o fim do turno: "05:00-11:30/12:30-14:24" → "05:00-14:24"; "13:33 AS 17:33" → "13:33-17:33". Sem duas horas: null. */
export function turnoDoHorario(horario: string | null | undefined): string | null {
  const horas = [...String(horario ?? "").matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)].map((m) => `${m[1].padStart(2, "0")}:${m[2]}`);
  return horas.length >= 2 ? `${horas[0]}-${horas[horas.length - 1]}` : null;
}

/** Quem usa transporte próprio (cidades de CIDADES_TRANSPORTE_PROPRIO), agrupados por cidade. */
export function comTransportePropio(pessoas: PontoColab[]): { cidade: string; pessoas: number }[] {
  const por = new Map<string, number>();
  for (const p of pessoas) if (!foraPorRegra(p) && (p.proprio || transportePropio(p.cidade))) { const c = (p.cidade ?? "").toUpperCase(); por.set(c, (por.get(c) ?? 0) + 1); }
  return [...por].map(([cidade, n]) => ({ cidade, pessoas: n })).sort((x, y) => y.pessoas - x.pessoas);
}

/** Quem não é roteirizado e ninguém definiu o que fazer: cidade sem região nem transporte próprio, agrupados por cidade (para perguntar). */
export function semRegiao(pessoas: PontoColab[]): { cidade: string; pessoas: number }[] {
  const por = new Map<string, number>();
  for (const p of pessoas) if (!p.proprio && !foraPorRegra(p) && !regiaoDaCidade(p.cidade) && !transportePropio(p.cidade)) { const c = (p.cidade ?? "(sem cidade)").toUpperCase(); por.set(c, (por.get(c) ?? 0) + 1); }
  return [...por].map(([cidade, n]) => ({ cidade, pessoas: n })).sort((x, y) => y.pessoas - x.pessoas);
}

/**
 * Monta os roteiros. Ninguém de turno (início e fim) diferente ou de região diferente divide ônibus; dentro de cada
 * turno e região, agrupa por localização (ver montarGrupo). Saem em ordem de turno e, no mesmo turno, de região.
 */
export function montarRoteiros(origem: Ponto, pessoas: PontoColab[], capacidade: number, destino: Ponto = origem): Roteiro[] {
  const grupos = new Map<string, PontoColab[]>();
  for (const p of pessoas) {
    const regiao = regiaoDaCidade(p.cidade);
    if (!regiao || p.proprio || foraPorRegra(p)) continue;
    const chave = `${turnoDoHorario(p.horario) ?? ""}|${regiao}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), p]);
  }
  const minutos = (t: string) => { const m = /^(\d\d):(\d\d)/.exec(t); return m ? Number(m[1]) * 60 + Number(m[2]) : Infinity; };
  const ordemRegiao = (id: string) => REGIOES.findIndex((r) => r.id === id);
  const chaves = [...grupos.keys()].sort((a, b) => {
    const [ta, ra] = a.split("|"), [tb, rb] = b.split("|");
    return (ta === "" ? 1 : tb === "" ? -1 : minutos(ta) - minutos(tb) || ta.localeCompare(tb)) || ordemRegiao(ra) - ordemRegiao(rb);
  });
  const roteiros: Roteiro[] = [];
  for (const k of chaves) {
    const [turno, regiao] = k.split("|");
    for (const r of montarGrupo(origem, grupos.get(k)!, capacidade, destino)) roteiros.push({ ...r, numero: roteiros.length + 1, horario: turno || null, regiao });
  }
  return roteiros;
}

/**
 * Divide as pessoas de um mesmo turno e região em roteiros de até `capacidade` lugares. Varre ao redor do destino (por
 * ângulo), então cada roteiro fica numa área só; a ordem de cada um vai da casa mais longe até o CD.
 */
function montarGrupo(origem: Ponto, pessoas: PontoColab[], capacidade: number, destino: Ponto): Roteiro[] {
  const cap = Math.max(1, Math.floor(capacidade));
  // Todos convergem para o destino (CD): a varredura por ângulo é feita ao redor dele
  const porAngulo = [...pessoas].sort((a, b) => rumo(destino, a.ponto) - rumo(destino, b.ponto));
  const grupos = Math.ceil(porAngulo.length / cap);
  const tam = grupos ? Math.ceil(porAngulo.length / grupos) : cap; // grupos de tamanho parecido
  const roteiros: Roteiro[] = [];
  for (let i = 0; i < porAngulo.length; i += tam) {
    const ordem = ordenar(destino, porAngulo.slice(i, i + tam));
    let km = 0, ant = origem;
    for (const p of ordem) { km += kmRua(ant, p.ponto); ant = p.ponto; }
    km += kmRua(ant, destino);
    roteiros.push({ numero: roteiros.length + 1, pessoas: ordem, km: Math.round(km * 10) / 10, horario: null, regiao: "" });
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

/** Distância máxima (km, em linha reta) que o colaborador anda de casa até o ponto. */
export const RAIO_PONTO_KM = 1;
/** Turno do cadastro de colaboradores → turno dos pontos pré-definidos (o ônibus chega um pouco depois do fim real). */
export const TURNOS_PONTOS: Record<string, string> = { "05:00-14:24": "05:00-14:48", "07:55-17:19": "08:00-18:00" };

export type PontoEmb = { id: string; nome: string; rota: string | null; turno: string | null; lat: number | null; lng: number | null };
export type Associacao = { pessoa: PontoColab; ponto: PontoEmb; km: number; longe: boolean };
export type ResultadoPontos = {
  associacoes: Associacao[];
  /** Pontos do turno e da região sem nenhum colaborador associado. */
  pontosVazios: PontoEmb[];
  /** Colaboradores roteirizáveis cujo turno não tem pontos cadastrados. */
  semPontos: PontoColab[];
};

/** Região de uma rota de pontos pelo nome ("Bragança 1", "Extrema 2", "Toledo / Munhoz"…). */
export function regiaoDaRota(rota: string | null | undefined): string | null {
  const r = semAcento(rota ?? "");
  return r.startsWith("braganca") ? "braganca" : r.startsWith("extrema") ? "extrema" : r.startsWith("toledo") ? "toledo-munhoz" : null;
}

/**
 * Liga cada colaborador ao ponto mais próximo do mesmo turno e da mesma região (linha reta). Passou de RAIO_PONTO_KM
 * fica marcado como "longe". Quem tem transporte próprio ou cidade sem região fica de fora.
 */
export function associarPontos(pessoas: PontoColab[], pontos: PontoEmb[], raioKm = RAIO_PONTO_KM): ResultadoPontos {
  const comPos = pontos.filter((p) => p.lat != null && p.lng != null && p.turno);
  const associacoes: Associacao[] = [], semPontos: PontoColab[] = [];
  const usados = new Set<string>();
  for (const pessoa of pessoas) {
    const regiao = regiaoDaCidade(pessoa.cidade);
    if (pessoa.proprio || foraPorRegra(pessoa) || !regiao) continue;
    const t = turnoDoHorario(pessoa.horario);
    const turnoPonto = t ? TURNOS_PONTOS[t] : undefined;
    const cands = turnoPonto ? comPos.filter((p) => p.turno === turnoPonto && regiaoDaRota(p.rota) === regiao) : [];
    if (!cands.length) { semPontos.push(pessoa); continue; }
    let melhor = cands[0], d = Infinity;
    for (const c of cands) { const x = distanciaReta(pessoa.ponto, { lat: c.lat!, lng: c.lng! }); if (x < d) { d = x; melhor = c; } }
    usados.add(melhor.id);
    associacoes.push({ pessoa, ponto: melhor, km: Math.round(d * 100) / 100, longe: d > raioKm });
  }
  const turnosComGente = new Set(associacoes.map((a) => a.ponto.turno));
  const pontosVazios = comPos.filter((p) => !usados.has(p.id) && turnosComGente.has(p.turno));
  return { associacoes, pontosVazios, semPontos };
}

/** Por que o colaborador não entra nos roteiros (null se entra). Não cobre quem nem chegou a ser localizado no mapa. */
export function motivoForaDoRoteiro(p: PontoColab): string | null {
  if (menorAprendiz(p.cargo)) return "Cargo Menor Aprendiz (fora da roteirização)";
  if (terceiroTurno(p.horario)) return `Terceiro turno (${TURNO_FORA_ROTEIRO}): fora da roteirização`;
  if (p.proprio) return "Transporte próprio (definido no cadastro)";
  if (transportePropio(p.cidade)) return `Transporte próprio (cidade ${(p.cidade ?? "").toUpperCase()})`;
  if (!regiaoDaCidade(p.cidade)) return `Cidade sem regra de roteirização (${(p.cidade ?? "sem cidade").toUpperCase()}): aguardando sua decisão`;
  return null;
}

/** Pessoa no retrato publicado: sem código nem telefone, só o necessário para a Max Tour rodar o roteiro. */
export type PessoaPublicada = PontoColab & { embarque?: string | null; kmEmbarque?: number | null; embarqueTurno?: string | null; embarqueRota?: string | null };
export type RoteiroPublicado = Omit<Roteiro, "pessoas"> & { pessoas: PessoaPublicada[] };
export type PontoPublicado = { nome: string; endereco: string; bairro: string | null; cidade: string | null; rota: string | null; turno: string | null; horario_passagem: string | null; lat: number; lng: number };
export type PublicacaoMaxtour = {
  saida: Ponto & { endereco: string };
  chegada: Ponto;
  capacidade: number;
  horarios: { nome: string; hora: string }[];
  pontos: PontoPublicado[];
  roteiros: RoteiroPublicado[];
};

/** Monta o retrato do roteiro para a Max Tour (maxtour_publicado). Cada pessoa leva o ponto de embarque mais próximo, se houver. */
export function montarPublicacao(a: {
  saida: Ponto & { endereco: string }; chegada: Ponto; capacidade: number;
  horarios: { nome: string; horario_chegada: string }[];
  pontos: (PontoEmb & { endereco: string; bairro: string | null; cidade: string | null; horario_passagem: string | null })[];
  roteiros: Roteiro[]; associacoes: Associacao[];
}): PublicacaoMaxtour {
  const porPessoa = new Map(a.associacoes.map((x) => [x.pessoa.id, x]));
  return {
    saida: a.saida, chegada: a.chegada, capacidade: a.capacidade,
    horarios: a.horarios.map((h) => ({ nome: h.nome, hora: h.horario_chegada.slice(0, 5) })),
    pontos: a.pontos.filter((p) => p.lat != null && p.lng != null).map((p) => ({ nome: p.nome, endereco: p.endereco, bairro: p.bairro, cidade: p.cidade, rota: p.rota, turno: p.turno, horario_passagem: p.horario_passagem ? p.horario_passagem.slice(0, 5) : null, lat: p.lat!, lng: p.lng! })),
    roteiros: a.roteiros.map((r) => ({ ...r, pessoas: r.pessoas.map((p) => {
      const x = porPessoa.get(p.id);
      return { id: p.id, codigo: "", nome: p.nome, endereco: p.endereco, bairro: p.bairro, cidade: p.cidade, uf: p.uf, ponto: p.ponto, embarque: x?.ponto.nome ?? null, kmEmbarque: x?.km ?? null, embarqueTurno: x?.ponto.turno ?? null, embarqueRota: x?.ponto.rota ?? null };
    }) })),
  };
}

export type ParadaQuadro = { ponto: PontoPublicado; pessoas: PessoaPublicada[] };
export type RotaQuadro = { rota: string; paradas: ParadaQuadro[]; passageiros: number; primeira: string | null };
export type TurnoQuadro = { turno: string; rotas: RotaQuadro[]; passageiros: number };

const minutosDe = (t: string | null | undefined) => { const m = /^(\d\d):(\d\d)/.exec(t ?? ""); return m ? Number(m[1]) * 60 + Number(m[2]) : Infinity; };

/**
 * Quadro de embarque para a Max Tour: por turno e por rota, os pontos na ordem do horário e quem embarca em cada um.
 * Quem não tem ponto de embarque (turno sem pontos cadastrados) fica em `porEndereco`, nos roteiros casa a casa.
 */
export function quadroEmbarque(pub: PublicacaoMaxtour): { turnos: TurnoQuadro[]; porEndereco: RoteiroPublicado[] } {
  const embarcam = new Map<string, PessoaPublicada[]>();
  const porEndereco: RoteiroPublicado[] = [];
  for (const r of pub.roteiros) {
    const turnoPonto = (r.horario && TURNOS_PONTOS[r.horario]) || null;
    const semPonto: PessoaPublicada[] = [];
    for (const p of r.pessoas) {
      if (!p.embarque || !turnoPonto) { semPonto.push(p); continue; }
      const k = `${p.embarqueTurno ?? turnoPonto}|${p.embarque}`;
      embarcam.set(k, [...(embarcam.get(k) ?? []), p]);
    }
    if (semPonto.length) porEndereco.push({ ...r, pessoas: semPonto });
  }
  const turnos = new Map<string, Map<string, ParadaQuadro[]>>();
  for (const pt of pub.pontos) {
    if (!pt.turno) continue;
    const rotas = turnos.get(pt.turno) ?? new Map<string, ParadaQuadro[]>();
    const rota = pt.rota ?? "Sem rota";
    rotas.set(rota, [...(rotas.get(rota) ?? []), { ponto: pt, pessoas: embarcam.get(`${pt.turno}|${pt.nome}`) ?? [] }]);
    turnos.set(pt.turno, rotas);
  }
  const lista: TurnoQuadro[] = [...turnos].map(([turno, rotas]) => {
    const rs: RotaQuadro[] = [...rotas].map(([rota, paradas]) => {
      const ord = [...paradas].sort((a, b) => minutosDe(a.ponto.horario_passagem) - minutosDe(b.ponto.horario_passagem));
      return { rota, paradas: ord, passageiros: ord.reduce((n, x) => n + x.pessoas.length, 0), primeira: ord[0]?.ponto.horario_passagem ?? null };
    }).sort((a, b) => minutosDe(a.primeira) - minutosDe(b.primeira) || a.rota.localeCompare(b.rota));
    return { turno, rotas: rs, passageiros: rs.reduce((n, r) => n + r.passageiros, 0) };
  }).sort((a, b) => minutosDe(a.turno) - minutosDe(b.turno));
  return { turnos: lista, porEndereco };
}

/** Links do Google Maps da rota de pontos (1º ponto → … → CD). Passa de 25 pontos, divide em partes encadeadas. */
export function linksRotaPontos(paradas: Ponto[], destino: Ponto): string[] {
  const todos = [...paradas, destino].map((p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`);
  const links: string[] = [];
  for (let i = 0; i < todos.length - 1; i += MAX_PONTOS_LINK - 1) links.push(`https://www.google.com/maps/dir/${todos.slice(i, i + MAX_PONTOS_LINK).join("/")}`);
  return links;
}
