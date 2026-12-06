import { ObjectId } from 'mongodb';
import { AppError } from '../middleware/errorHandler.js';
import {
  INTERVIEW_ANSWER_MAX_LEN,
  INTERVIEW_ANSWER_MIN_LEN,
  INTERVIEW_EXPLANATION_MAX_LEN,
  INTERVIEW_ITEM_KINDS,
  INTERVIEW_MAX_OPTIONS,
  INTERVIEW_MIN_OPTIONS,
  INTERVIEW_OPTION_MAX_LEN,
  INTERVIEW_OPTION_MIN_LEN,
  INTERVIEW_QUESTION_MAX_LEN,
  INTERVIEW_QUESTION_MIN_LEN,
  INTERVIEW_SORT_ORDER_MAX,
  INTERVIEW_SORT_ORDER_MIN,
} from '../models/interviewItemModel.js';

const OBJECT_ID_HEX_REGEX = /^[0-9a-fA-F]{24}$/;
const KIND_SET = new Set(INTERVIEW_ITEM_KINDS);
const ACTIVE_SCRIPT_TAG_PATTERN = /<\s*\/?\s*(?:script|iframe|object|embed|style|svg)\b/i;
const DANGEROUS_URI_OR_EVENT_PATTERN =
  /(?:\bjavascript\s*:|\bvbscript\s*:|\bdata\s*:text\/html|\bon[a-z]+\s*=)/i;
const CONTROL_CHAR_EXCEPT_NEWLINE_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const CONTROL_CHAR_ANY_REGEX = /[\u0000-\u001F\u007F]/;

const CREATE_ALLOWED_FIELDS_BY_KIND = Object.freeze({
  mcq: ['kind', 'question', 'options', 'correctOptionIndex', 'explanation', 'sortOrder'],
  qa: ['kind', 'question', 'answer', 'explanation', 'sortOrder'],
});

const UPDATE_ALLOWED_FIELDS_BY_KIND = Object.freeze({
  mcq: [
    'contentRevision',
    'question',
    'options',
    'correctOptionIndex',
    'explanation',
    'sortOrder',
    'published',
  ],
  qa: ['contentRevision', 'question', 'answer', 'explanation', 'sortOrder', 'published'],
});

function validationError(message, details = null) {
  return new AppError(400, 'VALIDATION_ERROR', message, details);
}

function assertPlainObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw validationError(`${label} must be a JSON object`);
  }
}

function assertOnlyAllowedKeys(obj, allowedKeys, label) {
  const allowed = new Set(allowedKeys);
  const unexpected = Object.keys(obj).filter((key) => !allowed.has(key));
  if (unexpected.length > 0) {
    throw validationError(
      `Unexpected or protected field(s) in ${label}: ${unexpected.join(', ')}`,
      { unexpectedFields: unexpected },
    );
  }
}

function assertSafePlainText(raw, { label, minLen, maxLen, allowNewlines = true }) {
  if (typeof raw !== 'string') {
    throw validationError(`${label} must be a plain-text string`);
  }
  const normalized = (allowNewlines ? raw.replace(/\r\n?/g, '\n') : raw).trim();
  const controlPattern = allowNewlines ? CONTROL_CHAR_EXCEPT_NEWLINE_REGEX : CONTROL_CHAR_ANY_REGEX;

  if (
    normalized.length < minLen ||
    normalized.length > maxLen ||
    controlPattern.test(normalized) ||
    ACTIVE_SCRIPT_TAG_PATTERN.test(normalized) ||
    DANGEROUS_URI_OR_EVENT_PATTERN.test(normalized)
  ) {
    throw validationError(
      `${label} must be clean plain text between ${minLen} and ${maxLen} characters`,
    );
  }
  return normalized;
}

/**
 * Validate a strict 24-hex MongoDB ObjectId route parameter.
 */
export function validateInterviewObjectId(rawId, label = 'identifier') {
  if (typeof rawId !== 'string' || !OBJECT_ID_HEX_REGEX.test(rawId) || !ObjectId.isValid(rawId)) {
    throw validationError(`Invalid ${label}`);
  }
  return new ObjectId(rawId);
}

/**
 * Validate interview item kind ('mcq' or 'qa').
 */
export function validateInterviewKind(kind) {
  if (typeof kind !== 'string' || !KIND_SET.has(kind)) {
    throw validationError('Interview item kind must be either "mcq" or "qa"');
  }
  return kind;
}

/**
 * Validate plain-text interview question supporting legitimate programming snippets.
 */
export function validateQuestionText(question) {
  return assertSafePlainText(question, {
    label: 'Question',
    minLen: INTERVIEW_QUESTION_MIN_LEN,
    maxLen: INTERVIEW_QUESTION_MAX_LEN,
    allowNewlines: true,
  });
}

/**
 * Validate bounded unique MCQ options array (`2..6` non-empty trimmed plain-text items).
 */
