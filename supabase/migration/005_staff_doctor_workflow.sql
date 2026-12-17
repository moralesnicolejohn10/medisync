-- Staff apply for one available doctor. An admin approves applications,
-- and the assigned staff member manages that doctor's schedule and visits.

ALTER TABLE public.profiles
    DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_role_check
    CHECK (role IN ('patient', 'doctor', 'staff', 'admin'));

ALTER TABLE public.staff_applications
    ADD COLUMN IF NOT EXISTS employee_id TEXT,
    ADD COLUMN IF NOT EXISTS requested_doctor_id UUID REFERENCES public.doctors(id),
    ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES public.profiles(id);

CREATE UNIQUE INDEX IF NOT EXISTS staff_applications_employee_id_active_key
ON public.staff_applications (lower(employee_id))
WHERE employee_id IS NOT NULL
  AND employee_id <> ''
  AND status IN ('pending', 'approved');

CREATE UNIQUE INDEX IF NOT EXISTS staff_applications_doctor_active_key
ON public.staff_applications (requested_doctor_id)
WHERE requested_doctor_id IS NOT NULL
  AND status IN ('pending', 'approved');

CREATE TABLE IF NOT EXISTS public.staff_doctor_assignments (
    staff_profile_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    doctor_id UUID NOT NULL UNIQUE REFERENCES public.doctors(id) ON DELETE CASCADE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.sync_staff_application_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
        IF OLD.status <> 'pending' THEN
            RAISE EXCEPTION 'Only pending staff applications can be reviewed';
        END IF;

        IF NEW.status = 'approved' THEN
            IF NEW.employee_id IS NULL
               OR btrim(NEW.employee_id) = ''
               OR NEW.requested_doctor_id IS NULL THEN
                RAISE EXCEPTION 'The application is missing an employee ID or doctor selection';
            END IF;

            INSERT INTO public.staff_doctor_assignments (staff_profile_id, doctor_id)
            VALUES (NEW.profile_id, NEW.requested_doctor_id);
        END IF;

        UPDATE public.profiles
        SET staff_approval_status = NEW.status
        WHERE id = NEW.profile_id
          AND role = 'staff';

        IF NOT FOUND THEN
            RAISE EXCEPTION 'The staff profile could not be updated';
        END IF;

        NEW.reviewed_at = now();
        NEW.reviewed_by = COALESCE(NEW.reviewed_by, auth.uid());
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

ALTER TABLE public.doctor_schedules
    ADD COLUMN IF NOT EXISTS slot_duration_minutes INTEGER NOT NULL DEFAULT 30;

ALTER TABLE public.doctor_schedules
    DROP CONSTRAINT IF EXISTS doctor_schedules_slot_duration_check;

ALTER TABLE public.doctor_schedules
    ADD CONSTRAINT doctor_schedules_slot_duration_check
    CHECK (slot_duration_minutes BETWEEN 10 AND 180);

CREATE UNIQUE INDEX IF NOT EXISTS doctor_schedules_doctor_day_key
ON public.doctor_schedules (doctor_id, day_of_week);

CREATE TABLE IF NOT EXISTS public.doctor_leaves (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id UUID NOT NULL REFERENCES public.doctors(id) ON DELETE CASCADE,
    leave_date DATE NOT NULL,
    start_time TIME,
    end_time TIME,
    reason TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (
        (start_time IS NULL AND end_time IS NULL)
        OR (start_time IS NOT NULL AND end_time IS NOT NULL AND start_time < end_time)
    )
);

CREATE INDEX IF NOT EXISTS doctor_leaves_doctor_date_idx
ON public.doctor_leaves (doctor_id, leave_date);

ALTER TABLE public.appointments
    ALTER COLUMN status SET DEFAULT 'Pending';

UPDATE public.appointments
SET status = initcap(lower(status))
WHERE status <> initcap(lower(status));

ALTER TABLE public.appointments
    DROP CONSTRAINT IF EXISTS appointments_status_check;

ALTER TABLE public.appointments
    ADD CONSTRAINT appointments_status_check
    CHECK (status IN ('Pending', 'Confirmed', 'Completed', 'Cancelled'));

CREATE UNIQUE INDEX IF NOT EXISTS appointments_active_slot_key
ON public.appointments (doctor_id, appointment_date, appointment_time)
WHERE status <> 'Cancelled';

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_doctor_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctor_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctor_leaves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS staff_applications_read_own ON public.staff_applications;
CREATE POLICY staff_applications_read_own
ON public.staff_applications
FOR SELECT
TO authenticated
USING (profile_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS staff_applications_read_admin ON public.staff_applications;
CREATE POLICY staff_applications_read_admin
ON public.staff_applications
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.profiles AS current_profile
        WHERE current_profile.id = (SELECT auth.uid())
          AND current_profile.role = 'admin'
    )
);

