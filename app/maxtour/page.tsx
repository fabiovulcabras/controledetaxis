"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { chamarApi } from "@/lib/api";
import { Badge, KpiCard } from "@/components/UI";
import { Campo, TopoPagina } from "@/components/Formulario";
import { useRetorno } from "@/components/Retorno";
import { useApp } from "@/components/AuthGate";
import MaxtourVisao from "@/components/MaxtourVisao";
import { baixarXlsx } from "@/lib/xlsx";
import { SEM_HORARIO, turnoDoHorario, linkGoogleMaps, montarRoteiros, comTransportePropio, nomeDaRegiao, projetar, semRegiao, motivoForaDoRoteiro, associarPontos, montarPublicacao, RAIO_PONTO_KM, textoParaMapa, type PontoColab, type Roteiro } from "@/lib/maxtour";

type Config = { saida_nome: string; saida_endereco: string; saida_lat: number | null; saida_lng: number | null; chegada_nome: string; chegada_lat: number; chegada_lng: number };
type Ponto = { lat: number; lng: number };
type Horario = { id: string; nome: string; horario_chegada: string };
type PontoEmbarque = { id: string; nome: string; endereco: string; bairro: string | null; cidade: string | null; uf: string | null; lat: number | null; lng: number | null; rota: string | null; turno: string | null; horario_passagem: string | null };
type Colab = { id: string; codigo: string; nome: string; endereco: string | null; bairro: string | null; cidade: string | null; uf: string | null; lat: number | null; lng: number | null; geo_precisao: string | null; geo_em: string | null; cargo: string | null; horario: string | null; horario_fixo: string | null; transporte_proprio: boolean | null };
type Resposta = { unidade: { ponto: Ponto; texto: string } | null; pontos: { id: string; lat: number | null; lng: number | null }[] };

const CORES = ["#0D2C54", "#d97706", "#15803d", "#b91c1c", "#7c3aed", "#0e7490", "#be185d", "#4d7c0f", "#c2410c", "#475569"];
const LOTE = 25;
const L = 860, A = 520;
const COLUNAS = "id,codigo,nome,endereco,bairro,cidade,uf,lat,lng,geo_precisao,geo_em,cargo,horario,horario_fixo,transporte_proprio";
const geoVencida = (c: Colab) => c.lat == null || !c.geo_em || Date.now() - new Date(c.geo_em).getTime() > 30 * 86400_000;
const hora = (t: string) => t.slice(0, 5);
const faltaTabela = (m: string) => /does not exist|could not find the table|schema cache/i.test(m);

/** Perfil Max Tour (externo) só vê o roteiro publicado; os demais usam a tela completa. */
export default function Maxtour() {
  const { profile } = useApp();
  return profile.perfil === "maxtour" ? <MaxtourVisao /> : <MaxtourPlanejamento />;
}

