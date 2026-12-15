-- 033: perfil "Max Tour" (acesso externo só de leitura) e a publicação do roteiro para ele.
-- O perfil maxtour NÃO conta como usuário interno: is_usuario() passa a recusá-lo, então nenhuma tabela do painel
-- (corridas, colaboradores, faturas, pontos...) é lida por ele. Ele lê apenas maxtour_publicado, o retrato do roteiro
-- que o planejamento publica pela tela Roteirização - Maxtour. Rode uma vez no SQL Editor do Supabase (depois da 032).
alter type perfil_usuario add value if not exists 'maxtour';

-- perfil::text: o valor novo do enum não pode ser usado como literal na mesma transação em que nasce
create or replace function is_usuario() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from profiles where id = auth.uid() and ativo and perfil::text <> 'maxtour') $$;
create or replace function is_maxtour() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from profiles where id = auth.uid() and ativo and perfil::text = 'maxtour') $$;
grant execute on function is_usuario(), is_maxtour() to authenticated, service_role;

create table if not exists maxtour_publicado (
  id int primary key default 1 check (id = 1),
  publicado_em timestamptz not null default now(),
  publicado_por uuid references profiles default auth.uid(),
  dados jsonb not null
);
alter table maxtour_publicado enable row level security;
drop policy if exists maxtour_publicado_ler on maxtour_publicado;
create policy maxtour_publicado_ler on maxtour_publicado for select using (is_planejamento() or is_maxtour());
drop policy if exists maxtour_publicado_planejamento on maxtour_publicado;
create policy maxtour_publicado_planejamento on maxtour_publicado for all using (is_planejamento()) with check (is_planejamento());
grant select, insert, update on maxtour_publicado to authenticated;

-- A carga da tabela do Reinaldo só roda pelo servidor (a 008 já pretendia isso; em alguns bancos o privilégio padrão ficou aberto)
revoke all on function fn_carregar_tabela_reinaldo_2026(uuid) from public, anon, authenticated;
