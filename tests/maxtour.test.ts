import { describe, expect, it } from "vitest";
import { associarPontos, comTransportePropio, linkGoogleMaps, montarPublicacao, motivoForaDoRoteiro, terceiroTurno, quadroEmbarque, linksRotaPontos, montarRoteiros, semRegiao, textoParaMapa, turnoDoHorario, type PontoColab } from "../lib/maxtour";

const origem = { lat: -22.85, lng: -46.32 };
const pessoa = (i: number, lat: number, lng: number): PontoColab => ({ id: String(i), codigo: String(i), nome: `P${i}`, endereco: "R", bairro: null, cidade: "Extrema", uf: "MG", ponto: { lat, lng } });
const gente = Array.from({ length: 10 }, (_, i) => pessoa(i, -22.85 + Math.sin(i) * 0.05, -46.32 + Math.cos(i) * 0.05));

describe("roteirização Maxtour", () => {
  it("respeita a capacidade e leva todo mundo", () => {
    const r = montarRoteiros(origem, gente, 4);
    expect(r).toHaveLength(3);
    expect(r.every((x) => x.pessoas.length <= 4)).toBe(true);
    expect(r.flatMap((x) => x.pessoas).map((p) => p.id).sort()).toEqual(gente.map((p) => p.id).sort());
  });
  it("inclui a chegada no km e no link", () => {
    const cd = { lat: -22.83, lng: -46.33 };
    const [a] = montarRoteiros(origem, gente.slice(0, 2), 4);
    const [b] = montarRoteiros(origem, gente.slice(0, 2), 4, cd);
    expect(b.km).not.toBe(a.km);
    expect(linkGoogleMaps(origem, b, cd).url.endsWith("/-22.830000,-46.330000")).toBe(true);
  });
  it("considera só o início e o fim do turno", () => {
    expect(turnoDoHorario("05:00-11:30/12:30-14:24")).toBe("05:00-14:24");
    expect(turnoDoHorario("20:28-00:10/01:10-05:00")).toBe("20:28-05:00");
    expect(turnoDoHorario("13:33 AS 17:33")).toBe("13:33-17:33");
    expect(turnoDoHorario("07:55-12:00/13:00-17:19 RH")).toBe("07:55-17:19");
    expect(turnoDoHorario("CARGO DE CONFIANCA")).toBeNull();
  });
  it("turnos com intervalos diferentes e mesmo início e fim dividem o ônibus", () => {
    const g = gente.slice(0, 4).map((p, i) => ({ ...p, horario: i % 2 ? "05:00-11:30/12:30-14:24" : "05:00-10:40/11:40-14:24" }));
    expect(montarRoteiros(origem, g, 44)).toHaveLength(1);
  });
  it("não mistura regiões: Extrema e Toledo/Munhoz são dedicadas; cidade sem regra fica de fora", () => {
    const cid = ["Extrema", "Toledo", "Munhoz", "Bragança Paulista", "Vargem", "Extrema", "Itapeva", "Joanópolis"];
    const g = cid.map((c, i) => ({ ...gente[i], cidade: c, horario: "05:00-14:24" }));
    const r = montarRoteiros(origem, g, 44);
    expect(r.map((x) => [x.regiao, x.pessoas.map((p) => p.cidade)])).toEqual([
      ["extrema", ["Extrema", "Extrema"]], ["toledo-munhoz", expect.arrayContaining(["Toledo", "Munhoz"])], ["braganca", expect.arrayContaining(["Bragança Paulista", "Vargem"])],
    ]);
    expect(semRegiao(g)).toEqual([{ cidade: "JOANÓPOLIS", pessoas: 1 }]);
    expect(comTransportePropio(g)).toEqual([{ cidade: "ITAPEVA", pessoas: 1 }]);
  });
  it("sem gente não há roteiro", () => expect(montarRoteiros(origem, [], 4)).toEqual([]));
  it("monta o texto do endereço e o link", () => {
    expect(textoParaMapa({ endereco: "Rua A, 1", bairro: "Centro", cidade: "Extrema", uf: "MG" })).toBe("Rua A, 1, Centro, Extrema - MG, Brasil");
    const [r] = montarRoteiros(origem, gente.slice(0, 2), 4);
    const l = linkGoogleMaps(origem, r);
    expect(l.url.startsWith("https://www.google.com/maps/dir/-22.850000,-46.320000/")).toBe(true);
    expect(l.cortado).toBe(false);
  });
});

