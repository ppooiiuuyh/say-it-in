-- 구독 상태. 결제(스토어 결제 검증)가 붙으면 서버(service role)가 이 행을 만들고 갱신한다.
-- 구독은 로그인한(구글) 계정에만 묶는다. 사용자는 자기 구독 상태만 읽을 수 있다.
create table public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'pro',
  status text not null check (status in ('active', 'canceled', 'expired')),
  current_period_end timestamptz,
  store text,             -- 'google_play' | 'app_store' 등
  store_reference text,   -- 스토어 구매 토큰/거래 id
  updated_at timestamptz not null default now()
);

alter table public.subscriptions enable row level security;

create policy "Users read their own subscription"
  on public.subscriptions for select
  to authenticated
  using ((select auth.uid()) = user_id);

grant select on public.subscriptions to authenticated;
grant all on public.subscriptions to service_role;
