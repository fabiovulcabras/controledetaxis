-- 030: horário de trabalho do colaborador (coluna Horario da planilha de ativos), usado para agrupar os roteiros do Maxtour.
-- Rode uma vez no SQL Editor do Supabase (depois da 029) e importe a planilha de ativos de novo para preencher.
alter table colaboradores add column if not exists horario text;
