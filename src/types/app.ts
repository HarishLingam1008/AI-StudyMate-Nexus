export type NavSection =
  | 'overview'
  | 'tutor'
  | 'planner'
  | 'reminders'
  | 'library'
  | 'pyq'
  | 'evaluator'
  | 'youtube'
  | 'image'
  | 'mindmap'
  | 'audio'
  | 'subjects'
  | 'quizzes'
  | 'flashcards'
  | 'analytics'
  | 'daily'
  | 'social'
  | 'leaderboard'
  | 'profile'
  | 'settings';

export type SummaryMode =
  | 'Quick Summary'
  | 'Short Summary'
  | 'Detailed Summary'
  | 'Chapter-wise Summary'
  | 'Topic-wise Summary'
  | 'Exam Preparation Notes'
  | 'Important Points'
  | 'Key Definitions'
  | 'Advantages and Disadvantages'
  | 'Important Formulas'
  | 'Conclusion'
  | 'Revision Notes';

export const SUMMARY_MODES: SummaryMode[] = [
  'Quick Summary',
  'Short Summary',
  'Detailed Summary',
  'Chapter-wise Summary',
  'Topic-wise Summary',
  'Exam Preparation Notes',
  'Important Points',
  'Key Definitions',
  'Advantages and Disadvantages',
  'Important Formulas',
  'Conclusion',
  'Revision Notes',
];

export type SupportedLanguage = 'English' | 'Tamil' | 'Simple English';
export type DifficultyLevel = 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';
export type QuestionType = 'mcq' | 'true_false' | 'fill_blank' | 'match' | 'short_answer';
export type AnswerStyle = 'Simple' | 'Detailed' | 'Exam-oriented';
export type ThemePreference = 'light' | 'dark' | 'system';

export interface DocumentChunk {
  id: string;
  page: number;
  index: number;
  text: string;
  embedding?: number[];
}

export interface CitationSource {
  docTitle: string;
  page: number;
  excerpt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  style: AnswerStyle;
  sources: CitationSource[];
  createdAt: string;
}

export interface DocumentSummary {
  id: string;
  mode: SummaryMode;
  language: SupportedLanguage;
  content: string;
  sourcePages: number[];
  fallbackUsed?: boolean;
  cached?: boolean;
  createdAt: string;
}

export interface StudyDocument {
  id: string;
  docHash: string;
  title: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  chunkCount: number;
  hasOcr: boolean;
  previewText: string;
  chunks: DocumentChunk[];
  summaries: DocumentSummary[];
  messages: ChatMessage[];
  syncedToCloud: boolean;
  createdAt: string;
}

export interface QuizQuestion {
  id: string;
  type: QuestionType;
  question: string;
  options?: string[];
  matchPairs?: Array<{ left: string; right: string }>;
  correctAnswer: string;
  explanation: string;
  topic: string;
  subject?: string;
  difficulty?: DifficultyLevel;
}

export interface QuizAttempt {
  id: string;
  subject: string;
  topic: string;
  difficulty: DifficultyLevel;
  totalQuestions: number;
  correctCount: number;
  accuracy: number;
  xpEarned: number;
  durationSeconds: number;
  isDailyChallenge: boolean;
  challengeDate: string;
  createdAt: string;
}

export interface FlashcardItem {
  id: string;
  front: string;
  back: string;
  hint?: string;
  status: 'new' | 'learned' | 'revision';
}

export interface FlashcardSet {
  id: string;
  title: string;
  sourceType: 'subject' | 'document';
  learnedCount: number;
  cards: FlashcardItem[];
  createdAt: string;
  updatedAt: string;
}

export type ActivityType =
  | 'quiz'
  | 'document'
  | 'summary'
  | 'flashcard'
  | 'daily'
  | 'badge'
  | 'level'
  | 'tutor'
  | 'planner'
  | 'pyq'
  | 'evaluation'
  | 'youtube'
  | 'image'
  | 'mindmap'
  | 'audio'
  | 'social';

export interface ActivityLog {
  id: string;
  type: ActivityType;
  title: string;
  detail: string;
  xpEarned: number;
  createdAt: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  totalXp: number;
  weeklyXp: number;
  weekKey: string;
  level: number;
  streakDays: number;
  longestStreak: number;
  lastActiveDate: string;
  totalQuizzes: number;
  totalQuestions: number;
  correctAnswers: number;
  studyMinutes: number;
  dailyGoalMinutes?: number;
  dailyGoalXp?: number;
  leaderboardVisible: boolean;
  theme: ThemePreference;
  preferredLanguage: SupportedLanguage;
  notificationsEnabled: boolean;
  selectedSubjects: string[];
  badges: string[];
  createdAt: string;
  updatedAt: string;
}

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  level: number;
  totalXp: number;
  weeklyXp: number;
  accuracy: number;
  streakDays: number;
  totalQuizzes: number;
  visible: boolean;
}

