import type { SVGProps } from 'react'

type Props = SVGProps<SVGSVGElement>

function Glyph(props: Props) {
  return (
    <svg
      aria-hidden="true"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    />
  )
}

export function HomeIcon(props: Props) {
  return (
    <Glyph {...props}>
      <path d="M2 10.3c0-.6.2-1 .7-1.4l8-6.7a2 2 0 0 1 2.6 0l8 6.7c.5.4.7.8.7 1.4v10.2c0 .8-.6 1.5-1.5 1.5h-4.3c-.8 0-1.4-.7-1.4-1.5v-4.4a2.8 2.8 0 0 0-5.6 0v4.4c0 .8-.6 1.5-1.4 1.5H3.5c-.9 0-1.5-.7-1.5-1.5Z" />
    </Glyph>
  )
}

export function HeartIcon(props: Props) {
  return (
    <Glyph {...props}>
      <path d="M12 5.6C8.1-.3 1.5 2.2 1.5 8.2c0 4.2 3.3 7.4 9.6 12.5.6.5 1.2.5 1.8 0 6.3-5.1 9.6-8.3 9.6-12.5C22.5 2.2 15.9-.3 12 5.6Z" />
    </Glyph>
  )
}

export function ReplyIcon() {
  return (
    <Glyph>
      <path d="M20.6 17.1a10 10 0 1 0-3.5 3.5l5 1.4Z" />
    </Glyph>
  )
}

export function ShareIcon() {
  return (
    <Glyph>
      <path d="M1.5 3.5h21L11 21l-2.3-9.8Zm7.2 7.7 13.8-7.7" />
    </Glyph>
  )
}

export function SaveIcon(props: Props) {
  return (
    <Glyph {...props}>
      <path d="M4.2 2.2h15.6v19.5L12 16l-7.8 5.7Z" />
    </Glyph>
  )
}
