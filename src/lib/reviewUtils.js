/**
 * Shared helpers for matching, formatting, and sorting trainer feedback & reviews.
 */

export function getReviewTimestamp(review) {
  return review?.reviewed_at || review?.updated_at || review?.created_at || null;
}

export function reviewMatchesTrainer(review, trainer) {
  if (!review || !trainer) return false;
  if (review.trainer_id && trainer.id && review.trainer_id === trainer.id) {
    return true;
  }

  // Fallback match by trainer_name (covers both unlinked reviews and cases where a trainer has separate admin/trainer rows)
  const revTrainerName = (review.trainer_name || "").trim().toLowerCase();
  if (!revTrainerName) return false;

  const tName = (trainer.full_name || "").trim().toLowerCase();
  const tEmail = (trainer.email || "").trim().toLowerCase();
  return (
    (tName && (tName.includes(revTrainerName) || revTrainerName.includes(tName))) ||
    (tEmail && tEmail.includes(revTrainerName))
  );
}

export function sortReviewsNewestFirst(list = []) {
  return [...list].sort(
    (a, b) => new Date(getReviewTimestamp(b) || 0) - new Date(getReviewTimestamp(a) || 0)
  );
}

export function formatReviewerMeta(review) {
  const parts = [];
  const degree = (review?.degree || "").trim();
  const designation = (review?.designation || "").trim();
  if (degree && degree !== "-") parts.push(degree);
  if (designation && designation !== "-") parts.push(designation);
  return parts.join(" · ");
}

export function getExtendedConsentFeedback(review) {
  const consent = (review?.dashboard_consent || "").trim();
  if (!consent) return "";
  const normalized = consent.toLowerCase().replace(/[.,!?\s]/g, "");
  const shortAffirmatives = new Set([
    "yes",
    "yessure",
    "sure",
    "yesofcourse",
    "ofcourseyoucanuse",
    "yescanuse",
    "ok",
    "okay",
  ]);
  if (shortAffirmatives.has(normalized) || consent.length <= 24) {
    return "";
  }
  return consent;
}

export function getTrainerStudentCount({
  trainer,
  students = [],
  enrollments = [],
  trainerStudents = [],
  courses = [],
}) {
  if (!trainer) return 0;
  const studentIds = new Set();
  const tId = trainer.id;
  const tName = (trainer.full_name || "").trim().toLowerCase();
  const tEmail = (trainer.email || "").trim().toLowerCase();

  for (const s of students) {
    if (s?.id && tId && s.trainer_id === tId) {
      studentIds.add(s.id);
    }
  }
  for (const ts of trainerStudents) {
    if (ts?.student_id && tId && ts.trainer_id === tId) {
      studentIds.add(ts.student_id);
    }
  }

  const trainerCourseIds = new Set();
  for (const c of courses) {
    const inst = (c?.instructor || "").trim().toLowerCase();
    const matchById = tId && c?.trainer_id === tId;
    const matchByName = tName && inst && (inst === tName || inst.includes(tName) || tName.includes(inst));
    const matchByEmail = tEmail && inst && (inst === tEmail || inst.includes(tEmail));
    if (matchById || matchByName || matchByEmail) {
      trainerCourseIds.add(c.id);
    }
  }

  for (const e of enrollments) {
    if (e?.student_id && trainerCourseIds.has(e.course_id)) {
      studentIds.add(e.student_id);
    }
  }

  return studentIds.size;
}

