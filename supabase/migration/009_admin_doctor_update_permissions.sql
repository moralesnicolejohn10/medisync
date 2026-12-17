GRANT SELECT (id)
ON TABLE public.doctors
TO authenticated;

GRANT UPDATE (full_name, specialization)
ON TABLE public.doctors
TO authenticated;
