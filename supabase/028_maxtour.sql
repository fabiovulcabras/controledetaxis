-- 028: Roteirização - Maxtour. Horários limite de chegada no centro de distribuição e pontos de embarque pré-definidos.
-- Os colaboradores e o endereço de cada um vêm da tabela colaboradores (Cadastros › Importação de Ativos): novos, desligados
-- e endereços alterados já são detectados a cada importação. Rode uma vez no SQL Editor do Supabase (depois da 027).
create table if not exists maxtour_horarios (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  horario_chegada time not null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create table if not exists maxtour_pontos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  endereco text not null,
  bairro text,
  cidade text,
  uf text check (uf is null or uf ~ '^[A-Z]{2}$'),
  lat double precision not null,
  lng double precision not null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

alter table maxtour_horarios enable row level security;
alter table maxtour_pontos enable row level security;
drop policy if exists maxtour_horarios_planejamento on maxtour_horarios;
create policy maxtour_horarios_planejamento on maxtour_horarios for all using (is_planejamento()) with check (is_planejamento());
drop policy if exists maxtour_pontos_planejamento on maxtour_pontos;
create policy maxtour_pontos_planejamento on maxtour_pontos for all using (is_planejamento()) with check (is_planejamento());
grant select, insert, update, delete on maxtour_horarios, maxtour_pontos to authenticated;
grant all on maxtour_horarios, maxtour_pontos to service_role;
