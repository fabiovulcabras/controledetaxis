-- 029: Roteirização - Maxtour. Ponto de saída de todos os ônibus e ponto de chegada (centro de distribuição).
-- Uma linha só (id = 1). As coordenadas da saída são preenchidas pelo app na primeira abertura da tela (Google Maps).
-- Rode uma vez no SQL Editor do Supabase (depois da 028).
create table if not exists maxtour_config (
  id int primary key default 1 check (id = 1),
  saida_nome text not null,
  saida_endereco text not null,
  saida_lat double precision,
  saida_lng double precision,
  chegada_nome text not null,
  chegada_lat double precision not null,
  chegada_lng double precision not null,
  atualizado_em timestamptz not null default now()
);
insert into maxtour_config (id, saida_nome, saida_endereco, chegada_nome, chegada_lat, chegada_lng)
values (1, 'Saída dos ônibus', 'Av. Nicolau Cesarino, 1293, Ponte Alta, Extrema - MG, 37640-590', 'Centro de distribuição', -22.835661764830565, -46.32823405074401)
on conflict (id) do nothing;

alter table maxtour_config enable row level security;
drop policy if exists maxtour_config_planejamento on maxtour_config;
create policy maxtour_config_planejamento on maxtour_config for all using (is_planejamento()) with check (is_planejamento());
grant select, insert, update on maxtour_config to authenticated;
grant all on maxtour_config to service_role;
