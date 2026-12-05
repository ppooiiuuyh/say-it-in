-- 개발자 테스트용 요금제 바꾸기. 이 명단에 있는 계정만 서버에 무료/유료를 바꿔 달라고 할 수 있다.
-- 명단은 서버(service role)만 고친다. 사용자는 자기 행을 읽기만 한다(앱이 지금 요금제를 알려고).
create table public.dev_testers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- null이면 실제 구독 상태를 따른다
  plan_override text check (plan_override in ('free', 'pro')),
  note text,
  updated_at timestamptz not null default now()
);

alter table public.dev_testers enable row level security;

create policy "Testers read their own row"
  on public.dev_testers for select
  to authenticated
  using ((select auth.uid()) = user_id);

grant select on public.dev_testers to authenticated;
grant all on public.dev_testers to service_role;
