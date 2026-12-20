export type TabId =
  | 'dashboard'
  | 'curriculum'
  | 'trainer'
  | 'simulators'
  | 'practice'
  | 'career';

export type CodeLang = 'bsl' | 'query' | 'json' | 'http';

export interface TheorySection {
  title: string;
  content: string;
  code?: string;
  codeLang?: CodeLang;
  formula?: string;
  tip?: string;
}

export interface WorkedExample {
  title: string;
  problem: string;
  steps: string[];
  result: string;
}

export interface SelfCheckItem {
  question: string;
  answer: string;
}

export interface ResourceLink {
  title: string;
  type: 'docs' | 'book' | 'practice' | 'standard';
  note: string;
}

export interface LessonTopic {
  id: string;
  lessonNumber: number;
  title: string;
  subtitle: string;
  hoursEstimate: number;
  vacancyTags: string[];
  theorySections: TheorySection[];
  workedExample?: WorkedExample;
  selfCheck?: SelfCheckItem[];
  keyTakeaways: string[];
  resources: ResourceLink[];
}

export interface CurriculumModule {
  id: string;
  stage: number;
  stageLabel: string;
  title: string;
  badge: string;
  description: string;
  outcome: string;
  accentColor: string;
  competencyKey: CompetencyKey;
  lessons: LessonTopic[];
}

export type CompetencyKey =
  | 'platform'
  | 'queries'
  | 'skd_ui'
  | 'integrations'
  | 'ecom_libs'
  | 'algo_agile';

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface QueryDrill {
  id: string;
  moduleId: string;
  lessonId: string;
  title: string;
  difficulty: Difficulty;
  prompt: string;
  starterQuery: string;
  hint: string;
  referenceQuery: string;
  requiredKeywords?: string[];
  orderSensitive?: boolean;
  params?: Record<string, string | number>;
}

export interface BslDrill {
  id: string;
  moduleId: string;
  lessonId: string;
  title: string;
  difficulty: Difficulty;
  prompt: string;
  starterCode: string;
  hint: string;
  solutionCode: string;
  testCode: string;
  expectedStdout?: string;
  requireMapOrIndex?: boolean;
}

export interface QuizQuestion {
  id: string;
  moduleId: string;
  lessonId?: string;
  type?: 'choice' | 'fill';
  question: string;
  codeSnippet?: string;
  options: string[];
  correctIndex: number;
  acceptedAnswers?: string[];
  placeholder?: string;
  explanation: string;
  difficulty: Difficulty;
}

export interface Flashcard {
  id: string;
  moduleId: string;
  category: string;
  front: string;
  back: string;
  codeHint?: string;
}

export interface PracticeTask {
  id: string;
  moduleId: string;
  title: string;
  category: string;
  difficulty: Difficulty;
  estimatedHours: number;
  statement: string;
  deliverables: string[];
  hints: string[];
  solutionOutline: string;
  isPortfolioProject?: boolean;
}

export interface ApiMission {
  id: string;
  title: string;
  difficulty: Difficulty;
  description: string;
  goal: string;
  method: 'GET' | 'POST' | 'PATCH';
  path: string;
  headers: Record<string, string>;
  body: string;
  expectedStatus: number;
  expectedField?: string;
  bslHandlerCode: string;
}

export interface SkdChallenge {
  id: string;
  title: string;
  description: string;
  requiredDataset: 'sales' | 'orders';
  requiredGroupBy: string[];
  requiredResources: string[];
  requireComputedField?: string;
  requireConditionalFormatting?: boolean;
  hint: string;
}

export interface GroomingOption {
  id: string;
  text: string;
  isBest: boolean;
  feedback: string;
}

export interface GroomingStep {
  speaker: 'Product Manager' | 'Backend Lead (Сайт)' | 'Операционный директор (Даркстор)' | 'QA Lead';
  message: string;
  question: string;
  options: GroomingOption[];
}

export interface GroomingScenario {
  id: string;
  title: string;
  sprintContext: string;
  difficulty: Difficulty;
  steps: GroomingStep[];
}

export interface VacancyRequirement {
  id: string;
  group: 'tasks' | 'expectations';
  text: string;
  moduleIds: string[];
  drillCountHint: string;
}

export interface InterviewQuestion {
  id: string;
  category: string;
  difficulty: Difficulty;
  question: string;
  idealAnswer: string;
  followUpTrap: string;
}

export interface UserProgress {
  completedLessons: string[];
  solvedQueryDrills: string[];
  solvedBslDrills: string[];
  queryDrafts: Record<string, string>;
  bslDrafts: Record<string, string>;
  quizAnswers: Record<string, number>;
  fillAnswers: Record<string, string>;
  masteredCards: string[];
  solvedTasks: string[];
  completedApiMissions: string[];
  completedSkdChallenges: string[];
  completedGrooming: string[];
  checkedVacancyItems: string[];
  masteredInterviews: string[];
  notes: Record<string, string>;
  lastActiveDate: string;
}

export interface NavSnapshot {
  tab: TabId;
  label: string;
  moduleId?: string;
  lessonId?: string;
  trainerMode?: 'query-drills' | 'bsl-drills' | 'sandbox';
  simulatorMode?: 'rest' | 'skd' | 'grooming';
}
