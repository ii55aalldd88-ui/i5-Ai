export type ThemeId = 'marble_olive' | 'sage_forest' | 'palm_sand';

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  description: string;
  bg: string;
  swatch: string;
  isDark: boolean;
}

export const THEMES: ThemeMeta[] = [
  {
    id: 'marble_olive',
    name: 'مرمر وزيتوني',
    description: 'قراءة نهارية دافئة مستوحاة من الورق الفاخر والزيتون الهادئ.',
    bg: '#F6F3EC',
    swatch: '#556B2F',
    isDark: false,
  },
  {
    id: 'sage_forest',
    name: 'غابة مريمية هادئة',
    description: 'وضع ليلي مريح للعين بدرجات خضراء داكنة دافئة بلا أسود قاتم.',
    bg: '#16201B',
    swatch: '#7BB696',
    isDark: true,
  },
  {
    id: 'palm_sand',
    name: 'نسيم النخيل الرملي',
    description: 'درجات رملية ناعمة وأخضر نخيل داكن لتركيز طويل ومريح.',
    bg: '#F3EFE6',
    swatch: '#3D5A45',
    isDark: false,
  },
];

export type PreferredModelId =
  | 'auto'
  | 'gemini-2.5-flash'
  | 'gemini-2.5-pro'
  | 'gemini-2.5-flash-lite';

export interface AiPreferences {
  preferredModel: PreferredModelId;
  autoFallback: boolean;
}

export const AI_MODEL_OPTIONS: Array<{
  id: PreferredModelId;
  label: string;
  hint: string;
}> = [
  {
    id: 'auto',
    label: 'تلقائي ذكي (سلسلة احتياطية كاملة)',
    hint: 'يختار الأنسب لكل مهمة ويتبدّل تلقائياً عند تجاوز الحصة أو المهلة.',
  },
  {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash — متوازن وسريع',
    hint: 'مناسب للشرح والتلخيص والمحادثة اليومية وتفريغ الملفات.',
  },
  {
    id: 'gemini-2.5-pro',
    label: 'Gemini 2.5 Pro — عمق واستنباط عالٍ',
    hint: 'مناسب للاستنباطات العميقة وتدقيق التجميعات الفقهية الدقيقة.',
  },
  {
    id: 'gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash Lite — اقتصادي وسريع جداً',
    hint: 'خفيف التكلفة ومناسب للاستعلامات السريعة والاختبارات.',
  },
];

export type AppMode = 'study' | 'free' | 'settings';
export type StudyTab = 'telegram' | 'explanation' | 'links_slides' | 'quiz' | 'ask_me';

export type StageKey = 'explanation' | 'subtleties' | 'mental_links' | 'deductions' | 'slides';

export const STAGE_LABELS: Record<StageKey, string> = {
  explanation: 'الزبدة والمفاهيم',
  subtleties: 'الصغائر والدقائق',
  mental_links: 'الربط الذهني والفروقات',
  deductions: 'الاستنباطات الذكية',
  slides: 'العرض السريع',
};

export const STAGE_ORDER: StageKey[] = [
  'explanation',
  'subtleties',
  'mental_links',
  'deductions',
  'slides',
];

export type StageStatus = 'pending' | 'running' | 'done' | 'error';

export interface DefinitionItem {
  term: string;
  definition: string;
  constraint?: string;
}

export interface ConceptBranch {
  label: string;
  items: string[];
  note: string;
}

export interface ConceptMap {
  title: string;
  rootLabel: string;
  branches: ConceptBranch[];
}

export interface SubtletyItem {
  title: string;
  category: string;
  subtleDetail: string;
  whyExamTestsIt: string;
  contrastNote: string;
}

export interface ComparisonRow {
  issue: string;
  itemA: string;
  itemB: string;
  decisiveDifference: string;
}

export interface MemoryCode {
  title: string;
  codePhrase: string;
  howItWorks: string;
}

export interface McqCore {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  quickRule: string;
  trap?: string;
}

export interface DeductionItem {
  id: string;
  title: string;
  ruleOrigin: string;
  compoundDeduction: string;
  qiyasTrap: string;
  mcq: McqCore;
}

export interface SlideItem {
  number: number;
  kicker: string;
  title: string;
  bullets: string[];
  keyTakeaway: string;
  memoryHook: string;
}

