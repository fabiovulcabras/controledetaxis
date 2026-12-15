"use client";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Badge, KpiCard } from "@/components/UI";
import { TopoPagina } from "@/components/Formulario";
import { SEM_HORARIO, TURNOS_PONTOS, linkGoogleMaps, nomeDaRegiao, projetar, type PublicacaoMaxtour } from "@/lib/maxtour";

const CORES = ["#0D2C54", "#d97706", "#15803d", "#b91c1c", "#7c3aed", "#0e7490", "#be185d", "#4d7c0f", "#c2410c", "#475569"];
const L = 860, A = 520;

/** Tela da Max Tour (somente leitura): mostra o roteiro que o planejamento publicou. Não lê nenhuma outra tabela. */
export default function MaxtourVisao() {
  const [dados, setDados] = useState<PublicacaoMaxtour | null>(null);
  const [publicadoEm, setPublicadoEm] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [turno, setTurno] = useState("");
  const [destacado, setDestacado] = useState<number | null>(null);

  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase.from("maxtour_publicado").select("publicado_em,dados").eq("id", 1).maybeSingle();
      if (error) setErro(error.message);
      else if (data) { setDados(data.dados as PublicacaoMaxtour); setPublicadoEm(data.publicado_em as string); }
      setCarregando(false);
    })();
  }, []);

  const turnos = useMemo(() => [...new Set((dados?.roteiros ?? []).map((r) => r.horario ?? SEM_HORARIO))], [dados]);
  const roteiros = useMemo(() => (dados?.roteiros ?? []).filter((r) => !turno || (r.horario ?? SEM_HORARIO) === turno), [dados, turno]);
  const proj = useMemo(() => dados ? projetar([dados.saida, dados.chegada, ...dados.pontos, ...roteiros.flatMap((r) => r.pessoas.map((p) => p.ponto))], L, A) : null, [dados, roteiros]);
  const quando = publicadoEm ? new Date(publicadoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "";

  return (
    <>
      <TopoPagina titulo="Roteirização - Maxtour" subtitulo={quando ? `Roteiro publicado em ${quando}. Esta tela é somente para consulta.` : "Esta tela é somente para consulta."} />
      {carregando && <p className="empty">Carregando…</p>}
      {erro && <div className="err">{erro}</div>}
      {!carregando && !erro && !dados && <p className="empty">Nenhum roteiro foi publicado ainda.</p>}
      {dados && proj && (
        <>
          <div className="kpis">
            <KpiCard value={roteiros.length} label="Roteiros" />
            <KpiCard value={roteiros.reduce((s, r) => s + r.pessoas.length, 0)} label="Colaboradores" />
            <KpiCard value={`${(Math.round(roteiros.reduce((s, r) => s + r.km, 0) * 10) / 10).toLocaleString("pt-BR")} km`} label="Km estimado (soma, só ida)" />
            <KpiCard value={dados.horarios.map((h) => h.hora).join(" / ") || "—"} label="Chegada limite no CD" />
          </div>
          <div className="row" style={{ margin: "12px 0" }}>
            <label>Turno{" "}
              <select value={turno} onChange={(e) => { setTurno(e.target.value); setDestacado(null); }}>
                <option value="">Todos</option>
                {turnos.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
          </div>
          <div className="card" style={{ marginBottom: 14 }}>
            <svg viewBox={`0 0 ${L} ${A}`} width="100%" role="img" aria-label="Mapa dos roteiros" style={{ background: "#f4f6f9", borderRadius: 8 }}>
              {roteiros.map((r) => {
                const cor = CORES[(r.numero - 1) % CORES.length];
                const pts = [dados.saida, ...r.pessoas.map((p) => p.ponto)].map((p) => { const q = proj(p); return `${q.x.toFixed(1)},${q.y.toFixed(1)}`; }).join(" ");
                return (
                  <g key={r.numero} opacity={destacado != null && destacado !== r.numero ? 0.15 : 1}>
                    <polyline points={pts} fill="none" stroke={cor} strokeWidth={1.6} strokeOpacity={0.7} />
                    {r.pessoas.map((p) => { const q = proj(p.ponto); return <circle key={p.id} cx={q.x} cy={q.y} r={3.5} fill={cor}><title>{`${p.nome} · ${p.bairro ?? ""} ${p.cidade ?? ""}`}</title></circle>; })}
                  </g>
                );
              })}
              {dados.pontos.filter((p) => !turno || p.turno === (TURNOS_PONTOS[turno] ?? turno)).map((p, i) => { const q = proj(p); return <rect key={i} x={q.x - 5} y={q.y - 5} width={10} height={10} fill="#111827" transform={`rotate(45 ${q.x} ${q.y})`}><title>{`Ponto: ${p.nome}`}</title></rect>; })}
              {(() => { const q = proj(dados.saida); return <g><circle cx={q.x} cy={q.y} r={9} fill="#fff" stroke="#0D2C54" strokeWidth={3} /><text x={q.x + 13} y={q.y + 4} fontSize={13} fontWeight={700} fill="#0D2C54">Saída</text></g>; })()}
              {(() => { const q = proj(dados.chegada); return <g><rect x={q.x - 9} y={q.y - 9} width={18} height={18} fill="#15803d" stroke="#fff" strokeWidth={2} /><text x={q.x + 13} y={q.y + 4} fontSize={13} fontWeight={700} fill="#15803d">Chegada (CD)</text></g>; })()}
            </svg>
            <small className="texto-fraco">Esquema dos pontos (sem ruas). Losangos pretos são os pontos de embarque. Para ver o percurso nas ruas, abra o roteiro no Google Maps.</small>
          </div>
          {roteiros.map((r) => {
            const { url, cortado } = linkGoogleMaps(dados.saida, r, dados.chegada);
            const cor = CORES[(r.numero - 1) % CORES.length];
            return (
              <details className="card" key={r.numero} style={{ marginBottom: 10 }} onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) setDestacado(r.numero); }}>
                <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                  <span><span style={{ color: cor }}>●</span> <strong>Roteiro {r.numero}</strong> <Badge>{r.pessoas.length} pessoa(s)</Badge> <Badge>{r.horario ?? SEM_HORARIO}</Badge> <Badge>{nomeDaRegiao(r.regiao)}</Badge></span>
                  <span className="texto-fraco">{r.km.toLocaleString("pt-BR")} km (estimado)</span>
                </summary>
                <div className="row" style={{ margin: "10px 0" }}>
                  <a className="ghost" href={url} target="_blank" rel="noopener noreferrer">Abrir no Google Maps</a>
                  {cortado && <small className="texto-fraco">O link leva só as primeiras 24 casas (limite do Google).</small>}
                  <button type="button" className="ghost" onClick={() => setDestacado(null)}>Mostrar todos no mapa</button>
                </div>
                <ol style={{ margin: 0, paddingLeft: 20 }}>
                  {r.pessoas.map((p) => <li key={p.id}><strong>{p.nome}</strong> <span className="texto-fraco">· {[p.endereco, p.bairro, p.cidade].filter(Boolean).join(", ")}{p.embarque ? ` · ponto: ${p.embarque} (${p.kmEmbarque?.toLocaleString("pt-BR")} km)` : ""}</span></li>)}
                </ol>
              </details>
            );
          })}
          {dados.pontos.length > 0 && (
            <section className="card" style={{ marginTop: 16 }}>
              <h3 style={{ marginTop: 0 }}>Pontos de embarque <Badge>{dados.pontos.length}</Badge></h3>
              <div className="table-wrap"><table>
                <thead><tr><th>Turno</th><th>Rota</th><th>Horário</th><th>Ponto</th><th>Endereço</th></tr></thead>
                <tbody>{dados.pontos.map((p, i) => <tr key={i}><td>{p.turno ?? "—"}</td><td>{p.rota ?? "—"}</td><td>{p.horario_passagem ?? "—"}</td><td>{p.nome}</td><td>{[p.endereco, p.bairro].filter(Boolean).join(", ")}</td></tr>)}</tbody>
              </table></div>
            </section>
          )}
        </>
      )}
    </>
  );
}