export interface PendingAuthIntent {
  view: NavSection;
  docId?: string;
  pendingQuestion?: string;
}

// New platform feature interfaces
export interface TutorMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface TutorThread {
  id: string;
  title: string;
  subject: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  language: SupportedLanguage;
  messages: TutorMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface PlannerSubjectInput {
  name: string;
  topics: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  examDate: string;
}

export interface StudyTask {
  id: string;
  date: string;
  subject: string;
  topic: string;
  taskType: 'study' | 'revision' | 'practice';
  difficulty: 'Easy' | 'Medium' | 'Hard';
  priority: 'high' | 'medium' | 'low';
  durationMinutes: number;
  notes?: string;
  completed: boolean;
}

export interface StudyPlan {
  id: string;
  title: string;
  strategy: string;
  hoursPerDay: number;
  subjects: PlannerSubjectInput[];
  tasks: StudyTask[];
  reminderTime?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PyqQuestion {
  question: string;
  unit: string;
  topic: string;
  marks: string;
  paperLabels: string[];
  frequency: number;
}

export interface PyqTopicFreq {
  topic: string;
  unit: string;
  count: number;
  totalMarks?: string;
  importance: 'High' | 'Medium' | 'Standard';
}

export interface PyqPracticeQ {
  question: string;
  topic: string;
  marks: string;
  rationale: string;
}

export interface PyqAnalysis {
  id: string;
  subject: string;
  paperLabels: string[];
  overview: string;
  disclaimer: string;
  extractedQuestions: PyqQuestion[];
  topicFrequency: PyqTopicFreq[];
  practiceQuestions: PyqPracticeQ[];
  createdAt: string;
}

export interface AnswerEvaluation {
  id: string;
  subject: string;
  question: string;
  studentAnswer: string;
  maxMarks: 2 | 5 | 10 | 13;
  score: number;
  verdict: string;
  modelAnswer: string;
  missingPoints: string[];
  factualMistakes: string[];
  improvementTips: string[];
  breakdown: {
    correctness: number;
    relevance: number;
    completeness: number;
    clarity: number;
  };
  createdAt: string;
}

export interface MindMapNode {
  id: string;
  label: string;
  note?: string;
  children?: MindMapNode[];
}

export interface MindMapRecord {
  id: string;
  topic: string;
  sourceType: 'topic' | 'document';
  language: SupportedLanguage;
  root: MindMapNode;
  createdAt: string;
}

export interface AudioNoteRecord {
  id: string;
  title: string;
  transcript: string;
  summary: string;
  notes: string;
  concepts: string[];
  createdAt: string;
}

export interface StudyGroup {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  subject: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface GroupMessage {
  id: string;
  authorId: string;
  authorName: string;
  kind: 'discussion' | 'note' | 'resource' | 'quiz_challenge';
  title?: string;
  body: string;
  resourceUrl?: string;
  createdAt: string;
}

export interface CustomSubject {
  id: string;
  name: string;
  category: string;
  description: string;
  topics: string[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type ReminderCategory =
  | 'Study Session'
  | 'Exam Preparation'
  | 'Quiz Practice'
  | 'Revision'
  | 'Assignment'
  | 'Custom Reminder';

export type ReminderRepeat = 'none' | 'daily' | 'weekly' | 'monthly' | 'custom';

export interface StudyReminder {
  id: string;
  title: string;
  description: string;
  category: ReminderCategory;
  /** UTC ISO-8601 timestamp computed from the chosen Asia/Kolkata date & time. */
  scheduledAt: string;
  /** Date in Asia/Kolkata timezone (YYYY-MM-DD). */
  dateKey: string;
  /** Time in Asia/Kolkata timezone (HH:mm, 24-hour). */
  timeKey: string;
  repeat: ReminderRepeat;
  /** Interval in days when repeat === 'custom' (1..365). */
  customIntervalDays?: number;
  enabled: boolean;
  completed: boolean;
  /** Tracks the exact scheduledAt ISO string already notified to avoid duplicates. */
  lastNotifiedFor?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReminderDraft {
  openForm?: boolean;
  title?: string;
  timeKey?: string;
  editId?: string;
}

