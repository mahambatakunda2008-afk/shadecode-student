import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { resolveLearnerContextFromProfile } from '@/lib/learner/profileResolver';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: cookies => cookies.forEach(({ name, value }) => request.cookies.set(name, value)),
      },
    },
  );
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 });
  }

  // The authenticated account ID is the only identity used for profile reads.
  // profiles is canonical; legacy tables supply compatibility/tertiary fields.
  const [
    { data: canonical, error: canonicalError },
    { data: compatibility, error: compatibilityError },
    { data: academic, error: academicError },
    { data: subjectRows, error: subjectsError },
  ] = await Promise.all([
    supabase.from('profiles')
      .select('display_name, study_level, education_stage, curriculum_board, qualification, syllabus_code, syllabus_year, language, subjects, curriculum_subjects, onboarding_completed')
      .eq('id', user.id)
      .maybeSingle(),
    supabase.from('user_profiles')
      .select('education_level, subject_interests, onboarding_completed, enrolled_courses')
      .eq('user_id', user.id)
      .maybeSingle(),
    supabase.from('academic_contexts')
      .select('pathway, institution, programme, year_level, semester, courses')
      .eq('user_id', user.id)
      .maybeSingle(),
    supabase.from('subjects').select('name').eq('user_id', user.id),
  ]);

  if (canonicalError || compatibilityError || academicError || subjectsError) {
    console.error('[learner/context] profile read failed', {
      canonicalError, compatibilityError, academicError, subjectsError,
      userId: user.id,
    });
    return NextResponse.json({ error: 'Could not load academic profile.' }, { status: 500 });
  }

  const context = resolveLearnerContextFromProfile({
    userId: user.id,
    canonical,
    compatibility,
    academic,
    subjectNames: (subjectRows ?? []).map(row => row.name),
    metadata: user.user_metadata ?? {},
  });

  // Missing optional curriculum details do not mean the account/profile is
  // missing. But stage and board are required before curriculum-scoped
  // consumers can safely receive a LearnerContext.
  if (!context || !context.onboardingComplete) {
    return NextResponse.json({
      error: 'ACADEMIC_CONTEXT_INCOMPLETE',
      profileExists: Boolean(canonical || compatibility),
      missing: [
        ...(!context ? ['declared_stage_or_curriculum_board'] : []),
        ...(context && !context.onboardingComplete ? ['onboarding_completion'] : []),
      ],
    }, { status: 409 });
  }

  return NextResponse.json(context, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
