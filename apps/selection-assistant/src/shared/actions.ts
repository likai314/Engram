import type { ActionMeta, Language } from './types'

export const MENU_SHORTCUT = 'Control+Alt+D'

export const ACTIONS: ActionMeta[] = [
  {
    id: 'translate-zh',
    label: '译成中文',
    description: '中文译文 + 英文释义',
    appliesTo: ['en', 'mixed', 'unknown'],
    shortcut: 'Control+Alt+1',
    order: 1,
    outputMode: 'translation'
  },
  {
    id: 'translate-en',
    label: '译成英文',
    description: '把中文译成自然英文',
    appliesTo: ['zh', 'mixed', 'unknown'],
    shortcut: 'Control+Alt+2',
    order: 2,
    outputMode: 'translation'
  },
  {
    id: 'grammar',
    label: '语法订正',
    description: '改错并说明',
    appliesTo: ['en', 'mixed', 'unknown'],
    shortcut: 'Control+Alt+3',
    order: 3,
    outputMode: 'correction'
  },
  {
    id: 'polish',
    label: '表达润色',
    description: '更自然的英文',
    appliesTo: ['en', 'mixed', 'unknown'],
    shortcut: 'Control+Alt+4',
    order: 4,
    outputMode: 'correction'
  },
  {
    id: 'explain',
    label: '解释用法',
    description: '短句讲解 + 例句',
    appliesTo: ['en', 'zh', 'mixed', 'unknown'],
    shortcut: 'Control+Alt+5',
    order: 5,
    outputMode: 'explain'
  }
]

export function getAction(id: string): ActionMeta | undefined {
  return ACTIONS.find((action) => action.id === id)
}

export function actionsForLanguage(language: Language): ActionMeta[] {
  return ACTIONS.filter((action) => action.appliesTo.includes(language))
}
