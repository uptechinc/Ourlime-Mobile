/** An earlier action against the reported member (moderationHistory). */
export type ModerationHistoryItem = {
  id: string;
  action: string;
  reason: string;
  createdAtMs: number;
  expiresAtMs: number;
};

/** What was decided on this report (reports/{id}.actionTaken). */
export type ReportActionTaken = {
  action: string;
  reason: string;
  durationLabel: string;
  /** 0 when the action has no end. */
  expiresAtMs: number;
  takenAtMs: number;
  moderatorId: string;
};

export type ReportNotificationsSent = {
  inApp: { reporter: boolean; contentOwner: boolean };
  email: { reporter: boolean; contentOwner: boolean };
};

export type ReportLogLine = { id: string; atMs: number; text: string };

/** Records only administrators can read, so a part that fails to load is null rather than an error. */
export type ReportHistory = {
  reportCount: number | null;
  moderationHistory: ModerationHistoryItem[] | null;
  auditLog: ReportLogLine[] | null;
  emailLog: ReportLogLine[] | null;
};

/** One message saved with a chat or group report. */
export type ReportConversationEntry = {
  id: string;
  senderId: string;
  senderName: string;
  /** The name a message imported from WhatsApp was given; empty for ordinary messages. */
  claimedSenderName: string;
  message: string;
  type: string;
  fileName: string;
  atMs: number;
};
