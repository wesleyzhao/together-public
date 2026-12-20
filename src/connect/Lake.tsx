// The same drawing at dusk in light mode and under moonlight in dark mode.
export function Lake() {
  return (
    <svg className="connect-lake" viewBox="0 0 360 164" aria-hidden="true">
      <defs>
        <linearGradient id="lake-sky" x2="0" y2="1">
          <stop stopColor="var(--sky)" />
          <stop offset=".65" stopColor="var(--haze)" />
          <stop offset="1" stopColor="#ffbfaa" />
        </linearGradient>
        <linearGradient id="lake-water" x2="0" y2="1">
          <stop stopColor="#f8ada9" />
          <stop offset=".43" stopColor="#aa86c6" />
          <stop offset="1" stopColor="#504187" />
        </linearGradient>
        <path id="lake-star" d="M0-5Q.4-.5 4 0Q.4.5 0 5Q-.4.5-4 0Q-.4-.5 0-5" />
        <path id="lake-pine" d="M0 0L-3 15l1-1-2 6 2-1-3 8 2-1-3 7H6l-3-8 2 2-3-9 2 2-2-7 1 1Z" />
        <g id="lake-swan">
          <path
            fill="#feeede"
            d="M109 103q11 9 27 3 11-4 22 0c-16-17-8-36 6-36q8 0 11 7l-2 4c-17-9-19 8-6 20 9 8 15 18 5 22h-39q-12 0-24-20"
          />
          <path fill="#fffaf1" d="M167 117q-8 6-28 4-23-4-25-23 16 8 26 6 19-3 27 13" />
          <path
            fill="#e7cee2"
            d="M114 104q12 13 27 9-5 3-9 3 10 4 21 1-4 3-9 4 16 1 24-5-5 8-20 7h-16q-12-1-18-19"
          />
          <path fill="#31214b" d="m175 77-2-2-4 1 2 1 2 4 3-2Z" />
          <path fill="#fd8c61" d="m175 77-2 4 7 6q0-6-5-10" />
        </g>
        <g id="lake-reeds">
          <path d="M0 16Q17 32 20 54Q25 24 11 0Q29 18 26 56Q31 31 48 20Q35 34 34 55Q46 39 66 39Q41 47 39 65H0Z" />
          <path
            stroke="currentColor"
            strokeWidth="1.4"
            fill="none"
            d="M20 53Q11 17 0 7m24 45Q22 29 31 11m3 49Q40 41 53 32"
          />
          <path stroke="currentColor" strokeWidth="4" strokeLinecap="round" d="m31 11 4-8m18 29 6-5" />
        </g>
      </defs>
      <path fill="url(#lake-sky)" d="M0 0h360v90H0Z" />
      <g fill="#ffefd0">
        <circle cx="180" cy="41" r="39" opacity=".1" />
        <circle cx="180" cy="41" r="30" opacity=".16" />
        <circle cx="180" cy="41" r="22" />
        <use href="#lake-star" x="56" y="16" />
        <use href="#lake-star" x="128" y="36" />
        <use href="#lake-star" x="256" y="11" />
        <use href="#lake-star" x="318" y="32" />
        <path d="M22 25h2v2h-2zm64 9h2v2h-2zm22-26h2v2h-2zm39 12h1v1h-1zm83 16h2v2h-2zm42-12h1v1h-1zm15-16h2v2h-2z" />
      </g>
      <path
        fill="#ffddca"
        opacity=".65"
        d="M47 54q22-1 32-6t27-1l17 6 22 1Zm142-2 26-3q18-11 29-6t19 6l20 1Z"
      />
      <path
        fill="#b57aac"
        d="M0 34q31 3 59 26l29 6 21-6q29 15 44 15l27 9 40-16 15-2 33-16 22 5 70-24v60H0Z"
      />
      <path fill="#82579b" d="M0 56q30-11 52 2 25 19 62 20l36 8 51-3 75-17 56-22 28 4v48H0Z" />
      <path fill="url(#lake-water)" d="M0 87h360v77H0Z" />
      <g fill="#594087">
        <path d="M0 60q45 6 79 21l45 8-124 4Zm360-4q-56 8-88 26l-36 7 124 5Z" />
        <use href="#lake-pine" transform="translate(43 49) scale(.8)" />
        <use href="#lake-pine" transform="translate(49 58) scale(.55)" />
        <use href="#lake-pine" transform="translate(61 60) scale(.6)" />
        <use href="#lake-pine" transform="translate(302 51) scale(.72)" />
        <use href="#lake-pine" transform="translate(308 58) scale(.5)" />
        <use href="#lake-pine" transform="translate(315 46) scale(.8)" />
      </g>
      <g fill="#36285f">
        <path d="M0 62 46 83l31 9-77 7Zm360 2-53 20-23 9 76 4Z" />
        <use href="#lake-pine" transform="translate(5 35) scale(1.25)" />
        <use href="#lake-pine" transform="translate(19 19) scale(1.9)" />
        <use href="#lake-pine" transform="translate(31 46) scale(1.15)" />
        <use href="#lake-pine" transform="translate(335 40) scale(1.3)" />
        <use href="#lake-pine" transform="translate(348 17) scale(1.9)" />
        <use href="#lake-pine" transform="translate(359 28) scale(1.65)" />
      </g>
      <g fill="none" strokeLinecap="round">
        <path
          stroke="#ffdda9"
          strokeWidth="2"
          d="M165 89h30m-35 4h27m-17 4h31m-38 4h25m-31 5h41m-30 5h29m-25 5h12m-14 20h20m-26 5h19m-8 6h24m-20 6h9"
        />
        <path
          stroke="#f8d8ec"
          opacity=".55"
          d="M52 97h39m-57 14h33m28-9h40m104-9h42m-34 10h29m-10 14h51M86 140h21m121 7h26M72 121h19m206-15h31"
        />
        <path
          stroke="#57458e"
          strokeWidth="2"
          d="M53 104h25m-69 15h61m216-20h42m-28 13h47m-104 22h29m-194-5h20M92 148h40"
        />
      </g>
      <path fill="#734788" d="M96 123q88-4 168 0-75 6-168 0" />
      <use href="#lake-swan" />
      <use href="#lake-swan" transform="translate(360 0) scale(-1 1)" />
      <path
        stroke="#f8dfde"
        opacity=".6"
        strokeWidth="2"
        strokeLinecap="round"
        d="M121 127h47m33 0h42m-107 5h14m56 0h24m-87 6h13m44 0h13m-96-1h12m87 8h-9"
      />
      <g fill="#2a2053" color="#2a2053">
        <use href="#lake-reeds" transform="translate(0 102)" />
        <use href="#lake-reeds" transform="translate(360 96) scale(-1.18 1.14)" />
        <path d="M0 142q46 3 96 22H0Zm360-5q-78 9-114 27h114Z" />
      </g>
    </svg>
  )
}
