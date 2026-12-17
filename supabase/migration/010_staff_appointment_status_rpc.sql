CREATE OR REPLACE FUNCTION public.update_staff_appointment_status(
    p_appointment_id UUID,
    p_new_status TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    current_staff_id UUID := auth.uid();
    updated_appointment_id UUID;
BEGIN
    IF current_staff_id IS NULL THEN
        RAISE EXCEPTION 'You must be signed in to update an appointment'
            USING ERRCODE = '42501';
    END IF;

    IF p_new_status IS NULL
       OR p_new_status NOT IN ('Confirmed', 'Completed', 'Cancelled') THEN
        RAISE EXCEPTION 'Unsupported appointment status'
            USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles AS staff
        JOIN public.staff_doctor_assignments AS assignment
          ON assignment.staff_profile_id = staff.id
        JOIN public.appointments AS appointment
          ON appointment.doctor_id = assignment.doctor_id
        WHERE appointment.id = p_appointment_id
          AND staff.id = current_staff_id
          AND staff.role = 'staff'
          AND staff.staff_approval_status = 'approved'
    ) THEN
        RAISE EXCEPTION 'You are not approved and assigned to this appointment'
            USING ERRCODE = '42501';
    END IF;

    UPDATE public.appointments AS appointment
    SET status = p_new_status
    WHERE appointment.id = p_appointment_id
      AND (
          (p_new_status = 'Confirmed' AND appointment.status = 'Pending')
          OR (p_new_status = 'Completed' AND appointment.status = 'Confirmed')
          OR (
              p_new_status = 'Cancelled'
              AND appointment.status IN ('Pending', 'Confirmed')
          )
      )
    RETURNING appointment.id INTO updated_appointment_id;

    IF updated_appointment_id IS NULL THEN
        RAISE EXCEPTION 'Appointment status has already changed or this transition is not allowed'
            USING ERRCODE = 'P0002';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.update_staff_appointment_status(UUID, TEXT)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_staff_appointment_status(UUID, TEXT)
TO authenticated;
