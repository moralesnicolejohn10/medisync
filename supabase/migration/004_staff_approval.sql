-- Staff may apply for access, but an admin must approve them before
-- they can use the staff dashboard.

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS staff_approval_status TEXT NOT NULL DEFAULT 'not_required';

ALTER TABLE public.profiles
    DROP CONSTRAINT IF EXISTS profiles_staff_approval_status_check;

ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_staff_approval_status_check
    CHECK (staff_approval_status IN ('not_required', 'pending', 'approved', 'rejected'));

UPDATE public.profiles
SET staff_approval_status = 'approved'
WHERE role = 'staff'
  AND staff_approval_status = 'not_required';

CREATE TABLE IF NOT EXISTS public.staff_applications (
    profile_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected')),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    reviewed_at TIMESTAMPTZ
);

ALTER TABLE public.staff_applications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS staff_applications_read_own ON public.staff_applications;
CREATE POLICY staff_applications_read_own
ON public.staff_applications
FOR SELECT
TO authenticated
USING (profile_id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.staff_applications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.staff_applications TO authenticated;
GRANT ALL ON TABLE public.staff_applications TO service_role;

CREATE OR REPLACE FUNCTION public.sync_staff_application_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
        IF OLD.status <> 'pending' THEN
            RAISE EXCEPTION 'Only pending staff applications can be reviewed';
        END IF;

        UPDATE public.profiles
        SET staff_approval_status = NEW.status
        WHERE id = NEW.profile_id
          AND role = 'staff';

        IF NOT FOUND THEN
            RAISE EXCEPTION 'The staff profile could not be updated';
        END IF;

        NEW.reviewed_at = now();
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_staff_application_status()
FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sync_staff_application_status ON public.staff_applications;
CREATE TRIGGER sync_staff_application_status
BEFORE UPDATE OF status ON public.staff_applications
FOR EACH ROW
EXECUTE FUNCTION public.sync_staff_application_status();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    requested_staff BOOLEAN :=
        NEW.raw_user_meta_data->>'requested_account_type' = 'staff';
    account_name TEXT :=
        COALESCE(NEW.raw_user_meta_data->>'full_name', '');
BEGIN
    INSERT INTO public.profiles (
        id,
        full_name,
        role,
        staff_approval_status
    )
    VALUES (
        NEW.id,
        account_name,
        CASE WHEN requested_staff THEN 'staff' ELSE 'patient' END,
        CASE WHEN requested_staff THEN 'pending' ELSE 'not_required' END
    )
    ON CONFLICT (id) DO NOTHING;

    IF requested_staff THEN
        INSERT INTO public.staff_applications (
            profile_id,
            full_name,
            email
        )
        VALUES (
            NEW.id,
            account_name,
            NEW.email
        )
        ON CONFLICT (profile_id) DO NOTHING;
    END IF;

    RETURN NEW;
END;
$$;
