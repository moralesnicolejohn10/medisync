CREATE OR REPLACE FUNCTION public.delete_admin_doctor(p_doctor_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
          AND role = 'admin'
    ) THEN
        RAISE EXCEPTION 'Only admins can delete doctor records'
            USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.doctors
        WHERE id = p_doctor_id
    ) THEN
        RAISE EXCEPTION 'Doctor record was not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.staff_applications
        WHERE requested_doctor_id = p_doctor_id
    ) OR EXISTS (
        SELECT 1
        FROM public.staff_doctor_assignments
        WHERE doctor_id = p_doctor_id
    ) OR EXISTS (
        SELECT 1
        FROM public.appointments
        WHERE doctor_id = p_doctor_id
    ) THEN
        RAISE EXCEPTION 'Doctor records linked to staff applications, assignments, or appointments cannot be deleted';
    END IF;

    DELETE FROM public.doctors
    WHERE id = p_doctor_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_admin_doctor(UUID)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_admin_doctor(UUID)
TO authenticated;