describe("colaboradores x pontos", () => {
  const adm = (id: string, lat: number, lng: number, extra: Partial<PontoColab> = {}): PontoColab => ({ ...pessoa(Number(id), lat, lng), horario: "07:55-12:00/13:00-17:19", ...extra });
  const pt = (id: string, lat: number, lng: number, turno = "08:00-18:00", rota = "Extrema 1") => ({ id, nome: `Ponto ${id}`, rota, turno, lat, lng });
  it("liga ao ponto mais próximo do mesmo turno e região e marca quem passa de 1 km", () => {
    const r = associarPontos([adm("1", -22.85, -46.32), adm("2", -22.85, -46.30)], [pt("a", -22.8505, -46.32), pt("b", -22.9, -46.5), pt("c", -22.85, -46.32, "05:00-14:48"), pt("d", -22.85, -46.32, "08:00-18:00", "Toledo")]);
    expect(r.associacoes.map((a) => [a.pessoa.id, a.ponto.id, a.longe])).toEqual([["1", "a", false], ["2", "a", true]]);
    expect(r.pontosVazios.map((p) => p.id).sort()).toEqual(["b", "d"]);
  });
  it("transporte próprio, turno sem pontos e cidade sem região ficam fora", () => {
    const r = associarPontos([adm("1", -22.85, -46.32, { proprio: true }), adm("2", -22.85, -46.32, { horario: "14:24-23:34" }), adm("3", -22.85, -46.32, { cidade: "Joanópolis" })], [pt("a", -22.85, -46.32)]);
    expect(r.associacoes).toEqual([]);
    expect(r.semPontos.map((p) => p.id)).toEqual(["2"]);
    expect(montarRoteiros(origem, [adm("1", -22.85, -46.32, { proprio: true })], 4)).toEqual([]);
  });
});

describe("publicação para a Max Tour", () => {
  it("leva o ponto de embarque de cada pessoa e não leva o código", () => {
    const p1 = { ...pessoa(1, -22.85, -46.32), codigo: "123", horario: "07:55-12:00/13:00-17:19" };
    const [r] = montarRoteiros(origem, [p1], 4);
    const pt = { id: "a", nome: "Ponto A", rota: "Extrema 1", turno: "08:00-18:00", lat: -22.8505, lng: -46.32, endereco: "R. A", bairro: null, cidade: "Extrema", horario_passagem: "06:28:00" };
    const ass = associarPontos([p1], [pt]).associacoes;
    const pub = montarPublicacao({ saida: { ...origem, endereco: "S" }, chegada: origem, capacidade: 4, horarios: [{ nome: "x", horario_chegada: "07:40:00" }], pontos: [pt, { ...pt, id: "b", lat: null as any }], roteiros: [r], associacoes: ass });
    expect(pub.roteiros[0].pessoas[0]).toMatchObject({ nome: "P1", codigo: "", embarque: "Ponto A" });
    expect(pub.pontos).toHaveLength(1);
    expect(pub.pontos[0].horario_passagem).toBe("06:28");
    expect(pub.horarios).toEqual([{ nome: "x", hora: "07:40" }]);
  });
});

