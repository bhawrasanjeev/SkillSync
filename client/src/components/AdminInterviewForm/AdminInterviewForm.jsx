import { useEffect, useState } from 'react';
import { Button } from '../Button/Button.jsx';
import {
  INTERVIEW_BOUNDS,
  INTERVIEW_KIND_LABELS,
  hasUnsafeInterviewMarkup,
} from '../../utils/adminDisplay.js';
import './AdminInterviewForm.css';

function buildInitialState(mode, item) {
  if (mode === 'edit' && item) {
    return {
      kind: item.kind,
      question: item.question || '',
      options:
        item.kind === 'mcq' && Array.isArray(item.options) && item.options.length > 0
          ? [...item.options]
          : ['', ''],
      correctOptionIndex:
        item.kind === 'mcq' && Number.isInteger(item.correctOptionIndex)
          ? item.correctOptionIndex
          : null,
      answer: item.kind === 'qa' ? item.answer || '' : '',
      explanation: item.explanation || '',
      sortOrder: String(item.sortOrder ?? 0),
    };
  }

  return {
    kind: 'mcq',
    question: '',
    options: ['', ''],
    correctOptionIndex: null,
    answer: '',
    explanation: '',
    sortOrder: '0',
  };
}

/**
 * Validate plain-text question/answer/explanation/option fields cleanly without stripping legitimate code snippets.
 */
