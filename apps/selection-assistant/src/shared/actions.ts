import type { ActionMeta, Language } from './types'

export const DEFAULT_MENU_SHORTCUT = 'Alt+Q'

export const RECORDED_ACTION_IDS = ['grammar', 'polish'] as const

export function isRecordedAction(actionId: string): boolean {
  return (RECORDED_ACTION_IDS as readonly string[]).includes(actionId)
}

export const ACTIONS: ActionMeta[] = [
  {
    id: 'translate-zh',
    label: '译成中文',
    description: '译文 + 英文释义',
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
  },
  {
    id: 'polite',
    label: '客气用语',
    description: '更礼貌的表达',
    appliesTo: ['en', 'mixed'],
    shortcut: 'Control+Alt+6',
    order: 6,
    outputMode: 'correction'
  }
]

export function getAction(id: string): ActionMeta | undefined {
  return ACTIONS.find((action) => action.id === id)
}

export function actionsForLanguage(language: Language): ActionMeta[] {
  return ACTIONS.filter((action) => action.appliesTo.includes(language))
}
