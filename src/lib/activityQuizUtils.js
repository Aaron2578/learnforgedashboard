export const MAX_ACTIVITY_QUESTIONS = 50;
export const REQUIRED_OPTIONS_COUNT = 3;

export const DEFAULT_ACTIVITY_SETTINGS = {
  enabled: false,
  timerMinutes: 15,
  passThreshold: 60,
  cameraRequired: false,
  tabSwitchDetection: true,
  maxViolations: 3,
  showResultsToStudents: true,
};

export function normalizeActivitySettings(raw = {}, enabledOverride = null) {
  const src = raw && typeof raw === "object" ? raw : {};
  const enabled =
    typeof enabledOverride === "boolean"
      ? enabledOverride
      : typeof src.enabled === "boolean"
      ? src.enabled
      : false;
  const timerRaw = Number(src.timerMinutes);
  const passRaw = Number(src.passThreshold);
  const maxViolRaw = Number(src.maxViolations);

  return {
    enabled,
    timerMinutes: Number.isFinite(timerRaw) ? Math.max(1, Math.min(360, Math.round(timerRaw))) : 15,
    passThreshold: Number.isFinite(passRaw) ? Math.max(1, Math.min(100, Math.round(passRaw))) : 60,
    cameraRequired: Boolean(src.cameraRequired),
    tabSwitchDetection: src.tabSwitchDetection !== false,
    maxViolations: Number.isFinite(maxViolRaw) ? Math.max(1, Math.min(50, Math.round(maxViolRaw))) : 3,
    showResultsToStudents: src.showResultsToStudents !== false,
  };
}

export const STRICT_ACTIVITY_QUIZ_SAMPLE = {
  title: "SAP Enterprise Core Essentials",
  description: "3-option MCQ assessment with strict validation and proctored timer.",
  questions: [
    {
      id: "sap-1",
      question: "Which SAP transaction code is used to create a standard purchase order?",
      options: ["ME21N", "MM03", "FB03"],
      correctIndex: 0,
    },
    {
      id: "sap-2",
      question: "Which table stores general material master data in SAP S/4HANA?",
      options: ["BKPF", "MARA", "VBAK"],
      correctAnswer: "MARA",
    },
    {
      id: "sap-3",
      question: "What system field evaluates to 0 when an ABAP SELECT or READ succeeds?",
      options: ["sy-datum", "sy-uname", "sy-subrc"],
      correctIndex: 2,
    },
  ],
};

export function getStrictSampleQuizJsonText() {
  return JSON.stringify(STRICT_ACTIVITY_QUIZ_SAMPLE, null, 2);
}

function getLineColFromPosition(text, position) {
  if (!Number.isFinite(position) || position < 0) return { line: 1, column: 1 };
  const slice = text.slice(0, position);
  const lines = slice.split(/\r\n|\r|\n/);
  return {
    line: lines.length,
    column: (lines[lines.length - 1]?.length || 0) + 1,
  };
}

function extractJsonParseLocation(rawText, message = "") {
  const lineMatch = message.match(/line\s+(\d+)\s+column\s+(\d+)/i);
  if (lineMatch) {
    return { line: Number(lineMatch[1]), column: Number(lineMatch[2]) };
  }
  const posMatch = message.match(/position\s+(\d+)/i);
  if (posMatch) {
    return getLineColFromPosition(rawText, Number(posMatch[1]));
  }
  return { line: 1, column: 1 };
}

function findApproximateLine(rawText, needle) {
  if (!rawText || !needle) return null;
  const lines = rawText.split(/\r\n|\r|\n/);
  const cleanNeedle = String(needle).trim();
  const idx = lines.findIndex((line) => line.includes(cleanNeedle));
  return idx >= 0 ? idx + 1 : null;
}

/**
 * Strictly validates an Activity Quiz JSON string according to:
 * - Root JSON object with non-empty `title` string & `questions` array of 1..50 items.
 * - Each question has a unique `id`, non-empty `question` string, `options` length === 3
 *   (all non-empty trimmed strings, unique), and valid answer (`correctIndex` in 0..2 or
 *   `correctAnswer` matching a trimmed option).
 */