function validateFormState(state, mode, item) {
  const errors = {
    optionItems: {},
  };

  const effectiveKind = mode === 'edit' && item ? item.kind : state.kind;

  const trimmedQuestion = state.question.trim();
  if (
    trimmedQuestion.length < INTERVIEW_BOUNDS.QUESTION_MIN ||
    trimmedQuestion.length > INTERVIEW_BOUNDS.QUESTION_MAX
  ) {
    errors.question = `Question must be between ${INTERVIEW_BOUNDS.QUESTION_MIN} and ${INTERVIEW_BOUNDS.QUESTION_MAX} characters.`;
  } else if (hasUnsafeInterviewMarkup(trimmedQuestion)) {
    errors.question = 'Question cannot contain executable script tags, event handlers, or dangerous URIs.';
  }

  let normalizedOptions = [];
  if (effectiveKind === 'mcq') {
    if (
      state.options.length < INTERVIEW_BOUNDS.OPTIONS_MIN ||
      state.options.length > INTERVIEW_BOUNDS.OPTIONS_MAX
    ) {
      errors.options = `MCQ items require between ${INTERVIEW_BOUNDS.OPTIONS_MIN} and ${INTERVIEW_BOUNDS.OPTIONS_MAX} options.`;
    }

    const seen = new Map();
    normalizedOptions = state.options.map((rawOpt, index) => {
      const trimmedOpt = rawOpt.trim();
      if (
        trimmedOpt.length < INTERVIEW_BOUNDS.OPTION_MIN ||
        trimmedOpt.length > INTERVIEW_BOUNDS.OPTION_MAX
      ) {
        errors.optionItems[index] = `Option ${index + 1} must be between ${INTERVIEW_BOUNDS.OPTION_MIN} and ${INTERVIEW_BOUNDS.OPTION_MAX} characters.`;
      } else if (/[\r\n]/.test(trimmedOpt)) {
        errors.optionItems[index] = `Option ${index + 1} must be a single line.`;
      } else if (hasUnsafeInterviewMarkup(trimmedOpt)) {
        errors.optionItems[index] = `Option ${index + 1} contains disallowed script or event syntax.`;
      } else if (seen.has(trimmedOpt)) {
        const firstIdx = seen.get(trimmedOpt);
        errors.optionItems[index] = `Duplicate of Option ${firstIdx + 1}. All MCQ options must be unique.`;
        if (!errors.options) {
          errors.options = 'MCQ options must be unique without duplicates.';
        }
      } else {
        seen.set(trimmedOpt, index);
      }
      return trimmedOpt;
    });

    if (
      state.correctOptionIndex === null ||
      !Number.isInteger(state.correctOptionIndex) ||
      state.correctOptionIndex < 0 ||
      state.correctOptionIndex >= state.options.length
    ) {
      errors.correctOptionIndex = 'Select exactly one correct answer option.';
    }
  } else {
    const trimmedAnswer = state.answer.trim();
    if (
      trimmedAnswer.length < INTERVIEW_BOUNDS.ANSWER_MIN ||
      trimmedAnswer.length > INTERVIEW_BOUNDS.ANSWER_MAX
    ) {
      errors.answer = `Model answer must be between ${INTERVIEW_BOUNDS.ANSWER_MIN} and ${INTERVIEW_BOUNDS.ANSWER_MAX} characters.`;
    } else if (hasUnsafeInterviewMarkup(trimmedAnswer)) {
      errors.answer = 'Answer cannot contain executable script tags, event handlers, or dangerous URIs.';
    }
  }

  const trimmedExplanation = state.explanation.trim();
  if (trimmedExplanation.length > INTERVIEW_BOUNDS.EXPLANATION_MAX) {
    errors.explanation = `Explanation must be at most ${INTERVIEW_BOUNDS.EXPLANATION_MAX} characters.`;
  } else if (trimmedExplanation && hasUnsafeInterviewMarkup(trimmedExplanation)) {
    errors.explanation = 'Explanation cannot contain executable script tags, event handlers, or dangerous URIs.';
  }

  const trimmedSortOrder = String(state.sortOrder).trim();
  const parsedSortOrder = Number(trimmedSortOrder);
  if (
    trimmedSortOrder === '' ||
    !Number.isInteger(parsedSortOrder) ||
    parsedSortOrder < INTERVIEW_BOUNDS.SORT_ORDER_MIN ||
    parsedSortOrder > INTERVIEW_BOUNDS.SORT_ORDER_MAX
  ) {
    errors.sortOrder = `Display order must be a whole number between ${INTERVIEW_BOUNDS.SORT_ORDER_MIN} and ${INTERVIEW_BOUNDS.SORT_ORDER_MAX}.`;
  }

  const hasError =
    Boolean(errors.question) ||
    Boolean(errors.options) ||
    Boolean(errors.correctOptionIndex) ||
    Boolean(errors.answer) ||
    Boolean(errors.explanation) ||
    Boolean(errors.sortOrder) ||
    Object.keys(errors.optionItems).length > 0;

  return {
    hasError,
    errors,
    effectiveKind,
    normalized: {
      question: trimmedQuestion,
      options: normalizedOptions,
      correctOptionIndex: state.correctOptionIndex,
      answer: state.answer.trim(),
      explanation: trimmedExplanation || null,
      sortOrder: parsedSortOrder,
    },
  };
}

/**
 * Reusable Option 4 interview editor supporting both MCQ (`2..6` dynamic options + radio selection)
 * and Study Q&A authoring/editing with field-level validation and published-quiz invalidation notices.
 */
