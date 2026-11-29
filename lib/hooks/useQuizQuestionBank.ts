import { useEffect, useRef, useState } from 'react';
import { instructorService } from '@/lib/services/InstructorService';
import type { BankQuestion, QuizQuestionBank, QuizQuestionBankInput } from '@/lib/types/quizQuestionBank';

export function useQuizQuestionBank(courseId: string) {
  const [open, setOpen] = useState(false);
  const [bank, setBank] = useState<QuizQuestionBank | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [removeId, setRemoveId] = useState('');
  const requestRef = useRef(0);
  const busyRef = useRef(false);

  useEffect(() => () => { requestRef.current += 1; busyRef.current = false; }, []);

  const request = async (input: QuizQuestionBankInput) => {
    if (!courseId || busyRef.current) return;
    const generation = ++requestRef.current;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await instructorService.questionBank(input);
      if (generation !== requestRef.current) return;
      setBank(result);
      if (input.action === 'question_bank_save') setMessage('Question saved to your bank.');
      if (input.action === 'question_bank_remove') {
        setRemoveId('');
        setMessage('Question removed from your bank.');
      }
    } catch (cause: unknown) {
      if (generation !== requestRef.current) return;
      setBank(null);
      setError(cause instanceof Error ? cause.message : 'The question bank could not be updated.');
    } finally {
      if (generation === requestRef.current) {
        busyRef.current = false;
        setBusy(false);
      }
    }
  };

  const reload = () => void request({ action: 'question_bank_list', courseId });
  const toggle = () => {
    setOpen(!open);
    if (!open) reload();
  };
  const save = (question: BankQuestion) => {
    setOpen(true);
    void request({ action: 'question_bank_save', courseId, question });
  };
  const remove = (questionId: string) => void request({ action: 'question_bank_remove', courseId, questionId });
  return { open, bank, busy, error, message, removeId, setRemoveId, toggle, reload, save, remove };
}
