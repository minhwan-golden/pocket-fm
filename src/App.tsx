import { PlayerProvider } from './player/PlayerProvider.tsx'
import { Device } from './ui/Device.tsx'

export function App() {
  return (
    <PlayerProvider>
      <Device />
    </PlayerProvider>
  )
}
