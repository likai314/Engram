/// <reference types="vite/client" />

import type { EngramApi } from '../../shared/api'

declare global {
  interface Window {
    engram: EngramApi
  }
}

export {}
