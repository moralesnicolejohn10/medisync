-- Doctor records describe providers; they do not require Auth accounts.

ALTER TABLE public.doctors
    ADD COLUMN IF NOT EXISTS full_name TEXT;

UPDATE public.doctors AS doctor
SET full_name = COALESCE(
    NULLIF(btrim(profile.full_name), ''),
    'Doctor'
)
FROM public.profiles AS profile
WHERE doctor.profile_id = profile.id
  AND (doctor.full_name IS NULL OR btrim(doctor.full_name) = '');

ALTER TABLE public.doctors
    ALTER COLUMN profile_id DROP NOT NULL,
    ALTER COLUMN full_name SET NOT NULL;

ALTER TABLE public.doctors
    DROP CONSTRAINT IF EXISTS doctors_full_name_length_check;

ALTER TABLE public.doctors
    ADD CONSTRAINT doctors_full_name_length_check
    CHECK (length(btrim(full_name)) BETWEEN 1 AND 120);

ALTER TABLE public.doctors
    DROP CONSTRAINT IF EXISTS doctors_specialization_length_check;

ALTER TABLE public.doctors
    ADD CONSTRAINT doctors_specialization_length_check
    CHECK (length(btrim(specialization)) BETWEEN 1 AND 120);

ALTER TABLE public.doctors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS doctors_admin_manage ON public.doctors;
CREATE POLICY doctors_admin_manage
ON public.doctors
FOR ALL
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.profiles AS current_profile
        WHERE current_profile.id = (SELECT auth.uid())
          AND current_profile.role = 'admin'
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.profiles AS current_profile
        WHERE current_profile.id = (SELECT auth.uid())
          AND current_profile.role = 'admin'
    )
);

REVOKE ALL ON TABLE public.doctors FROM PUBLIC, anon, authenticated;
GRANT INSERT (full_name, specialization) ON TABLE public.doctors TO authenticated;
GRANT UPDATE (full_name, specialization) ON TABLE public.doctors TO authenticated;

CREATE OR REPLACE VIEW public.doctor_directory
WITH (security_barrier = true)
AS
SELECT
    doctor.id,
    doctor.specialization,
    COALESCE(
        NULLIF(btrim(doctor.full_name), ''),
        NULLIF(btrim(doctor_profile.full_name), ''),
        'Doctor'
    ) AS full_name
FROM public.doctors AS doctor
LEFT JOIN public.profiles AS doctor_profile
  ON doctor_profile.id = doctor.profile_id
WHERE doctor.profile_id IS NULL
   OR doctor_profile.role = 'doctor';