export const AARON_BASELINE_REVIEWS = [
  {
    id: "seed-aaron-20",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "Sakthirajan S",
    reviewer_email: "sakthirajan.s@gmail.com",
    degree: "BE",
    designation: "Lead",
    course_name: "Advance Excel",
    rating: 5,
    review_text:
      "The Advanced Excel training was very informative and useful. The trainer explained the concepts clearly with practical examples and hands-on exercises, making it easy to understand and apply in day-to-day work. The session enhanced my knowledge of advanced Excel functions, PivotTables, data analysis, and reporting techniques. Overall, it was an excellent learning experience. Thank you to the trainer for the valuable guidance and support.",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2026-10-02T08:08:12+05:30",
    source: "imported_feedback",
  },
  {
    id: "seed-aaron-19",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "Vikash Sharan",
    reviewer_email: "sharanvikash1412@gmail.com",
    degree: "MBA",
    designation: "Job seeker",
    course_name: "Advanced Excel, Power BI, MySQL",
    rating: 5,
    review_text:
      "I recently completed the Advanced Excel, Power BI, and SQL course at Techmax, and it was a great learning experience. A special thanks to Aron, the trainer, for explaining the concepts clearly and patiently. The sessions were practical and easy to understand, especially the hands-on exercises in Excel, Power BI, and SQL. The way Aron explained the concepts with real-world examples made it easier to understand and apply them. Overall, I’m happy with the training and would recommend Techmax to anyone looking to improve their skills in Advanced Excel, Power BI, and SQL.",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2026-09-23T17:41:40+05:30",
    source: "imported_feedback",
  },
  {
    id: "seed-aaron-18",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "Jovitamary A",
    reviewer_email: "",
    degree: "BE.ECE",
    designation: "Job Seeker",
    course_name: "FullStack Java",
    rating: 5,
    review_text:
      "The class was very informative and easy to understand. Sir explained each concept clearly with practical examples and patiently cleared all our doubts. Thank you for your guidance and support sir.",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2026-09-16T21:35:56+05:30",
    source: "imported_feedback",
  },
  {
    id: "seed-aaron-17",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "Sangeetha G",
    reviewer_email: "",
    degree: "BCA",
    designation: "College Student",
    course_name: "Python",
    rating: 5,
    review_text:
      "Aaron Sir is a very supportive and knowledgeable Python instructor. He explains every concept in a simple and practical way, making it easy to understand and apply. His classes are interactive, and he encourages students to ask questions and practice coding regularly. I really appreciate his patience, clear explanations, and dedication towards teaching. Learning Python with Aaron Sir has been a great experience, and I would highly recommend him as a trainer.",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2026-09-01T22:26:45+05:30",
    source: "imported_feedback",
  },
  {
    id: "seed-aaron-16",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "Vignesh N",
    reviewer_email: "",
    degree: "MBA",
    designation: "Engineering Student",
    course_name: "FullStack Java",
    rating: 5,
    review_text:
      "Aron Sir is one of the best trainers I have learned from. He explains every concept very clearly and patiently, even when we ask the same doubts multiple times. His teaching style is simple, practical, and easy to understand. He always motivates us to learn, practice, and improve our skills. He is very friendly with students and always ready to clear our doubts. I learned Full Stack Java from him, and his guidance helped me improve my technical knowledge and confidence. I am really thankful for his valuable guidance, support, and motivation.",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2026-08-10T17:11:09+05:30",
    source: "imported_feedback",
  },
  {
    id: "seed-aaron-15",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "Keerthana",
    reviewer_email: "",
    degree: "B.Com",
    designation: "Job Seeker",
    course_name: "Advanced Excel",
    rating: 5,
    review_text: "The training was good and easy to follow.",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2026-08-08T11:55:15+05:30",
    source: "imported_feedback",
  },
  {
    id: "seed-aaron-14",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "S. P. Sakthivel",
    reviewer_email: "tamilvalga1983@gmail.com",
    degree: "8th Grade",
    designation: "School Student",
    course_name: "Full Stack Python",
    rating: 5,
    review_text:
      "The concepts were explained in a neat and clear manner, making the Full Stack Python classes easy to understand.",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2026-08-05T18:39:20+05:30",
    source: "imported_feedback",
  },
  {
    id: "seed-aaron-13",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "Deva Prakash H",
    reviewer_email: "devaprakash565@gmail.com",
    degree: "MSW",
    designation: "Job Seeker",
    course_name: "Word, PowerPoint, Advance Excel",
    rating: 5,
    review_text:
      "Aaron shared the concepts in a clear, step-by-step manner, making the course easy to understand. He was highly knowledgeable, approachable, and explained every topic by breaking down complex concepts into simple, easy-to-understand lessons. His teaching style made learning engaging, practical, and effective. I truly enjoyed the sessions and would highly recommend his training.",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2026-07-11T18:27:19+05:30",
    source: "imported_feedback",
  },
  {
    id: "seed-aaron-12",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "Madhankumar R",
    reviewer_email: "rmadhankumar22@gmail.com",
    degree: "Diploma in Mechanical Engineering",
    designation: "GIS Team Lead",
    course_name: "Power BI",
    rating: 5,
    review_text:
      "Great training session! The concepts were explained clearly with practical examples, making Power BI much easier to learn. Thank you for your guidance and support throughout the training.",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2026-06-20T15:46:10+05:30",
    source: "imported_feedback",
  },
  {
    id: "seed-aaron-11",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "Revathi",
    reviewer_email: "itrevathik2012@gmail.com",
    degree: "BCA",
    designation: "Graphical Designer",
    course_name: "Photoshop, Illustrator, Figma",
    rating: 5,
    review_text:
      "I learned so much from Aaron's training sessions. He is patient, knowledgeable, and always willing to help. His guidance has greatly improved my confidence as a designer.",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2026-06-15T22:02:59+05:30",
    source: "imported_feedback",
  },
  {
    id: "seed-aaron-10",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "Monisha",
    reviewer_email: "nishaofficial002729@gmail.com",
    degree: "MBA",
    designation: "College Student",
    course_name: "Data Analytics",
    rating: 5,
    review_text:
      "It's really helpful for study's and project thank you very much ... It was clearerly understood what you taught me. It was good session..thank you",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2026-06-04T13:11:03+05:30",
    source: "imported_feedback",
  },
  {
    id: "seed-aaron-9",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "Sanjeev balaji",
    reviewer_email: "",
    degree: "B.Tech",
    designation: "College Student",
    course_name: "FullStack Python",
    rating: 5,
    review_text: "Friendly and good explainer",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2026-05-15T19:47:55+05:30",
    source: "imported_feedback",
  },
  {
    id: "seed-aaron-8",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "A. Navya",
    reviewer_email: "navyaarul663@gmail.com",
    degree: "BCA",
    designation: "College Student",
    course_name: "Java",
    rating: 5,
    review_text: "Very good trainer helped me to learn all topics easier with realtime examples",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2026-04-30T19:47:55+05:30",
    source: "imported_feedback",
  },
  {
    id: "seed-aaron-7",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "Gladson",
    reviewer_email: "",
    degree: "MBA",
    designation: "College Student",
    course_name: "Data Analytics",
    rating: 5,
    review_text: "Good teaching skills and Practical knowleadge",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2026-04-20T19:47:55+05:30",
    source: "imported_feedback",
  },
  {
    id: "seed-aaron-6",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "Dhilsath Begum",
    reviewer_email: "zdhilsath94@gmail.com",
    degree: "BCA, B.Ed",
    designation: "Teacher",
    course_name: "FullStack Python",
    rating: 5,
    review_text:
      "I attended the Python class, and I am extremely impressed with the instructor's teaching. They explained each concept clearly and with great patience. Even when I struggled to understand a part, they went over it multiple times until I fully grasped it. It was a fantastic session, and I feel much more confident in my Python skills now!",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2026-04-17T19:01:17+05:30",
    source: "imported_feedback",
  },
  {
    id: "seed-aaron-5",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "Harish B",
    reviewer_email: "baskarsenthamarai2007@gmail.com",
    degree: "BE",
    designation: "College Student",
    course_name: "Python",
    rating: 5,
    review_text:
      "The teaching was very good and excellent in explain concepts clearly with real-time example, i am impressed",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2026-04-08T09:01:46+05:30",
    source: "imported_feedback",
  },
  {
    id: "seed-aaron-4",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "Dixon A",
    reviewer_email: "dixonddr12345678@gmail.com",
    degree: "B.Sc Computer Science",
    designation: "Job Seeker",
    course_name: "FullStack Java",
    rating: 5,
    review_text:
      "Explain Concepts Clearly with real-time example, making it easy to understand even complex topics. Hands-on practice sessions and project helped me improve my coding skills and confidence.",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2026-03-26T18:15:38+05:30",
    source: "imported_feedback",
  },
  {
    id: "seed-aaron-3",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "Vignesh R",
    reviewer_email: "vigneshwiky51@gmail.com",
    degree: "BCA",
    designation: "Job Seeker",
    course_name: "FullStack Java",
    rating: 5,
    review_text:
      "Teaching is so good and superb understandable. He has incredibly knowledgeable and patient. He has a great way of breaking down complex backend concepts and making them easy to understand. Through this course, I gained hands-on experience with Java, Spring Boot, and frontend technologies. I now feel much more confident in my coding abilities. Highly recommended for anyone looking to start their career in tech!.",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2026-01-19T21:46:37+05:30",
    source: "imported_feedback",
  },
  {
    id: "seed-aaron-2",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "Advika",
    reviewer_email: "advika@example.com",
    degree: "Class XI",
    designation: "School Student",
    course_name: "Python",
    rating: 5,
    review_text:
      "I really enjoyed learning Python from Aaron Sir. He makes every class interactive, engaging, and easy to follow. Even complex topics are explained in a simple manner, which helped me understand programming better. His encouragement and friendly approach motivated me to learn and practice regularly. Thanks to his teaching, I have become more confident in my coding abilities and problem-solving skills.",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2025-11-30T18:35:00+05:30",
    source: "imported_feedback",
  },
  {
    id: "seed-aaron-1",
    trainer_id: null,
    trainer_name: "Aaron",
    student_id: null,
    student_name: "Amritha",
    reviewer_email: "amritha@example.com",
    degree: "Class XI",
    designation: "School Student",
    course_name: "Python",
    rating: 5,
    review_text:
      "Aaron Sir's Python classes are very interesting and easy to understand. He explains every concept patiently and uses simple examples that make learning enjoyable. His teaching style helped me develop confidence in coding and improve my logical thinking skills. I especially liked how he encouraged us to practice and solve problems on our own. I am grateful for his guidance and support throughout the learning process.",
    dashboard_consent: "Yes",
    can_use_on_dashboard: true,
    reviewed_at: "2025-11-30T18:30:00+05:30",
    source: "imported_feedback",
  },
];

