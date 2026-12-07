alter table public.pessoas
  add column if not exists is_recurring boolean;

comment on column public.pessoas.is_recurring is
  'Classificação manual: true recorrente, false não recorrente, null automática.';

create or replace function public.editar_pessoa_cadastro_com_recorrencia(
  p_id uuid, p_nome text, p_telefone text, p_recorrente boolean
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  perform public.editar_pessoa_cadastro(p_id, p_nome, p_telefone);
  update public.pessoas p
    set is_recurring = p_recorrente
    where p.id = p_id and p.user_id = uid;
  if not found then
    raise exception 'Este cadastro não pode ser editado por esta conta.';
  end if;
end;
$$;

revoke all on function public.editar_pessoa_cadastro_com_recorrencia(uuid,text,text,boolean) from public, anon;
grant execute on function public.editar_pessoa_cadastro_com_recorrencia(uuid,text,text,boolean) to authenticated;
