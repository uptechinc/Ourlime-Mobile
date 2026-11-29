export const QUIZ_QUESTION_BANK_LIMIT = 25;

export type BankQuestion = {
  id: string;
  title: string;
  type: 'mcq' | 'tf' | 'short';
  options: string[];
  correctIndex?: number;
  points: number;
};

export type QuizQuestionBankInput = { courseId: string } & (
  { action: 'question_bank_list' }
  | { action: 'question_bank_save'; question: BankQuestion }
  | { action: 'question_bank_remove'; questionId: string }
);

export type QuizQuestionBank = { questions: BankQuestion[] };