export interface ChapterSourceMeta {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  kind: 'media' | 'pdf' | 'image' | 'text' | 'pasted';
  purged?: boolean;
  addedAt: number;
}

export interface Chapter {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  pinned?: boolean;
  rawContent: string;
  sources: ChapterSourceMeta[];
  mediaPurgedNotice?: boolean;
  stageStatus: Record<StageKey, StageStatus>;
  stageError?: Partial<Record<StageKey, string>>;
  coveredTopicsSummary: string;
  definitions: DefinitionItem[];
  conceptMaps: ConceptMap[];
  explanationMarkdown: string;
  subtleties: SubtletyItem[];
  comparisons: ComparisonRow[];
  memoryCodes: MemoryCode[];
  examAlerts: string[];
  deductions: DeductionItem[];
  slides: SlideItem[];
  extraQuestions: QuizQuestion[];
}

export type QuestionSourceType = 'tajmiat' | 'chapter' | 'telegram_library';

export interface QuizQuestion {
  id: string;
  topic: string;
  chapterId?: string;
  source: QuestionSourceType;
  sourceLabel?: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  quickRule: string;
  trap?: string;
  createdAt: number;
}

export interface PendingReviewQuestion {
  id: string;
  topic: string;
  sourceLabel?: string;
  question: string;
  options: string[];
  status: 'incomplete' | 'doubtful' | 'wrong_answer' | string;
  doubtReason: string;
  fiqhRuleNote: string;
  createdAt: number;
}

export interface MistakeRecord {
  id: string;
  questionId: string;
  topic: string;
  source: QuestionSourceType;
  question: string;
  options: string[];
  correctIndex: number;
  lastSelectedIndex: number;
  explanation: string;
  quickRule: string;
  trap?: string;
  wrongCount: number;
  lastWrongAt: number;
}

export interface TelegramBooklet {
  id: string;
  topic: string;
  topicKey: string;
  sourceLabel: string;
  summary: string;
  keyPoints: string[];
  definitions: Array<{ term: string; definition: string }>;
  markdown: string;
  updatedAt: number;
}

export interface AskCitation {
  title: string;
  url: string;
}

export interface EnrichItem {
  id: string;
  title: string;
  detail: string;
  sourceRef: string;
  whyImportant: string;
  mcq: McqCore;
  addedToTajmiat?: boolean;
}

export interface AskMeMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sourceBadge?: 'chapter' | 'approved';
  citations?: AskCitation[];
  enrichItems?: EnrichItem[];
  createdAt: number;
}

export type FreePersona = 'default' | 'advisor' | 'writer' | 'analyst' | 'humorist';

export const FREE_PERSONAS: Array<{ id: FreePersona; label: string; desc: string }> = [
  { id: 'default', label: 'رفيق المتزن', desc: 'قريب وذكي ورزين بلهجة بيضاء راقية.' },
  { id: 'advisor', label: 'المستشار الهادئ', desc: 'يزن العواقب ويقرأ الموقف بعمق وهدوء.' },
  { id: 'writer', label: 'الكاتب البليغ', desc: 'صياغة أدبية سلسة وإحساس لغوي راقٍ.' },
  { id: 'analyst', label: 'المحلل الدقيق', desc: 'يلتقط الجوهر والخيط المخفي مباشرة.' },
  { id: 'humorist', label: 'خفيف الظل', desc: 'ذكاء اجتماعي مع ذبات خفيفة وموزونة.' },
];

export interface FreeSkills {
  human_story_gentleman: boolean;
  social_reading: boolean;
  light_wit: boolean;
}

export interface FreeMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  action?: string;
  attachments?: Array<{ name: string; size: number; type: string }>;
  createdAt: number;
}

export interface FreeFavorite {
  id: string;
  text: string;
  createdAt: number;
}

export interface FreeRafeeqState {
  messages: FreeMessage[];
  favorites: FreeFavorite[];
  memory: string;
  persona: FreePersona;
  skills: FreeSkills;
}

export interface PrintSelection {
  telegram: boolean;
  explanation: boolean;
  linksSlides: boolean;
  askMe: boolean;
}

export interface ToastItem {
  id: string;
  kind: 'success' | 'error';
  message: string;
}

export type TelegramSortMode = 'auto' | 'notes' | 'tajmiat';
