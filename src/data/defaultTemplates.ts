import type {
  FormType,
  LessonStage,
  ReflectionGoal,
  ReflectionTemplate,
  TemplateField,
} from '../types/reflection';

export const LESSON_STAGES: { id: LessonStage; label: string; description: string }[] = [
  { id: 'after_explanation', label: 'После объяснения новой темы', description: 'Проверить понимание сразу после объяснения' },
  { id: 'after_practice', label: 'После практической работы', description: 'Увидеть результат и трудные шаги' },
  { id: 'end_of_lesson', label: 'В конце занятия', description: 'Подвести итоги и наметить следующий шаг' },
];

export const REFLECTION_GOALS: { id: ReflectionGoal; label: string }[] = [
  { id: 'emotional', label: 'Эмоциональная' },
  { id: 'content', label: 'По содержанию' },
  { id: 'process', label: 'По способу работы' },
  { id: 'result', label: 'По результату' },
  { id: 'difficulty', label: 'По трудностям' },
];

export type GoalFilter = ReflectionGoal | 'all';
export const GOAL_FILTERS: { id: GoalFilter; label: string }[] = [
  { id: 'all', label: 'Все цели' },
  ...REFLECTION_GOALS,
];

export const SENTENCE_PRESETS = [
  'Сегодня я научился…',
  'Теперь я понимаю…',
  'Мне было трудно…',
  'На следующем занятии я хочу…',
  'С каким настроением заканчиваю занятие и почему?',
];

export const TRAFFIC_CHOICES = [
  { value: 'green', label: 'Могу выполнить задание сам', color: '#16804A' },
  { value: 'yellow', label: 'Нужна подсказка', color: '#B77908' },
  { value: 'red', label: 'Пока не понимаю', color: '#C43434' },
] as const;

export const FORM_TYPE_LABELS: Record<FormType, string> = {
  traffic_light: 'Светофор',
  sentence_completion: 'Одно предложение',
  multi_field: '3–2–1',
  exit_ticket: 'Билет на выход (Практикум)',
  scale_with_reason: 'Шкала уверенности',
  pmi: 'Плюс — минус — интересно',
  mini_demo: 'Мини-демонстрация',
};

function template(
  template_id: string,
  title: string,
  form_type: FormType,
  goal: ReflectionGoal,
  prompt_text: string,
  fields: TemplateField[],
): ReflectionTemplate {
  return { template_id, title, form_type, goal, prompt_text, fields, fields_json: JSON.stringify(fields) };
}

