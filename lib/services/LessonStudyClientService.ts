import { getFunctions } from 'firebase/functions';
import { app } from '@/lib/firebaseConfig';
import { httpsCallable } from 'firebase/functions';
import type { LessonStudyInput, LessonStudyItem, LessonStudyPage } from '@/lib/types/lessonStudy';

export class LessonStudyClientService {
  private static instance: LessonStudyClientService;

  public static getInstance(): LessonStudyClientService {
    return this.instance ??= new LessonStudyClientService();
  }

  private constructor() {}

  private async request<TResult>(input: LessonStudyInput): Promise<TResult> {
    const response = await httpsCallable<LessonStudyInput, TResult>(getFunctions(app), 'manageLearning')(input);
    return response.data;
  }

  public getItem(courseId: string, lessonId: string): Promise<LessonStudyItem> {
    return this.request({ action: 'study_get', courseId, lessonId });
  }

  public saveItem(item: LessonStudyItem, note: string, bookmarked: boolean): Promise<LessonStudyItem> {
    return this.request({ action: 'study_save', courseId: item.courseId, lessonId: item.lessonId, expectedRevision: item.revision, note, bookmarked });
  }

  public getLibrary(cursor?: string): Promise<LessonStudyPage> {
    return this.request({ action: 'study_list', ...(cursor ? { cursor } : {}) });
  }

  public removeItem(item: LessonStudyItem): Promise<{ removed: true }> {
    return this.request({ action: 'study_remove', lessonId: item.lessonId, expectedRevision: item.revision });
  }
}

export const lessonStudyClient = LessonStudyClientService.getInstance();
