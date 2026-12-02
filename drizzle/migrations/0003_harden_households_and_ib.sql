REVOKE EXECUTE ON FUNCTION public.ib_apply_sell(uuid,uuid,text,numeric,numeric,date,text,boolean,person,uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.ib_apply_buy(uuid,uuid,text,numeric,numeric,date,text,boolean,person,uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.ib_apply_adjust(uuid,uuid,text,numeric,numeric,date,text,person,uuid) FROM PUBLIC, anon, authenticated;

REVOKE UPDATE ON public.profiles FROM authenticated, anon;
GRANT UPDATE (display_name, avatar_url, person) ON public.profiles TO authenticated;

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.generate_invite_code(_household_id uuid)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _code text;
  _uid uuid := auth.uid();
  _alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  _bytes bytea;
  _i int;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _uid AND household_id = _household_id) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  LOOP
    _code := '';
    _bytes := extensions.gen_random_bytes(12);
    FOR _i IN 0..11 LOOP
      _code := _code || substr(_alphabet, 1 + (get_byte(_bytes, _i) % 32), 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.household_invites WHERE code = _code);
  END LOOP;
  INSERT INTO public.household_invites(household_id, code, created_by, max_uses, expires_at)
  VALUES (_household_id, _code, _uid, 1, now() + interval '2 days');
  RETURN _code;
END;
$function$;