export function validateActivityQuizJson(rawText) {
  const text = String(rawText ?? "");
  if (!text.trim()) {
    return {
      valid: false,
      quiz: null,
      errors: [
        {
          line: 1,
          questionIndex: null,
          questionId: null,
          field: "root",
          message: "Paste a quiz JSON object or upload a .json file to continue.",
        },
      ],
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    const loc = extractJsonParseLocation(text, err?.message || "");
    return {
      valid: false,
      quiz: null,
      errors: [
        {
          line: loc.line,
          column: loc.column,
          questionIndex: null,
          questionId: null,
          field: "syntax",
          message: `JSON syntax error at line ${loc.line}, column ${loc.column}: ${err?.message || "Malformed JSON"}`,
        },
      ],
    };
  }

  const errors = [];
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      valid: false,
      quiz: null,
      errors: [
        {
          line: 1,
          questionIndex: null,
          questionId: null,
          field: "root",
          message: 'Root JSON value must be an object containing "title" and "questions".',
        },
      ],
    };
  }

  const title = typeof parsed.title === "string" ? parsed.title.trim() : "";
  const description = typeof parsed.description === "string" ? parsed.description.trim() : "";

  if (!title) {
    errors.push({
      line: findApproximateLine(text, '"title"') || 1,
      questionIndex: null,
      questionId: null,
      field: "title",
      message: 'Root object requires a non-empty "title" string.',
    });
  } else if (title.length > 120) {
    errors.push({
      line: findApproximateLine(text, title.slice(0, 20)) || 1,
      questionIndex: null,
      questionId: null,
      field: "title",
      message: `Quiz "title" must be 120 characters or fewer (found ${title.length}).`,
    });
  }

  if (description.length > 300) {
    errors.push({
      line: findApproximateLine(text, '"description"') || 1,
      questionIndex: null,
      questionId: null,
      field: "description",
      message: `Quiz "description" must be 300 characters or fewer (found ${description.length}).`,
    });
  }

  const questions = parsed.questions;
  const questionsLine = findApproximateLine(text, '"questions"') || 1;

  if (!Array.isArray(questions)) {
    errors.push({
      line: questionsLine,
      questionIndex: null,
      questionId: null,
      field: "questions",
      message: 'Root object must include a "questions" array.',
    });
    return { valid: false, quiz: null, errors };
  }

  if (questions.length < 1 || questions.length > MAX_ACTIVITY_QUESTIONS) {
    errors.push({
      line: questionsLine,
      questionIndex: null,
      questionId: null,
      field: "questions",
      message: `"questions" must contain between 1 and ${MAX_ACTIVITY_QUESTIONS} items (found ${questions.length}).`,
    });
  }

  const seenIds = new Set();
  const normalizedQuestions = [];

  questions.forEach((item, idx) => {
    const qNumber = idx + 1;
    const rawId = item?.id;
    const idStr = rawId !== undefined && rawId !== null ? String(rawId).trim() : "";
    const idLabel = idStr ? ` (id: "${idStr}")` : "";
    const qLine =
      (idStr ? findApproximateLine(text, `"${idStr}"`) : null) ||
      (typeof item?.question === "string" && item.question.trim()
        ? findApproximateLine(text, item.question.trim().slice(0, 24))
        : null) ||
      questionsLine;

    if (!item || typeof item !== "object" || Array.isArray(item)) {
      errors.push({
        line: qLine,
        questionIndex: idx,
        questionId: idStr || null,
        field: "question",
        message: `Question #${qNumber}: Entry must be a JSON object.`,
      });
      return;
    }

    if (!idStr) {
      errors.push({
        line: qLine,
        questionIndex: idx,
        questionId: null,
        field: "id",
        message: `Question #${qNumber}: Missing required unique "id" field.`,
      });
    } else if (seenIds.has(idStr)) {
      errors.push({
        line: qLine,
        questionIndex: idx,
        questionId: idStr,
        field: "id",
        message: `Question #${qNumber}${idLabel}: Duplicate "id". Every question id must be unique.`,
      });
    } else {
      seenIds.add(idStr);
    }

    const questionText = typeof item.question === "string" ? item.question.trim() : "";
    if (!questionText) {
      errors.push({
        line: qLine,
        questionIndex: idx,
        questionId: idStr || null,
        field: "question",
        message: `Question #${qNumber}${idLabel}: Requires a non-empty "question" string prompt.`,
      });
    } else if (questionText.length > 500) {
      errors.push({
        line: qLine,
        questionIndex: idx,
        questionId: idStr || null,
        field: "question",
        message: `Question #${qNumber}${idLabel}: "question" exceeds 500 characters.`,
      });
    }

    let trimmedOptions = [];
    if (!Array.isArray(item.options)) {
      errors.push({
        line: qLine,
        questionIndex: idx,
        questionId: idStr || null,
        field: "options",
        message: `Question #${qNumber}${idLabel}: "options" must be an array of exact length ${REQUIRED_OPTIONS_COUNT}.`,
      });
    } else {
      if (item.options.length !== REQUIRED_OPTIONS_COUNT) {
        errors.push({
          line: qLine,
          questionIndex: idx,
          questionId: idStr || null,
          field: "options",
          message: `Question #${qNumber}${idLabel}: "options" must have exactly ${REQUIRED_OPTIONS_COUNT} choices (found ${item.options.length}).`,
        });
      }
      trimmedOptions = item.options.map((opt) => (typeof opt === "string" ? opt.trim() : ""));
      trimmedOptions.forEach((opt, optIdx) => {
        if (!opt) {
          errors.push({
            line: qLine,
            questionIndex: idx,
            questionId: idStr || null,
            field: `options[${optIdx}]`,
            message: `Question #${qNumber}${idLabel}: Option ${optIdx + 1} (index ${optIdx}) must be a non-empty string.`,
          });
        } else if (opt.length > 200) {
          errors.push({
            line: qLine,
            questionIndex: idx,
            questionId: idStr || null,
            field: `options[${optIdx}]`,
            message: `Question #${qNumber}${idLabel}: Option ${optIdx + 1} exceeds 200 characters.`,
          });
        }
      });
      if (
        trimmedOptions.length === REQUIRED_OPTIONS_COUNT &&
        trimmedOptions.every(Boolean) &&
        new Set(trimmedOptions.map((opt) => opt.toLowerCase())).size !== REQUIRED_OPTIONS_COUNT
      ) {
        errors.push({
          line: qLine,
          questionIndex: idx,
          questionId: idStr || null,
          field: "options",
          message: `Question #${qNumber}${idLabel}: All 3 options must be distinct.`,
        });
      }
    }

    // Answer validation: `correctIndex` in 0..2 OR `correctAnswer` matching a trimmed option
    const hasCorrectIndex = item.correctIndex !== undefined && item.correctIndex !== null;
    const hasCorrectAnswer = item.correctAnswer !== undefined && item.correctAnswer !== null;
    let resolvedIndex = -1;

    if (!hasCorrectIndex && !hasCorrectAnswer) {
      errors.push({
        line: qLine,
        questionIndex: idx,
        questionId: idStr || null,
        field: "correctIndex",
        message: `Question #${qNumber}${idLabel}: Provide either "correctIndex" (0..2) or "correctAnswer".`,
      });
    } else {
      if (hasCorrectIndex) {
        if (!Number.isInteger(item.correctIndex) || item.correctIndex < 0 || item.correctIndex > 2) {
          errors.push({
            line: qLine,
            questionIndex: idx,
            questionId: idStr || null,
            field: "correctIndex",
            message: `Question #${qNumber}${idLabel}: "correctIndex" must be an integer 0, 1, or 2.`,
          });
        } else {
          resolvedIndex = item.correctIndex;
        }
      }

      if (hasCorrectAnswer) {
        const answerStr = typeof item.correctAnswer === "string" ? item.correctAnswer.trim() : "";
        const matchedIdx =
          trimmedOptions.length === REQUIRED_OPTIONS_COUNT
            ? trimmedOptions.findIndex((opt) => opt === answerStr)
            : -1;
        if (!answerStr) {
          errors.push({
            line: qLine,
            questionIndex: idx,
            questionId: idStr || null,
            field: "correctAnswer",
            message: `Question #${qNumber}${idLabel}: "correctAnswer" must be a non-empty string matching one of the 3 options.`,
          });
        } else if (trimmedOptions.length === REQUIRED_OPTIONS_COUNT && matchedIdx === -1) {
          errors.push({
            line: qLine,
            questionIndex: idx,
            questionId: idStr || null,
            field: "correctAnswer",
            message: `Question #${qNumber}${idLabel}: "correctAnswer" ("${answerStr}") does not match any trimmed option.`,
          });
        } else if (hasCorrectIndex && resolvedIndex >= 0 && matchedIdx !== resolvedIndex) {
          errors.push({
            line: qLine,
            questionIndex: idx,
            questionId: idStr || null,
            field: "correctAnswer",
            message: `Question #${qNumber}${idLabel}: "correctIndex" (${resolvedIndex}) disagrees with "correctAnswer" ("${answerStr}").`,
          });
        } else if (matchedIdx >= 0) {
          resolvedIndex = matchedIdx;
        }
      }
    }

    if (
      idStr &&
      questionText &&
      trimmedOptions.length === REQUIRED_OPTIONS_COUNT &&
      trimmedOptions.every(Boolean) &&
      resolvedIndex >= 0 &&
      resolvedIndex <= 2
    ) {
      normalizedQuestions.push({
        id: idStr,
        question: questionText,
        prompt: questionText, // Backward compatibility with existing runtime readers
        options: trimmedOptions,
        correctIndex: resolvedIndex,
        correctAnswer: trimmedOptions[resolvedIndex],
        answer: resolvedIndex,
      });
    }
  });

  if (errors.length > 0) {
    return { valid: false, quiz: null, errors };
  }

  return {
    valid: true,
    quiz: {
      title,
      description,
      questions: normalizedQuestions,
    },
    errors: [],
  };
}

