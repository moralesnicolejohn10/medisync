CREATE OR REPLACE FUNCTION public.cancel_patient_appointment(
    p_appointment_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    current_patient_id UUID := auth.uid();
    cancelled_appointment_id UUID;
BEGIN
    IF current_patient_id IS NULL THEN
        RAISE EXCEPTION 'You must be signed in to cancel an appointment'
            USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles AS patient
        JOIN public.appointments AS appointment
          ON appointment.patient_id = patient.id
        WHERE appointment.id = p_appointment_id
          AND patient.id = current_patient_id
          AND patient.role = 'patient'
    ) THEN
        RAISE EXCEPTION 'You can only cancel your own appointments'
            USING ERRCODE = '42501';
    END IF;

    UPDATE public.appointments AS appointment
    SET status = 'Cancelled'
    WHERE appointment.id = p_appointment_id
      AND appointment.patient_id = current_patient_id
      AND appointment.status IN ('Pending', 'Confirmed')
    RETURNING appointment.id INTO cancelled_appointment_id;

    IF cancelled_appointment_id IS NULL THEN
        RAISE EXCEPTION 'This appointment has already been cancelled or can no longer be cancelled'
            USING ERRCODE = 'P0002';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_patient_appointment(UUID)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_patient_appointment(UUID)
TO authenticated;
