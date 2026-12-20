import { CurriculumModule, LessonTopic } from '../types';
import { PART1_MODULES } from './modules/part1_platform';
import { PART2_MODULES } from './modules/part2_queries_skd';
import { PART3_MODULES } from './modules/part3_integrations_ecom';
import { PART4_MODULES } from './modules/part4_libs_algo_agile';

export const CURRICULUM_MODULES: CurriculumModule[] = [
  ...PART1_MODULES,
  ...PART2_MODULES,
  ...PART3_MODULES,
  ...PART4_MODULES,
];

export interface FlatLesson extends LessonTopic {
  moduleId: string;
  moduleTitle: string;
  stage: number;
  stageLabel: string;
}

export const ALL_LESSONS: FlatLesson[] = CURRICULUM_MODULES.flatMap((mod) =>
  mod.lessons.map((lesson) => ({
    ...lesson,
    moduleId: mod.id,
    moduleTitle: mod.title,
    stage: mod.stage,
    stageLabel: mod.stageLabel,
  }))
);

export const COMPETENCY_META = [
  { key: 'platform', label: 'Платформа 1С 8.3 & BSL', color: '#d97706' },
  { key: 'queries', label: 'Запросы 1С & Оптимизация', color: '#0284c7' },
  { key: 'skd_ui', label: 'СКД & Интерфейсы', color: '#7c3aed' },
  { key: 'integrations', label: 'HTTP / REST & Интеграции', color: '#059669' },
  { key: 'ecom_libs', label: 'E-Commerce, БСП и БПО', color: '#be123c' },
  { key: 'algo_agile', label: 'Алгоритмы & Agile / Grooming', color: '#4f46e5' },
] as const;