export function validateMcqOptions(options) {
  if (!Array.isArray(options)) {
    throw validationError('MCQ options must be an array');
  }
  if (options.length < INTERVIEW_MIN_OPTIONS || options.length > INTERVIEW_MAX_OPTIONS) {
    throw validationError(
      `MCQ must provide between ${INTERVIEW_MIN_OPTIONS} and ${INTERVIEW_MAX_OPTIONS} options`,
    );
  }

  const normalized = options.map((opt, idx) =>
    assertSafePlainText(opt, {
      label: `Option ${idx + 1}`,
      minLen: INTERVIEW_OPTION_MIN_LEN,
      maxLen: INTERVIEW_OPTION_MAX_LEN,
      allowNewlines: false,
    }),
  );

  const seen = new Set();
  for (const opt of normalized) {
    if (seen.has(opt)) {
      throw validationError('MCQ options must be unique without duplicates');
    }
    seen.add(opt);
  }

  return normalized;
}

/**
 * Validate zero-based `correctOptionIndex` strictly against the MCQ options array length.
 */
export function validateCorrectOptionIndex(index, optionsLength) {
  if (
    typeof index !== 'number' ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= optionsLength
  ) {
    throw validationError(
      `correctOptionIndex must be an integer between 0 and ${Math.max(0, optionsLength - 1)}`,
    );
  }
  return index;
}

/**
 * Validate plain-text Q&A answer supporting structured explanations and code snippets.
 */
export function validateAnswerText(answer) {
  return assertSafePlainText(answer, {
    label: 'Answer',
    minLen: INTERVIEW_ANSWER_MIN_LEN,
    maxLen: INTERVIEW_ANSWER_MAX_LEN,
    allowNewlines: true,
  });
}

/**
 * Validate optional plain-text educational explanation (`null` when empty/omitted).
 */
export function validateExplanationText(explanation) {
  if (explanation === undefined || explanation === null || explanation === '') {
    return null;
  }
  if (typeof explanation !== 'string') {
    throw validationError('Explanation must be a string when provided');
  }
  if (explanation.trim() === '') {
    return null;
  }
  return assertSafePlainText(explanation, {
    label: 'Explanation',
    minLen: 1,
    maxLen: INTERVIEW_EXPLANATION_MAX_LEN,
    allowNewlines: true,
  });
}

/**
 * Validate display sortOrder integer (`0..10000`).
 */
export function validateInterviewSortOrder(sortOrder) {
  if (
    typeof sortOrder !== 'number' ||
    !Number.isInteger(sortOrder) ||
    sortOrder < INTERVIEW_SORT_ORDER_MIN ||
    sortOrder > INTERVIEW_SORT_ORDER_MAX
  ) {
    throw validationError(
      `sortOrder must be an integer between ${INTERVIEW_SORT_ORDER_MIN} and ${INTERVIEW_SORT_ORDER_MAX}`,
    );
  }
  return sortOrder;
}

/**
 * Parse required optimistic concurrency `contentRevision` lock (>= 1) from JSON body or query.
 */
export function parseRequiredContentRevision(rawRevision, { allowNumericString = false } = {}) {
  if (typeof rawRevision === 'number') {
    if (Number.isInteger(rawRevision) && rawRevision >= 1) {
      return rawRevision;
    }
    throw validationError('contentRevision must be a positive integer');
  }
  if (allowNumericString && typeof rawRevision === 'string' && /^[1-9]\d*$/.test(rawRevision.trim())) {
    return Number.parseInt(rawRevision.trim(), 10);
  }
  throw validationError('contentRevision is required and must be a positive integer');
}

/**
 * Validate admin creation body for `POST /api/v1/admin/careers/:careerId/interview`.
 * New interview items always start unpublished (`published: false`, `contentRevision: 1`).
 */
export function validateAdminInterviewCreateBody(body) {
  assertPlainObject(body, 'interview item');
  const kind = validateInterviewKind(body.kind);
  assertOnlyAllowedKeys(body, CREATE_ALLOWED_FIELDS_BY_KIND[kind], `${kind} interview item`);

  const question = validateQuestionText(body.question);
  const explanation = validateExplanationText(body.explanation);
  const sortOrder =
    body.sortOrder === undefined ? 0 : validateInterviewSortOrder(body.sortOrder);

  if (kind === 'mcq') {
    const options = validateMcqOptions(body.options);
    const correctOptionIndex = validateCorrectOptionIndex(
      body.correctOptionIndex,
      options.length,
    );
    return {
      kind,
      question,
      options,
      correctOptionIndex,
      explanation,
      sortOrder,
    };
  }

  const answer = validateAnswerText(body.answer);
  return {
    kind,
    question,
    answer,
    explanation,
    sortOrder,
  };
}

