-- People's names are shown in the usual formats, however they were typed (the user, 2026-12-30). A name is copied from
-- the person's Google account at first sign-in, so SHASHWAT BANSAL arrives in capitals if it is so there. The Google
-- account itself is not changed. Examples of each rule are in supabase/tests/access_test.sql.
--
-- A name typed in both capitals and small letters shows what its owner meant, so its properly written words are kept.
-- A name all in one case tells us nothing, so the rules decide.
create function public.person_name(_name text) returns text
  language plpgsql immutable set search_path = '' as $$
declare
  s text := trim(regexp_replace(translate(_name, '’‘`_' || chr(160), '''''''  '), '\s+', ' ', 'g'));
  titles constant text[] := array['mr', 'mrs', 'dr', 'md', 'mohd', 'mst', 'smt', 'sh', 'shri', 'kr', 'jr', 'sr', 'er', 'adv', 'prof', 'st', 'ng'];
  letters constant text[] := array['ca', 'cs', 'cma', 'fca', 'aca', 'fcs', 'acs', 'llb', 'mba', 'ii', 'iii', 'iv'];
  short_names constant text[] := array['om', 'al', 'ed', 'an', 'bi', 'de', 'jo'];
  particles constant text[] := array['van', 'von', 'der', 'den', 'de', 'del', 'da', 'di', 'dos', 'la', 'le', 'bin', 'binti', 'binte', 'ibn', 'al', 'el'];
  mixed boolean;
  words text[];
  w text;
  p text;
  l text;
  bare text;
  before text;
  done text;
  out text[] := '{}';
begin
  -- "BANSAL, SHASHWAT" is surname first; "Rohit Shah, CA" is not.
  if s ~ '^[^ ,]+ ?, ?[^,]+$' and not lower(trim(split_part(s, ',', 2))) = any (titles || letters) then
    s := trim(split_part(s, ',', 2)) || ' ' || trim(split_part(s, ',', 1));
  end if;
  s := regexp_replace(s, ' ?, ?', ', ', 'g');
  s := regexp_replace(s, '\.(?=[[:alpha:]]{2})', '. ', 'g');  -- S.K.Sharma
  mixed := s ~ '[[:upper:]]' and s ~ '[[:lower:]]';
  words := string_to_array(trim(s), ' ');

  for i in 1 .. coalesce(array_length(words, 1), 0) loop
    w := words[i];
    -- A full stop belongs after initials and short forms only.
    bare := lower(regexp_replace(w, '[^[:alpha:]]', '', 'g'));
    if w ~ '^[[:alpha:]]+\.$' and length(bare) > 1 and not bare = any (titles || letters || array['ms']) and bare !~ '^[bcdfghjklmnpqrstvwxz]{2,4}$' then
      w := rtrim(w, '.');
    end if;
    done := '';
    before := '';
    for p in select m[1] from regexp_matches(w, '([[:alpha:]]+|[^[:alpha:]]+)', 'g') m loop
      l := lower(p);
      done := done || case
        when p !~ '[[:alpha:]]' then p
        when length(p) = 1 then case when right(before, 1) = '''' then l else upper(p) end
        when l = 'phd' then 'PhD'
        when l = any (letters) then upper(p)
        when l = any (titles) then initcap(l)
        -- Kept as its owner wrote it: Sharma, McDonald, DeSouza, Ludwig van Beethoven, AK Sharma, APJ Abdul Kalam.
        when mixed and p ~ '^[[:upper:]][[:lower:]]+([[:upper:]][[:lower:]]+)*$' then p
        when mixed and p = l and l = any (particles) and i > 1 and i < array_length(words, 1) then l
        when mixed and p = upper(p) and not l = any (short_names) and p ~ '^([A-Z]{2}|[AEIOU][^AEIOU]{2})$' then p
        -- Initials: no vowels (SK, KVS), or two letters that do not make a name (AK, but not Om).
        when l ~ '^[bcdfghjklmnpqrstvwxz]{2,4}$' then upper(p)
        when l ~ '^[aeiou][bcdfghjklmnpqrstvwxz]$' and not l = any (short_names) then upper(p)
        when l ~ '^mc[a-z]{3,}$' then 'Mc' || initcap(substr(l, 3))
        when l ~ '^d(souza|sousa|costa|cruz|mello|melo|silva|sylva|cunha|lima|monte|penha|gama)$' then 'D' || initcap(substr(l, 2))
        else initcap(l) end;
      before := p;
    end loop;
    out := out || done;
  end loop;
  return coalesce(nullif(array_to_string(out, ' '), ''), _name);
end $$;
revoke execute on function public.person_name(text) from public, anon, authenticated;

create function public.tidy_person_name() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  new.full_name := public.person_name(new.full_name);
  return new;
end $$;
revoke execute on function public.tidy_person_name() from public, anon, authenticated;
create trigger tidy_name before insert or update of full_name on public.profiles
  for each row execute function public.tidy_person_name();

-- People already in the app. Past activity log lines keep the name as it was written then.
update public.profiles set full_name = full_name where full_name is distinct from public.person_name(full_name);
