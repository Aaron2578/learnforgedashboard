-- Migration: Extend/create trainer_reviews table with structured feedback columns and seed Aaron trainer reviews

begin;

-- 1. Ensure approved students can read trainer profiles
drop policy if exists "Profiles are visible to their owner, trainers and superusers" on public.profiles;
create policy "Profiles are visible to their owner, trainers and superusers"
  on public.profiles
  for select
  to authenticated
  using (
    id = (select auth.uid())
    or (select public.is_superuser())
    or (select public.is_trainer())
    or (role = 'trainer' and (select public.is_student_approved()))
  );

-- 2. Create trainer_reviews table if it does not exist yet
create table if not exists public.trainer_reviews (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid references public.profiles (id) on delete cascade,
  trainer_name text not null default '',
  student_id uuid references public.profiles (id) on delete cascade,
  student_name text not null default '',
  reviewer_email text not null default '',
  degree text not null default '',
  designation text not null default '',
  course_name text not null default '',
  rating integer not null check (rating >= 1 and rating <= 5),
  review_text text not null default '',
  dashboard_consent text not null default '',
  can_use_on_dashboard boolean not null default true,
  reviewed_at timestamptz not null default now(),
  source text not null default 'portal',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (trainer_id, student_id)
);

-- 3. If trainer_reviews already existed from 20261205000001, relax NOT NULL constraints for external reviews & add new columns
alter table public.trainer_reviews alter column trainer_id drop not null;
alter table public.trainer_reviews alter column student_id drop not null;

alter table public.trainer_reviews add column if not exists trainer_name text not null default '';
alter table public.trainer_reviews add column if not exists reviewer_email text not null default '';
alter table public.trainer_reviews add column if not exists degree text not null default '';
alter table public.trainer_reviews add column if not exists designation text not null default '';
alter table public.trainer_reviews add column if not exists course_name text not null default '';
alter table public.trainer_reviews add column if not exists dashboard_consent text not null default '';
alter table public.trainer_reviews add column if not exists can_use_on_dashboard boolean not null default true;
alter table public.trainer_reviews add column if not exists reviewed_at timestamptz not null default now();
alter table public.trainer_reviews add column if not exists source text not null default 'portal';

create index if not exists trainer_reviews_trainer_idx on public.trainer_reviews (trainer_id);
create index if not exists trainer_reviews_student_idx on public.trainer_reviews (student_id);
create index if not exists trainer_reviews_trainer_name_idx on public.trainer_reviews (lower(trainer_name));
create index if not exists trainer_reviews_reviewed_at_idx on public.trainer_reviews (reviewed_at desc);

alter table public.trainer_reviews enable row level security;

grant select, insert, update, delete on public.trainer_reviews to authenticated;
grant select on public.trainer_reviews to anon;

drop policy if exists "Authenticated users can view trainer reviews" on public.trainer_reviews;
create policy "Authenticated users can view trainer reviews"
  on public.trainer_reviews
  for select
  to authenticated
  using (true);

drop policy if exists "Anon users can view dashboard-approved trainer reviews" on public.trainer_reviews;
create policy "Anon users can view dashboard-approved trainer reviews"
  on public.trainer_reviews
  for select
  to anon
  using (can_use_on_dashboard = true);

drop policy if exists "Approved students can create trainer reviews" on public.trainer_reviews;
create policy "Approved students can create trainer reviews"
  on public.trainer_reviews
  for insert
  to authenticated
  with check (
    (select public.is_superuser())
    or (
      student_id = (select auth.uid())
      and (select public.is_student_approved())
    )
  );

drop policy if exists "Students can update their own trainer reviews" on public.trainer_reviews;
create policy "Students can update their own trainer reviews"
  on public.trainer_reviews
  for update
  to authenticated
  using (
    (select public.is_superuser())
    or student_id = (select auth.uid())
  )
  with check (
    (select public.is_superuser())
    or student_id = (select auth.uid())
  );

drop policy if exists "Students and superusers can delete trainer reviews" on public.trainer_reviews;
create policy "Students and superusers can delete trainer reviews"
  on public.trainer_reviews
  for delete
  to authenticated
  using (
    (select public.is_superuser())
    or student_id = (select auth.uid())
  );

-- 4. Enable Realtime on trainer_reviews
alter table public.trainer_reviews replica identity full;

do $$
begin
  alter publication supabase_realtime add table public.trainer_reviews;
exception when duplicate_object then
  null;
end $$;

-- 5. Automatically attach unlinked trainer_reviews when a matching trainer profile is created or renamed
create or replace function public.link_trainer_reviews_for_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role = 'trainer' then
    update public.trainer_reviews r
       set trainer_id = new.id
     where r.trainer_id is null
       and coalesce(trim(r.trainer_name), '') <> ''
       and (
         lower(coalesce(new.full_name, '')) like '%' || lower(trim(r.trainer_name)) || '%'
         or lower(coalesce(new.email, '')) like '%' || lower(trim(r.trainer_name)) || '%'
       );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_link_trainer_reviews_for_profile on public.profiles;
