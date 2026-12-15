-- Group numbers are shown as G-001 for code 5001. Make sure the next new group never gets 5000 (G-000).
select setval('public.client_group_code', greatest((select coalesce(max(code), 5000) from public.client_groups), 5000), true);
