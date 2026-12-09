/// <reference types="vite/client" />

interface Window {
  __pocket?: {
    readonly state: import('./player/engine.ts').PlayerSnapshot
    simulateExpired: () => Promise<void>
    startSleepMs: (ms: number) => void
    media: () => Element | null
  }
}