/**
 * Validate partial update body for `PATCH /api/v1/admin/interview/:id`.
 * Keeps `careerId` and `kind` immutable, requires `contentRevision`, and enforces strict field rules.
 */
export function validateAdminInterviewUpdateBody(existingItem, body) {
  assertPlainObject(body, 'interview update payload');
  const kind = existingItem.kind;
  assertOnlyAllowedKeys(body, UPDATE_ALLOWED_FIELDS_BY_KIND[kind], `${kind} interview update`);

  const expectedContentRevision = parseRequiredContentRevision(body.contentRevision);
  const patchFields = Object.keys(body).filter((key) => key !== 'contentRevision');
  if (patchFields.length === 0) {
    throw validationError('At least one editable field is required in update payload');
  }

  const updates = {};

  if (body.question !== undefined) {
    updates.question = validateQuestionText(body.question);
  }
  if (body.explanation !== undefined) {
    updates.explanation = validateExplanationText(body.explanation);
  }
  if (body.sortOrder !== undefined) {
    updates.sortOrder = validateInterviewSortOrder(body.sortOrder);
  }
  if (body.published !== undefined) {
    if (typeof body.published !== 'boolean') {
      throw validationError('published must be a boolean');
    }
    updates.published = body.published;
  }

  if (kind === 'mcq') {
    const effectiveOptions =
      body.options !== undefined ? validateMcqOptions(body.options) : existingItem.options;
    if (body.options !== undefined) {
      updates.options = effectiveOptions;
    }

    const effectiveCorrectIndex =
      body.correctOptionIndex !== undefined
        ? body.correctOptionIndex
        : existingItem.correctOptionIndex;

    const validatedCorrectIndex = validateCorrectOptionIndex(
      effectiveCorrectIndex,
      effectiveOptions.length,
    );
    if (body.correctOptionIndex !== undefined) {
      updates.correctOptionIndex = validatedCorrectIndex;
    }
  } else if (body.answer !== undefined) {
    updates.answer = validateAnswerText(body.answer);
  }

  return {
    expectedContentRevision,
    updates,
  };
}

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const QUIZ_REVISION_PATTERN = /^qr_[0-9a-f]{24}$/;
const MAX_GRADE_ANSWERS = 200;

/**
 * Validate career slug route parameter (`^[a-z0-9]+(?:-[a-z0-9]+)*$`).
 */
export function validateInterviewCareerSlug(slug) {
  if (typeof slug !== 'string' || slug.length < 2 || slug.length > 80 || !SLUG_PATTERN.test(slug)) {
    throw validationError('Invalid career slug');
  }
  return slug;
}

/**
 * Validate student quiz grading submission body (`POST /api/v1/careers/:slug/interview/grade`).
 * Strictly rejects extra keys, forged score/answer-key fields, duplicate question IDs, and
 * malformed option indices.
 */
export function validateStudentGradeSubmission(body) {
  assertPlainObject(body, 'interview grade payload');
  assertOnlyAllowedKeys(body, ['quizRevision', 'answers'], 'interview grade payload');

  if (
    typeof body.quizRevision !== 'string' ||
    !QUIZ_REVISION_PATTERN.test(body.quizRevision.trim())
  ) {
    throw validationError('Valid quizRevision token is required');
  }

  if (!Array.isArray(body.answers)) {
    throw validationError('answers must be an array');
  }
  if (body.answers.length > MAX_GRADE_ANSWERS) {
    throw validationError(`answers cannot exceed ${MAX_GRADE_ANSWERS} items`);
  }

  const seenQuestionIds = new Set();
  const normalizedAnswers = body.answers.map((entry, idx) => {
    assertPlainObject(entry, `answers[${idx}]`);
    assertOnlyAllowedKeys(
      entry,
      ['questionId', 'selectedOptionIndex'],
      `answers[${idx}]`,
    );

    if (
      typeof entry.questionId !== 'string' ||
      !OBJECT_ID_HEX_REGEX.test(entry.questionId) ||
      !ObjectId.isValid(entry.questionId)
    ) {
      throw validationError(`Invalid questionId at answers[${idx}]`);
    }
    if (seenQuestionIds.has(entry.questionId)) {
      throw validationError('Duplicate answers submitted for the same question');
    }
    seenQuestionIds.add(entry.questionId);

    if (
      typeof entry.selectedOptionIndex !== 'number' ||
      !Number.isInteger(entry.selectedOptionIndex) ||
      entry.selectedOptionIndex < 0 ||
      entry.selectedOptionIndex >= INTERVIEW_MAX_OPTIONS
    ) {
      throw validationError(`Invalid selectedOptionIndex at answers[${idx}]`);
    }

    return {
      questionId: entry.questionId,
      selectedOptionIndex: entry.selectedOptionIndex,
    };
  });

  return {
    quizRevision: body.quizRevision.trim(),
    answers: normalizedAnswers,
  };
}
