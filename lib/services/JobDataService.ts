import { settleAll } from '@/lib/utils/settleAll';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';
import { deleteObject, ref } from 'firebase/storage';
import { auth, db, storage } from '@/lib/firebaseConfig';
import { appServerService } from './AppServerService';
import {
  canApplicantWithdraw, canEmployerChangeApplicationStatus, getDraftProblems, getJobsBlockMessage, hasUnansweredQuestion, pickLatestInterviews,
  readJobMilliseconds, resolveJobAction, type ApplicantInterview, type JobStateAction,
} from '@/lib/job/JobRules';
import { readJobCompany, screeningQuestionId, type JobsActivity } from '@/lib/job/jobListing';
import { firestoreBatchReadService } from '@/lib/services/FirestoreBatchReadService';

export type JobAnswerValue = string | string[];
export type JobApplicationSubmission = {
  jobId: string;
  jobType: 'professional' | 'quickTask';
  coverLetter?: string;
  resumeUrl?: string;
  portfolioLink?: string;
  answers?: { [questionId: string]: JobAnswerValue };
};
export type JobAuditInput = { jobId: string; applicationId?: string; action: string; details: string; previousValue?: string; newValue?: string };
export type JobInterviewInput = {
  applicationId: string;
  jobId: string;
  applicantId: string;
  applicantName: string;
  jobTitle: string;
  scheduledAt: string;
  duration: number;
  type: 'video' | 'phone' | 'in-person';
  location?: string;
  notes?: string;
  /** The poster's own time zone (IANA name), so the email can show the time they picked. */
  timeZone?: string;
};
/** Listing details the website stores on basic_info (JobsServerService.createJob). */
export type JobListingDetailsInput = {
  currency: string;
  paymentPeriod: string;
  contactPreference: string;
  employmentType: string;
  experienceLevel: string;
  /** null keeps the job open until it is closed by hand. */
  closingDate: Date | null;
};
export type JobQuestionAnswerType = 'input' | 'single' | 'multiple' | 'checkbox' | 'dropdown';
/** A screening question; an empty id is a new question. */
export type JobQuestionUpdate = { id: string; question: string; answerType: JobQuestionAnswerType; options: string[] };
export type JobUpdateInput = {
  title: string;
  description: string;
  category: string;
  priceRange: { from: number; to: number };
  location: { type: string; address: string; city: string; country: string };
  skills: string[];
  requirements: string[];
  qualifications: string[];
  /** Responsibilities of a professional job. Left out for quick tasks, which keep theirs in category_specific. */
  deliverables?: string[];
  listing: JobListingDetailsInput;
  category_specific: DocumentData;
  questions: JobQuestionUpdate[];
};
export type EmployerApplicationStatus = 'pending' | 'reviewing' | 'accepted' | 'rejected' | 'withdrawn' | 'interviewing' | 'offer';

const APPLICANT_DISCLAIMER_VERSION = '1.0';
const JOB_POSTER_DISCLAIMER_VERSION = '1.0';
const JOBS_POLICY_VERSION = '1.0';
const SUPPORTED_JOB_TYPES = new Set(['professional', 'quickTask']);
const EMPLOYER_STATUSES = new Set<string>(['pending', 'reviewing', 'accepted', 'rejected', 'withdrawn', 'interviewing', 'offer']);
/** basic_info keys the website writes for a listing; jobs the app posted before kept them in category_specific. */
const JOB_LISTING_FIELDS = ['currency', 'paymentPeriod', 'contactPreference', 'employmentType', 'experienceLevel', 'educationRequirement', 'closingDate'] as const;
const readObject = (value: unknown): DocumentData => (value && typeof value === 'object' && !Array.isArray(value) ? value as DocumentData : {});

const readString = (value: unknown): string => (typeof value === 'string' ? value : '');

/**
 * Jobs for the app, reading and writing Firestore directly with the same logic as the website's /api/jobs/* routes.
 * New-application, withdrawal and listing-change emails go through the app's own functions (sendJobNotificationEmail,
 * sendJobWithdrawnEmail). Status changes, interviews and review results are announced by the server on its own.
 */