REVOKE ALL ON TABLE public.staff_applications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.staff_applications TO authenticated;
GRANT ALL ON TABLE public.staff_applications TO service_role;

DROP POLICY IF EXISTS staff_doctor_assignments_read_own ON public.staff_doctor_assignments;
CREATE POLICY staff_doctor_assignments_read_own
ON public.staff_doctor_assignments
FOR SELECT
TO authenticated
USING (staff_profile_id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.staff_doctor_assignments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.staff_doctor_assignments TO authenticated;
GRANT ALL ON TABLE public.staff_doctor_assignments TO service_role;

DROP POLICY IF EXISTS doctor_schedules_read_public ON public.doctor_schedules;
CREATE POLICY doctor_schedules_read_public
ON public.doctor_schedules
FOR SELECT
TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS doctor_schedules_manage_assigned ON public.doctor_schedules;
CREATE POLICY doctor_schedules_manage_assigned
ON public.doctor_schedules
FOR ALL
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.staff_doctor_assignments AS assignment
        JOIN public.profiles AS staff
          ON staff.id = assignment.staff_profile_id
        WHERE assignment.doctor_id = doctor_schedules.doctor_id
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
        WHERE assignment.doctor_id = doctor_schedules.doctor_id
          AND assignment.staff_profile_id = (SELECT auth.uid())
          AND staff.role = 'staff'
          AND staff.staff_approval_status = 'approved'
    )
);

REVOKE ALL ON TABLE public.doctor_schedules FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.doctor_schedules TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.doctor_schedules TO authenticated;

DROP POLICY IF EXISTS doctor_leaves_manage_assigned ON public.doctor_leaves;
CREATE POLICY doctor_leaves_manage_assigned
ON public.doctor_leaves
FOR ALL
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.staff_doctor_assignments AS assignment
        JOIN public.profiles AS staff
          ON staff.id = assignment.staff_profile_id
        WHERE assignment.doctor_id = doctor_leaves.doctor_id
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
        WHERE assignment.doctor_id = doctor_leaves.doctor_id
          AND assignment.staff_profile_id = (SELECT auth.uid())
          AND staff.role = 'staff'
          AND staff.staff_approval_status = 'approved'
    )
);

REVOKE ALL ON TABLE public.doctor_leaves FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.doctor_leaves TO authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.doctor_leaves TO authenticated;

DROP POLICY IF EXISTS appointments_read_patient_or_assigned_staff ON public.appointments;
CREATE POLICY appointments_read_patient_or_assigned_staff
ON public.appointments
FOR SELECT
TO authenticated
USING (
    patient_id = (SELECT auth.uid())
    OR EXISTS (
        SELECT 1
        FROM public.staff_doctor_assignments AS assignment
        JOIN public.profiles AS staff
          ON staff.id = assignment.staff_profile_id
        WHERE assignment.doctor_id = appointments.doctor_id
          AND assignment.staff_profile_id = (SELECT auth.uid())
          AND staff.role = 'staff'
          AND staff.staff_approval_status = 'approved'
    )
);

DROP POLICY IF EXISTS appointments_update_assigned_staff ON public.appointments;
CREATE POLICY appointments_update_assigned_staff
ON public.appointments
FOR UPDATE
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.staff_doctor_assignments AS assignment
        JOIN public.profiles AS staff
          ON staff.id = assignment.staff_profile_id
        WHERE assignment.doctor_id = appointments.doctor_id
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
        WHERE assignment.doctor_id = appointments.doctor_id
          AND assignment.staff_profile_id = (SELECT auth.uid())
          AND staff.role = 'staff'
          AND staff.staff_approval_status = 'approved'
    )
);

REVOKE ALL ON TABLE public.appointments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.appointments TO authenticated;
GRANT UPDATE (status) ON TABLE public.appointments TO authenticated;

CREATE OR REPLACE VIEW public.doctor_directory
WITH (security_barrier = true)
AS
SELECT
    doctor.id,
    doctor.specialization,
    COALESCE(NULLIF(btrim(doctor_profile.full_name), ''), 'Doctor') AS full_name
