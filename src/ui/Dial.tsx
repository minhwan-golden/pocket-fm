function point(deg: number, radius: number): [number, number] {
  const rad = (deg * Math.PI) / 180
  return [140 + Math.sin(rad) * radius, 140 - Math.cos(rad) * radius]
}

export function Dial({ id, mhz, hue, mark }: { id: string; mhz: number | null; hue: string; mark: string }) {
  const ticks = []
  for (let i = 0; i <= 40; i++) {
    const freq = 88 + (i / 40) * 20
    const deg = -130 + ((freq - 88) / 20) * 260
    const major = i % 8 === 0
    const [x1, y1] = point(deg, major ? 108 : 116)
    const [x2, y2] = point(deg, 128)
    ticks.push(<line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#fff" strokeWidth={major ? 3 : 2} strokeLinecap="round" />)
  }
  const labels = [88, 92, 96, 100, 104, 108].map((freq) => {
    const deg = -130 + ((freq - 88) / 20) * 260
    const [x, y] = point(deg, 98)
    return (
      <text key={freq} x={x} y={y} textAnchor="middle" fontFamily="Fredoka" fontWeight="700" fontSize="15" fill="#fff" stroke="#243A80" strokeWidth="3.2" strokeLinejoin="round">
        {freq}
      </text>
    )
  })
  const marker = mhz === null ? null : point(-130 + ((mhz - 88) / 20) * 260, 128)
  return (
    <div className="pf-dial">
      <svg viewBox="0 0 280 280">
        <defs>
          <linearGradient id={`${id}-g`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#C3DFFF" />
            <stop offset=".55" stopColor="#7FB6FA" />
            <stop offset="1" stopColor="#4F88EA" />
          </linearGradient>
          <linearGradient id={`${id}-w`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#26418F" />
            <stop offset="1" stopColor="#5C86D6" />
          </linearGradient>
        </defs>
        <circle cx="140" cy="140" r="134" fill={`url(#${id}-g)`} stroke="#243A80" strokeWidth="4" />
        <circle cx="140" cy="140" r="130" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="2" />
        {ticks}
        {labels}
        <text x="140" y="262" textAnchor="middle" fontFamily="Fredoka" fontWeight="700" fontSize="14" fill="#fff" stroke="#243A80" strokeWidth="3" letterSpacing="1">MHz</text>
        <circle cx="140" cy="140" r="76" fill={`url(#${id}-w)`} stroke="#243A80" strokeWidth="3" />
        {marker && (
          <>
            <circle cx={marker[0]} cy={marker[1]} r="11" fill="#F078BE" stroke="#fff" strokeWidth="3.5" />
            <circle cx={marker[0]} cy={marker[1]} r="11" fill="none" stroke="#243A80" strokeWidth="1.8" />
          </>
        )}
      </svg>
      <div className={`pf-badge is-round is-spin ${hue}`}>{mark}</div>
    </div>
  )
}
