REVOKE ALL ON TABLE public.native_lesson_changes FROM anon, authenticated, service_role;
GRANT SELECT ON TABLE public.native_lesson_changes TO authenticated;
REVOKE ALL ON SEQUENCE public.native_lesson_changes_revision_seq FROM anon, authenticated, service_role;
