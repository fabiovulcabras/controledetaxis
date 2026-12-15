\set QUIET on
\pset tuples_only on
\pset format unaligned
-- utilitários (criados como superusuário, executam com o papel de quem chama)
create function ok(rotulo text, cond boolean) returns text language sql as $$ select case when cond then '  OK   ' else '  FALHA' end || ' ' || rotulo $$;
create function falha_com(rotulo text, comando text, trecho text) returns text language plpgsql as $$
begin execute comando; return '  FALHA ' || rotulo || ' (não deu erro)';
exception when others then return case when sqlerrm ilike '%'||trecho||'%' then '  OK    ' else '  FALHA ' end || rotulo || ' -> ' || sqlerrm; end $$;
create function como(u text) returns void language sql as $$ select set_config('t.uid', u, false); $$;
grant execute on function ok, falha_com, como to authenticated;
\set adm '00000000-0000-0000-0000-00000000000a'
\set pla '00000000-0000-0000-0000-00000000000b'
\set con '00000000-0000-0000-0000-00000000000c'
\set mt '00000000-0000-0000-0000-00000000000d'
select '== Perfil Max Tour: só lê o roteiro publicado';
insert into auth.users (id, email) values (:'adm', 'admin@empresa.com'), (:'pla', 'plan@empresa.com'), (:'con', 'consulta@empresa.com'), (:'mt', 'maxtour@empresa.com');
update profiles set perfil = 'planejamento' where id = :'pla';
update profiles set perfil = 'maxtour' where id = :'mt';
insert into maxtour_pontos (nome, endereco, rota, turno) values ('P1', 'R. A, 1', 'Extrema 1', '08:00-18:00');
insert into colaboradores (codigo, nome, ativo) values ('1', 'Fulano', true);

set role authenticated;
select como(:'pla');
insert into maxtour_publicado (dados) values ('{"v":1}');
select ok('planejamento publicou', (select count(*) = 1 from maxtour_publicado));
select como(:'mt');
select ok('maxtour lê o roteiro publicado', (select count(*) = 1 from maxtour_publicado));
select ok('maxtour lê o próprio perfil', (select count(*) = 1 from profiles));
select ok('maxtour não vê corridas', (select count(*) = 0 from corridas));
select ok('maxtour não vê colaboradores', (select count(*) = 0 from colaboradores));
select ok('maxtour não vê pontos cadastrados', (select count(*) = 0 from maxtour_pontos));
select ok('maxtour não vê fornecedores', (select count(*) = 0 from fornecedores));
select ok('maxtour não vê faturas', (select count(*) = 0 from faturas));
select ok('maxtour não é usuário interno nem planejamento', not is_usuario() and not is_planejamento() and not is_admin());
update maxtour_publicado set dados = '{"x":1}';
select ok('publicado continua igual', (select dados = '{"v":1}'::jsonb from maxtour_publicado));
select falha_com('maxtour não publica', $q$insert into maxtour_publicado (id, dados) values (2, '{}')$q$, 'row-level security');
select falha_com('maxtour não muda status de corrida', 'select fn_mudar_status(gen_random_uuid(), ''validada'', ''planejamento'')', 'Sem permissão');
select como(:'con');
select ok('consulta não lê o publicado', (select count(*) = 0 from maxtour_publicado));
select ok('consulta continua sendo usuário interno', is_usuario() and not is_planejamento());
reset role;