export class JobDataService {
  private static instance: JobDataService;

  private constructor() {}

  public static getInstance(): JobDataService {
    if (!JobDataService.instance) JobDataService.instance = new JobDataService();
    return JobDataService.instance;
  }

  private requireUserId(): string {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('You must be signed in to use Jobs.');
    return userId;
  }

  /** Web JobsAuthorizationService.requireVerifiedUser. */
  private async requireVerifiedUser(activity: JobsActivity): Promise<{ userId: string; identityVerificationStatus: string }> {
    const userId = this.requireUserId();
    const user = (await getDoc(doc(db, 'users', userId))).data() ?? {};
    const status = readString(user.identityVerificationStatus) || readString(user.verificationStatus);
    const identityVerificationStatus = ['pending', 'verified', 'rejected', 'expired'].includes(status) ? status : 'not_started';
    if (identityVerificationStatus !== 'verified') throw new Error(`Identity verification is required before ${activity === 'posting' ? 'posting a job' : 'applying for jobs'}.`);
    const blockMessage = getJobsBlockMessage(user, activity, Date.now());
    if (blockMessage) throw new Error(blockMessage);
    return { userId, identityVerificationStatus };
  }

  private async requireOwnedJob(jobId: string, userId: string): Promise<DocumentData> {
    const job = await getDoc(doc(db, 'jobs', jobId));
    if (!job.exists()) throw new Error('Job not found');
    if (job.data().basic_info?.userId !== userId) throw new Error('You do not have permission to manage this job');
    return job.data();
  }

  // ── Applicant side (web /api/jobs/applications, /applications/my-applications) ──

