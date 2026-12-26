-- Activity Quiz Settings, Draft Separation, Answer-Stripping View & Server-Side Grading RPC
begin;

-- 1. Extend campus_theme_settings with full Activity Settings JSONB (Admin-only write via existing RLS)
alter table public.campus_theme_settings
  add column if not exists activity_settings jsonb not null default '{
    "timerMinutes": 15,
    "passThreshold": 60,
    "cameraRequired": false,
    "tabSwitchDetection": true,
    "maxViolations": 3,
    "showResultsToStudents": true
  }'::jsonb;

grant update (student_activity_enabled, activity_settings, updated_at)
  on public.campus_theme_settings to authenticated;
grant all on public.campus_theme_settings to service_role;

-- 2. Extend student_activity_quizzes with safe draft buffer & optional per-quiz settings snapshot
alter table public.student_activity_quizzes
  add column if not exists draft_payload jsonb,
  add column if not exists settings jsonb;

grant select, insert, update, delete
  on public.student_activity_quizzes to authenticated;
grant all
  on public.student_activity_quizzes to service_role;

-- 3. Tighten direct table SELECT on student_activity_quizzes so students CANNOT read answer keys
drop policy if exists "Users view published activity quizzes and their own drafts"
  on public.student_activity_quizzes;
drop policy if exists "Trainers and admins view authored activity quizzes"
  on public.student_activity_quizzes;

create policy "Trainers and admins view authored activity quizzes"
  on public.student_activity_quizzes
  for select
  to authenticated
  using (
    (select public.is_superuser())
    or ((select public.is_trainer()) and created_by = (select auth.uid()))
  );

-- 4. Strip answer keys from student-facing question payloads via security_barrier view
create or replace view public.student_activity_quizzes_public
with (security_barrier = true)
as
  select
    q.id,
    q.title,
    q.description,
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', coalesce(elem ->> 'id', (ord - 1)::text),
            'question', coalesce(nullif(trim(elem ->> 'question'), ''), elem ->> 'prompt'),
            'options', elem -> 'options'
          )
          order by ord
        )
        from jsonb_array_elements(q.questions) with ordinality as t(elem, ord)
      ),
      '[]'::jsonb
    ) as questions,
    q.settings,
    q.published,
    q.created_at,
    q.updated_at
  from public.student_activity_quizzes q
  where q.published = true;

revoke all on public.student_activity_quizzes_public from anon, public;
grant select on public.student_activity_quizzes_public to authenticated, service_role;

-- 5. Extend student_activity_quiz_attempts with telemetry & grading fields
alter table public.student_activity_quiz_attempts
  add column if not exists answers jsonb not null default '{}'::jsonb,
  add column if not exists percentage numeric(5,2),
  add column if not exists passed boolean,
  add column if not exists tab_switch_count integer not null default 0,
  add column if not exists camera_status text not null default 'Not Required',
  add column if not exists submission_reason text not null default 'manual',
  add column if not exists time_taken_seconds integer not null default 0;

-- Prevent clients from forging arbitrary scores directly via INSERT
drop policy if exists "Approved students submit attempts for published quizzes"
  on public.student_activity_quiz_attempts;

revoke insert on public.student_activity_quiz_attempts from authenticated;
grant all on public.student_activity_quiz_attempts to service_role;

