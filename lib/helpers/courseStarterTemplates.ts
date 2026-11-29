export const COURSE_STARTER_TEMPLATES = [
  {
    id: 'skills',
    label: 'Skills workshop',
    description: 'Introduce a skill, work through an example, then give learners a practice exercise.',
    modules: [
      { title: 'Get started', lessons: ['What you will learn', 'Tools and preparation'] },
      { title: 'Learn and practise', lessons: ['Worked example', 'Guided practice', 'Reflect on your work'] },
    ],
  },
  {
    id: 'revision',
    label: 'Revision course',
    description: 'Review core ideas and help learners practise applying them.',
    modules: [
      { title: 'Review the essentials', lessons: ['Key ideas', 'Common mistakes'] },
      { title: 'Practise and check', lessons: ['Practice questions', 'Review your answers'] },
    ],
  },
  {
    id: 'orientation',
    label: 'Orientation',
    description: 'Help new learners understand what to expect and take their first steps.',
    modules: [
      { title: 'Welcome', lessons: ['What to expect', 'Where to find help'] },
      { title: 'First steps', lessons: ['Get set up', 'Your first activity'] },
    ],
  },
] as const;

export type CourseStarterTemplateId = (typeof COURSE_STARTER_TEMPLATES)[number]['id'];
