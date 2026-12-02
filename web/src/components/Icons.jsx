// Minimal outline icons (inline SVG, inherit currentColor).
const base = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }

export const Drop = (p) => (<svg {...base} {...p}><path d="M12 3c-3 4.5-6 8-6 11a6 6 0 0 0 12 0c0-3-3-6.5-6-11Z" /></svg>)
export const Home = (p) => (<svg {...base} {...p}><path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1Z" /></svg>)
export const Layers = (p) => (<svg {...base} {...p}><path d="m12 4 8 4-8 4-8-4 8-4Z" /><path d="m4 12 8 4 8-4" /><path d="m4 16 8 4 8-4" /></svg>)
export const Sliders = (p) => (<svg {...base} {...p}><path d="M5 6h9M18 6h1M5 12h3M12 12h7M5 18h11M20 18h-1" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>)
export const Wave = (p) => (<svg {...base} {...p}><path d="M3 15c2.5-6 5-6 7.5 0s5 6 7.5 0M3 9h3M18 9h3" /></svg>)
export const Check = (p) => (<svg {...base} {...p}><path d="M5 12.5 10 17l9-10" /></svg>)
export const Info = (p) => (<svg {...base} {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8h.01" /></svg>)
export const Reset = (p) => (<svg {...base} {...p}><path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4v4h4" /></svg>)
export const Arrow = (p) => (<svg {...base} {...p}><path d="M5 12h13M13 7l5 5-5 5" /></svg>)
export const Play = (p) => (<svg {...base} {...p}><path d="M8 5.5v13l10.5-6.5Z" fill="currentColor" stroke="none" /></svg>)
