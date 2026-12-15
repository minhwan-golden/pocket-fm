import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Station } from '../../shared/types.ts'
import type { EqControl } from '../audio/autoEq/index.ts'
import { RadioEngine, type PlayerSnapshot } from './engine.ts'
import { loadFavorites, loadLast, loadRecent, loadVolume, saveFavorites, saveLast, saveRecent, saveVolume } from '../storage.ts'

type PlayerApi = {
  state: PlayerSnapshot
  favorites: Station[]
  recent: Station[]
  play: (station: Station, queue?: Station[]) => void
  toggle: () => void
  skip: (delta: number) => void
  nextMirror: () => void
  bumpVolume: (delta: number) => number
  setVolume: (value: number) => void
  startSleep: (minutes: number) => void
  clearSleep: () => void
  toggleFavorite: (station: Station) => void
  isFavorite: (id: string) => boolean
  setEqAuto: () => void
  setEqManual: (preset: Exclude<EqControl, 'auto'>) => void
  readEqBands: () => number[]
}

const PlayerContext = createContext<PlayerApi | null>(null)

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [engine] = useState(() => new RadioEngine())
  const [state, setState] = useState<PlayerSnapshot>(() => engine.snapshot())
  const [favorites, setFavorites] = useState<Station[]>(() => loadFavorites())
  const [recent, setRecent] = useState<Station[]>(() => loadRecent())

  useEffect(() => {
    engine.setVolume(loadVolume())
    const last = loadLast()
    if (last) engine.remember(last)
    engine.setPlayedHandler((station) => {
      saveLast(station)
      setRecent((prev) => {
        const next = [station, ...prev.filter((item) => item.id !== station.id)].slice(0, 16)
        saveRecent(next)
        return next
      })
    })
    const unsubscribe = engine.subscribe(setState)
    if (import.meta.env.DEV) {
      const debug = {
        get state() {
          return engine.snapshot()
        },
        simulateExpired: () => engine.simulateExpired(),
        startSleepMs: (ms: number) => engine.startSleep(ms),
        media: () => document.querySelector('audio, video'),
      }
      Object.assign(window, { __pocket: debug })
    }
    return () => {
      unsubscribe()
      engine.dispose()
    }
  }, [engine])

  useEffect(() => {
    saveVolume(state.volume)
  }, [state.volume])

  useEffect(() => {
    const name = state.station ? `포켓FM — ${state.station.name}` : '포켓FM'
    document.title = name
  }, [state.station])

  const api = useMemo<PlayerApi>(() => {
    return {
      state,
      favorites,
      recent,
      play: (station, queue) => {
        void engine.play(station, queue)
      },
      toggle: () => engine.toggle(),
      skip: (delta) => engine.skip(delta),
      nextMirror: () => engine.nextMirror(),
      bumpVolume: (delta) => {
        engine.bumpVolume(delta)
        return engine.snapshot().volume
      },
      setVolume: (value) => engine.setVolume(value),
      startSleep: (minutes) => engine.startSleep(minutes * 60_000),
      clearSleep: () => engine.clearSleep(),
      toggleFavorite: (station) => {
        setFavorites((prev) => {
          const exists = prev.some((item) => item.id === station.id)
          const next = exists ? prev.filter((item) => item.id !== station.id) : [station, ...prev]
          saveFavorites(next)
          return next
        })
      },
      isFavorite: (id) => favorites.some((item) => item.id === id),
      setEqAuto: () => engine.setEqAuto(),
      setEqManual: (preset) => engine.setEqManual(preset),
      readEqBands: () => engine.readEqBands(),
    }
  }, [engine, favorites, recent, state])

  return <PlayerContext.Provider value={api}>{children}</PlayerContext.Provider>
}

export function usePlayer(): PlayerApi {
  const ctx = useContext(PlayerContext)
  if (!ctx) throw new Error('player missing')
  return ctx
}
