import { describe, expect, it } from "vitest";
import { linkGoogleMaps, montarRoteiros, textoParaMapa, type PontoColab } from "../lib/maxtour";

const origem = { lat: -22.85, lng: -46.32 };
const pessoa = (i: number, lat: number, lng: number): PontoColab => ({ id: String(i), codigo: String(i), nome: `P${i}`, endereco: "R", bairro: null, cidade: null, uf: null, ponto: { lat, lng } });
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
  it("separa por horário de trabalho e ordena os grupos", () => {
    const g = gente.map((p, i) => ({ ...p, horario: i % 2 ? "14:00 AS 22:00" : "06:00 AS 14:00" }));
    const r = montarRoteiros(origem, g, 44);
    expect(r.map((x) => x.horario)).toEqual(["06:00 AS 14:00", "14:00 AS 22:00"]);
    expect(r.map((x) => x.numero)).toEqual([1, 2]);
    expect(r.every((x) => new Set(x.pessoas.map((p) => p.horario)).size === 1)).toBe(true);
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
