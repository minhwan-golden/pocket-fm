import { useRef, type PointerEvent } from 'react'

type Props = {
  playing: boolean
  onMenu: () => void
  onPrev: () => void
  onNext: () => void
  onPlay: () => void
  onSelect: () => void
  onStep: (delta: number) => void
  onVolume: (delta: number) => void
}

export function Wheel({ playing, onMenu, onPrev, onNext, onPlay, onSelect, onStep, onVolume }: Props) {
  const drag = useRef<{ angle: number; acc: number } | null>(null)

  function angleOf(event: PointerEvent<HTMLDivElement>) {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    const x = event.clientX - (rect.left + rect.width / 2)
    const y = event.clientY - (rect.top + rect.height / 2)
    return (Math.atan2(y, x) * 180) / Math.PI
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('button')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { angle: angleOf(event), acc: 0 }
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    const next = angleOf(event)
    let delta = next - drag.current.angle
    if (delta > 180) delta -= 360
    if (delta < -180) delta += 360
    drag.current.angle = next
    drag.current.acc += delta
    while (drag.current.acc > 22) {
      drag.current.acc -= 22
      onStep(1)
    }
    while (drag.current.acc < -22) {
      drag.current.acc += 22
      onStep(-1)
    }
  }

  function endDrag() {
    drag.current = null
  }

  return (
    <div className="deck">
      <div className="wheel" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}>
        <button type="button" className="cap menu" onClick={onMenu}>
          메뉴
        </button>
        <button type="button" className="cap prev" onClick={onPrev} aria-label="이전 방송">
          이전
        </button>
        <button type="button" className="cap next" onClick={onNext} aria-label="다음 방송">
          다음
        </button>
        <button type="button" className="cap play" onClick={onPlay} aria-label={playing ? '일시정지' : '재생'}>
          {playing ? '멈춤' : '재생'}
        </button>
        <button type="button" className="hub" onClick={onSelect} aria-label="선택">
          선택
        </button>
      </div>
      <div className="vols">
        <HoldButton label="볼륨 줄이기" onFire={() => onVolume(-1)}>
          VOL −
        </HoldButton>
        <HoldButton label="볼륨 키우기" onFire={() => onVolume(1)}>
          VOL ＋
        </HoldButton>
      </div>
    </div>
  )
}

function HoldButton({ label, onFire, children }: { label: string; onFire: () => void; children: string }) {
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  function stop() {
    if (timer.current) clearInterval(timer.current)
    timer.current = null
  }

  return (
    <button
      type="button"
      aria-label={label}
      onContextMenu={(event) => event.preventDefault()}
      onPointerDown={(event) => {
        event.preventDefault()
        onFire()
        stop()
        timer.current = setInterval(onFire, 140)
        const up = () => {
          stop()
          window.removeEventListener('pointerup', up)
        }
        window.addEventListener('pointerup', up)
      }}
    >
      {children}
    </button>
  )
}
