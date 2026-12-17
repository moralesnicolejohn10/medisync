CREATE OR REPLACE FUNCTION public.book_appointment(
    p_doctor_id UUID,
    p_appointment_date DATE,
    p_appointment_time TIME
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    current_patient UUID := auth.uid();
    appointment_id UUID;
    slot_record public.doctor_schedules%ROWTYPE;
    manila_now TIMESTAMP WITHOUT TIME ZONE :=
        now() AT TIME ZONE 'Asia/Manila';
BEGIN
    IF current_patient IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = current_patient
          AND role = 'patient'
    ) THEN
        RAISE EXCEPTION 'Sign in with a patient account to book';
    END IF;

    IF p_appointment_date < manila_now::DATE
       OR (
           p_appointment_date = manila_now::DATE
           AND p_appointment_time <= manila_now::TIME
       ) THEN
        RAISE EXCEPTION 'That appointment time has already passed. Choose a future time';
    END IF;

    SELECT *
    INTO slot_record
    FROM public.doctor_schedules
    WHERE doctor_id = p_doctor_id
      AND day_of_week = EXTRACT(DOW FROM p_appointment_date)::INTEGER
      AND p_appointment_time >= start_time
      AND p_appointment_time + make_interval(mins => slot_duration_minutes) <= end_time
      AND MOD(
          EXTRACT(EPOCH FROM (p_appointment_time - start_time))::INTEGER / 60,
          slot_duration_minutes
      ) = 0;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'That time is outside the doctor''s published schedule';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.doctor_leaves AS leave
        WHERE leave.doctor_id = p_doctor_id
          AND leave.leave_date = p_appointment_date
          AND (
              leave.start_time IS NULL
              OR (
                  p_appointment_time < leave.end_time
                  AND p_appointment_time + make_interval(mins => slot_record.slot_duration_minutes)
                      > leave.start_time
              )
          )
    ) THEN
        RAISE EXCEPTION 'The doctor is unavailable at that time';
    END IF;

    INSERT INTO public.appointments (
        patient_id,
        doctor_id,
        appointment_date,
        appointment_time,
        status
    )
    VALUES (
        current_patient,
        p_doctor_id,
        p_appointment_date,
        p_appointment_time,
        'Pending'
    )
    RETURNING id INTO appointment_id;

    RETURN appointment_id;
EXCEPTION
    WHEN unique_violation THEN
        RAISE EXCEPTION 'That appointment time was just booked. Please choose another time';
END;
$$;

REVOKE ALL ON FUNCTION public.book_appointment(UUID, DATE, TIME)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.book_appointment(UUID, DATE, TIME)
TO authenticated;
