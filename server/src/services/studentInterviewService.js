import { AppError } from '../middleware/errorHandler.js';
import { computeQuizRevision } from '../models/interviewItemModel.js';
import { evaluateCareersCatalog } from './publicationEligibilityService.js';
import {
  validateInterviewCareerSlug,
  validateStudentGradeSubmission,
} from '../validators/interviewValidator.js';

function toStudentQaDto(item) {
  return {
    id: String(item._id),
    question: item.question,
    answer: item.answer,
    explanation: item.explanation ?? null,
  };
}

/**
 * Omit `correctOptionIndex`, `explanation`, and internal revision fields from pre-submission MCQs.
 */
function toStudentPreSubmitMcqDto(item) {
  return {
    id: String(item._id),
    question: item.question,
    options: Array.isArray(item.options) ? item.options : [],
  };
}

/**
 * Business service for authenticated student career interview preparation and stateless
 * server-side MCQ grading. Enforces fail-closed career eligibility without requiring enrollment
 * and never mutates `enrollments`, `topicProgress`, or stored attempt histories.
 */
export function createStudentInterviewService({
  discoveryRepo,
  interviewItemRepo,
  getNow = () => new Date(),
}) {
  async function requireEligibleCareerBySlug(rawSlug) {
    const slug = validateInterviewCareerSlug(rawSlug);
    const career = await discoveryRepo.findCareerBySlug(slug);
    if (!career) {
      throw new AppError(404, 'NOT_FOUND', 'Interview preparation not found');
    }

    const category = await discoveryRepo.findCategoryById(career.categoryId);
    if (!category) {
      throw new AppError(404, 'NOT_FOUND', 'Interview preparation not found');
    }

    const categoriesById = new Map([[String(category._id), category]]);
    const [evaluation] = await evaluateCareersCatalog({
      careers: [career],
      categoriesById,
      discoveryRepo,
      now: getNow(),
    });

    if (!evaluation?.eligible) {
      throw new AppError(404, 'NOT_FOUND', 'Interview preparation not found');
    }

    return evaluation;
  }

  return {
    async getCareerInterview(rawCareerSlug) {
      const evaluation = await requireEligibleCareerBySlug(rawCareerSlug);
      const publishedItems = await interviewItemRepo.listPublishedByCareerId(
        evaluation.career._id,
      );

      const qaItems = [];
      const mcqRaw = [];

      for (const item of publishedItems) {
        if (item.kind === 'qa') {
          qaItems.push(toStudentQaDto(item));
        } else if (item.kind === 'mcq') {
          mcqRaw.push(item);
        }
      }

      return {
        career: {
          id: String(evaluation.career._id),
          slug: evaluation.career.slug,
          title: evaluation.career.title,
          category: {
            slug: evaluation.category.slug,
            name: evaluation.category.name,
          },
        },
        quizRevision: computeQuizRevision(mcqRaw),
        qaItems,
        mcqs: mcqRaw.map(toStudentPreSubmitMcqDto),
      };
    },

    async gradeCareerQuiz(rawCareerSlug, body) {
      const evaluation = await requireEligibleCareerBySlug(rawCareerSlug);
      const { quizRevision: submittedQuizRevision, answers } =
        validateStudentGradeSubmission(body);

      // Single authoritative snapshot used for both revision comparison and grading
      const publishedMcqs = await interviewItemRepo.listPublishedMcqsByCareerId(
        evaluation.career._id,
      );
      const authoritativeRevision = computeQuizRevision(publishedMcqs);

      if (submittedQuizRevision !== authoritativeRevision) {
        throw new AppError(
          409,
          'QUIZ_REVISION_CONFLICT',
          'Interview questions have changed since this quiz was loaded. Please reload the updated questions before submitting.',
        );
      }

      if (publishedMcqs.length === 0) {
        if (answers.length > 0) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Submitted answers reference unknown or unpublished questions',
          );
        }

        return {
          career: {
            id: String(evaluation.career._id),
            slug: evaluation.career.slug,
            title: evaluation.career.title,
          },
          quizRevision: authoritativeRevision,
          totalQuestions: 0,
          correctCount: 0,
          incorrectCount: 0,
          percentage: 0,
          results: [],
        };
      }

      const mcqById = new Map(publishedMcqs.map((item) => [String(item._id), item]));
      const submittedIndexById = new Map();

      for (const answer of answers) {
        const question = mcqById.get(answer.questionId);
        if (!question) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Submitted answers include an unknown, unpublished, or cross-career question',
          );
        }
        if (answer.selectedOptionIndex >= question.options.length) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Selected option index is out of range for the target question',
          );
        }
        submittedIndexById.set(answer.questionId, answer.selectedOptionIndex);
      }

      if (submittedIndexById.size !== publishedMcqs.length) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'All published MCQ questions must be answered before submitting',
        );
      }

      let correctCount = 0;
      const results = publishedMcqs.map((mcq) => {
        const questionId = String(mcq._id);
        const selectedOptionIndex = submittedIndexById.get(questionId);
        const isCorrect = selectedOptionIndex === mcq.correctOptionIndex;
        if (isCorrect) {
          correctCount += 1;
        }

        return {
          questionId,
          question: mcq.question,
          selectedOptionIndex,
          selectedAnswer: mcq.options[selectedOptionIndex],
          correctOptionIndex: mcq.correctOptionIndex,
          correctAnswer: mcq.options[mcq.correctOptionIndex],
          isCorrect,
          explanation: mcq.explanation ?? null,
        };
      });

      const totalQuestions = publishedMcqs.length;
      const incorrectCount = totalQuestions - correctCount;
      const percentage = Math.round((correctCount / totalQuestions) * 100);

      return {
        career: {
          id: String(evaluation.career._id),
          slug: evaluation.career.slug,
          title: evaluation.career.title,
        },
        quizRevision: authoritativeRevision,
        totalQuestions,
        correctCount,
        incorrectCount,
        percentage,
        results,
      };
    },
  };
}