export const DEFAULT_TEMPLATES: ReflectionTemplate[] = [
  template('tpl_traffic_light', 'Светофор', 'traffic_light', 'result', 'Насколько уверенно ты можешь выполнить задание самостоятельно?', [
    { key: 'choice', label: 'Выбери подходящий цвет', required: true },
    { key: 'comment', label: 'Комментарий (необязательно)', placeholder: 'Что получилось или где нужна помощь?' },
  ]),
  template('tpl_sentence', 'Одно предложение', 'sentence_completion', 'content', 'Сегодня я научился…', [
    { key: 'text', label: 'Закончи предложение', required: true, placeholder: 'Напиши свой ответ' },
  ]),
  template('tpl_321', '3–2–1', 'multi_field', 'content', 'Подведи итог занятия по схеме 3–2–1', [
    { key: 'facts', label: '3 факта, которые запомнил', required: true, badge: '3', tone: 'blue', placeholder: 'Назови три факта' },
    { key: 'questions', label: '2 вопроса', isDifficulty: true, badge: '2', tone: 'amber', placeholder: 'О чём хочешь спросить?' },
    { key: 'skill', label: '1 навык, который хочу потренировать', badge: '1', tone: 'emerald', placeholder: 'Назови один навык' },
  ]),
  template('tpl_exit_ticket', 'Билет на выход (Практикум)', 'exit_ticket', 'result', 'Оцени итог практической работы', [
    { key: 'can_do', label: 'Что ты теперь можешь сделать?', required: true, badge: 'Могу', tone: 'emerald', placeholder: 'Опиши конкретное действие' },
    { key: 'difficulty', label: 'На каком шаге возникла трудность?', isDifficulty: true, badge: 'Трудности', tone: 'rose', placeholder: 'Если трудностей не было, так и напиши' },
  ]),
  template('tpl_scale', 'Шкала уверенности', 'scale_with_reason', 'result', 'Насколько уверенно ты можешь применить изученное? Оцени от 1 до 5', [
    { key: 'rating', label: 'Оценка от 1 до 5', required: true },
    { key: 'reason', label: 'Поясни свою оценку', placeholder: 'Почему выбрал эту оценку?' },
  ]),
  template('tpl_pmi', 'Плюс — минус — интересно', 'pmi', 'process', 'Что было полезным, трудным и интересным?', [
    { key: 'plus', label: 'Что было полезно?', badge: '+', tone: 'emerald', placeholder: 'Плюс' },
    { key: 'minus', label: 'Что вызвало затруднение?', isDifficulty: true, badge: '−', tone: 'rose', placeholder: 'Минус' },
    { key: 'interesting', label: 'О чём хочется узнать больше?', badge: '!', tone: 'blue', placeholder: 'Интересно' },
  ]),
  template('tpl_mini_demo', 'Мини-демонстрация', 'mini_demo', 'result', 'Покажи, как создать нового пользователя в Windows, и назови один важный параметр', [
    { key: 'text', label: 'Ключевой параметр или краткий ответ', required: true, placeholder: 'Что покажешь и на что обратишь внимание?' },
  ]),
];

export const RECOMMENDED_TEMPLATES: Record<LessonStage, string[]> = {
  after_explanation: ['tpl_sentence', 'tpl_321', 'tpl_scale', 'tpl_traffic_light'],
  after_practice: ['tpl_exit_ticket', 'tpl_mini_demo', 'tpl_pmi', 'tpl_traffic_light'],
  end_of_lesson: ['tpl_321', 'tpl_traffic_light', 'tpl_scale', 'tpl_sentence', 'tpl_pmi'],
};

export function getStageLabel(stage: LessonStage | string): string {
  return LESSON_STAGES.find((item) => item.id === stage)?.label ?? stage;
}

export function getGoalLabel(goal: ReflectionGoal | string): string {
  return REFLECTION_GOALS.find((item) => item.id === goal)?.label ?? goal;
}

export function getFormTypeLabel(formType: FormType | string): string {
  return FORM_TYPE_LABELS[formType as FormType] ?? formType;
}

export function getRecommendedTemplateIds(stage: LessonStage): string[] {
  return [...RECOMMENDED_TEMPLATES[stage]];
}

export function getTemplateBadge(templateItem: ReflectionTemplate, stage: LessonStage): string | null {
  if (stage === 'after_practice' && templateItem.template_id === 'tpl_exit_ticket') return 'Топ для практики';
  return RECOMMENDED_TEMPLATES[stage].includes(templateItem.template_id) ? 'Рекомендуем' : null;
}

export function filterTemplatesByGoal(templates: ReflectionTemplate[], goal: GoalFilter): ReflectionTemplate[] {
  if (goal === 'all') return [...templates];
  if (goal === 'difficulty') {
    return templates.filter((item) => item.goal === goal || item.fields.some((field) => field.isDifficulty));
  }
  if (goal === 'emotional') {
    return templates.filter((item) => item.goal === goal || item.form_type === 'sentence_completion');
  }
  return templates.filter((item) => item.goal === goal);
}

export function sortTemplatesForStage(templates: ReflectionTemplate[], stage: LessonStage): ReflectionTemplate[] {
  const order = RECOMMENDED_TEMPLATES[stage];
  return [...templates].sort((a, b) => {
    const ai = order.indexOf(a.template_id);
    const bi = order.indexOf(b.template_id);
    if (ai >= 0 && bi >= 0) return ai - bi;
    if (ai >= 0) return -1;
    if (bi >= 0) return 1;
    return a.title.localeCompare(b.title, 'ru');
  });
}