FROM public.doctors AS doctor
JOIN public.profiles AS doctor_profile
  ON doctor_profile.id = doctor.profile_id
 AND doctor_profile.role = 'doctor';

CREATE OR REPLACE VIEW public.available_doctors
WITH (security_barrier = true)
AS
SELECT directory.id, directory.full_name, directory.specialization
FROM public.doctor_directory AS directory
WHERE NOT EXISTS (
    SELECT 1
    FROM public.staff_doctor_assignments AS assignment
    WHERE assignment.doctor_id = directory.id
)
AND NOT EXISTS (
    SELECT 1
    FROM public.staff_applications AS application
    WHERE application.requested_doctor_id = directory.id
      AND application.status = 'pending'
);

CREATE OR REPLACE VIEW public.booked_appointment_slots
WITH (security_barrier = true)
AS
SELECT doctor_id, appointment_date, appointment_time
FROM public.appointments
WHERE status <> 'Cancelled';

CREATE OR REPLACE VIEW public.doctor_leave_times
WITH (security_barrier = true)
AS
SELECT doctor_id, leave_date, start_time, end_time
FROM public.doctor_leaves;

CREATE OR REPLACE VIEW public.staff_appointment_directory
WITH (security_barrier = true)
AS
SELECT
    appointment.id,
    appointment.patient_id,
    patient.full_name AS patient_name,
    appointment.doctor_id,
    appointment.appointment_date,
    appointment.appointment_time,
    appointment.status
FROM public.appointments AS appointment
JOIN public.profiles AS patient
  ON patient.id = appointment.patient_id
WHERE EXISTS (
    SELECT 1
    FROM public.staff_doctor_assignments AS assignment
    JOIN public.profiles AS staff
      ON staff.id = assignment.staff_profile_id
    WHERE assignment.doctor_id = appointment.doctor_id
      AND assignment.staff_profile_id = (SELECT auth.uid())
      AND staff.role = 'staff'
      AND staff.staff_approval_status = 'approved'
);

REVOKE ALL ON public.doctor_directory FROM PUBLIC;
GRANT SELECT ON public.doctor_directory TO anon, authenticated;
REVOKE ALL ON public.available_doctors FROM PUBLIC;
GRANT SELECT ON public.available_doctors TO anon, authenticated;
REVOKE ALL ON public.booked_appointment_slots FROM PUBLIC;
GRANT SELECT ON public.booked_appointment_slots TO anon, authenticated;
REVOKE ALL ON public.doctor_leave_times FROM PUBLIC;
GRANT SELECT ON public.doctor_leave_times TO anon, authenticated;
REVOKE ALL ON public.staff_appointment_directory FROM PUBLIC;
GRANT SELECT ON public.staff_appointment_directory TO authenticated;

CREATE OR REPLACE FUNCTION public.review_staff_application(
    p_application_id UUID,
    p_decision TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    application_record public.staff_applications%ROWTYPE;
    current_admin UUID := auth.uid();
BEGIN
    IF current_admin IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = current_admin
          AND role = 'admin'
    ) THEN
        RAISE EXCEPTION 'Only an authenticated admin can review applications'
            USING ERRCODE = '42501';
    END IF;

    IF p_decision IS NULL OR p_decision NOT IN ('approved', 'rejected') THEN
        RAISE EXCEPTION 'Choose approved or rejected';
    END IF;

    SELECT *
    INTO application_record
    FROM public.staff_applications
    WHERE profile_id = p_application_id
      AND status = 'pending'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No pending staff application was found';
    END IF;

    IF p_decision = 'approved' THEN
        IF application_record.employee_id IS NULL
           OR btrim(application_record.employee_id) = ''
           OR application_record.requested_doctor_id IS NULL THEN
            RAISE EXCEPTION 'The application is missing an employee ID or doctor selection';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.staff_doctor_assignments
            WHERE doctor_id = application_record.requested_doctor_id
        ) THEN
            RAISE EXCEPTION 'This doctor is already assigned to another staff member';
        END IF;
    END IF;

    UPDATE public.staff_applications
    SET status = p_decision,
        reviewed_at = now(),
        reviewed_by = current_admin
    WHERE profile_id = application_record.profile_id;
END;
$$;

REVOKE ALL ON FUNCTION public.review_staff_application(UUID, TEXT)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_staff_application(UUID, TEXT)
TO authenticated;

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

