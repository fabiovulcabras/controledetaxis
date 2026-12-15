import { describe, expect, it } from "vitest";
import { comTransportePropio, linkGoogleMaps, montarRoteiros, semRegiao, textoParaMapa, turnoDoHorario, type PontoColab } from "../lib/maxtour";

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
