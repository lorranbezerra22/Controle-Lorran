-- Keep the cadastro and its name-based references consistent in one transaction.
create or replace function public.editar_pessoa_cadastro(p_id uuid, p_nome text, p_telefone text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  nome_atual text;
  novo_nome text := pg_catalog.btrim(coalesce(p_nome, ''));
  novo_telefone text := nullif(pg_catalog.btrim(coalesce(p_telefone, '')), '');
  chave text;
  chave_atual text;
  tbl text;
  conflito boolean;
  orig constant text := 'áàãâäéèêëíìîïóòõôöúùûüç';
  ascii_chars constant text := 'aaaaaeeeeiiiiooooouuuuc';
begin
  if uid is null then raise exception 'Entre para editar o cadastro.'; end if;
  if pg_catalog.char_length(novo_nome) not between 1 and 60 then raise exception 'Informe um nome de até 60 caracteres.'; end if;
  if novo_telefone is not null and novo_telefone !~ '^[1-9][0-9]{9,10}$' then
    raise exception 'Informe o DDD e o número do WhatsApp (10 ou 11 dígitos).';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text, 0));
  select p.name into nome_atual from public.pessoas p where p.id = p_id and p.user_id = uid for update;
  if not found then raise exception 'Este cadastro não pode ser editado por esta conta.'; end if;

  if nome_atual is distinct from novo_nome then
    chave := pg_catalog.translate(pg_catalog.lower(novo_nome), orig, ascii_chars);
    chave_atual := pg_catalog.translate(pg_catalog.lower(pg_catalog.btrim(nome_atual)), orig, ascii_chars);
    if chave_atual in ('familia','lorran','tayane') or chave in ('familia','lorran','tayane') then
      raise exception 'Esse nome é reservado às regras de divisão familiar.';
    end if;
    if exists (select 1 from public.pessoas p where p.id <> p_id
        and pg_catalog.translate(pg_catalog.lower(pg_catalog.btrim(p.name)), orig, ascii_chars) in (chave,chave_atual)) then
      raise exception 'Já existe outro cadastro com esse nome.';
    end if;
    foreach tbl in array array['transacoes','cartao_compras','cartao_parcela_pagamentos',
                                'participacoes_parcelas','transacao_ajustes','regras_recorrentes','requisicoes_financeiras']
    loop
      execute pg_catalog.format('select exists(select 1 from public.%I where (user_id = $1 and person = $3) or (user_id <> $1 and person = $2))', tbl)
        into conflito using uid, nome_atual, novo_nome;
      if conflito then
        raise exception 'Há lançamentos com esse nome que não podem ser movidos automaticamente.';
      end if;
      execute pg_catalog.format('update public.%I set person = $3 where user_id = $1 and person = $2', tbl)
        using uid, nome_atual, novo_nome;
    end loop;

    update public.transacoes set paid_by = novo_nome where user_id = uid and paid_by = nome_atual;
    update public.cartao_parcelas set paid_by = novo_nome where user_id = uid and paid_by = nome_atual;

    update public.requisicoes_financeiras r
    set splits = (select pg_catalog.jsonb_agg(
      case when entry->>'person' = nome_atual
        then pg_catalog.jsonb_set(entry, '{person}', pg_catalog.to_jsonb(novo_nome))
        else entry end order by ord)
      from pg_catalog.jsonb_array_elements(r.splits) with ordinality as x(entry, ord))
    where r.user_id = uid
      and pg_catalog.jsonb_typeof(r.splits) = 'array'
      and r.splits @> pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('person', nome_atual));

    update public.cartao_parcelas i set metadata = pg_catalog.jsonb_set(i.metadata, '{partial_payments}',
      (select pg_catalog.jsonb_agg(case when entry->>'person' = nome_atual
        then pg_catalog.jsonb_set(entry, '{person}', pg_catalog.to_jsonb(novo_nome))
        else entry end order by ord)
       from pg_catalog.jsonb_array_elements(i.metadata->'partial_payments') with ordinality as x(entry,ord)))
    where i.user_id = uid
      and pg_catalog.jsonb_typeof(i.metadata->'partial_payments') = 'array'
      and (i.metadata->'partial_payments') @> pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('person',nome_atual));
  end if;

  update public.pessoas p set name = novo_nome, phone = novo_telefone
    where p.id = p_id and p.user_id = uid;
end;
$$;

revoke all on function public.editar_pessoa_cadastro(uuid,text,text) from public, anon;
grant execute on function public.editar_pessoa_cadastro(uuid,text,text) to authenticated;
