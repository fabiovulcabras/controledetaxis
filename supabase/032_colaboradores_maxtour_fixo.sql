-- 032: ajustes fixos do Maxtour por colaborador. A importação de ativos não mexe nestes campos.
-- horario_fixo: sobrepõe a coluna Horario da planilha (ex.: "CARGO DE CONFIANCA" que trabalha em horário administrativo).
-- transporte_proprio: o colaborador não entra nos roteiros, mesmo morando em cidade atendida.
-- Rode uma vez no SQL Editor do Supabase (depois da 031).
alter table colaboradores add column if not exists horario_fixo text;
alter table colaboradores add column if not exists transporte_proprio boolean not null default false;
