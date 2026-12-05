-- Migration: Sync Aaron's 20 curated feedbackData trainer reviews into public.trainer_reviews (idempotent)

begin;

-- Ensure trainer_reviews exists if prior migrations haven't run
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

do $$
declare
  v_aaron_id uuid;
  rec record;
  v_ts timestamptz;
begin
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

  -- Replace previously imported raw Aaron rows with the curated 20 feedbackData records (preserves student portal reviews)
  delete from public.trainer_reviews
  where source = 'imported_feedback'
    and lower(coalesce(trainer_name, '')) = 'aaron';

  for rec in
    select * from (
      values
        (
          '2025-11-30T18:30:00+05:30',
          'amritha@example.com',
          'Amritha',
          'Class XI',
          'School Student',
          'Python',
          5,
          'Aaron Sir''s Python classes are very interesting and easy to understand. He explains every concept patiently and uses simple examples that make learning enjoyable. His teaching style helped me develop confidence in coding and improve my logical thinking skills. I especially liked how he encouraged us to practice and solve problems on our own. I am grateful for his guidance and support throughout the learning process.',
          true
        ),
        (
          '2025-11-30T18:35:00+05:30',
          'advika@example.com',
          'Advika',
          'Class XI',
          'School Student',
          'Python',
          5,
          'I really enjoyed learning Python from Aaron Sir. He makes every class interactive, engaging, and easy to follow. Even complex topics are explained in a simple manner, which helped me understand programming better. His encouragement and friendly approach motivated me to learn and practice regularly. Thanks to his teaching, I have become more confident in my coding abilities and problem-solving skills.',
          true
        ),
        (
          '2026-01-19T21:46:37+05:30',
          'vigneshwiky51@gmail.com',
          'Vignesh R',
          'BCA',
          'Job Seeker',
          'FullStack Java',
          5,
          'Teaching is so good and superb understandable. He has incredibly knowledgeable and patient. He has a great way of breaking down complex backend concepts and making them easy to understand. Through this course, I gained hands-on experience with Java, Spring Boot, and frontend technologies. I now feel much more confident in my coding abilities. Highly recommended for anyone looking to start their career in tech!.',
          true
        ),
        (
          '2026-03-26T18:15:38+05:30',
          'dixonddr12345678@gmail.com',
          'Dixon A',
          'B.Sc Computer Science',
          'Job Seeker',
          'FullStack Java',
          5,
          'Explain Concepts Clearly with real-time example, making it easy to understand even complex topics. Hands-on practice sessions and project helped me improve my coding skills and confidence.',
          true
        ),
        (
          '2026-04-08T09:01:46+05:30',
          'baskarsenthamarai2007@gmail.com',
          'Harish B',
          'BE',
          'College Student',
          'Python',
          5,
          'The teaching was very good and excellent in explain concepts clearly with real-time example, i am impressed',
          true
        ),
        (
          '2026-04-17T19:01:17+05:30',
          'zdhilsath94@gmail.com',
          'Dhilsath Begum',
          'BCA, B.Ed',
          'Teacher',
          'FullStack Python',
          5,
          'I attended the Python class, and I am extremely impressed with the instructor''s teaching. They explained each concept clearly and with great patience. Even when I struggled to understand a part, they went over it multiple times until I fully grasped it. It was a fantastic session, and I feel much more confident in my Python skills now!',
          true
        ),
        (
          '2026-04-20T19:47:55+05:30',
          '',
          'Gladson',
          'MBA',
          'College Student',
          'Data Analytics',
          5,
          'Good teaching skills and Practical knowleadge',
          true
        ),
        (
          '2026-04-30T19:47:55+05:30',
          'navyaarul663@gmail.com',
          'A. Navya',
          'BCA',
          'College Student',
          'Java',
          5,
          'Very good trainer helped me to learn all topics easier with realtime examples',
          true
        ),
        (
          '2026-05-15T19:47:55+05:30',
          '',
          'Sanjeev balaji',
          'B.Tech',
          'College Student',
          'FullStack Python',
          5,
          'Friendly and good explainer',
          true
        ),
        (
          '2026-06-04T13:11:03+05:30',
          'nishaofficial002729@gmail.com',
          'Monisha',
          'MBA',
          'College Student',
          'Data Analytics',
          5,
          'It''s really helpful for study''s and project thank you very much ... It was clearerly understood what you taught me. It was good session..thank you',
          true
        ),
        (
          '2026-06-15T22:02:59+05:30',
          'itrevathik2012@gmail.com',
          'Revathi',
          'BCA',
          'Graphical Designer',
          'Photoshop, Illustrator, Figma',
          5,
          'I learned so much from Aaron''s training sessions. He is patient, knowledgeable, and always willing to help. His guidance has greatly improved my confidence as a designer.',
          true
        ),
        (
          '2026-06-20T15:46:10+05:30',
          'rmadhankumar22@gmail.com',
          'Madhankumar R',
          'Diploma in Mechanical Engineering',
          'GIS Team Lead',
          'Power BI',
          5,
          'Great training session! The concepts were explained clearly with practical examples, making Power BI much easier to learn. Thank you for your guidance and support throughout the training.',
          true
        ),
        (
          '2026-07-11T18:27:19+05:30',
          'devaprakash565@gmail.com',
          'Deva Prakash H',
          'MSW',
          'Job Seeker',
          'Word, PowerPoint, Advance Excel',
          5,
          'Aaron shared the concepts in a clear, step-by-step manner, making the course easy to understand. He was highly knowledgeable, approachable, and explained every topic by breaking down complex concepts into simple, easy-to-understand lessons. His teaching style made learning engaging, practical, and effective. I truly enjoyed the sessions and would highly recommend his training.',
          true
        ),
        (
          '2026-08-05T18:39:20+05:30',
          'tamilvalga1983@gmail.com',
          'S. P. Sakthivel',
          '8th Grade',
          'School Student',
          'Full Stack Python',
          5,
          'The concepts were explained in a neat and clear manner, making the Full Stack Python classes easy to understand.',
          true
        ),
        (
          '2026-08-08T11:55:15+05:30',
          '',
          'Keerthana',
          'B.Com',
          'Job Seeker',
          'Advanced Excel',
          5,
          'The training was good and easy to follow.',
          true
        ),
        (
          '2026-08-10T17:11:09+05:30',
          '',
          'Vignesh N',
          'MBA',
          'Engineering Student',
          'FullStack Java',
          5,
          'Aron Sir is one of the best trainers I have learned from. He explains every concept very clearly and patiently, even when we ask the same doubts multiple times. His teaching style is simple, practical, and easy to understand. He always motivates us to learn, practice, and improve our skills. He is very friendly with students and always ready to clear our doubts. I learned Full Stack Java from him, and his guidance helped me improve my technical knowledge and confidence. I am really thankful for his valuable guidance, support, and motivation.',
          true
        ),
        (
          '2026-09-01T22:26:45+05:30',
          '',
          'Sangeetha G',
          'BCA',
          'College Student',
          'Python',
          5,
          'Aaron Sir is a very supportive and knowledgeable Python instructor. He explains every concept in a simple and practical way, making it easy to understand and apply. His classes are interactive, and he encourages students to ask questions and practice coding regularly. I really appreciate his patience, clear explanations, and dedication towards teaching. Learning Python with Aaron Sir has been a great experience, and I would highly recommend him as a trainer.',
          true
        ),
        (
          '2026-09-16T21:35:56+05:30',
          '',
          'Jovitamary A',
          'BE.ECE',
          'Job Seeker',
          'FullStack Java',
          5,
          'The class was very informative and easy to understand. Sir explained each concept clearly with practical examples and patiently cleared all our doubts. Thank you for your guidance and support sir.',
          true
        ),
        (
          '2026-09-23T17:41:40+05:30',
          'sharanvikash1412@gmail.com',
          'Vikash Sharan',
          'MBA',
          'Job seeker',
          'Advanced Excel, Power BI, MySQL',
          5,
          'I recently completed the Advanced Excel, Power BI, and SQL course at Techmax, and it was a great learning experience. A special thanks to Aron, the trainer, for explaining the concepts clearly and patiently. The sessions were practical and easy to understand, especially the hands-on exercises in Excel, Power BI, and SQL. The way Aron explained the concepts with real-world examples made it easier to understand and apply them. Overall, I’m happy with the training and would recommend Techmax to anyone looking to improve their skills in Advanced Excel, Power BI, and SQL.',
          true
        ),
        (
          '2026-10-02T08:08:12+05:30',
          'sakthirajan.s@gmail.com',
          'Sakthirajan S',
          'BE',
          'Lead',
          'Advance Excel',
          5,
          'The Advanced Excel training was very informative and useful. The trainer explained the concepts clearly with practical examples and hands-on exercises, making it easy to understand and apply in day-to-day work. The session enhanced my knowledge of advanced Excel functions, PivotTables, data analysis, and reporting techniques. Overall, it was an excellent learning experience. Thank you to the trainer for the valuable guidance and support.',
          true
        )
    ) as t(ts_str, email_str, name_str, degree_str, designation_str, course_str, rating_val, review_str, consent_bool)
  loop
    v_ts := rec.ts_str::timestamptz;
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
      case when rec.consent_bool then 'Yes' else 'No' end,
      rec.consent_bool,
      v_ts,
      'imported_feedback',
      v_ts,
      v_ts
    );
  end loop;
end $$;

commit;