/**
 * Serializes either a draftPayload or saved DB quiz into strict builder JSON (`id`, `question`, `options`, `correctIndex`).
 */
export function serializeQuizToBuilderJson(quizRecord, preferDraft = true) {
  const source =
    preferDraft && quizRecord?.draft_payload && typeof quizRecord.draft_payload === "object"
      ? quizRecord.draft_payload
      : quizRecord || {};

  const rawQuestions = Array.isArray(source.questions) ? source.questions : [];
  const questions = rawQuestions.map((q, idx) => {
    const opts = Array.isArray(q?.options) ? q.options.slice(0, 3).map((o) => String(o ?? "").trim()) : ["", "", ""];
    while (opts.length < 3) opts.push("");
    const correctIndex = Number.isInteger(q?.correctIndex)
      ? q.correctIndex
      : Number.isInteger(q?.answer)
      ? q.answer
      : 0;
    return {
      id: q?.id ? String(q.id) : `q-${idx + 1}`,
      question: String(q?.question || q?.prompt || ""),
      options: opts,
      correctIndex: correctIndex >= 0 && correctIndex <= 2 ? correctIndex : 0,
    };
  });

  return JSON.stringify(
    {
      title: String(source.title || ""),
      description: String(source.description || ""),
      questions,
    },
    null,
    2
  );
}

/**
 * Defense-in-depth client stripper ensuring student-facing objects never carry answer keys.
 */
export function stripAnswerKeysFromQuestions(questions = []) {
  if (!Array.isArray(questions)) return [];
  return questions.map((q, idx) => ({
    id: q?.id ? String(q.id) : String(idx + 1),
    question: String(q?.question || q?.prompt || ""),
    options: Array.isArray(q?.options) ? q.options.map((o) => String(o ?? "")) : [],
  }));
}