function MaxtourPlanejamento() {
  const { confirmar, avisar } = useRetorno();
  const [config, setConfig] = useState<Config | null>(null);
  const [capacidade, setCapacidade] = useState(44);
  const [horarios, setHorarios] = useState<Horario[]>([]);
  const [pontosEmb, setPontosEmb] = useState<PontoEmbarque[]>([]);
  const [erroTabelas, setErroTabelas] = useState("");
  const [novoHorario, setNovoHorario] = useState({ nome: "", hora: "" });
  const [novoPonto, setNovoPonto] = useState({ nome: "", endereco: "", bairro: "", cidade: "", uf: "MG" });
  const [salvando, setSalvando] = useState(false);

  const [pessoas, setPessoas] = useState<PontoColab[]>([]);
  const [naoAchados, setNaoAchados] = useState<string[]>([]);
  const [aproximados, setAproximados] = useState(0);
  const [semEndereco, setSemEndereco] = useState(0);
  const [progresso, setProgresso] = useState("");
  const [erro, setErro] = useState("");
  const [foraLocal, setForaLocal] = useState<{ codigo: string; nome: string; cidade: string; motivo: string }[]>([]);
  const [publicadoEm, setPublicadoEm] = useState<string | null>(null);
  const [destacado, setDestacado] = useState<number | null>(null);

  const carregarCadastros = async () => {
    const [h, p] = await Promise.all([
      supabase.from("maxtour_horarios").select("id,nome,horario_chegada").eq("ativo", true).order("horario_chegada"),
      supabase.from("maxtour_pontos").select("id,nome,endereco,bairro,cidade,uf,lat,lng,rota,turno,horario_passagem").eq("ativo", true).order("turno").order("rota").order("horario_passagem"),
    ]);
    const e = h.error ?? p.error;
    if (e) { setErroTabelas(faltaTabela(e.message) ? "O banco ainda não tem as tabelas do Maxtour. Rode supabase/028_maxtour.sql no SQL Editor do Supabase e recarregue a página." : e.message); return; }
    setErroTabelas(""); setHorarios((h.data ?? []) as Horario[]);
    let lista = (p.data ?? []) as PontoEmbarque[];
    setPontosEmb(lista);
    // Pontos cadastrados sem coordenadas (ex.: carga em lote) são localizados no Google Maps e guardados
    const faltam = lista.filter((x) => x.lat == null || x.lng == null);
    if (faltam.length) {
      try {
        for (let i = 0; i < faltam.length; i += LOTE) {
          setProgresso(`Localizando os pontos pré-definidos: ${i} de ${faltam.length}…`);
          const parte = faltam.slice(i, i + LOTE);
          const r = await chamarApi<Resposta>("/api/maxtour/localizar", { itens: parte.map((x) => ({ id: x.id, texto: textoParaMapa({ endereco: x.endereco, bairro: x.bairro, cidade: x.cidade, uf: x.uf }) })) });
          for (const g of r.pontos) {
            if (g.lat == null || g.lng == null) continue;
            const { error: e2 } = await supabase.from("maxtour_pontos").update({ lat: g.lat, lng: g.lng }).eq("id", g.id);
            if (!e2) lista = lista.map((x) => (x.id === g.id ? { ...x, lat: g.lat, lng: g.lng } : x));
          }
          setPontosEmb(lista);
        }
      } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível localizar os pontos pré-definidos."); }
      finally { setProgresso(""); }
    }
  };

  useEffect(() => {
    void carregarCadastros();
    void carregarConfig();
    void supabase.from("maxtour_publicado").select("publicado_em").eq("id", 1).maybeSingle().then(({ data }) => setPublicadoEm((data?.publicado_em as string | undefined) ?? null));
  }, []);

  /** Saída e chegada dos ônibus (tabela maxtour_config). A saída é localizada no Google Maps uma vez e guardada. */
  const carregarConfig = async () => {
    const { data, error } = await supabase.from("maxtour_config").select("saida_nome,saida_endereco,saida_lat,saida_lng,chegada_nome,chegada_lat,chegada_lng").eq("id", 1).maybeSingle();
    if (error) { setErroTabelas(faltaTabela(error.message) ? "O banco ainda não tem as tabelas do Maxtour. Rode supabase/028_maxtour.sql e supabase/029_maxtour_saida_chegada.sql no SQL Editor do Supabase e recarregue a página." : error.message); return; }
    if (!data) { setErroTabelas("Falta a linha de saída e chegada. Rode supabase/029_maxtour_saida_chegada.sql no SQL Editor do Supabase."); return; }
    let c = data as Config;
    if (c.saida_lat == null || c.saida_lng == null) {
      try {
        const r = await chamarApi<Resposta>("/api/maxtour/localizar", { itens: [{ id: "s", texto: c.saida_endereco }] });
        const g = r.pontos[0];
        if (g?.lat != null && g.lng != null) {
          await supabase.from("maxtour_config").update({ saida_lat: g.lat, saida_lng: g.lng, atualizado_em: new Date().toISOString() }).eq("id", 1);
          c = { ...c, saida_lat: g.lat, saida_lng: g.lng };
        }
      } catch { /* a saída continua sem coordenadas: a tela avisa ao montar o roteiro */ }
    }
    setConfig(c);
  };

  const adicionarHorario = async () => {
    if (!novoHorario.hora) { avisar("Informe o horário limite de chegada.", "erro"); return; }
    setSalvando(true);
    const { error } = await supabase.from("maxtour_horarios").insert({ nome: novoHorario.nome.trim() || `Chegada até ${novoHorario.hora}`, horario_chegada: novoHorario.hora });
    setSalvando(false);
    if (error) { avisar(error.message, "erro"); return; }
    setNovoHorario({ nome: "", hora: "" }); await carregarCadastros();
  };

  const adicionarPonto = async () => {
    const { nome, endereco, bairro, cidade, uf } = novoPonto;
    if (!nome.trim() || !endereco.trim() || !cidade.trim()) { avisar("Informe nome, endereço e cidade do ponto.", "erro"); return; }
    setSalvando(true);
    try {
      const r = await chamarApi<Resposta>("/api/maxtour/localizar", { itens: [{ id: "p", texto: textoParaMapa({ endereco, bairro, cidade, uf }) }] });
      const g = r.pontos[0];
      if (g?.lat == null || g.lng == null) { avisar("Não achei esse endereço no Google Maps. Confira rua, número e cidade.", "erro"); return; }
      const { error } = await supabase.from("maxtour_pontos").insert({ nome: nome.trim(), endereco: endereco.trim(), bairro: bairro.trim() || null, cidade: cidade.trim(), uf: uf.trim().toUpperCase() || null, lat: g.lat, lng: g.lng });
      if (error) throw new Error(error.message);
      setNovoPonto({ nome: "", endereco: "", bairro: "", cidade: "", uf: novoPonto.uf }); await carregarCadastros();
    } catch (e) { avisar(e instanceof Error ? e.message : "Não foi possível salvar o ponto.", "erro"); }
    finally { setSalvando(false); }
  };

  const remover = async (tabela: "maxtour_horarios" | "maxtour_pontos", id: string, titulo: string) => {
    if (!(await confirmar({ titulo, texto: "O cadastro será removido da lista.", confirmar: "Remover" }))) return;
    const { error } = await supabase.from(tabela).update({ ativo: false }).eq("id", id);
    if (error) avisar(error.message, "erro"); else await carregarCadastros();
  };

  /** Lê os colaboradores ativos do cadastro (Importação de Ativos) e localiza no Google Maps os que ainda não têm coordenadas. */
  const carregar = async () => {
    setErro(""); setPessoas([]); setNaoAchados([]); setForaLocal([]); setDestacado(null);
    if (!config || config.saida_lat == null || config.saida_lng == null) { setErro("Não consegui localizar o ponto de saída dos ônibus no mapa. Confira o endereço em maxtour_config e recarregue a página."); return; }
    try {
      setProgresso("Lendo o cadastro de colaboradores…");
      const lidos = await supabase.from("colaboradores").select(COLUNAS).eq("ativo", true).order("nome").limit(5000);
      if (lidos.error) throw new Error(lidos.error.message);
      const todos = (lidos.data ?? []) as Colab[];
      const comEnd = todos.filter((c) => c.endereco && c.cidade);
      setSemEndereco(todos.length - comEnd.length);
      const semEnd = todos.filter((c) => !(c.endereco && c.cidade)).map((c) => ({ codigo: c.codigo, nome: c.nome, cidade: c.cidade ?? "", motivo: !c.endereco && !c.cidade ? "Sem endereço e sem cidade no cadastro" : !c.endereco ? "Sem endereço no cadastro" : "Sem cidade no cadastro" }));
      const pendentes = comEnd.filter(geoVencida);
      for (let i = 0; i < pendentes.length; i += LOTE) {
        setProgresso(`Localizando endereços no Google Maps: ${i} de ${pendentes.length}…`);
        await chamarApi("/api/extras/localizar", { ids: pendentes.slice(i, i + LOTE).map((c) => c.id) });
      }
      const novos = pendentes.length ? await supabase.from("colaboradores").select(COLUNAS).eq("ativo", true).limit(5000) : { data: comEnd, error: null };
      if (novos.error) throw new Error(novos.error.message);
      const base = ((novos.data ?? []) as Colab[]).filter((c) => c.endereco && c.cidade);
      const achadas: PontoColab[] = [], falhas: string[] = [];
      for (const c of base) {
        if (c.lat != null && c.lng != null) achadas.push({ id: c.id, codigo: c.codigo, nome: c.nome, endereco: c.endereco ?? "", bairro: c.bairro, cidade: c.cidade, uf: c.uf, horario: c.horario_fixo || c.horario, proprio: !!c.transporte_proprio, cargo: c.cargo, ponto: { lat: c.lat, lng: c.lng } });
        else { falhas.push(`${c.nome} (${c.codigo})`); semEnd.push({ codigo: c.codigo, nome: c.nome, cidade: c.cidade ?? "", motivo: "Endereço não encontrado no mapa" }); }
      }
      setAproximados(base.filter((c) => c.lat != null && c.geo_precisao && c.geo_precisao !== "endereco").length);
      setPessoas(achadas); setNaoAchados(falhas); setForaLocal(semEnd);
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível carregar os colaboradores."); }
    finally { setProgresso(""); }
  };

  const origem: Ponto | null = config && config.saida_lat != null && config.saida_lng != null ? { lat: config.saida_lat, lng: config.saida_lng } : null;
  const destino: Ponto | null = config ? { lat: config.chegada_lat, lng: config.chegada_lng } : null;
  const roteiros: Roteiro[] = useMemo(() => (origem && destino && pessoas.length ? montarRoteiros(origem, pessoas, capacidade, destino) : []), [config, pessoas, capacidade]); // eslint-disable-line react-hooks/exhaustive-deps
  const proj = useMemo(() => projetar([...(origem ? [origem] : []), ...(destino ? [destino] : []), ...pontosEmb.filter((p) => p.lat != null && p.lng != null).map((p) => ({ lat: p.lat!, lng: p.lng! })), ...pessoas.map((p) => p.ponto)], L, A), [config, pessoas, pontosEmb]); // eslint-disable-line react-hooks/exhaustive-deps
  const horariosDistintos = new Set(roteiros.map((r) => r.horario ?? "")).size;
  const semHorario = pessoas.filter((p) => !turnoDoHorario(p.horario)).length;
  const foraDasRegioes = useMemo(() => semRegiao(pessoas), [pessoas]);
  const proprio = useMemo(() => comTransportePropio(pessoas), [pessoas]);
  const pontosAssoc = useMemo(() => associarPontos(pessoas, pontosEmb), [pessoas, pontosEmb]);
  const longe = pontosAssoc.associacoes.filter((a) => a.longe);
  const foraDosRoteiros = useMemo(() => [...foraLocal, ...pessoas.flatMap((p) => { const m = motivoForaDoRoteiro(p); return m ? [{ codigo: p.codigo, nome: p.nome, cidade: p.cidade ?? "", motivo: m }] : []; })].sort((a, b) => a.motivo.localeCompare(b.motivo) || a.nome.localeCompare(b.nome)), [foraLocal, pessoas]);
  const kmTotal = Math.round(roteiros.reduce((s, r) => s + r.km, 0) * 10) / 10;

  const exportar = () => baixarXlsx("roteirizacao-maxtour.xlsx", "Maxtour",
    [{ titulo: "Roteiro", largura: 9, formato: "inteiro" }, { titulo: "Turno (início-fim)", largura: 18 }, { titulo: "Região", largura: 20 }, { titulo: "Ordem", largura: 8, formato: "inteiro" }, { titulo: "Código", largura: 12 }, { titulo: "Colaborador", largura: 36 },
      { titulo: "Endereço", largura: 44 }, { titulo: "Bairro", largura: 24 }, { titulo: "Cidade", largura: 22 }, { titulo: "Km do roteiro (estimado)", largura: 22, formato: "decimal" }],
    roteiros.flatMap((r) => r.pessoas.map((p, i) => [r.numero, r.horario ?? SEM_HORARIO, nomeDaRegiao(r.regiao), i + 1, p.codigo, p.nome, p.endereco, p.bairro, p.cidade, i === 0 ? r.km : null])));

  /** Grava o retrato do roteiro atual para a Max Tour (perfil externo, só leitura). */
  const publicar = async () => {
    if (!origem || !destino || !config) return;
    if (!(await confirmar({ titulo: "Publicar o roteiro para a Max Tour?", texto: `${roteiros.length} roteiros e ${roteiros.reduce((n, r) => n + r.pessoas.length, 0)} colaboradores. A Max Tour passa a ver nomes, endereços e pontos, e a publicação anterior é substituída.`, confirmar: "Publicar" }))) return;
    const dados = montarPublicacao({ saida: { ...origem, endereco: config.saida_endereco }, chegada: destino, capacidade: capacidade, horarios, pontos: pontosEmb, roteiros, associacoes: pontosAssoc.associacoes });
    const { error } = await supabase.from("maxtour_publicado").upsert({ id: 1, dados, publicado_em: new Date().toISOString() });
    if (error) { setErro(faltaTabela(error.message) ? "O banco ainda não tem o perfil Max Tour. Rode supabase/033_perfil_maxtour.sql no SQL Editor do Supabase." : error.message); return; }
    setPublicadoEm(new Date().toISOString());
    avisar("Roteiro publicado para a Max Tour.");
  };

  const exportarPontos = () => baixarXlsx("colaboradores-pontos-maxtour.xlsx", "Pontos",
    [{ titulo: "Código", largura: 12 }, { titulo: "Colaborador", largura: 36 }, { titulo: "Endereço", largura: 44 }, { titulo: "Bairro", largura: 24 }, { titulo: "Cidade", largura: 22 }, { titulo: "Turno", largura: 14 }, { titulo: "Rota", largura: 20 }, { titulo: "Ponto mais próximo", largura: 44 }, { titulo: "Distância (km)", largura: 14, formato: "decimal" }, { titulo: "Situação", largura: 18 }],
    pontosAssoc.associacoes.map((a) => [a.pessoa.codigo, a.pessoa.nome, a.pessoa.endereco, a.pessoa.bairro, a.pessoa.cidade, a.ponto.turno, a.ponto.rota, a.ponto.nome, a.km, a.longe ? `Mais de ${RAIO_PONTO_KM} km` : "Dentro do raio"]));

  const exportarFora = () => baixarXlsx("fora-dos-roteiros-maxtour.xlsx", "Fora dos roteiros",
    [{ titulo: "Código", largura: 12 }, { titulo: "Colaborador", largura: 36 }, { titulo: "Cidade", largura: 22 }, { titulo: "Motivo", largura: 60 }],
    foraDosRoteiros.map((f) => [f.codigo, f.nome, f.cidade, f.motivo]));

  return (
    <>
      <TopoPagina titulo="Roteirização - Maxtour" subtitulo="Cadastre os horários limite de chegada e os pontos pré-definidos. Os colaboradores e seus endereços vêm do cadastro, atualizado a cada Importação de Ativos." />
      {erroTabelas && <div className="err">{erroTabelas}</div>}

      <section className="card">
        <h3 style={{ marginTop: 0 }}>Horários limite de chegada no CD <Badge>{horarios.length}</Badge></h3>
        {horarios.length > 0 && (
          <ul style={{ margin: "0 0 12px", paddingLeft: 18 }}>
            {horarios.map((h) => (
              <li key={h.id}><strong>{hora(h.horario_chegada)}</strong> · {h.nome} <button type="button" className="ghost" onClick={() => remover("maxtour_horarios", h.id, `Remover o horário ${hora(h.horario_chegada)}?`)}>Remover</button></li>
            ))}
          </ul>
        )}
        <div className="row" style={{ alignItems: "flex-end" }}>
          <Campo rotulo="Horário limite"><input type="time" value={novoHorario.hora} onChange={(e) => setNovoHorario({ ...novoHorario, hora: e.target.value })} /></Campo>
          <Campo rotulo="Descrição (opcional)"><input value={novoHorario.nome} onChange={(e) => setNovoHorario({ ...novoHorario, nome: e.target.value })} placeholder="Ex.: 1º turno" /></Campo>
          <button type="button" className="pri" disabled={salvando || !!erroTabelas} onClick={adicionarHorario}>Adicionar horário</button>
        </div>
      </section>

      <section className="card" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Pontos pré-definidos <Badge>{pontosEmb.length}</Badge></h3>
        {pontosEmb.length > 0 && (
          <div className="tw" style={{ marginBottom: 12, maxHeight: 420, overflow: "auto" }}>
            <table>
              <thead><tr><th>Turno</th><th>Rota</th><th>Horário</th><th>Ponto</th><th>Endereço</th><th>Mapa</th><th /></tr></thead>
              <tbody>{pontosEmb.map((p) => (
                <tr key={p.id}><td>{p.turno ?? "—"}</td><td>{p.rota ?? "—"}</td><td>{p.horario_passagem ? p.horario_passagem.slice(0, 5) : "—"}</td><td>{p.nome}</td><td>{[p.endereco, p.bairro].filter(Boolean).join(", ")}</td><td>{p.lat != null ? "✓" : <Badge variant="warning">Sem posição</Badge>}</td>
                  <td><button type="button" className="ghost" onClick={() => remover("maxtour_pontos", p.id, `Remover o ponto ${p.nome}?`)}>Remover</button></td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, alignItems: "flex-end" }}>
          <Campo rotulo="Nome do ponto"><input value={novoPonto.nome} onChange={(e) => setNovoPonto({ ...novoPonto, nome: e.target.value })} placeholder="Ex.: Praça central" /></Campo>
          <Campo rotulo="Endereço"><input value={novoPonto.endereco} onChange={(e) => setNovoPonto({ ...novoPonto, endereco: e.target.value })} placeholder="Rua e número" /></Campo>
          <Campo rotulo="Bairro"><input value={novoPonto.bairro} onChange={(e) => setNovoPonto({ ...novoPonto, bairro: e.target.value })} /></Campo>
          <Campo rotulo="Cidade"><input value={novoPonto.cidade} onChange={(e) => setNovoPonto({ ...novoPonto, cidade: e.target.value })} /></Campo>
          <Campo rotulo="UF"><input value={novoPonto.uf} maxLength={2} onChange={(e) => setNovoPonto({ ...novoPonto, uf: e.target.value })} /></Campo>
          <button type="button" className="pri" disabled={salvando || !!erroTabelas} onClick={adicionarPonto}>{salvando ? "Localizando…" : "Adicionar ponto"}</button>
        </div>
        <small className="texto-fraco bloco" style={{ marginTop: 8 }}>O endereço é localizado no Google Maps ao salvar.</small>
      </section>

      <section className="card" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Roteiro</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14, alignItems: "flex-end" }}>
          <div>
            <small className="texto-fraco bloco">Todos os ônibus saem de</small>
            <strong>{config?.saida_endereco ?? "…"}</strong>
            <small className="texto-fraco bloco" style={{ marginTop: 6 }}>e chegam em {config ? `${config.chegada_lat.toFixed(6)}, ${config.chegada_lng.toFixed(6)}` : "…"} ({config?.chegada_nome ?? "CD"})</small>
          </div>
          <Campo rotulo="Lugares por veículo" ajuda="Cada roteiro leva até esta quantidade de colaboradores.">
            <input type="number" min={1} max={200} value={capacidade} onChange={(e) => setCapacidade(Math.max(1, Number(e.target.value) || 1))} />
          </Campo>
          <button type="button" className="pri" disabled={!!progresso} onClick={carregar}>{progresso ? "Carregando…" : "Montar roteiro com os colaboradores ativos"}</button>
        </div>
        <p className="texto-fraco" style={{ margin: "10px 0 0" }}>Para atualizar a lista (novos, desligados, endereço alterado), importe a planilha em <Link href="/cadastros">Cadastros › Importação de Ativos</Link>.</p>
        {progresso && <p className="texto-fraco" role="status" style={{ margin: "8px 0 0" }}>{progresso}</p>}
      </section>

      {erro && <div className="err" style={{ marginTop: 16 }}>{erro}</div>}
      {(semEndereco > 0 || naoAchados.length > 0 || aproximados > 0) && (
        <div className="resumo-entrada" style={{ marginTop: 16 }}>
          {semEndereco > 0 && <div>{semEndereco} colaborador(es) sem endereço ou cidade no cadastro ficaram de fora.</div>}
          {aproximados > 0 && <div>{aproximados} localizado(s) só pelo bairro ou pela cidade: a posição é aproximada.</div>}
          {pessoas.length > 0 && semHorario > 0 && <div>{semHorario} colaborador(es) sem início e fim de turno no cadastro (ex.: "CARGO DE CONFIANCA"): vão juntos no grupo "{SEM_HORARIO}".</div>}
          {proprio.length > 0 && <div>Transporte próprio (fora dos roteiros): {proprio.map((c) => `${c.cidade} (${c.pessoas})`).join(", ")}.</div>}
          {foraDasRegioes.length > 0 && <div><strong>Preciso da sua decisão:</strong> {foraDasRegioes.reduce((s, c) => s + c.pessoas, 0)} colaborador(es) de cidades sem regra ficaram fora dos roteiros: {foraDasRegioes.map((c) => `${c.cidade} (${c.pessoas})`).join(", ")}.</div>}
          {naoAchados.length > 0 && <div>Não achei no mapa ({naoAchados.length}): {naoAchados.slice(0, 10).join(", ")}{naoAchados.length > 10 ? "…" : ""}</div>}
        </div>
      )}

      {(pessoas.length > 0 || foraLocal.length > 0) && (
        <section className="card" style={{ marginTop: 16 }}>
          <h3 style={{ marginTop: 0 }}>Colaboradores fora dos roteiros <Badge>{foraDosRoteiros.length}</Badge></h3>
          {foraDosRoteiros.length === 0 ? <small className="texto-fraco">Todos os colaboradores ativos entraram nos roteiros.</small> : (
            <>
              <div className="row" style={{ marginBottom: 10 }}><button type="button" className="ghost" onClick={exportarFora}>Exportar lista (Excel)</button></div>
              <div className="table-wrap"><table>
                <thead><tr><th>Colaborador</th><th>Código</th><th>Cidade</th><th>Motivo</th></tr></thead>
                <tbody>{foraDosRoteiros.map((f) => <tr key={f.codigo}><td>{f.nome}</td><td>{f.codigo}</td><td>{f.cidade || "—"}</td><td>{f.motivo}</td></tr>)}</tbody>
              </table></div>
            </>
          )}
        </section>
      )}

      {pessoas.length > 0 && (
        <section className="card" style={{ marginTop: 16 }}>
          <h3 style={{ marginTop: 0 }}>Colaboradores x pontos pré-definidos</h3>
          <div className="kpis">
            <KpiCard value={pontosAssoc.associacoes.length - longe.length} label={`Até ${RAIO_PONTO_KM} km de um ponto`} />
            <KpiCard value={longe.length} label={`Mais de ${RAIO_PONTO_KM} km do ponto`} />
            <KpiCard value={pontosAssoc.pontosVazios.length} label="Pontos sem ninguém" />
            <KpiCard value={pontosAssoc.semPontos.length} label="Turno sem pontos cadastrados" />
          </div>
          <small className="texto-fraco">Distância em linha reta, até o ponto mais próximo do mesmo turno e da mesma região. Turnos com pontos: 05:00-14:24 e 07:55-17:19.</small>
          <div className="row" style={{ margin: "10px 0" }}><button type="button" className="ghost" onClick={exportarPontos}>Exportar colaboradores e pontos (Excel)</button></div>
          {longe.length > 0 && (
            <div className="table-wrap"><table>
              <thead><tr><th>Colaborador</th><th>Endereço</th><th>Turno</th><th>Ponto mais próximo</th><th>Km</th></tr></thead>
              <tbody>{[...longe].sort((x, y) => y.km - x.km).map((a) => (
                <tr key={a.pessoa.id}><td>{a.pessoa.nome}</td><td>{[a.pessoa.endereco, a.pessoa.bairro, a.pessoa.cidade].filter(Boolean).join(", ")}</td><td>{a.ponto.turno}</td><td>{a.ponto.rota} · {a.ponto.nome}</td><td><Badge variant="warning">{a.km.toLocaleString("pt-BR")}</Badge></td></tr>
              ))}</tbody>
            </table></div>
          )}
          {pontosAssoc.pontosVazios.length > 0 && (
            <details style={{ marginTop: 10 }}><summary style={{ cursor: "pointer" }}>Pontos sem nenhum colaborador ({pontosAssoc.pontosVazios.length})</summary>
              <ul style={{ margin: "8px 0 0", paddingLeft: 20 }}>{pontosAssoc.pontosVazios.map((p) => <li key={p.id}>{p.turno} · {p.rota} · {p.nome}</li>)}</ul>
            </details>
          )}
        </section>
      )}

      {roteiros.length > 0 && (
        <section style={{ marginTop: 16 }}>
          <div className="kpis">
            <KpiCard value={roteiros.length} label="Roteiros" />
            <KpiCard value={roteiros.reduce((s, r) => s + r.pessoas.length, 0)} label="Colaboradores roteirizados" />
            <KpiCard value={horariosDistintos} label="Turnos (início-fim)" />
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
              {pontosEmb.filter((p) => p.lat != null && p.lng != null).map((p) => { const q = proj({ lat: p.lat!, lng: p.lng! }); return <rect key={p.id} x={q.x - 5} y={q.y - 5} width={10} height={10} fill="#111827" transform={`rotate(45 ${q.x} ${q.y})`}><title>{`Ponto: ${p.nome}`}</title></rect>; })}
              {origem && (() => { const q = proj(origem); return <g><circle cx={q.x} cy={q.y} r={9} fill="#fff" stroke="#0D2C54" strokeWidth={3} /><text x={q.x + 13} y={q.y + 4} fontSize={13} fontWeight={700} fill="#0D2C54">Saída</text></g>; })()}
              {destino && (() => { const q = proj(destino); return <g><rect x={q.x - 9} y={q.y - 9} width={18} height={18} fill="#15803d" stroke="#fff" strokeWidth={2} /><text x={q.x + 13} y={q.y + 4} fontSize={13} fontWeight={700} fill="#15803d">Chegada (CD)</text></g>; })()}
            </svg>
            <small className="texto-fraco">Esquema dos pontos (sem ruas). Losangos pretos são os pontos pré-definidos. Saída em círculo, chegada (CD) em quadrado verde. Para ver o percurso nas ruas, abra o roteiro no Google Maps.</small>
          </div>
          <div className="row" style={{ marginBottom: 14 }}>
            <button type="button" className="ghost" onClick={exportar}>Exportar roteiros (Excel)</button>
            <button type="button" onClick={() => void publicar()}>Publicar roteiro para a Max Tour</button>
            {publicadoEm && <small className="texto-fraco">Última publicação: {new Date(publicadoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}</small>}
          </div>
          {roteiros.map((r) => {
            const { url, cortado } = linkGoogleMaps(origem!, r, destino!);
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