  public async submitApplication(input: JobApplicationSubmission): Promise<string> {
    const user = await this.requireVerifiedUser('applying');
    if (!input.jobId || !SUPPORTED_JOB_TYPES.has(input.jobType)) throw new Error('A valid Professional Job or Quick Task is required.');
    const jobRef = doc(db, 'jobs', input.jobId);
    const applicationRef = doc(db, 'jobApplications', `${input.jobId}_${user.userId}`);
    // The read rule checks the stored application's applicant, so a missing application can't be read directly:
    // look for an earlier one with the applicant query instead. A duplicate write would also be refused by the rules.
    const earlierApplications = await getDocs(query(collection(db, 'jobApplications'), where('basic_info.userId', '==', user.userId), where('basic_info.jobId', '==', input.jobId), limit(1)))
      .catch(() => getDocs(query(collection(db, 'jobApplications'), where('basic_info.userId', '==', user.userId))).then((snapshot) => ({ empty: !snapshot.docs.some((application) => application.data().basic_info?.jobId === input.jobId) })));
    if (!earlierApplications.empty) throw new Error('You have already applied for this job.');
    const questions = await getDocs(collection(db, 'jobs', input.jobId, 'questions'));
    if (hasUnansweredQuestion(questions.docs.map((question) => question.id), input.answers)) throw new Error('Answer every screening question.');
    await runTransaction(db, async (transaction) => {
      const job = await transaction.get(jobRef);
      if (!job.exists()) throw new Error('This job listing no longer exists.');
      const basicInfo = job.data().basic_info ?? {};
      if (basicInfo.status !== 'published') throw new Error('This job is not accepting applications.');
      if (!SUPPORTED_JOB_TYPES.has(readString(basicInfo.type))) throw new Error('This job type is not supported.');
      if (basicInfo.userId === user.userId) throw new Error('You cannot apply to your own job listing.');
      const deadline = readJobMilliseconds(basicInfo.deadline ?? basicInfo.closingDate ?? job.data().category_specific?.closingDate);
      if (deadline !== null && deadline < Date.now()) throw new Error('This job listing has expired.');
      transaction.set(applicationRef, {
        basic_info: { userId: user.userId, jobId: input.jobId, jobType: input.jobType, status: 'pending', createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
        details: { coverLetter: input.coverLetter?.trim() || null, resumeUrl: input.resumeUrl || null, ...(input.portfolioLink ? { portfolioLink: input.portfolioLink } : {}) },
        answers: input.answers ?? {},
        category_specific: {},
        disclaimerAcknowledgment: {
          userId: user.userId,
          jobId: input.jobId,
          disclaimerVersion: APPLICANT_DISCLAIMER_VERSION,
          policyVersion: JOBS_POLICY_VERSION,
          acceptedAt: serverTimestamp(),
          identityVerificationStatus: user.identityVerificationStatus,
        },
      });
    });
    // Website /api/jobs/email: tell the employer about the new application. The email never blocks applying.
    void appServerService.call('sendJobNotificationEmail', { kind: 'applicationReceived', applicationId: applicationRef.id })
      .catch((error: unknown) => console.error('[JobDataService.submitApplication] Error: new application email', error));
    return applicationRef.id;
  }

  public async fetchMyApplications(): Promise<DocumentData[]> {
    const userId = this.requireUserId();
    const [snapshot, interviews] = await Promise.all([
      getDocs(query(collection(db, 'jobApplications'), where('basic_info.userId', '==', userId))),
      this.fetchMyInterviews(userId),
    ]);
    const applications = await Promise.all(snapshot.docs.map(async (application) => {
      const jobId = readString(application.data().basic_info?.jobId);
      const job = jobId ? (await getDoc(doc(db, 'jobs', jobId)).catch(() => null))?.data() : undefined;
      return { id: application.id, data: application.data(), jobId, job, companyName: readJobCompany(job?.category_specific).name, posterId: readString(job?.basic_info?.userId) };
    }));
    // The poster's name stands in for the company on jobs without one, as on most quick tasks.
    const posterIds = applications.filter(({ companyName }) => !companyName).map(({ posterId }) => posterId).filter(Boolean);
    const posters = await firestoreBatchReadService.getDocumentsByIds('users', posterIds).catch((error: unknown) => {
      console.error('[JobDataService.fetchMyApplications] Error: posters', error);
      return new Map<string, DocumentData>();
    });
    return applications.map(({ id, data, jobId, job, companyName, posterId }) => {
      const poster = posters.get(posterId);
      return {
        id,
        jobId,
        jobTitle: readString(job?.basic_info?.title),
        jobCategory: readString(job?.basic_info?.category),
        employerName: companyName || `${readString(poster?.firstName)} ${readString(poster?.lastName)}`.trim() || readString(poster?.userName),
        status: readString(data.basic_info?.status) || 'pending',
        jobType: readString(data.basic_info?.jobType),
        createdAt: data.basic_info?.createdAt,
        updatedAt: data.basic_info?.updatedAt,
        coverLetter: readString(data.details?.coverLetter),
        resumeUrl: readString(data.details?.resumeUrl),
        interview: interviews.get(id) ?? null,
      };
    });
  }

  /** The interview to show per application. Filtered here, so the query needs no composite index. */
  private async fetchMyInterviews(userId: string): Promise<Map<string, ApplicantInterview>> {
    try {
      const snapshot = await getDocs(query(collection(db, 'jobInterviews'), where('applicantId', '==', userId)));
      return pickLatestInterviews(snapshot.docs.map((interview) => interview.data()));
    } catch (error: unknown) {
      console.error('[JobDataService.fetchMyInterviews] Error:', error);
      return new Map();
    }
  }

  public async withdrawApplication(applicationId: string): Promise<void> {
    const userId = this.requireUserId();
    const applicationRef = doc(db, 'jobApplications', applicationId);
    const application = await getDoc(applicationRef);
    if (!application.exists()) throw new Error('Application not found.');
    const currentStatus = readString(application.data().basic_info?.status);
    if (application.data().basic_info?.userId !== userId) throw new Error('You are not authorized to withdraw this application.');
    if (!canApplicantWithdraw(currentStatus)) {
      throw new Error(`This application cannot be withdrawn because its current status is "${currentStatus}". Only pending or reviewing applications can be withdrawn.`);
    }
    await updateDoc(applicationRef, { 'basic_info.status': 'withdrawn', 'basic_info.updatedAt': Timestamp.now() });
    await this.logAudit({ jobId: readString(application.data().basic_info?.jobId), applicationId, action: 'application_withdrawn', details: 'Applicant withdrew their application', previousValue: currentStatus, newValue: 'withdrawn' }, userId).catch(() => undefined);
    void appServerService.call('sendJobWithdrawnEmail', { applicationId }).catch(() => undefined);
  }

  // ── Employer side (web /api/jobs, /jobs/delete, /jobs/myJobs/*) ──

  /** Web MyJobsManageJobsService.fetchUserJobsWithQuestions. */
  public async fetchMyJobs(): Promise<DocumentData[]> {
    const userId = this.requireUserId();
    const jobs = await getDocs(query(collection(db, 'jobs'), where('basic_info.userId', '==', userId), orderBy('basic_info.createdAt', 'desc')))
      .catch(() => getDocs(query(collection(db, 'jobs'), where('basic_info.userId', '==', userId))));
    return Promise.all(jobs.docs.map(async (job) => {
      const [questions, applications] = await Promise.all([
        getDocs(collection(db, 'jobs', job.id, 'questions')).then((snapshot) => snapshot.docs.map((question) => ({ id: question.id, ...question.data() }))).catch(() => []),
        getDocs(query(collection(db, 'jobApplications'), where('basic_info.jobId', '==', job.id)))
          .then((snapshot) => Promise.all(snapshot.docs.map((application) => this.withApplicant(application.id, application.data()))))
          .catch(() => []),
      ]);
      return { id: job.id, ...job.data(), questions, applications };
    }));
  }

  private async withApplicant(applicationId: string, application: DocumentData): Promise<DocumentData> {
    const applicantId = readString(application.basic_info?.userId);
    if (!applicantId) return { id: applicationId, ...application, applicant: { userId: 'unknown', name: 'Anonymous', email: '', imageUrl: '', education: [], workExperience: [] } };
    const [user, selections, education, workExperience] = await Promise.all([
      getDoc(doc(db, 'users', applicantId)).catch(() => null),
      getDocs(query(collection(db, 'profileImageSetAs'), where('userId', '==', applicantId))).catch(() => null),
      getDocs(collection(db, 'users', applicantId, 'education')).then((snapshot) => snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))).catch(() => []),
      getDocs(collection(db, 'users', applicantId, 'workExperience')).then((snapshot) => snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))).catch(() => []),
    ]);
    const userData = user?.data() ?? {};
    // Preferred image: jobApplyProfile, then jobProfile, then profile.
    let imageId = '';
    for (const selection of selections?.docs ?? []) {
      const data = selection.data();
      if (data.setAs === 'jobApplyProfile') { imageId = readString(data.profileImageId); break; }
      if (data.setAs === 'jobProfile') imageId = readString(data.profileImageId);
      else if (data.setAs === 'profile' && !imageId) imageId = readString(data.profileImageId);
    }
    const image = imageId ? await getDoc(doc(db, 'profileImages', imageId)).catch(() => null) : null;
    return {
      id: applicationId,
      ...application,
      applicant: {
        userId: applicantId,
        name: `${readString(userData.firstName)} ${readString(userData.lastName)}`.trim() || readString(userData.userName) || 'Anonymous',
        // Emails are private (users/{uid}/private/profile); employers reach applicants through messages.
        email: '',
        imageUrl: readString(image?.data()?.imageURL),
        verificationStatus: readString(userData.identityVerificationStatus) || readString(userData.verificationStatus),
        education,
        workExperience,
      },
    };
  }

  /** Makes a poster's status change and returns the stored status ('pending_review' when an administrator has to check the job first). */
  public async setJobState(jobId: string, action: JobStateAction): Promise<string> {
    const job = await this.requireOwnedJob(jobId, this.requireUserId());
    const status = resolveJobAction(readObject(job.basic_info), action);
    if (!status) throw new Error('This listing has changed. Pull down to refresh, then try again.');
    const statusUpdate = { 'basic_info.status': status, 'basic_info.updatedAt': serverTimestamp() };
    if (action !== 'publish') {
      // Members blocked from posting can still take listings down, but not put them back up.
      if (status === 'published' || status === 'pending_review') await this.requirePostingAllowed();
      await updateDoc(doc(db, 'jobs', jobId), statusUpdate);
      return status;
    }
    const { userId, identityVerificationStatus } = await this.requireVerifiedUser('posting');
    const problems = getDraftProblems(job, Date.now());
    if (problems.length > 0) throw new Error(problems.join(' '));
    // Publishing accepts the poster disclaimer, stored as JobsService.createJob stores it.
    await updateDoc(doc(db, 'jobs', jobId), {
      ...statusUpdate,
      disclaimerAcknowledgment: {
        userId,
        disclaimerVersion: JOB_POSTER_DISCLAIMER_VERSION,
        policyVersion: JOBS_POLICY_VERSION,
        acceptedAt: serverTimestamp(),
        identityVerificationStatus,
      },
    });
    return status;
  }

  private async requirePostingAllowed(): Promise<void> {
    const user = (await getDoc(doc(db, 'users', this.requireUserId()))).data();
    const blockMessage = getJobsBlockMessage(user, 'posting', Date.now());
    if (blockMessage) throw new Error(blockMessage);
  }

  /**
   * Saves the job editor in the shape the website writes: listing details on basic_info (moving any the app used to
   * keep in category_specific), the rest of category_specific merged, and the screening questions updated in place
   * so applicants' answers, which are keyed by question id, stay attached to their questions.
   */
  public async updateJob(jobId: string, input: JobUpdateInput): Promise<void> {
    const { userId } = await this.requireVerifiedUser('posting');
    const job = await this.requireOwnedJob(jobId, userId);
    const basicInfo = readObject(job.basic_info);
    const legacyDetails = readObject(job.category_specific);
    const listingUpdate: DocumentData = {};
    JOB_LISTING_FIELDS.forEach((field) => { listingUpdate[`basic_info.${field}`] = basicInfo[field] ?? legacyDetails[field] ?? null; });
    listingUpdate['basic_info.currency'] = input.listing.currency || 'USD';
    listingUpdate['basic_info.paymentPeriod'] = input.listing.paymentPeriod || 'fixed';
    listingUpdate['basic_info.contactPreference'] = input.listing.contactPreference || 'in_app';
    listingUpdate['basic_info.employmentType'] = input.listing.employmentType || null;
    listingUpdate['basic_info.experienceLevel'] = input.listing.experienceLevel || null;
    listingUpdate['basic_info.closingDate'] = input.listing.closingDate ? Timestamp.fromDate(input.listing.closingDate) : null;
    // A disclaimer acceptance the app stored in category_specific moves to the top level, where the website keeps it.
    const legacyAcknowledgment = readObject(legacyDetails.disclaimerAcknowledgment);
    const shouldMoveAcknowledgment = !job.disclaimerAcknowledgment && Object.keys(legacyAcknowledgment).length > 0;
    await updateDoc(doc(db, 'jobs', jobId), {
      'basic_info.title': input.title,
      'basic_info.description': input.description,
      'basic_info.category': input.category,
      'basic_info.updatedAt': Timestamp.now(),
      'basic_info.priceRange': input.priceRange,
      'basic_info.location': input.location,
      ...listingUpdate,
      'details.skills': input.skills,
      'details.requirements': input.requirements,
      'details.qualifications': input.qualifications,
      ...(input.deliverables ? { 'details.deliverables': input.deliverables } : {}),
      category_specific: this.mergeCategorySpecific(legacyDetails, input.category_specific),
      ...(shouldMoveAcknowledgment ? { disclaimerAcknowledgment: legacyAcknowledgment } : {}),
    });
    await this.saveQuestions(jobId, input.questions);
  }

  /** Updates kept questions in place, adds new ones and deletes the ones the poster removed. */
  private async saveQuestions(jobId: string, questions: JobQuestionUpdate[]): Promise<void> {
    const questionsCollection = collection(db, 'jobs', jobId, 'questions');
    const createdAt = Date.now();
    const existing = await getDocs(questionsCollection);
    const kept = questions.filter((question) => question.question.trim());
    const keptIds = new Set(kept.map((question) => question.id).filter(Boolean));
    const existingIds = new Set(existing.docs.map((questionDocument) => questionDocument.id));
    const toRecord = (question: JobQuestionUpdate): DocumentData => ({
      question: question.question.trim(),
      type: question.answerType,
      options: question.answerType !== 'input' ? question.options.map((option) => option.trim()).filter(Boolean) : [],
    });
    await Promise.all([
      ...existing.docs.filter((questionDocument) => !keptIds.has(questionDocument.id)).map((questionDocument) => deleteDoc(questionDocument.ref)),
      ...kept.map((question, index) => (question.id && existingIds.has(question.id)
        ? setDoc(doc(questionsCollection, question.id), toRecord(question))
        : setDoc(doc(questionsCollection, screeningQuestionId(createdAt, index)), toRecord(question)))),
    ]);
  }

  /**
   * The editor only knows the summary fields (company name, industry, size, urgency, duration, complexity); keep the
   * rest of the listing's details (company profile, deliverables, payment terms, ...) and update the company profile
   * the website's forms store under companyDetails / company.
   */
  private mergeCategorySpecific(existing: DocumentData, edited: DocumentData): DocumentData {
    const merged: DocumentData = { ...existing, ...edited };
    // Listing details and the disclaimer acceptance live outside category_specific (see updateJob).
    [...JOB_LISTING_FIELDS, 'disclaimerAcknowledgment'].forEach((field) => { delete merged[field]; });
    (['companyDetails', 'company'] as const).forEach((key) => {
      const profile = existing[key];
      if (!profile || typeof profile !== 'object') return;
      merged[key] = { ...profile, ...(edited.name ? { name: edited.name } : {}), ...(edited.industry ? { industry: edited.industry } : {}), ...(edited.size ? { size: edited.size } : {}) };
    });
    return merged;
  }

  /** Web JobsService.deleteJobWithCleanup: applications become job_withdrawn and lose their resume files. */
  public async deleteJob(jobId: string): Promise<void> {
    const userId = this.requireUserId();
    await this.requireOwnedJob(jobId, userId);
    const applications = await getDocs(query(collection(db, 'jobApplications'), where('basic_info.jobId', '==', jobId)));
    await Promise.all(applications.docs.map(async (application) => {
      await updateDoc(application.ref, { 'basic_info.status': 'job_withdrawn', 'basic_info.updatedAt': Timestamp.now() }).catch(() => undefined);
      const resumeUrl = readString(application.data().details?.resumeUrl);
      if (resumeUrl) await deleteObject(ref(storage, resumeUrl)).catch(() => undefined);
    }));
    const questions = await getDocs(collection(db, 'jobs', jobId, 'questions'));
    await Promise.all(questions.docs.map((question) => deleteDoc(question.ref)));
    await deleteDoc(doc(db, 'jobs', jobId));
  }

  /** Employer status change with the website's transition rules and audit entry. */
  public async updateApplicationStatus(applicationId: string, status: EmployerApplicationStatus): Promise<void> {
    const userId = this.requireUserId();
    if (!EMPLOYER_STATUSES.has(status)) throw new Error('Invalid application status.');
    const applicationRef = doc(db, 'jobApplications', applicationId);
    const application = await getDoc(applicationRef);
    if (!application.exists()) throw new Error('Application not found');
    const jobId = readString(application.data().basic_info?.jobId);
    if (!jobId) throw new Error('Application has no associated job');
    await this.requireOwnedJob(jobId, userId).catch(() => { throw new Error('You are not authorized to change this application status'); });
    const previousStatus = readString(application.data().basic_info?.status);
    if (!canEmployerChangeApplicationStatus(previousStatus, status)) throw new Error(`Cannot transition from "${previousStatus}" to "${status}"`);
    await updateDoc(applicationRef, { 'basic_info.status': status, 'basic_info.updatedAt': Timestamp.now() });
    await this.logAudit({ jobId, applicationId, action: `application_${status}`, details: `Application status changed from ${previousStatus} to ${status} by employer`, previousValue: previousStatus, newValue: status }, userId).catch(() => undefined);
  }

  public async bulkUpdateApplications(jobId: string, applicationIds: string[], status: EmployerApplicationStatus): Promise<{ succeeded: number; failed: number }> {
    const userId = this.requireUserId();
    if (applicationIds.length === 0) throw new Error('Application IDs array is required');
    if (!EMPLOYER_STATUSES.has(status)) throw new Error('Invalid application status.');
    await this.requireOwnedJob(jobId, userId);
    const results = await settleAll(applicationIds.map(async (applicationId) => {
      const applicationRef = doc(db, 'jobApplications', applicationId);
      const application = await getDoc(applicationRef);
      if (application.data()?.basic_info?.jobId !== jobId) throw new Error('Application does not belong to this job');
      // The same transition rules as a single status change: a withdrawn or final application is skipped, and one
      // already in that status is left as it is.
      const previousStatus: unknown = application.data()?.basic_info?.status;
      if (previousStatus === status) return;
      if (!canEmployerChangeApplicationStatus(previousStatus, status)) throw new Error('This application cannot move to that status');
      await updateDoc(applicationRef, { 'basic_info.status': status, 'basic_info.updatedAt': Timestamp.now() });
    }));
    return { succeeded: results.filter((result) => result.status === 'fulfilled').length, failed: results.filter((result) => result.status === 'rejected').length };
  }

  public async scheduleInterview(input: JobInterviewInput): Promise<string> {
    const employerId = this.requireUserId();
    if (!input.applicationId || !input.jobId || !input.applicantId || !input.scheduledAt) throw new Error('Missing required fields');
    await this.requireOwnedJob(input.jobId, employerId);
    const interview = await addDoc(collection(db, 'jobInterviews'), {
      applicationId: input.applicationId,
      jobId: input.jobId,
      employerId,
      applicantId: input.applicantId,
      applicantName: input.applicantName || '',
      jobTitle: input.jobTitle || '',
      scheduledAt: Timestamp.fromDate(new Date(input.scheduledAt)),
      duration: input.duration || 30,
      type: input.type || 'video',
      ...(input.location ? { location: input.location } : {}),
      ...(input.notes ? { notes: input.notes } : {}),
      ...(input.timeZone ? { timeZone: input.timeZone } : {}),
      status: 'scheduled',
      createdAt: Timestamp.now(),
    });
    return interview.id;
  }

  public async listNotes(applicationId: string): Promise<DocumentData[]> {
    const snapshot = await getDocs(query(collection(db, 'jobEmployerNotes'), where('applicationId', '==', applicationId), orderBy('createdAt', 'desc')));
    return snapshot.docs.map((note) => ({ id: note.id, ...note.data() }));
  }

  public async addNote(jobId: string, applicationId: string, content: string): Promise<string> {
    const employerId = this.requireUserId();
    if (!jobId || !applicationId || !content) throw new Error('Missing required fields');
    const note = await addDoc(collection(db, 'jobEmployerNotes'), { jobId, applicationId, employerId, content, createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
    return note.id;
  }

  public async deleteNote(noteId: string): Promise<void> {
    await deleteDoc(doc(db, 'jobEmployerNotes', noteId));
  }

  public async logAudit(entry: JobAuditInput, employerId = this.requireUserId()): Promise<void> {
    if (!entry.jobId || !entry.action || !entry.details) throw new Error('Missing required fields');
    await addDoc(collection(db, 'jobAuditLog'), {
      jobId: entry.jobId,
      ...(entry.applicationId ? { applicationId: entry.applicationId } : {}),
      employerId,
      action: entry.action,
      details: entry.details,
      ...(entry.previousValue !== undefined ? { previousValue: entry.previousValue } : {}),
      ...(entry.newValue !== undefined ? { newValue: entry.newValue } : {}),
      createdAt: Timestamp.now(),
    });
  }

  public async listAuditHistory(jobId: string, maximumEntries: number): Promise<DocumentData[]> {
    const snapshot = await getDocs(query(collection(db, 'jobAuditLog'), where('jobId', '==', jobId), orderBy('createdAt', 'desc'), limit(maximumEntries)));
    return snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }));
  }
}

export const jobDataService = JobDataService.getInstance();
