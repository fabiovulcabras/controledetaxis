import { supabaseAdmin } from "@/lib/supabase-admin";
import { erroJson, mensagemDeErro, usuarioDaRequisicao } from "@/lib/auth-api";
import { coordenadasDoTexto } from "@/lib/km-corrida";
import { emParalelo, pontoDaUnidade } from "@/lib/extras-servidor";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const POR_CHAMADA = 25;

/**
 * Roteirização Maxtour: acha no mapa (Google Geocoding, a chave GOOGLE_MAPS_API_KEY já cadastrada) os endereços da planilha
 * de ativos, até 25 por chamada. Não grava nada. Com `unidade_id`, devolve também o ponto da unidade (origem do roteiro).
 */
export async function POST(req: Request) {
  const usuario = await usuarioDaRequisicao(req, ["admin", "planejamento"]);
  if (usuario instanceof Response) return usuario;
  const corpo = await req.json().catch(() => null);
  const itens = (Array.isArray(corpo?.itens) ? corpo.itens : [])
    .map((i: any) => ({ id: String(i?.id ?? ""), texto: String(i?.texto ?? "").slice(0, 200) }))
    .filter((i: { id: string; texto: string }) => i.id && i.texto);
  if (itens.length > POR_CHAMADA) return erroJson(`Envie no máximo ${POR_CHAMADA} endereços por vez.`);
  try {
    let unidade: { ponto: { lat: number; lng: number }; texto: string } | null = null;
    if (corpo?.unidade_id) {
      const { data, error } = await supabaseAdmin().from("unidades").select("id,nome,endereco_padrao,lat,lng").eq("id", String(corpo.unidade_id)).eq("ativo", true).maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return erroJson("Unidade não encontrada.");
      const u = await pontoDaUnidade(data);
      if (!u.ponto) return erroJson(`Não achei "${u.texto}" no mapa. Confira o endereço da unidade em Cadastros › Unidades.`);
      unidade = { ponto: u.ponto, texto: u.texto };
    }
    const achados = await emParalelo(itens as { id: string; texto: string }[], 4, async (i) => {
      const p = await coordenadasDoTexto(i.texto);
      return { id: i.id, lat: p?.lat ?? null, lng: p?.lng ?? null };
    });
    return Response.json({ unidade, pontos: achados });
  } catch (err) {
    return erroJson(mensagemDeErro(err), 500);
  }
}
