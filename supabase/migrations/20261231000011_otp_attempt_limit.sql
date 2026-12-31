-- Count the guesses against each sign-in code and stop after a handful.

ALTER TABLE public.otps ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0;

-- One statement, so guesses sent at the same moment cannot share a count.
CREATE OR REPLACE FUNCTION public.claim_otp_attempt(p_id uuid, p_max integer)
RETURNS boolean
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH claimed AS (
    UPDATE public.otps SET attempts = attempts + 1
    WHERE id = p_id AND attempts < p_max
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM claimed);
$$;

REVOKE ALL ON FUNCTION public.claim_otp_attempt(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_otp_attempt(uuid, integer) TO service_role;
