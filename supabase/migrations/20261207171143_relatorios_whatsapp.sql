create table public.relatorios_whatsapp (
  id uuid primary key default gen_random_uuid(),
  pessoa_id uuid not null references public.pessoas (id) on delete cascade,
  periodo date not null check (extract(day from periodo) = 1),
  unique (pessoa_id, periodo)
);

alter table public.relatorios_whatsapp enable row level security;
revoke all on table public.relatorios_whatsapp from public, anon, authenticated;
grant select, insert on table public.relatorios_whatsapp to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('relatorios-whatsapp', 'relatorios-whatsapp', false, 8388608, array['application/pdf']);
