import type { GrammarGymApi } from '../../shared/api'

declare global {
  interface Window {
    grammarGym: GrammarGymApi
  }
}

export {}
