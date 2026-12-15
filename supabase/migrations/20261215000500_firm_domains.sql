-- The firm's real email domains. Only these Google accounts can sign up.
alter table public.app_settings alter column allowed_domains set default array['acuproconsulting.com', 'bb.associates'];
update public.app_settings set allowed_domains = array['acuproconsulting.com', 'bb.associates'];
