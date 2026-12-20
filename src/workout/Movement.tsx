import { Dumbbell } from 'lucide-react'
import type { Exercise } from './plan'

// Each glyph uses a 32-point grid and a solid head to keep the movement
// readable in a compact list. Unknown lifts use a neutral dumbbell.
const poses = {
  stretch: [16, 6, 'M6 6l3 6h14l3-6 M16 12v7 M10 28l6-9 6 9'],
  jump: [16, 6, 'M6 3l6 9h8l6-9 M16 12v7 M9 27l7-8 7 8 M2 16v5 M30 16v5'],
  squat: [18, 6, 'M26 12H15l-6 8h11l-3 8h5 M16 12l9 3'],
  lunge: [15, 5, 'M15 11v8h10v9h3 M15 19l-5 7H3 M8 15l5-4h3l5 3 4-5'],
  hinge: [25, 12, 'M19 13L7 16l5 6-3 6h5 M19 13l-2 10 M13 24h9 M13 22v4 M22 22v4'],
  lift: [16, 11, 'M4 4h24M4 2v5 M28 2v5 M8 4l2 12h12l2-12 M16 16v5 M11 29l5-8 5 8'],
  run: [22, 5, 'M6 14l5-4 7 1 4 6 6-4 M18 11l-6 9 8 3 2 6 M12 20l-4 4-5-3'],
  core: [7, 14, 'M5 20l5-1 6 6h4l4-10 5 10 M10 19h9 M4 28h24'],
} as const

function glyph(e: Exercise) {
  if (e.rounds) return 'run'
  if (e.name.includes('Warm-Up')) return 'stretch'
  if (e.name.includes('Jump')) return 'jump'
  if (e.name.includes('Squat')) return 'squat'
  if (e.name.includes('Lunge')) return 'lunge'
  if (/Goodmornings|Deadlift|RDL|Bent Over/.test(e.name)) return 'hinge'
  if (e.name.includes('Abs')) return 'core'
  if (/Standing Press|Shoulder Press/.test(e.name)) return 'lift'
}

export function Movement({ exercise }: { exercise: Exercise }) {
  const pose = glyph(exercise)
  if (!pose)
    return (
      <span className="wo-icon" aria-hidden>
        <Dumbbell size={24} strokeWidth={2.3} />
      </span>
    )
  const [x, y, d] = poses[pose]
  return (
    <span aria-hidden className={'wo-icon wo-' + pose}>
      <svg width="29" height="29" viewBox="0 0 32 32">
        <circle cx={x} cy={y} r="3.3" fill="currentColor" />
        <path
          d={d}
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  )
}
