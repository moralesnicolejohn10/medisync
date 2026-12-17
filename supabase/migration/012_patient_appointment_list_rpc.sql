CREATE OR REPLACE FUNCTION public.get_patient_appointments()
RETURNS TABLE (
    id UUID,
    doctor_id UUID,
    appointment_date DATE,
    appointment_time TIME,
    status TEXT,
    doctor_name TEXT,
    specialization TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    current_patient_id UUID := auth.uid();
BEGIN
    IF current_patient_id IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.profiles AS patient
        WHERE patient.id = current_patient_id
          AND patient.role = 'patient'
    ) THEN
        RAISE EXCEPTION 'Sign in with a patient account to view appointments'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        appointment.id,
        appointment.doctor_id,
        appointment.appointment_date,
        appointment.appointment_time,
        appointment.status,
        doctor.full_name,
        doctor.specialization
    FROM public.appointments AS appointment
    JOIN public.doctors AS doctor
      ON doctor.id = appointment.doctor_id
    WHERE appointment.patient_id = current_patient_id
    ORDER BY appointment.appointment_date, appointment.appointment_time;
END;
$$;

REVOKE ALL ON FUNCTION public.get_patient_appointments()
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_patient_appointments()
TO authenticated;