create trigger trg_link_trainer_reviews_for_profile
  after insert or update of full_name, email, role on public.profiles
  for each row
  execute function public.link_trainer_reviews_for_profile();

-- 6. Seed Aaron trainer feedback records (idempotent)
do $$
declare
  v_aaron_id uuid;
  rec record;
  v_ts timestamptz;
begin
  -- Prefer a trainer profile matching Aaron; fall back to any profile matching Aaron if needed
  select id into v_aaron_id
  from public.profiles
  where role = 'trainer'
    and (lower(coalesce(full_name, '')) like '%aaron%' or lower(coalesce(email, '')) like '%aaron%')
  order by created_at asc
  limit 1;

  if v_aaron_id is null then
    select id into v_aaron_id
    from public.profiles
    where lower(coalesce(full_name, '')) like '%aaron%' or lower(coalesce(email, '')) like '%aaron%'
    order by (case when role = 'trainer' then 0 else 1 end), created_at asc
    limit 1;
  end if;

  -- Backfill any previously unlinked Aaron reviews if Aaron's profile exists now
  if v_aaron_id is not null then
    update public.trainer_reviews
       set trainer_id = v_aaron_id
     where trainer_id is null
       and lower(coalesce(trainer_name, '')) = 'aaron';
  end if;

  for rec in
    select * from (
      values
        (
          '1/19/2026 21:46:37',
          'vigneshwiky51@gmail.com',
          'Vignesh.R',
          'BCA',
          'Student',
          '',
          5,
          'Teaching is so good and superb understandable',
          'Yes'
        ),
        (
          '3/26/2026 18:15:38',
          'dixonddr12345678@gmail.com',
          'A.Dixon',
          'Bsc computer science',
          'Student',
          'FullStack Java',
          5,
          'Good',
          'Yes'
        ),
        (
          '4/8/2026 9:01:46',
          'baskarsenthamarai2007@gmail.com',
          'HARISH B',
          'BE',
          'To be an great person',
          'Python',
          5,
          'Very good and excellent job i am impressed',
          'Yes'
        ),
        (
          '4/17/2026 19:01:17',
          'zdhilsath94@gmail.com',
          'Dhilsath begum',
          'BCA,B.ed',
          'Teacher',
          'FullStack Python',
          5,
          'I attended the Python class, and I am extremely impressed with the instructor''s teaching. They explained each concept clearly and with great patience. Even when I struggled to understand a part, they went over it multiple times until I fully grasped it. It was a fantastic session, and I feel much more confident in my Python skills now!',
          'Yes., sure'
        ),
        (
          '4/17/2026 19:08:18',
          'zdhilsath94@gmail.com',
          'Dhilsath',
          'BCA., B.ed',
          'Yeacher',
          'FullStack Python',
          5,
          'I attended the Python class,My instructor was Aaron and I am extremely impressed with the instructor''s teaching. They explained each concept clearly and with great patience. Even when I struggled to understand a part, they went over it multiple times until I fully grasped it. It was a fantastic session, and I feel much more confident in my Python skills now!"',
          'Sure'
        ),
        (
          '4/30/2026 19:47:55',
          'navyaarul663@gmail.com',
          'A.Navya',
          'BCA',
          'Student',
          'Java',
          5,
          'Very good trainer helped me to learn all topics easier with realtime examples',
          'Yes'
        ),
        (
          '6/4/2026 1:11:03',
          'nishaofficial002729@gmail.com',
          'Monisha',
          'MBA',
          'Student',
          'Data Analytics',
          5,
          'It was good session..thank you',
          'Yes'
        ),
        (
          '6/15/2026 22:02:59',
          'itrevathik2012@gmail.com',
          'Revathi',
          'BCA',
          'Graphic Designer',
          'Photoshop, illustrator, Figma',
          5,
          'I learned so much from Aaron''s training sessions. He is patient, knowledgeable, and always willing to help. His guidance has greatly improved my confidence as a designer.',
          'Yes'
        ),
        (
          '6/20/2026 15:46:10',
          'rmadhankumar22@gmail.com',
          'Madhankumar R',
          'Diploma in Mechanical Engineering',
          'GIS Team Lead',
          'PowerBI',
          5,
          'Great training session! The concepts were explained clearly with practical examples, making Power BI much easier to learn. Thank you for your guidance and support throughout the training. 👍😊',
          'Yes of course'
        ),
        (
          '7/11/2026 18:27:19',
          'devaprakash565@gmail.com',
          'Deva Prakash H',
          'MSW',
          '-',
          'Word, Powerpoint',
          5,
          'AARON shares the knowledge by teaching step by step clear understanding of the course',
          'AARON was incredibly knowledgeable, approachable, and did an excellent topics into easy-to-understand concepts'
        ),
        (
          '8/5/2026 18:39:20',
          'tamilvalga1983@gmail.com',
          'S.P.Sakthivel',
          '8th grade',
          'Studend',
          'FullStack Python',
          5,
          'Neat and clear explanation of concepts.',
          'ok'
        ),
        (
          '8/8/2026 11:55:15',
          '',
          'Keerthana',
          'Bcom',
          'Officer',
          'Advance Excel',
          5,
          'Good',
          'Yes can use'
        ),
        (
          '8/10/2026 17:11:09',
          '',
          'VIGNESH N',
          'B.E',
          'ELCTRONICS AND COMMUNICATION ENGINEERING',
          'FullStack Java',
          5,
          '⭐⭐⭐⭐⭐  Aron Sir is one of the best trainers I have learned from. He explains every concept very clearly and patiently, even when we ask the same doubts multiple times. His way of teaching is simple, practical, and easy to understand.  What I really liked about Sir is that he always motivates us to learn, practice, and improve our skills. He is very friendly with students and always ready to clear our doubts.  I learned Full Stack Java from him, and his guidance helped me improve my technical knowledge and confidence. Thank you so much, Aron Sir, for your valuable guidance, support, and motivation. ❤️🙏  Really thankful to have learned from you, Sir. Wishing you all the best always! 💯✨',
          'Yes'
        ),
        (
          '9/1/2026 22:26:45',
          '',
          'G.sangeetha',
          'BCA',
          'Student',
          'Python',
          5,
          'Aaron Sir is a very supportive and knowledgeable Python instructor. He explains every concept in a simple and practical way, making it easy to understand and apply. His classes are interactive, and he encourages students to ask questions and practice coding regularly. I really appreciate his patience, clear explanations, and dedication towards teaching. Learning Python with Aaron Sir has been a great experience, and I would highly recommend him as a trainer.',
          'Yes'
        ),
        (
          '9/16/2026 21:35:56',
          '',
          'Jovitamary A',
          'BE.ECE',
          'Graduate',
          'FullStack Java',
          5,
          'The class was very informative and easy to understand. Sir explained each concept clearly with practical examples and patiently cleared all our doubts. Thank you for your guidance and support sir.',
          'Ofcourse you can use'
        ),
        (
          '9/23/2026 17:41:40',
          'sharanvikash1412@gmail.com',
          'Vikash Sharan',
          'Mba',
          'Job search',
          'Advance Excel, PowerBI, MySQL',
          5,
          'I recently completed the Advanced Excel, Power BI, and SQL course at Techmax, and it was a great learning experience.  A special thanks to Aron, the trainer, for explaining the concepts clearly and patiently. The sessions were practical and easy to understand, especially the hands-on exercises in Excel, Power BI, and SQL. The way Aron explained the concepts with real-world examples made it easier to understand and apply them.  Overall, I’m happy with the training and would recommend Techmax to anyone looking to improve their skills in Advanced Excel, Power BI, and SQL.',
          'Yes'
        ),
        (
          '10/2/2026 8:08:12',
          'sakthirajan.s@gmail.com',
          'Sakthirajan S',
          'BE',
          'Lead',
          'Advance Excel',
          5,
          'The Advanced Excel training was very informative and useful. The trainer explained the concepts clearly with practical examples and hands-on exercises, making it easy to understand and apply in day-to-day work. The session enhanced my knowledge of advanced Excel functions, PivotTables, data analysis, and reporting techniques. Overall, it was an excellent learning experience. Thank you to the trainer for the valuable guidance and support.',
          'Yes'
        )
    ) as t(ts_str, email_str, name_str, degree_str, designation_str, course_str, rating_val, review_str, consent_str)
  loop
    v_ts := (to_timestamp(rec.ts_str, 'FMMM/FMDD/YYYY FMHH24:FMMI:FMSS')::timestamp at time zone 'Asia/Kolkata');

    if not exists (
      select 1
      from public.trainer_reviews existing
      where lower(coalesce(existing.trainer_name, '')) = 'aaron'
        and existing.reviewed_at = v_ts
        and existing.student_name = rec.name_str
    ) then
      insert into public.trainer_reviews (
        trainer_id,
        trainer_name,
        student_id,
        student_name,
        reviewer_email,
        degree,
        designation,
        course_name,
        rating,
        review_text,
        dashboard_consent,
        can_use_on_dashboard,
        reviewed_at,
        source,
        created_at,
        updated_at
      ) values (
        v_aaron_id,
        'Aaron',
        null,
        rec.name_str,
        rec.email_str,
        rec.degree_str,
        rec.designation_str,
        rec.course_str,
        rec.rating_val,
        rec.review_str,
        rec.consent_str,
        true,
        v_ts,
        'imported_feedback',
        v_ts,
        v_ts
      );
    end if;
  end loop;
end $$;

commit;