-- 6. Server-side grading RPC (grades answers server-side using answer keys hidden from students)
create or replace function public.submit_activity_quiz_attempt(
  p_quiz_id uuid,
  p_answers jsonb,
  p_proctoring jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_student_id uuid := auth.uid();
  v_student_name text;
  v_quiz public.student_activity_quizzes;
  v_global_settings jsonb;
  v_effective_settings jsonb;
  v_pass_threshold numeric := 60;
  v_show_results boolean := true;
  v_total integer := 0;
  v_score integer := 0;
  v_pct numeric(5,2) := 0;
  v_passed boolean := false;
  v_tab_switches integer := 0;
  v_time_taken integer := 0;
  v_camera_status text := 'Not Required';
  v_submission_reason text := 'manual';
  v_elem jsonb;
  v_idx integer := 0;
  v_qid text;
  v_chosen_raw text;
  v_chosen_idx integer;
  v_correct_idx integer;
  v_correct_text text;
  v_opts jsonb;
  v_attempt public.student_activity_quiz_attempts;
  v_review jsonb := '[]'::jsonb;
begin
  if v_student_id is null or not (select public.is_student_approved()) then
    raise exception 'An approved student account is required to submit an activity quiz.';
  end if;

  select coalesce(nullif(trim(full_name), ''), nullif(trim(email), ''), 'Student')
    into v_student_name
  from public.profiles
  where id = v_student_id;

  v_student_name := coalesce(nullif(trim(v_student_name), ''), 'Student');

  if jsonb_typeof(coalesce(p_answers, '{}'::jsonb)) <> 'object' then
    raise exception 'Quiz answers must be submitted as a JSON object.';
  end if;

  select * into v_quiz
  from public.student_activity_quizzes q
  where q.id = p_quiz_id
    and q.published = true;

  if v_quiz.id is null then
    raise exception 'This activity quiz is not currently published.';
  end if;

  select activity_settings into v_global_settings
  from public.campus_theme_settings
  where id = 1;

  v_effective_settings := coalesce(v_global_settings, '{}'::jsonb) || coalesce(v_quiz.settings, '{}'::jsonb);

  if coalesce(v_effective_settings ->> 'passThreshold', '') ~ '^[0-9]+$' then
    v_pass_threshold := greatest(1, least(100, (v_effective_settings ->> 'passThreshold')::numeric));
  end if;
  if v_effective_settings ? 'showResultsToStudents' then
    v_show_results := coalesce((v_effective_settings ->> 'showResultsToStudents')::boolean, true);
  end if;

  v_total := jsonb_array_length(v_quiz.questions);
  if v_total <= 0 then
    raise exception 'This activity quiz has no questions.';
  end if;

  for v_elem in select * from jsonb_array_elements(v_quiz.questions)
  loop
    v_qid := coalesce(nullif(trim(v_elem ->> 'id'), ''), v_idx::text);
    v_opts := coalesce(v_elem -> 'options', '[]'::jsonb);

    -- Determine authoritative correct index from answer / correctIndex / correctAnswer
    if coalesce(v_elem ->> 'correctIndex', '') ~ '^[0-9]+$' then
      v_correct_idx := (v_elem ->> 'correctIndex')::integer;
    elsif coalesce(v_elem ->> 'answer', '') ~ '^[0-9]+$' then
      v_correct_idx := (v_elem ->> 'answer')::integer;
    else
      v_correct_text := trim(coalesce(v_elem ->> 'correctAnswer', ''));
      v_correct_idx := -1;
      if jsonb_typeof(v_opts) = 'array' and jsonb_array_length(v_opts) > 0 then
        for i in 0..(jsonb_array_length(v_opts) - 1) loop
          if trim(v_opts ->> i) = v_correct_text then
            v_correct_idx := i;
            exit;
          end if;
        end loop;
      end if;
    end if;

    v_chosen_raw := coalesce(p_answers ->> v_qid, p_answers ->> v_idx::text);
    v_chosen_idx := case
      when coalesce(v_chosen_raw, '') ~ '^[0-9]+$' then v_chosen_raw::integer
      else null
    end;

    if v_chosen_idx is not null and v_correct_idx is not null and v_chosen_idx = v_correct_idx then
      v_score := v_score + 1;
    end if;

    if v_show_results then
      v_review := v_review || jsonb_build_object(
        'id', v_qid,
        'question', coalesce(nullif(trim(v_elem ->> 'question'), ''), v_elem ->> 'prompt'),
        'options', v_opts,
        'selectedIndex', v_chosen_idx,
        'correctIndex', v_correct_idx,
        'isCorrect', (v_chosen_idx is not null and v_chosen_idx = v_correct_idx)
      );
    end if;

    v_idx := v_idx + 1;
  end loop;

  v_pct := round((v_score::numeric / greatest(v_total, 1)::numeric) * 100.0, 2);
  v_passed := v_pct >= v_pass_threshold;

  v_tab_switches := case
    when coalesce(p_proctoring ->> 'tabSwitchCount', '') ~ '^[0-9]+$'
      then (p_proctoring ->> 'tabSwitchCount')::integer
    else 0
  end;
  v_time_taken := case
    when coalesce(p_proctoring ->> 'timeTakenSeconds', '') ~ '^[0-9]+$'
      then (p_proctoring ->> 'timeTakenSeconds')::integer
    else 0
  end;
  v_camera_status := coalesce(nullif(trim(p_proctoring ->> 'cameraStatus'), ''), 'Not Required');
  v_submission_reason := coalesce(nullif(trim(p_proctoring ->> 'submissionReason'), ''), 'manual');

  insert into public.student_activity_quiz_attempts (
    quiz_id,
    student_id,
    student_name,
    score,
    total_questions,
    answers,
    percentage,
    passed,
    tab_switch_count,
    camera_status,
    submission_reason,
    time_taken_seconds
  )
  values (
    p_quiz_id,
    v_student_id,
    v_student_name,
    v_score,
    v_total,
    p_answers,
    v_pct,
    v_passed,
    v_tab_switches,
    v_camera_status,
    v_submission_reason,
    v_time_taken
  )
  returning * into v_attempt;

  return jsonb_build_object(
    'attemptId', v_attempt.id,
    'quizId', v_attempt.quiz_id,
    'showResultsToStudents', v_show_results,
    'score', case when v_show_results then v_attempt.score else null end,
    'totalQuestions', v_attempt.total_questions,
    'percentage', case when v_show_results then v_attempt.percentage else null end,
    'passed', case when v_show_results then v_attempt.passed else null end,
    'passThreshold', v_pass_threshold,
    'review', case when v_show_results then v_review else '[]'::jsonb end,
    'completedAt', v_attempt.completed_at
  );
end;
$$;

revoke all on function public.submit_activity_quiz_attempt(uuid, jsonb, jsonb) from public;
grant execute on function public.submit_activity_quiz_attempt(uuid, jsonb, jsonb) to authenticated;

commit;
