// 홈 왼쪽 위 로고. 기능은 없고 누르면 장난: 보통은 흔들흔들, 가끔 헤드스핀·로켓 발사·반으로 갈라졌다 떨어져 합치기
import { useState } from 'react'

type Move = 'logo-wiggle' | 'logo-headspin' | 'logo-rocket' | 'logo-split'
// 흔들기가 대부분, 나머지는 가끔
const SPECIALS: Move[] = ['logo-headspin', 'logo-rocket', 'logo-split']
const SPECIAL_CHANCE = 0.3

function Bubble() {
  return (
    <svg viewBox="28 30 52 52" className="h-[18px] w-[18px]" aria-hidden>
      <path
        fill="#fff"
        d="M44 32h20a14 14 0 0 1 14 14v10a14 14 0 0 1-14 14H50l-14 10 2-10.6A14 14 0 0 1 30 56V46a14 14 0 0 1 14-14z"
      />
      <g className="fill-brand-600">
        <circle cx="42" cy="51" r="4" />
        <circle cx="54" cy="51" r="4" />
        <circle cx="66" cy="51" r="4" />
      </g>
    </svg>
  )
}

export function HomeLogo() {
  const [taps, setTaps] = useState(0)
  const [move, setMove] = useState<Move | ''>('')
  const tap = () => {
    setMove(Math.random() < SPECIAL_CHANCE ? SPECIALS[Math.floor(Math.random() * SPECIALS.length)] : 'logo-wiggle')
    setTaps((n) => n + 1)
  }
  return (
    <span className="mr-auto flex h-8 items-center gap-1.5">
      <span
        key={taps}
        onClick={tap}
        className={`relative flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-brand-600 select-none ${move}`}
      >
        {move === 'logo-split' ? (
          <>
            <span className="logo-half left bg-brand-600">
              <Bubble />
            </span>
            <span className="logo-half right bg-brand-600">
              <Bubble />
            </span>
          </>
        ) : (
          <Bubble />
        )}
      </span>
      <span className="text-base font-bold tracking-tight">Say It In</span>
    </span>
  )
}
