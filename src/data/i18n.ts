import type { NavSection, SupportedLanguage } from '../types/app';

export const NAV_LABELS: Record<NavSection, { en: string; ta: string }> = {
  overview: { en: 'Dashboard', ta: 'முகப்பு' },
  tutor: { en: 'AI Tutor', ta: 'AI ஆசிரியர்' },
  planner: { en: 'Study Planner', ta: 'படிப்பு திட்டம்' },
  reminders: { en: 'Manage Reminders', ta: 'நினைவூட்டல்கள்' },
  library: { en: 'PDF Library', ta: 'PDF நூலகம்' },
  pyq: { en: 'PYQ Analyzer', ta: 'வினாத்தாள் பகுப்பாய்வு' },
  evaluator: { en: 'Answer Evaluator', ta: 'விடை மதிப்பீட்டாளர்' },
  youtube: { en: 'YouTube Assistant', ta: 'YouTube உதவியாளர்' },
  image: { en: 'Image-to-Learning', ta: 'படக் கற்றல்' },
  mindmap: { en: 'Mind Maps', ta: 'மன வரைபடம்' },
  audio: { en: 'Audio-to-Notes', ta: 'ஆடியோ குறிப்புகள்' },
  subjects: { en: 'Explore Subjects', ta: 'பாடங்கள்' },
  quizzes: { en: 'Adaptive Quizzes', ta: 'வினாடி வினா' },
  flashcards: { en: 'Flashcards', ta: 'நினைவு அட்டைகள்' },
  analytics: { en: 'Weakness Detector', ta: 'பலவீன பகுப்பாய்வு' },
  daily: { en: 'Daily Challenge', ta: 'தினசரி சவால்' },
  social: { en: 'Study Groups', ta: 'கற்றல் குழுக்கள்' },
  leaderboard: { en: 'Leaderboard', ta: 'தரவரிசை' },
  profile: { en: 'Profile', ta: 'சுயவிவரம்' },
  settings: { en: 'Settings', ta: 'அமைப்புகள்' },
};

export function navLabel(id: NavSection, language: SupportedLanguage): string {
  const entry = NAV_LABELS[id];
  return language === 'Tamil' ? entry.ta : entry.en;
}

export const UI_TEXT = {
  welcomeBack: { en: 'Welcome back', ta: 'மீண்டும் வருக' },
  heroTitle: { en: 'Your complete AI learning workspace', ta: 'உங்கள் முழுமையான AI கற்றல் தளம்' },
  todayGoal: { en: 'Daily Study Goal', ta: 'தினசரி படிப்பு இலக்கு' },
  todaySchedule: { en: "Today's Study Schedule", ta: 'இன்றைய படிப்பு அட்டவணை' },
  totalStudyHours: { en: 'Total Study Hours', ta: 'மொத்த படிப்பு நேரம்' },
  completedTasks: { en: 'Completed Lessons', ta: 'முடித்த பாடங்கள்' },
  strongTopics: { en: 'Strong Topics', ta: 'வலுவான தலைப்புகள்' },
  weakTopics: { en: 'Topics to Revise', ta: 'திருப்ப வேண்டிய தலைப்புகள்' },
  recommendedNext: { en: 'Recommended Next Activities', ta: 'அடுத்த பரிந்துரைகள்' },
  signInToSync: { en: 'Sign in to sync across devices', ta: 'சேமிக்க உள்நுழையவும்' },
};

export function uiStr(key: keyof typeof UI_TEXT, language: SupportedLanguage): string {
  return language === 'Tamil' ? UI_TEXT[key].ta : UI_TEXT[key].en;
}
