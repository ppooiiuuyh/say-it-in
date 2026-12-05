-- verify_cron_secret: 인자 이름 secret이 vault.decrypted_secrets의 secret 열(암호문)과 겹쳐 항상 false였다. 인자를 명시한다
create or replace function public.verify_cron_secret(secret text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets s
    where s.name = 'daily_cron_secret' and s.decrypted_secret = verify_cron_secret.secret
  );
$$;
