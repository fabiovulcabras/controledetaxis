-- 031: pontos pré-definidos do Maxtour com rota, turno e horário de passagem do ônibus.
-- As coordenadas passam a poder ficar vazias: a tela do Maxtour localiza no Google Maps os pontos sem coordenadas ao abrir.
-- Rode uma vez no SQL Editor do Supabase (depois da 030).
alter table maxtour_pontos add column if not exists rota text;
alter table maxtour_pontos add column if not exists turno text;
alter table maxtour_pontos add column if not exists horario_passagem time;
alter table maxtour_pontos alter column lat drop not null;
alter table maxtour_pontos alter column lng drop not null;