export function AdminInterviewForm({
  mode = 'create',
  career,
  item = null,
  submitting = false,
  serverError = null,
  onSubmitCreate,
  onSubmitEdit,
  onCancel,
}) {
  const [formState, setFormState] = useState(() => buildInitialState(mode, item));
  const [fieldErrors, setFieldErrors] = useState({ optionItems: {} });

  useEffect(() => {
    setFormState(buildInitialState(mode, item));
    setFieldErrors({ optionItems: {} });
  }, [mode, item?.id, item?.contentRevision, career?.id]);

  const effectiveKind = mode === 'edit' && item ? item.kind : formState.kind;
  const isEditingPublishedMcq = mode === 'edit' && item?.kind === 'mcq' && Boolean(item?.published);

  const clearFieldError = (key) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleKindChange = (nextKind) => {
    if (mode !== 'create' || submitting || nextKind === formState.kind) {
      return;
    }
    setFormState((prev) => ({
      ...prev,
      kind: nextKind,
    }));
    setFieldErrors({ optionItems: {} });
  };

  const handleOptionChange = (index, value) => {
    setFormState((prev) => {
      const nextOptions = [...prev.options];
      nextOptions[index] = value;
      return { ...prev, options: nextOptions };
    });
    setFieldErrors((prev) => {
      const nextOptionItems = { ...prev.optionItems };
      delete nextOptionItems[index];
      const next = { ...prev, optionItems: nextOptionItems };
      delete next.options;
      return next;
    });
  };

  const handleAddOption = () => {
    if (submitting || formState.options.length >= INTERVIEW_BOUNDS.OPTIONS_MAX) {
      return;
    }
    setFormState((prev) => ({
      ...prev,
      options: [...prev.options, ''],
    }));
    clearFieldError('options');
  };

  const handleRemoveOption = (removeIndex) => {
    if (submitting || formState.options.length <= INTERVIEW_BOUNDS.OPTIONS_MIN) {
      return;
    }

    const removedSelectedCorrect = formState.correctOptionIndex === removeIndex;

    setFormState((prev) => {
      const nextOptions = prev.options.filter((_, idx) => idx !== removeIndex);
      let nextCorrect = prev.correctOptionIndex;

      if (nextCorrect !== null) {
        if (removeIndex === nextCorrect) {
          nextCorrect = null;
        } else if (removeIndex < nextCorrect) {
          nextCorrect -= 1;
        }
      }

      return {
        ...prev,
        options: nextOptions,
        correctOptionIndex: nextCorrect,
      };
    });

    setFieldErrors((prev) => ({
      ...prev,
      optionItems: {},
      options: undefined,
      correctOptionIndex: removedSelectedCorrect
        ? 'The previously selected correct option was removed. Please select the correct answer explicitly.'
        : prev.correctOptionIndex,
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) {
      return;
    }

    const check = validateFormState(formState, mode, item);
    if (check.hasError) {
      setFieldErrors(check.errors);
      return;
    }

    setFieldErrors({ optionItems: {} });

    if (mode === 'create') {
      const payload =
        check.effectiveKind === 'mcq'
          ? {
              kind: 'mcq',
              question: check.normalized.question,
              options: check.normalized.options,
              correctOptionIndex: check.normalized.correctOptionIndex,
              sortOrder: check.normalized.sortOrder,
              ...(check.normalized.explanation ? { explanation: check.normalized.explanation } : {}),
            }
          : {
              kind: 'qa',
              question: check.normalized.question,
              answer: check.normalized.answer,
              sortOrder: check.normalized.sortOrder,
              ...(check.normalized.explanation ? { explanation: check.normalized.explanation } : {}),
            };

      await onSubmitCreate(payload);
      return;
    }

    const payload =
      check.effectiveKind === 'mcq'
        ? {
            contentRevision: item.contentRevision,
            question: check.normalized.question,
            options: check.normalized.options,
            correctOptionIndex: check.normalized.correctOptionIndex,
            explanation: check.normalized.explanation,
            sortOrder: check.normalized.sortOrder,
          }
        : {
            contentRevision: item.contentRevision,
            question: check.normalized.question,
            answer: check.normalized.answer,
            explanation: check.normalized.explanation,
            sortOrder: check.normalized.sortOrder,
          };

    await onSubmitEdit({ item, payload });
  };

  return (
    <form className="ss-admin-iv-form" onSubmit={handleSubmit} noValidate>
      <div className="ss-admin-iv-form__header">
        <div>
          <h2 className="ss-admin-iv-form__title">
            {mode === 'create'
              ? `Create Interview ${effectiveKind === 'mcq' ? 'MCQ' : 'Study Q&A'}`
              : `Edit ${INTERVIEW_KIND_LABELS[effectiveKind] || effectiveKind}`}
          </h2>
          <p className="ss-admin-iv-form__subtitle">
            Career scope: <strong>{career?.title}</strong>
            {mode === 'edit' && item ? (
              <>
                {' '}
                · Immutable Type: <strong>{INTERVIEW_KIND_LABELS[item.kind]}</strong> · Revision{' '}
                <code>v{item.contentRevision}</code>
              </>
            ) : null}
          </p>
        </div>

        <Button variant="secondary" size="sm" onClick={onCancel} disabled={submitting}>
          Close Editor
        </Button>
      </div>

      {mode === 'create' ? (
        <div className="ss-admin-iv-form__notice ss-admin-iv-form__notice--info">
          New interview items are saved as <strong>Draft (Unpublished)</strong> so students only see
          them after you explicitly choose <strong>Publish</strong>.
        </div>
      ) : (
        <div className="ss-admin-iv-form__notice ss-admin-iv-form__notice--info">
          Career assignment and question type (<code>{item?.kind}</code>) are locked after creation
          to preserve data integrity.
        </div>
      )}

      {isEditingPublishedMcq ? (
        <div className="ss-admin-iv-form__notice ss-admin-iv-form__notice--warning" role="note">
          <strong>Published MCQ Notice:</strong> Updating this published MCQ or its sort order will
          increment its content revision and invalidate the active student <code>quizRevision</code>.
          Any student currently taking this quiz will be prompted to reload updated questions before
          grading.
        </div>
      ) : null}

      {mode === 'create' ? (
        <fieldset className="ss-admin-iv-form__kind-fieldset">
          <legend className="ss-admin-iv-form__label">Question Type</legend>
          <div className="ss-admin-iv-form__kind-tabs" role="radiogroup" aria-label="Question Type">
            <button
              type="button"
              role="radio"
              aria-checked={formState.kind === 'mcq'}
              className={`ss-admin-iv-form__kind-btn ${
                formState.kind === 'mcq' ? 'ss-admin-iv-form__kind-btn--active' : ''
              }`}
              onClick={() => handleKindChange('mcq')}
              disabled={submitting}
            >
              Multiple-Choice (MCQ)
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={formState.kind === 'qa'}
              className={`ss-admin-iv-form__kind-btn ${
                formState.kind === 'qa' ? 'ss-admin-iv-form__kind-btn--active' : ''
              }`}
              onClick={() => handleKindChange('qa')}
              disabled={submitting}
            >
              Study Q&amp;A
            </button>
          </div>
        </fieldset>
      ) : null}

      <div className="ss-admin-iv-form__field">
        <div className="ss-admin-iv-form__label-row">
          <label htmlFor="iv-question" className="ss-admin-iv-form__label">
            Question <span aria-hidden="true">*</span>
          </label>
          <span className="ss-admin-iv-form__char-count">
            {formState.question.trim().length}/{INTERVIEW_BOUNDS.QUESTION_MAX}
          </span>
        </div>
        <textarea
          id="iv-question"
          name="question"
          rows={3}
          value={formState.question}
          onChange={(e) => {
            setFormState((prev) => ({ ...prev, question: e.target.value }));
            clearFieldError('question');
          }}
          disabled={submitting}
          placeholder="Enter a clear, career-specific interview question (code snippets are supported as plain text)"
          aria-invalid={fieldErrors.question ? 'true' : undefined}
          aria-describedby={fieldErrors.question ? 'iv-question-error' : undefined}
          className={`ss-admin-iv-form__textarea ${
            fieldErrors.question ? 'ss-admin-iv-form__control--error' : ''
          }`}
        />
        {fieldErrors.question ? (
          <p id="iv-question-error" className="ss-admin-iv-form__field-error" role="alert">
            {fieldErrors.question}
          </p>
        ) : null}
      </div>

      {effectiveKind === 'mcq' ? (
        <fieldset className="ss-admin-iv-form__options-fieldset">
          <div className="ss-admin-iv-form__label-row">
            <legend className="ss-admin-iv-form__label">
              Answer Options ({formState.options.length} of {INTERVIEW_BOUNDS.OPTIONS_MAX}) &amp;
              Correct Answer <span aria-hidden="true">*</span>
            </legend>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleAddOption}
              disabled={submitting || formState.options.length >= INTERVIEW_BOUNDS.OPTIONS_MAX}
            >
              + Add Option
            </Button>
          </div>
          <p className="ss-admin-iv-form__helper">
            Provide between {INTERVIEW_BOUNDS.OPTIONS_MIN} and {INTERVIEW_BOUNDS.OPTIONS_MAX}{' '}
            unique single-line choices and select one radio button as the correct answer.
          </p>

          <div className="ss-admin-iv-form__options-list">
            {formState.options.map((optValue, index) => {
              const optionError = fieldErrors.optionItems?.[index];
              const isSelectedCorrect = formState.correctOptionIndex === index;
              return (
                <div key={index} className="ss-admin-iv-form__option-block">
                  <div className="ss-admin-iv-form__option-row">
                    <label
                      className={`ss-admin-iv-form__radio-label ${
                        isSelectedCorrect ? 'ss-admin-iv-form__radio-label--checked' : ''
                      }`}
                    >
                      <input
                        type="radio"
                        name="correctOptionIndex"
                        checked={isSelectedCorrect}
                        onChange={() => {
                          setFormState((prev) => ({ ...prev, correctOptionIndex: index }));
                          clearFieldError('correctOptionIndex');
                        }}
                        disabled={submitting}
                        aria-label={`Mark Option ${index + 1} as correct`}
                      />
                      <span>Correct</span>
                    </label>

                    <input
                      id={`iv-option-${index}`}
                      type="text"
                      value={optValue}
                      onChange={(e) => handleOptionChange(index, e.target.value)}
                      disabled={submitting}
                      maxLength={INTERVIEW_BOUNDS.OPTION_MAX}
                      placeholder={`Option ${index + 1}`}
                      aria-label={`Option ${index + 1}`}
                      aria-invalid={optionError ? 'true' : undefined}
                      className={`ss-admin-iv-form__input ss-admin-iv-form__option-input ${
                        optionError ? 'ss-admin-iv-form__control--error' : ''
                      }`}
                    />

                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleRemoveOption(index)}
                      disabled={
                        submitting || formState.options.length <= INTERVIEW_BOUNDS.OPTIONS_MIN
                      }
                      aria-label={`Remove Option ${index + 1}`}
                    >
                      Remove
                    </Button>
                  </div>
                  {optionError ? (
                    <p className="ss-admin-iv-form__field-error" role="alert">
                      {optionError}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>

          {fieldErrors.options ? (
            <p className="ss-admin-iv-form__field-error" role="alert">
              {fieldErrors.options}
            </p>
          ) : null}
          {fieldErrors.correctOptionIndex ? (
            <p className="ss-admin-iv-form__field-error" role="alert">
              {fieldErrors.correctOptionIndex}
            </p>
          ) : null}
        </fieldset>
      ) : (
        <div className="ss-admin-iv-form__field">
          <div className="ss-admin-iv-form__label-row">
            <label htmlFor="iv-answer" className="ss-admin-iv-form__label">
              Model Answer <span aria-hidden="true">*</span>
            </label>
            <span className="ss-admin-iv-form__char-count">
              {formState.answer.trim().length}/{INTERVIEW_BOUNDS.ANSWER_MAX}
            </span>
          </div>
          <textarea
            id="iv-answer"
            name="answer"
            rows={5}
            value={formState.answer}
            onChange={(e) => {
              setFormState((prev) => ({ ...prev, answer: e.target.value }));
              clearFieldError('answer');
            }}
            disabled={submitting}
            placeholder="Write a thorough model interview answer for student self-study"
            aria-invalid={fieldErrors.answer ? 'true' : undefined}
            aria-describedby={fieldErrors.answer ? 'iv-answer-error' : undefined}
            className={`ss-admin-iv-form__textarea ${
              fieldErrors.answer ? 'ss-admin-iv-form__control--error' : ''
            }`}
          />
          {fieldErrors.answer ? (
            <p id="iv-answer-error" className="ss-admin-iv-form__field-error" role="alert">
              {fieldErrors.answer}
            </p>
          ) : null}
        </div>
      )}

      <div className="ss-admin-iv-form__grid-2">
        <div className="ss-admin-iv-form__field">
          <div className="ss-admin-iv-form__label-row">
            <label htmlFor="iv-explanation" className="ss-admin-iv-form__label">
              Educational Explanation (Optional)
            </label>
            <span className="ss-admin-iv-form__char-count">
              {formState.explanation.trim().length}/{INTERVIEW_BOUNDS.EXPLANATION_MAX}
            </span>
          </div>
          <textarea
            id="iv-explanation"
            name="explanation"
            rows={3}
            value={formState.explanation}
            onChange={(e) => {
              setFormState((prev) => ({ ...prev, explanation: e.target.value }));
              clearFieldError('explanation');
            }}
            disabled={submitting}
            placeholder="Optional context or reasoning shown after grading (MCQ) or alongside Q&A answer"
            aria-invalid={fieldErrors.explanation ? 'true' : undefined}
            aria-describedby={fieldErrors.explanation ? 'iv-explanation-error' : undefined}
            className={`ss-admin-iv-form__textarea ${
              fieldErrors.explanation ? 'ss-admin-iv-form__control--error' : ''
            }`}
          />
          {fieldErrors.explanation ? (
            <p id="iv-explanation-error" className="ss-admin-iv-form__field-error" role="alert">
              {fieldErrors.explanation}
            </p>
          ) : null}
        </div>

        <div className="ss-admin-iv-form__field">
          <label htmlFor="iv-sort-order" className="ss-admin-iv-form__label">
            Display Sort Order <span aria-hidden="true">*</span>
          </label>
          <input
            id="iv-sort-order"
            name="sortOrder"
            type="number"
            min={INTERVIEW_BOUNDS.SORT_ORDER_MIN}
            max={INTERVIEW_BOUNDS.SORT_ORDER_MAX}
            step={1}
            value={formState.sortOrder}
            onChange={(e) => {
              setFormState((prev) => ({ ...prev, sortOrder: e.target.value }));
              clearFieldError('sortOrder');
            }}
            disabled={submitting}
            aria-invalid={fieldErrors.sortOrder ? 'true' : undefined}
            aria-describedby={fieldErrors.sortOrder ? 'iv-sort-order-error' : 'iv-sort-order-help'}
            className={`ss-admin-iv-form__input ${
              fieldErrors.sortOrder ? 'ss-admin-iv-form__control--error' : ''
            }`}
          />
          <p id="iv-sort-order-help" className="ss-admin-iv-form__helper">
            Lower numbers appear first ({INTERVIEW_BOUNDS.SORT_ORDER_MIN}–
            {INTERVIEW_BOUNDS.SORT_ORDER_MAX}).
          </p>
          {fieldErrors.sortOrder ? (
            <p id="iv-sort-order-error" className="ss-admin-iv-form__field-error" role="alert">
              {fieldErrors.sortOrder}
            </p>
          ) : null}
        </div>
      </div>

      {serverError ? (
        <div className="ss-admin-iv-form__server-error" role="alert">
          {serverError}
        </div>
      ) : null}

      <div className="ss-admin-iv-form__actions">
        <Button type="submit" variant="primary" loading={submitting} disabled={submitting}>
          {mode === 'create' ? 'Save Draft Question' : 'Save Changes'}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
