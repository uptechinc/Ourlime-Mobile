import { useEffect, useState } from 'react';
import { quizSubmissionMessage, quizSubmissionStatus, type QuizSubmissionWindow } from '@/lib/utils/quizSubmissionWindow';

export function useQuizSubmissionWindow(window?: QuizSubmissionWindow) {
  const [now, setNow] = useState(Date.now);
  const opensAt = window?.opensAt;
  const closesAt = window?.closesAt;
  useEffect(() => {
    if (opensAt == null && closesAt == null) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      const current = Date.now();
      setNow(current);
      const boundary = opensAt != null && opensAt > current ? opensAt : closesAt;
      if (boundary != null && boundary > current) timer = setTimeout(update, Math.min(boundary - current, 2_147_483_647));
    };
    update();
    return () => clearTimeout(timer);
  }, [opensAt, closesAt]);

  return { status: quizSubmissionStatus(window, now), message: quizSubmissionMessage(window, now) };
}
