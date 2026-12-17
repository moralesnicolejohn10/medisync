ALTER TABLE public.doctors
  ADD COLUMN IF NOT EXISTS contact_number TEXT,
  ADD COLUMN IF NOT EXISTS room_location TEXT;

GRANT INSERT (full_name, specialization, contact_number, room_location)
  ON TABLE public.doctors TO authenticated;
GRANT UPDATE (full_name, specialization, contact_number, room_location)
  ON TABLE public.doctors TO authenticated;

DROP POLICY IF EXISTS doctors_assigned_staff_update_details ON public.doctors;
CREATE POLICY doctors_assigned_staff_update_details
ON public.doctors
FOR UPDATE
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.staff_doctor_assignments AS assignment
        JOIN public.profiles AS staff
          ON staff.id = assignment.staff_profile_id
        WHERE assignment.doctor_id = doctors.id
          AND assignment.staff_profile_id = (SELECT auth.uid())
          AND staff.role = 'staff'
          AND staff.staff_approval_status = 'approved'
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.staff_doctor_assignments AS assignment
        JOIN public.profiles AS staff
          ON staff.id = assignment.staff_profile_id
        WHERE assignment.doctor_id = doctors.id
          AND assignment.staff_profile_id = (SELECT auth.uid())
          AND staff.role = 'staff'
          AND staff.staff_approval_status = 'approved'
    )
);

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
    ) AS full_name,
    doctor.contact_number,
    doctor.room_location
FROM public.doctors AS doctor
LEFT JOIN public.profiles AS doctor_profile
  ON doctor_profile.id = doctor.profile_id
WHERE doctor.profile_id IS NULL
   OR doctor_profile.role = 'doctor';

REVOKE ALL ON public.doctor_directory FROM PUBLIC;
GRANT SELECT ON public.doctor_directory TO anon, authenticated;
