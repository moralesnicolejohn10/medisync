CREATE OR REPLACE FUNCTION public.get_doctor_calendar_availability(
    p_doctor_id UUID,
    p_start_date DATE,
    p_end_date DATE
)
RETURNS TABLE (
    availability_date DATE,
    available_slots INTEGER
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    manila_now TIMESTAMP WITHOUT TIME ZONE :=
        now() AT TIME ZONE 'Asia/Manila';
BEGIN
    IF p_doctor_id IS NULL
       OR p_start_date IS NULL
       OR p_end_date IS NULL
       OR p_end_date < p_start_date
       OR p_end_date - p_start_date > 62 THEN
        RAISE EXCEPTION 'Choose a valid date range of no more than 63 days'
            USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.doctors AS doctor
        WHERE doctor.id = p_doctor_id
    ) THEN
        RAISE EXCEPTION 'Doctor not found'
            USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    WITH calendar_dates AS (
        SELECT generated_date::DATE AS day
        FROM generate_series(p_start_date, p_end_date, INTERVAL '1 day') AS dates(generated_date)
    ),
    candidate_slots AS (
        SELECT
            calendar.day,
            schedule.start_time AS slot_start,
            schedule.end_time AS slot_end
        FROM calendar_dates AS calendar
        JOIN public.doctor_schedules AS schedule
          ON schedule.doctor_id = p_doctor_id
         AND schedule.day_of_week = EXTRACT(DOW FROM calendar.day)::INTEGER
        WHERE calendar.day > manila_now::DATE
           OR (
               calendar.day = manila_now::DATE
               AND schedule.start_time > manila_now::TIME
           )
    )
    SELECT
        calendar.day,
        COUNT(DISTINCT candidate.slot_start)::INTEGER
    FROM calendar_dates AS calendar
    LEFT JOIN candidate_slots AS candidate
      ON candidate.day = calendar.day
     AND NOT EXISTS (
         SELECT 1
         FROM public.doctor_leaves AS leave
         WHERE leave.doctor_id = p_doctor_id
           AND leave.leave_date = candidate.day
           AND (
               leave.start_time IS NULL
               OR (
                   candidate.slot_start < leave.end_time
                   AND candidate.slot_end > leave.start_time
               )
           )
     )
     AND NOT EXISTS (
         SELECT 1
         FROM public.appointments AS appointment
         WHERE appointment.doctor_id = p_doctor_id
           AND appointment.appointment_date = candidate.day
           AND appointment.appointment_time = candidate.slot_start
           AND appointment.status <> 'Cancelled'
     )
    GROUP BY calendar.day
    ORDER BY calendar.day;
END;
$$;

REVOKE ALL ON FUNCTION public.get_doctor_calendar_availability(UUID, DATE, DATE)
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_doctor_calendar_availability(UUID, DATE, DATE)
TO anon, authenticated;
