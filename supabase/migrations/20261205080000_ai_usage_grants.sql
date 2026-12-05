-- 이 프로젝트는 public 테이블에 기본 권한을 자동으로 주지 않는다. 필요한 것만 명시한다.
grant select on public.ai_usage to authenticated;
grant select, insert on public.ai_usage to service_role;