export function mergeWithBaselineReviews(dbReviews = []) {
  const list = Array.isArray(dbReviews) ? dbReviews : [];
  const importedCount = list.filter((r) => r?.source === "imported_feedback").length;
  if (importedCount >= AARON_BASELINE_REVIEWS.length) {
    return list;
  }

  const existingKeys = new Set(
    list.map((r) => {
      const sName = (r?.student_name || "").trim().toLowerCase();
      const cName = (r?.course_name || "").trim().toLowerCase();
      const revAt = (r?.reviewed_at || "").slice(0, 10);
      return `${sName}|${cName}|${revAt}`;
    })
  );
  const existingEmailKeys = new Set(
    list
      .filter((r) => (r?.reviewer_email || "").trim())
      .map((r) => `${(r.reviewer_email || "").trim().toLowerCase()}|${(r?.reviewed_at || "").slice(0, 10)}`)
  );

  const missingSeeds = AARON_BASELINE_REVIEWS.filter((seed) => {
    const sName = (seed.student_name || "").trim().toLowerCase();
    const cName = (seed.course_name || "").trim().toLowerCase();
    const revAt = (seed.reviewed_at || "").slice(0, 10);
    const emailKey = seed.reviewer_email
      ? `${seed.reviewer_email.trim().toLowerCase()}|${revAt}`
      : "";
    if (existingKeys.has(`${sName}|${cName}|${revAt}`)) return false;
    if (emailKey && existingEmailKeys.has(emailKey)) return false;
    return true;
  });

  return [...list, ...missingSeeds];
}