describe("Menor Aprendiz", () => {
  it("fica fora dos roteiros, dos pontos e das contagens", () => {
    const ap = { ...pessoa(1, -22.85, -46.32), cargo: "MENOR APRENDIZ", horario: "07:55-12:00/13:00-17:19" };
    expect(montarRoteiros(origem, [ap], 4)).toEqual([]);
    expect(associarPontos([ap], [{ id: "a", nome: "A", rota: "Extrema 1", turno: "08:00-18:00", lat: -22.85, lng: -46.32 }])).toEqual({ associacoes: [], pontosVazios: [], semPontos: [] });
    expect(motivoForaDoRoteiro(ap)).toBe("Cargo Menor Aprendiz (fora da roteirização)");
    expect(semRegiao([{ ...ap, cidade: "Joanópolis" }])).toEqual([]);
  });
});

describe("quadro de embarque da Max Tour", () => {
  const pt = (nome: string, rota: string, turno: string, h: string) => ({ nome, endereco: "x", bairro: null, cidade: "Extrema", rota, turno, horario_passagem: h, lat: -22.8, lng: -46.3 });
  const pe = (id: string, embarque: string | null) => ({ id, codigo: "", nome: `N${id}`, endereco: "", bairro: null, cidade: "Extrema", uf: "MG", ponto: { lat: 0, lng: 0 }, embarque });
  const pub = {
    saida: { lat: 0, lng: 0, endereco: "" }, chegada: { lat: -22.8, lng: -46.3 }, capacidade: 44, horarios: [],
    pontos: [pt("B", "Extrema 1", "08:00-18:00", "06:40"), pt("A", "Extrema 1", "08:00-18:00", "06:30"), pt("C", "Toledo", "08:00-18:00", "06:35"), pt("D", "Extrema", "05:00-14:48", "03:25")],
    roteiros: [{ numero: 1, pessoas: [pe("1", "A"), pe("2", "A"), pe("3", "B")], km: 1, horario: "07:55-17:19", regiao: "extrema" }, { numero: 2, pessoas: [pe("4", null)], km: 1, horario: "14:24-23:34", regiao: "extrema" }, { numero: 3, pessoas: [pe("5", "D")], km: 1, horario: "05:00-14:24", regiao: "extrema" }],
  };
  it("agrupa por turno e rota, ordena os pontos pelo horário e separa quem não tem ponto", () => {
    const q = quadroEmbarque(pub);
    expect(q.turnos.map((t) => [t.turno, t.passageiros])).toEqual([["05:00-14:48", 1], ["08:00-18:00", 3]]);
    const adm = q.turnos[1];
    expect(adm.rotas.map((r) => r.rota)).toEqual(["Extrema 1", "Toledo"]);
    expect(adm.rotas[0].paradas.map((x) => [x.ponto.nome, x.pessoas.length])).toEqual([["A", 2], ["B", 1]]);
    expect(adm.rotas[1].paradas[0].pessoas).toEqual([]);
    expect(q.porEndereco.map((r) => r.horario)).toEqual(["14:24-23:34"]);
  });
  it("divide o link do Google Maps em partes encadeadas acima de 25 pontos", () => {
    const links = linksRotaPontos(Array.from({ length: 27 }, (_, i) => ({ lat: i, lng: i })), { lat: 9, lng: 9 });
    expect(links.map((u) => u.split("/dir/")[1].split("/").length)).toEqual([25, 4]);
  });
});

describe("terceiro turno", () => {
  it("20:28-05:00 fica fora dos roteiros e dos pontos", () => {
    const n = { ...pessoa(1, -22.85, -46.32), horario: "20:28-00:10/01:10-05:00" };
    expect(terceiroTurno(n.horario)).toBe(true);
    expect(terceiroTurno("05:00-11:30/12:30-14:24")).toBe(false);
    expect(montarRoteiros(origem, [n], 4)).toEqual([]);
    expect(associarPontos([n], [{ id: "a", nome: "A", rota: "Extrema 1", turno: "05:00-14:48", lat: -22.85, lng: -46.32 }]).semPontos).toEqual([]);
    expect(motivoForaDoRoteiro(n)).toBe("Terceiro turno (20:28-05:00): fora da roteirização");
    expect(semRegiao([{ ...n, cidade: "Joanópolis" }])).toEqual([]);
  });
});
