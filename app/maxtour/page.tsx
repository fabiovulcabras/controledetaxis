"use client";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { chamarApi } from "@/lib/api";
import { Badge, KpiCard } from "@/components/UI";
import { Campo, TopoPagina } from "@/components/Formulario";
import { lerPlanilhaXlsx } from "@/lib/xlsx-leitura";
import { lerAtivos } from "@/lib/importacao-ativos";
import { baixarXlsx } from "@/lib/xlsx";
import { linkGoogleMaps, montarRoteiros, projetar, textoParaMapa, type PontoColab, type Roteiro } from "@/lib/maxtour";

type Unidade = { id: string; nome: string };
type Ponto = { lat: number; lng: number };
type Resposta = { unidade: { ponto: Ponto; texto: string } | null; pontos: { id: string; lat: number | null; lng: number | null }[] };
const CORES = ["#0D2C54", "#d97706", "#15803d", "#b91c1c", "#7c3aed", "#0e7490", "#be185d", "#4d7c0f", "#c2410c", "#475569"];
const LOTE = 20;
const L = 860, A = 520;

export default function Maxtour() {
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [unidadeId, setUnidadeId] = useState("");
  const [capacidade, setCapacidade] = useState(44);
  const [arquivo, setArquivo] = useState("");
  const [pessoas, setPessoas] = useState<PontoColab[]>([]);
  const [naoAchados, setNaoAchados] = useState<string[]>([]);
  const [semEndereco, setSemEndereco] = useState(0);
  const [origem, setOrigem] = useState<Ponto | null>(null);
  const [progresso, setProgresso] = useState("");
  const [erro, setErro] = useState("");
  const [avisos, setAvisos] = useState<string[]>([]);
  const [destacado, setDestacado] = useState<number | null>(null);

  useEffect(() => {
    supabase.from("unidades").select("id,nome").eq("ativo", true).order("nome").then(({ data }) => {
      setUnidades((data ?? []) as Unidade[]);
      if (data?.length === 1) setUnidadeId(data[0].id);
    });
  }, []);

  const importar = async (f: File) => {
    setErro(""); setAvisos([]); setPessoas([]); setNaoAchados([]); setOrigem(null); setDestacado(null);
    if (!unidadeId) { setErro("Escolha antes a unidade (ponto de partida do roteiro)."); return; }
    try {
      setArquivo(f.name);
      const { registros, erros, avisos: av } = lerAtivos(await lerPlanilhaXlsx(await f.arrayBuffer()));
      if (erros.length) { setErro(erros.slice(0, 5).join(" ")); return; }
      const comEnd = registros.filter((r) => r.endereco && r.cidade);
      setSemEndereco(registros.length - comEnd.length);
      setAvisos(av.slice(0, 5));
      const achadas: PontoColab[] = [], falhas: string[] = [];
      let o: Ponto | null = null;
      for (let i = 0; i < comEnd.length || i === 0; i += LOTE) {
        setProgresso(`Localizando endereços no Google Maps: ${Math.min(i, comEnd.length)} de ${comEnd.length}…`);
        const parte = comEnd.slice(i, i + LOTE);
        const r = await chamarApi<Resposta>("/api/maxtour/localizar", { unidade_id: i === 0 ? unidadeId : undefined, itens: parte.map((a) => ({ id: a.codigo, texto: textoParaMapa(a) })) });
        if (r.unidade) o = r.unidade.ponto;
        for (const a of parte) {
          const p = r.pontos.find((x) => x.id === a.codigo);
          if (p?.lat != null && p.lng != null) achadas.push({ id: a.codigo, codigo: a.codigo, nome: a.nome, endereco: a.endereco ?? "", bairro: a.bairro, cidade: a.cidade, uf: a.uf, ponto: { lat: p.lat, lng: p.lng } });
          else falhas.push(`${a.nome} (${a.codigo})`);
        }
        if (!comEnd.length) break;
      }
      setOrigem(o); setPessoas(achadas); setNaoAchados(falhas);
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível importar a planilha."); }
    finally { setProgresso(""); }
  };

  const roteiros: Roteiro[] = useMemo(() => (origem && pessoas.length ? montarRoteiros(origem, pessoas, capacidade) : []), [origem, pessoas, capacidade]);
  const proj = useMemo(() => projetar([...(origem ? [origem] : []), ...pessoas.map((p) => p.ponto)], L, A), [origem, pessoas]);
  const kmTotal = Math.round(roteiros.reduce((s, r) => s + r.km, 0) * 10) / 10;

  const exportar = () => baixarXlsx("roteirizacao-maxtour.xlsx", "Maxtour",
    [{ titulo: "Roteiro", largura: 9, formato: "inteiro" }, { titulo: "Ordem", largura: 8, formato: "inteiro" }, { titulo: "Código", largura: 12 }, { titulo: "Colaborador", largura: 36 },
      { titulo: "Endereço", largura: 44 }, { titulo: "Bairro", largura: 24 }, { titulo: "Cidade", largura: 22 }, { titulo: "Km do roteiro (estimado)", largura: 22, formato: "decimal" }],
    roteiros.flatMap((r) => r.pessoas.map((p, i) => [r.numero, i + 1, p.codigo, p.nome, p.endereco, p.bairro, p.cidade, i === 0 ? r.km : null])));

  return (
    <>
      <TopoPagina titulo="Roteirização - Maxtour" subtitulo="Importe a lista de ativos: o app localiza o endereço de cada colaborador (colunas Endereco, Bairro e Cidade) no Google Maps e monta os roteiros a partir da unidade." />
      <section className="card">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
          <Campo rotulo="Unidade (ponto de partida)">
            <select value={unidadeId} onChange={(e) => setUnidadeId(e.target.value)}>
              <option value="">Escolha…</option>
              {unidades.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
            </select>
          </Campo>
          <Campo rotulo="Lugares por veículo" ajuda="Cada roteiro leva até esta quantidade de colaboradores.">
            <input type="number" min={1} max={200} value={capacidade} onChange={(e) => setCapacidade(Math.max(1, Number(e.target.value) || 1))} />
          </Campo>
          <Campo rotulo="Lista de ativos (.xlsx)" ajuda="Mesmo modelo da Importação de Ativos.">
            <input type="file" accept=".xlsx" disabled={!!progresso} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importar(f); }} />
          </Campo>
        </div>
        {progresso && <p className="texto-fraco" role="status" style={{ margin: "12px 0 0" }}>{progresso}</p>}
      </section>

      {erro && <div className="err" style={{ marginTop: 16 }}>{erro}</div>}
      {(avisos.length > 0 || semEndereco > 0 || naoAchados.length > 0) && (
        <div className="resumo-entrada" style={{ marginTop: 16 }}>
          {avisos.map((a) => <div key={a}>{a}</div>)}
          {semEndereco > 0 && <div>{semEndereco} colaborador(es) sem endereço ou cidade na planilha ficaram de fora.</div>}
          {naoAchados.length > 0 && <div>Não achei no mapa ({naoAchados.length}): {naoAchados.slice(0, 10).join(", ")}{naoAchados.length > 10 ? "…" : ""}</div>}
        </div>
      )}

      {roteiros.length > 0 && (
        <section style={{ marginTop: 16 }}>
          <div className="kpis">
            <KpiCard value={roteiros.length} label="Roteiros" />
            <KpiCard value={pessoas.length} label="Colaboradores localizados" />
            <KpiCard value={`${kmTotal.toLocaleString("pt-BR")} km`} label="Km estimado (soma, só ida)" />
          </div>
          <div className="card" style={{ marginBottom: 14 }}>
            <svg viewBox={`0 0 ${L} ${A}`} width="100%" role="img" aria-label="Mapa dos roteiros" style={{ background: "#f4f6f9", borderRadius: 8 }}>
              {roteiros.map((r) => {
                const cor = CORES[(r.numero - 1) % CORES.length];
                const pts = [origem!, ...r.pessoas.map((p) => p.ponto)].map((p) => { const q = proj(p); return `${q.x.toFixed(1)},${q.y.toFixed(1)}`; }).join(" ");
                const apagado = destacado != null && destacado !== r.numero;
                return (
                  <g key={r.numero} opacity={apagado ? 0.15 : 1}>
                    <polyline points={pts} fill="none" stroke={cor} strokeWidth={1.6} strokeOpacity={0.7} />
                    {r.pessoas.map((p) => { const q = proj(p.ponto); return <circle key={p.id} cx={q.x} cy={q.y} r={3.5} fill={cor}><title>{`${p.nome} · ${p.bairro ?? ""} ${p.cidade ?? ""}`}</title></circle>; })}
                  </g>
                );
              })}
              {origem && (() => { const q = proj(origem); return <g><circle cx={q.x} cy={q.y} r={9} fill="#fff" stroke="#0D2C54" strokeWidth={3} /><text x={q.x + 13} y={q.y + 4} fontSize={13} fontWeight={700} fill="#0D2C54">Unidade</text></g>; })()}
            </svg>
            <small className="texto-fraco">Esquema dos pontos (sem ruas). Para ver o percurso nas ruas, abra o roteiro no Google Maps pelo botão de cada roteiro.</small>
          </div>
          <div className="row" style={{ marginBottom: 14 }}>
            <button type="button" className="ghost" onClick={exportar}>Exportar roteiros (Excel)</button>
          </div>
          {roteiros.map((r) => {
            const { url, cortado } = linkGoogleMaps(origem!, r);
            const cor = CORES[(r.numero - 1) % CORES.length];
            return (
              <details className="card" key={r.numero} style={{ marginBottom: 10 }} onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) setDestacado(r.numero); }}>
                <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                  <span><span style={{ color: cor }}>●</span> <strong>Roteiro {r.numero}</strong> <Badge>{r.pessoas.length} pessoa(s)</Badge></span>
                  <span className="texto-fraco">{r.km.toLocaleString("pt-BR")} km (estimado)</span>
                </summary>
                <div className="row" style={{ margin: "10px 0" }}>
                  <a className="ghost" href={url} target="_blank" rel="noopener noreferrer">Abrir no Google Maps</a>
                  {cortado && <small className="texto-fraco">O link leva só as primeiras 24 casas (limite do Google).</small>}
                  <button type="button" className="ghost" onClick={() => setDestacado(null)}>Mostrar todos no mapa</button>
                </div>
                <ol style={{ margin: 0, paddingLeft: 20 }}>
                  {r.pessoas.map((p) => <li key={p.id}><strong>{p.nome}</strong> <span className="texto-fraco">· {[p.endereco, p.bairro, p.cidade].filter(Boolean).join(", ")}</span></li>)}
                </ol>
              </details>
            );
          })}
        </section>
      )}
    </>
  );
}
