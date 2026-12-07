-- Classify the visible registrations without writing to people or transactions.
create or replace function public.classificar_pessoas_por_historico()
returns table (person_id uuid, classification text)
language sql
stable
security invoker
set search_path = ''
as $$
  with boundary as (
    select date_trunc('month', current_timestamp at time zone 'America/Sao_Paulo')::date as month_end
  ), visible_people as (
    select p.id, p.user_id, p.name from public.pessoas p where auth.uid() is not null
  ), source as (
    select t.user_id, t.person, coalesce(t.posted_at, t.due_at) as day, t.amount
    from public.transacoes t cross join boundary b
    where t.kind = 'expense' and t.card_id is null
      and coalesce(t.posted_at, t.due_at) >= (b.month_end - interval '4 months')::date
      and coalesce(t.posted_at, t.due_at) < b.month_end
    union all
    -- A card purchase is counted once, in the purchase month, not once per installment.
    select c.user_id, c.person, c.purchase_date, c.total_amount
    from public.cartao_compras c cross join boundary b
    where c.purchase_date >= (b.month_end - interval '4 months')::date
      and c.purchase_date < b.month_end
  ), monthly as (
    select p.id, date_trunc('month',s.day::timestamp)::date as month, sum(s.amount) as total
    from visible_people p join source s on s.user_id=p.user_id and s.person=p.name
    group by 1,2
    having sum(s.amount) > 0
  )
  select p.id,
    case
      when count(m.month) filter(where m.total >= 300) >= 2 then 'recurring'
      when count(m.month) between 1 and 2 and max(m.total) < 300 then 'occasional'
      else 'unclassified'
    end::text
  from visible_people p left join monthly m on m.id=p.id
  group by p.id;
$$;

revoke all on function public.classificar_pessoas_por_historico() from public, anon;
grant execute on function public.classificar_pessoas_por_historico() to authenticated;
