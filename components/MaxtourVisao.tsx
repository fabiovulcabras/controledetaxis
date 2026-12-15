"use client";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Badge, KpiCard } from "@/components/UI";
import { TopoPagina } from "@/components/Formulario";
import { SEM_HORARIO, linkGoogleMaps, linksRotaPontos, nomeDaRegiao, projetar, quadroEmbarque, type PublicacaoMaxtour } from "@/lib/maxtour";

const CORES = ["#0D2C54", "#d97706", "#15803d", "#b91c1c", "#7c3aed", "#0e7490", "#be185d", "#4d7c0f", "#c2410c", "#475569"];
const L = 860, A = 460;

/** Tela da Max Tour (somente leitura): o quadro de embarque publicado pelo planejamento. Não lê nenhuma outra tabela. */
export default function MaxtourVisao() {
  const [dados, setDados] = useState<PublicacaoMaxtour | null>(null);
  const [publicadoEm, setPublicadoEm] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [turno, setTurno] = useState("");

  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase.from("maxtour_publicado").select("publicado_em,dados").eq("id", 1).maybeSingle();
      if (error) setErro(error.message);
      else if (data) { setDados(data.dados as PublicacaoMaxtour); setPublicadoEm(data.publicado_em as string); }
      setCarregando(false);
    })();
  }, []);

  const quadro = useMemo(() => (dados ? quadroEmbarque(dados) : null), [dados]);
  const turnos = (quadro?.turnos ?? []).filter((t) => !turno || t.turno === turno);
  const enderecos = turno ? [] : quadro?.porEndereco ?? [];
  const quando = publicadoEm ? new Date(publicadoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "";
  const totalPassageiros = turnos.reduce((n, t) => n + t.passageiros, 0) + enderecos.reduce((n, r) => n + r.pessoas.length, 0);
  const totalRotas = turnos.reduce((n, t) => n + t.rotas.length, 0);
  const totalPontos = turnos.reduce((n, t) => n + t.rotas.reduce((m, r) => m + r.paradas.length, 0), 0);

  return (
    <>
      <TopoPagina titulo="Roteirização - Maxtour" subtitulo={quando ? `Roteiro publicado em ${quando}. Esta tela é somente para consulta.` : "Esta tela é somente para consulta."} />
      {carregando && <p className="empty">Carregando…</p>}
      {erro && <div className="err">{erro}</div>}
      {!carregando && !erro && !dados && <p className="empty">Nenhum roteiro foi publicado ainda.</p>}
      {dados && quadro && (
        <>
          <div className="kpis">
            <KpiCard value={totalRotas} label="Rotas de embarque" />
            <KpiCard value={totalPontos} label="Pontos de embarque" />
            <KpiCard value={totalPassageiros} label="Colaboradores" />
            <KpiCard value={dados.horarios.map((h) => h.hora).join(" / ") || "—"} label="Chegada limite no CD" />
          </div>

          <div className="row noprint" style={{ margin: "12px 0", alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" className={turno === "" ? "" : "ghost"} onClick={() => setTurno("")}>Todos os turnos</button>
            {quadro.turnos.map((t) => <button key={t.turno} type="button" className={turno === t.turno ? "" : "ghost"} onClick={() => setTurno(t.turno)}>{t.turno}</button>)}
            <span style={{ flex: 1 }} />
            <button type="button" className="ghost" onClick={() => window.print()}>Imprimir / salvar em PDF</button>
          </div>

          {turnos.map((t) => (
            <section key={t.turno} style={{ marginTop: 18 }}>
              <h2 style={{ margin: "0 0 10px" }}>Turno {t.turno} <Badge>{t.rotas.length} rota(s)</Badge> <Badge>{t.passageiros} colaborador(es)</Badge></h2>
              <MapaTurno dados={dados} rotas={t.rotas} />
              {t.rotas.map((r, ri) => {
                const links = linksRotaPontos(r.paradas.map((x) => ({ lat: x.ponto.lat, lng: x.ponto.lng })), dados.chegada);
                const cor = CORES[ri % CORES.length];
                return (
                  <div className="card rota-embarque" key={r.rota} style={{ marginBottom: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                      <strong><span style={{ color: cor }}>●</span> {r.rota}</strong>
                      <span className="texto-fraco">{r.paradas.length} pontos · {r.passageiros} colaborador(es) · 1º ponto às {r.primeira ?? "—"}</span>
                    </div>
                    <div className="row noprint" style={{ marginBottom: 8 }}>
                      {links.map((u, i) => <a key={i} className="ghost" href={u} target="_blank" rel="noopener noreferrer">{links.length > 1 ? `Abrir no Google Maps (parte ${i + 1})` : "Abrir no Google Maps"}</a>)}
                    </div>
                    <div className="table-wrap"><table>
                      <thead><tr><th>Horário</th><th>Ponto de embarque</th><th>Endereço</th><th style={{ textAlign: "right" }}>Embarcam</th><th>Colaboradores</th></tr></thead>
                      <tbody>{r.paradas.map((x, i) => (
                        <tr key={i} style={x.pessoas.length === 0 ? { color: "#9aa3b2" } : undefined}>
                          <td><strong>{x.ponto.horario_passagem ?? "—"}</strong></td>
                          <td>{x.ponto.nome}</td>
                          <td>{[x.ponto.endereco, x.ponto.bairro].filter(Boolean).join(", ")}</td>
                          <td style={{ textAlign: "right" }}>{x.pessoas.length}</td>
                          <td style={{ fontSize: 13 }}>{x.pessoas.map((p) => p.nome).join(" · ") || "—"}</td>
                        </tr>
                      ))}</tbody>
                    </table></div>
                  </div>
                );
              })}
            </section>
          ))}

          {enderecos.length > 0 && (
            <section style={{ marginTop: 22 }}>
              <h2 style={{ margin: "0 0 4px" }}>Roteiros casa a casa</h2>
              <p className="texto-fraco" style={{ marginTop: 0 }}>Turnos que ainda não têm pontos de embarque cadastrados: o percurso passa pelo endereço de cada colaborador.</p>
              {enderecos.map((r) => {
                const { url, cortado } = linkGoogleMaps(dados.saida, { ...r, pessoas: r.pessoas }, dados.chegada);
                return (
                  <div className="card rota-embarque" key={r.numero} style={{ marginBottom: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                      <strong>Roteiro {r.numero} <Badge>{r.horario ?? SEM_HORARIO}</Badge> <Badge>{nomeDaRegiao(r.regiao)}</Badge></strong>
                      <span className="texto-fraco">{r.pessoas.length} pessoa(s) · {r.km.toLocaleString("pt-BR")} km (estimado)</span>
                    </div>
                    <div className="row noprint" style={{ margin: "8px 0" }}>
                      <a className="ghost" href={url} target="_blank" rel="noopener noreferrer">Abrir no Google Maps</a>
                      {cortado && <small className="texto-fraco">O link leva só as primeiras 23 casas (limite do Google).</small>}
                    </div>
                    <ol style={{ margin: 0, paddingLeft: 20, fontSize: 13 }}>
                      {r.pessoas.map((p) => <li key={p.id}><strong>{p.nome}</strong> <span className="texto-fraco">· {[p.endereco, p.bairro, p.cidade].filter(Boolean).join(", ")}</span></li>)}
                    </ol>
                  </div>
                );
              })}
            </section>
          )}
        </>
      )}
    </>
  );
}

/** Esquema do turno: cada rota liga seus pontos na ordem do horário até o CD. Sem ruas (para as ruas, o link do Google Maps). */
function MapaTurno({ dados, rotas }: { dados: PublicacaoMaxtour; rotas: { rota: string; paradas: { ponto: { lat: number; lng: number; nome: string }; pessoas: unknown[] }[] }[] }) {
  const pts = rotas.flatMap((r) => r.paradas.map((x) => ({ lat: x.ponto.lat, lng: x.ponto.lng })));
  const proj = projetar([...pts, dados.chegada], L, A);
  const cd = proj(dados.chegada);
  return (
    <div className="card noprint-mapa" style={{ marginBottom: 12 }}>
      <svg viewBox={`0 0 ${L} ${A}`} width="100%" role="img" aria-label="Esquema das rotas do turno" style={{ background: "#f4f6f9", borderRadius: 8 }}>
        {rotas.map((r, ri) => {
          const cor = CORES[ri % CORES.length];
          const linha = [...r.paradas.map((x) => x.ponto), dados.chegada].map((p) => { const q = proj(p); return `${q.x.toFixed(1)},${q.y.toFixed(1)}`; }).join(" ");
          return (
            <g key={r.rota}>
              <polyline points={linha} fill="none" stroke={cor} strokeWidth={1.8} strokeOpacity={0.75} />
              {r.paradas.map((x, i) => { const q = proj(x.ponto); return <circle key={i} cx={q.x} cy={q.y} r={x.pessoas.length ? 4.5 : 3} fill={x.pessoas.length ? cor : "#fff"} stroke={cor} strokeWidth={1.5}><title>{`${r.rota} · ${x.ponto.nome} (${x.pessoas.length})`}</title></circle>; })}
            </g>
          );
        })}
        <g><rect x={cd.x - 9} y={cd.y - 9} width={18} height={18} fill="#15803d" stroke="#fff" strokeWidth={2} /><text x={cd.x + 13} y={cd.y + 4} fontSize={13} fontWeight={700} fill="#15803d">Chegada (CD)</text></g>
      </svg>
      <small className="texto-fraco">{rotas.map((r, i) => <span key={r.rota} style={{ marginRight: 12 }}><span style={{ color: CORES[i % CORES.length] }}>●</span> {r.rota}</span>)} Ponto cheio: tem colaboradores; vazio: sem ninguém.</small>
    </div>
  );
}