CREATE OR REPLACE FUNCTION public.get_booked_appointment_times(
    p_doctor_id UUID,
    p_appointment_date DATE
)
RETURNS TABLE (appointment_time TIME)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT appointment.appointment_time
    FROM public.appointments AS appointment
    WHERE appointment.doctor_id = p_doctor_id
      AND appointment.appointment_date = p_appointment_date
      AND appointment.status <> 'Cancelled';
$$;

REVOKE ALL ON FUNCTION public.get_booked_appointment_times(UUID, DATE)
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_booked_appointment_times(UUID, DATE)
TO anon, authenticated;

CREATE TABLE IF NOT EXISTS public.doctor_availability_updates (
    doctor_id UUID NOT NULL REFERENCES public.doctors(id) ON DELETE CASCADE,
    availability_date DATE NOT NULL,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (doctor_id, availability_date)
);

ALTER TABLE public.doctor_availability_updates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS doctor_availability_updates_read_public
ON public.doctor_availability_updates;
CREATE POLICY doctor_availability_updates_read_public
ON public.doctor_availability_updates
FOR SELECT
TO anon, authenticated
USING (true);

REVOKE ALL ON TABLE public.doctor_availability_updates FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.doctor_availability_updates TO anon, authenticated;
GRANT ALL ON TABLE public.doctor_availability_updates TO service_role;

CREATE OR REPLACE FUNCTION public.notify_doctor_availability_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF TG_OP <> 'DELETE' THEN
        INSERT INTO public.doctor_availability_updates (doctor_id, availability_date)
        VALUES (NEW.doctor_id, NEW.appointment_date)
        ON CONFLICT (doctor_id, availability_date)
        DO UPDATE SET changed_at = now();
    END IF;

    IF TG_OP <> 'INSERT' THEN
        INSERT INTO public.doctor_availability_updates (doctor_id, availability_date)
        VALUES (OLD.doctor_id, OLD.appointment_date)
        ON CONFLICT (doctor_id, availability_date)
        DO UPDATE SET changed_at = now();
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_doctor_availability_change()
FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS appointments_notify_availability ON public.appointments;
CREATE TRIGGER appointments_notify_availability
AFTER INSERT OR UPDATE OR DELETE ON public.appointments
FOR EACH ROW
EXECUTE FUNCTION public.notify_doctor_availability_change();

CREATE OR REPLACE FUNCTION public.notify_doctor_leave_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF TG_OP <> 'DELETE' THEN
        INSERT INTO public.doctor_availability_updates (doctor_id, availability_date)
        VALUES (NEW.doctor_id, NEW.leave_date)
        ON CONFLICT (doctor_id, availability_date)
        DO UPDATE SET changed_at = now();
    END IF;

    IF TG_OP <> 'INSERT' THEN
        INSERT INTO public.doctor_availability_updates (doctor_id, availability_date)
        VALUES (OLD.doctor_id, OLD.leave_date)
        ON CONFLICT (doctor_id, availability_date)
        DO UPDATE SET changed_at = now();
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_doctor_leave_change()
FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS doctor_leaves_notify_availability ON public.doctor_leaves;
CREATE TRIGGER doctor_leaves_notify_availability
AFTER INSERT OR UPDATE OR DELETE ON public.doctor_leaves
FOR EACH ROW
EXECUTE FUNCTION public.notify_doctor_leave_change();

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
    requested_doctor UUID;
    employee_code TEXT;
BEGIN
    IF requested_staff THEN
        requested_doctor :=
            NULLIF(NEW.raw_user_meta_data->>'requested_doctor_id', '')::UUID;
        employee_code :=
            NULLIF(btrim(NEW.raw_user_meta_data->>'employee_id'), '');
    END IF;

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
            email,
            employee_id,
            requested_doctor_id
        )
        VALUES (
            NEW.id,
            account_name,
            NEW.email,
            employee_code,
            requested_doctor
        )
        ON CONFLICT (profile_id) DO NOTHING;
    END IF;

    RETURN NEW;
END;
$$;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
    ) THEN
        IF NOT EXISTS (
            SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime'
              AND schemaname = 'public'
              AND tablename = 'appointments'
        ) THEN
            EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.appointments';
        END IF;
        IF NOT EXISTS (
            SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime'
              AND schemaname = 'public'
              AND tablename = 'doctor_schedules'
        ) THEN
            EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.doctor_schedules';
        END IF;
        IF NOT EXISTS (
            SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime'
              AND schemaname = 'public'
              AND tablename = 'doctor_availability_updates'
        ) THEN
            EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.doctor_availability_updates';
        END IF;
    END IF;
END;
$$;
