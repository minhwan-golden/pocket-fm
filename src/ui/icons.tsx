type Name = 'heart' | 'prev' | 'next' | 'pause' | 'play' | 'list' | 'search' | 'radio' | 'grid' | 'moon' | 'chevron' | 'close' | 'copy' | 'compass' | 'settings' | 'clock' | 'refresh' | 'vol' | 'vol2'

const PATHS: Record<Name, string[]> = {
  heart: ['M12 20.4C5.2 16 2.6 12.3 2.6 8.9 2.6 6.3 4.5 4.6 6.8 4.6c1.9 0 3.8 1.1 5.2 3 1.4-1.9 3.3-3 5.2-3 2.3 0 4.2 1.7 4.2 4.3 0 3.4-2.6 7.1-9.4 11.5z'],
  prev: ['M19 5.8v12.4a1 1 0 0 1-1.5.86L8.2 13a1.1 1.1 0 0 1 0-1.9l9.3-5.2A1 1 0 0 1 19 5.8z', 'M5 5.5v13'],
  next: ['M5 5.8v12.4a1 1 0 0 0 1.5.86L15.8 13a1.1 1.1 0 0 0 0-1.9L6.5 5.9A1 1 0 0 0 5 5.8z', 'M19 5.5v13'],
  pause: ['M5.5 4.5h4.6v15H5.5z', 'M13.9 4.5h4.6v15h-4.6z'],
  play: ['M8 4.8v14.4a1 1 0 0 0 1.5.86l12-7.2a1 1 0 0 0 0-1.72l-12-7.2A1 1 0 0 0 8 4.8z'],
  list: ['M8 6.5h12M8 12h12M8 17.5h12'],
  search: ['M15.5 15.5L21 21'],
  radio: ['M7 8.5L17.5 3.5', 'M6.5 13h3M6.5 16h3'],
  grid: [],
  moon: ['M20 14.6A8.2 8.2 0 0 1 9.4 4a8.2 8.2 0 1 0 10.6 10.6z'],
  chevron: ['M6 9.5l6 6 6-6'],
  close: ['M6 6l12 12M18 6L6 18'],
  copy: ['M15.5 8.5V6.5a3 3 0 0 0-3-3h-6a3 3 0 0 0-3 3v6a3 3 0 0 0 3 3h2'],
  compass: ['M15.8 8.2l-2.1 5.5-5.5 2.1 2.1-5.5z'],
  settings: ['M4 7h9M17 7h3M4 17h3M11 17h9'],
  clock: ['M12 7.5V12l3 2'],
  refresh: ['M20 11a8 8 0 0 0-14.4-4.2L4 9M4 4v5h5M4 13a8 8 0 0 0 14.4 4.2L20 15M20 20v-5h-5'],
  vol: ['M4 9.5h3.5L12 5.5v13l-4.5-4H4z', 'M15.5 9.5a3.7 3.7 0 0 1 0 5'],
  vol2: ['M4 9.5h3.5L12 5.5v13l-4.5-4H4z', 'M15.5 9.5a3.7 3.7 0 0 1 0 5M18.3 6.8a7.5 7.5 0 0 1 0 10.4'],
}

export function Icon({ name }: { name: Name }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {name === 'search' && <circle cx="10.5" cy="10.5" r="6.5" />}
      {name === 'radio' && <rect x="3" y="8.5" width="18" height="12" rx="3.5" />}
      {name === 'radio' && <circle cx="15.5" cy="14.5" r="3" />}
      {name === 'grid' && (
        <>
          <rect x="4" y="4" width="6.5" height="6.5" rx="2" />
          <rect x="13.5" y="4" width="6.5" height="6.5" rx="2" />
          <rect x="4" y="13.5" width="6.5" height="6.5" rx="2" />
          <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2" />
        </>
      )}
      {name === 'settings' && (
        <>
          <circle cx="15" cy="7" r="2.2" />
          <circle cx="9" cy="17" r="2.2" />
        </>
      )}
      {name === 'clock' && <circle cx="12" cy="12" r="8.5" />}
      {name === 'copy' && <rect x="8.5" y="8.5" width="11" height="11" rx="3" />}
      {name === 'compass' && <circle cx="12" cy="12" r="9" />}
      {name === 'list' && (
        <>
          <circle cx="4.2" cy="6.5" r=".6" />
          <circle cx="4.2" cy="12" r=".6" />
          <circle cx="4.2" cy="17.5" r=".6" />
        </>
      )}
      {(name === 'play' || name === 'pause' || name === 'prev' || name === 'next')
        ? PATHS[name].map((d) => <path key={d} className="fill" d={d} />)
        : PATHS[name].map((d) => <path key={d} d={d} />)}
    </svg>
  )
}
