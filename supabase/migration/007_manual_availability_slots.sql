-- Store each published appointment time as its own day-and-time interval.

BEGIN;

DROP INDEX IF EXISTS public.doctor_schedules_doctor_day_key;

DO $$
DECLARE
    schedule_row RECORD;
    slot_start TIME;
    slot_end TIME;
    slot_interval INTERVAL;
BEGIN
    FOR schedule_row IN
        SELECT id, doctor_id, day_of_week, start_time, end_time, slot_duration_minutes
        FROM public.doctor_schedules
        ORDER BY doctor_id, day_of_week, start_time
    LOOP
        slot_interval := make_interval(mins => schedule_row.slot_duration_minutes);
        slot_start := schedule_row.start_time;

        IF slot_start + slot_interval > schedule_row.end_time THEN
            DELETE FROM public.doctor_schedules WHERE id = schedule_row.id;
            CONTINUE;
        END IF;

        slot_end := slot_start + slot_interval;
        UPDATE public.doctor_schedules
        SET end_time = slot_end
        WHERE id = schedule_row.id;

        slot_start := slot_end;
        WHILE slot_start + slot_interval <= schedule_row.end_time LOOP
            slot_end := slot_start + slot_interval;
            INSERT INTO public.doctor_schedules (
                doctor_id,
                day_of_week,
                start_time,
                end_time,
                slot_duration_minutes
            )
            VALUES (
                schedule_row.doctor_id,
                schedule_row.day_of_week,
                slot_start,
                slot_end,
                schedule_row.slot_duration_minutes
            );
            slot_start := slot_end;
        END LOOP;
    END LOOP;
END;
$$;

ALTER TABLE public.doctor_schedules
    DROP CONSTRAINT IF EXISTS doctor_schedules_single_slot_check;

ALTER TABLE public.doctor_schedules
    ADD CONSTRAINT doctor_schedules_single_slot_check
    CHECK (
        end_time = start_time + make_interval(mins => slot_duration_minutes)
    );

CREATE UNIQUE INDEX IF NOT EXISTS doctor_schedules_doctor_day_start_key
ON public.doctor_schedules (doctor_id, day_of_week, start_time);

CREATE OR REPLACE FUNCTION public.prevent_overlapping_doctor_schedules()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(hashtext(NEW.doctor_id::TEXT), NEW.day_of_week);

    IF EXISTS (
        SELECT 1
        FROM public.doctor_schedules AS existing
        WHERE existing.doctor_id = NEW.doctor_id
          AND existing.day_of_week = NEW.day_of_week
          AND existing.id <> NEW.id
          AND NEW.start_time < existing.end_time
          AND NEW.end_time > existing.start_time
    ) THEN
        RAISE EXCEPTION 'Doctor availability times cannot overlap';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS doctor_schedules_prevent_overlap ON public.doctor_schedules;
CREATE TRIGGER doctor_schedules_prevent_overlap
BEFORE INSERT OR UPDATE OF doctor_id, day_of_week, start_time, end_time
ON public.doctor_schedules
FOR EACH ROW
EXECUTE FUNCTION public.prevent_overlapping_doctor_schedules();

CREATE OR REPLACE FUNCTION public.book_appointment(
    p_doctor_id UUID,
    p_appointment_date DATE,
    p_appointment_time TIME
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    current_patient UUID := auth.uid();
    appointment_id UUID;
    slot_record public.doctor_schedules%ROWTYPE;
BEGIN
    IF current_patient IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = current_patient
          AND role = 'patient'
    ) THEN
        RAISE EXCEPTION 'Sign in with a patient account to book';
    END IF;

    IF p_appointment_date < CURRENT_DATE THEN
        RAISE EXCEPTION 'Choose a future date';
    END IF;

    SELECT *
    INTO slot_record
    FROM public.doctor_schedules
    WHERE doctor_id = p_doctor_id
      AND day_of_week = EXTRACT(DOW FROM p_appointment_date)::INTEGER
      AND start_time = p_appointment_time;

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

COMMIT;
