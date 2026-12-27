const paths = {
  pause: 'M7 5v14M17 5v14',
  play: 'M6 4v16l13-8z',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L12 5m2 6a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  external: 'M5 19 19 5M6 5h13v13',
  back: 'M20 12H4m7 7-7-7 7-7',
  up: 'm6 15 6-6 6 6',
  down: 'm6 9 6 6 6-6',
  close: 'm6 6 12 12M6 18 18 6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  folder: 'M2 7V5a1 1 0 0 1 1-1h6l3 3h9a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1Zm0 3h20',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  bookmark: 'M6 3h12v18l-6-4-6 4z',
  media: 'M3 4h18v16H3zM3 17l6-6 5 5 3-3 4 4M16 8a1 1 0 1 0 2 0 1 1 0 1 0-2 0',
  upload: 'M12 15V3m-5 5 5-5 5 5M4 14v6h16v-6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  filters: 'M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zm5 10h4v4h-4z',
  menu: 'M3 6h18M3 12h18M3 18h18',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
  sparkle: 'M10 3Q10 12 2 13q8 1 8 9 1-8 9-9-8-1-9-10ZM19 2v6m-3-3h6',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
  check: 'm4 12 5 5L20 6',
  inbox: 'M3 14 6 4h12l3 10v6H3zm0 0h6l1 2h4l1-2h6',
  sort: 'M4 6h16M4 12h10M4 18h5',
};

export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
