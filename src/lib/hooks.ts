import { useEffect, useRef, useState } from 'react'

export type Route = 'home' | 'app' | 'privacy' | 'terms' | 'login' | 'onboarding' | 'plans' | 'rulebooks' | 'doctor-signoff' | 'present' | 'video'

export function readInitialStep(): 0 | 1 | 2 {
  const path = window.location.pathname
  const hash = window.location.hash
  if (path.startsWith('/doctor') || hash.includes('doctor')) return 1
  if (path.startsWith('/tpa') || hash.includes('tpa')) return 2
  return 0
}

function readRoute(): Route {
  const path = window.location.pathname
  const hash = window.location.hash
  const lp = path.toLowerCase()
  const lh = hash.toLowerCase()
  if (lp.startsWith('/present') || lh.startsWith('#/present')) return 'present'
  if (lp.startsWith('/video') || lh.startsWith('#/video')) return 'video'
  if (path.startsWith('/privacy') || hash.startsWith('#/privacy')) return 'privacy'
  if (path.startsWith('/terms') || hash.startsWith('#/terms')) return 'terms'
  if (path.startsWith('/plans') || path.startsWith('/pricing') || hash.startsWith('#/plans') || hash.startsWith('#/pricing')) return 'plans'
  if (path.startsWith('/rulebooks') || path.startsWith('/guidelines') || hash.startsWith('#/rulebooks') || hash.startsWith('#/guidelines')) return 'rulebooks'
  if (path.startsWith('/doctor-signoff') || hash.startsWith('#/doctor-signoff')) return 'doctor-signoff'
  if (path.startsWith('/login') || hash.startsWith('#/login')) return 'login'
  if (path.startsWith('/onboarding') || hash.startsWith('#/onboarding')) return 'onboarding'
  if (
    hash.startsWith('#/app') ||
    hash.startsWith('#/patient') ||
    hash.startsWith('#/doctor') ||
    hash.startsWith('#/tpa') ||
    path.startsWith('/app') ||
    path.startsWith('/patient') ||
    path.startsWith('/doctor') ||
    path.startsWith('/tpa')
  ) {
    return 'app'
  }
  return 'home'
}

export function useRoute() {
  const [route, setRoute] = useState<Route>(readRoute)
  useEffect(() => {
    const sync = () => {
      const next = readRoute()
      setRoute((prev) => {
        if (prev !== next) window.scrollTo({ top: 0 })
        return next
      })
    }
    window.addEventListener('hashchange', sync)
    window.addEventListener('popstate', sync)
    return () => {
      window.removeEventListener('hashchange', sync)
      window.removeEventListener('popstate', sync)
    }
  }, [])
  return route
}

/** Adds `is-visible` to elements with the `reveal` class once they scroll into view. */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => {
    const root = ref.current
    if (!root) return
    const els = root.querySelectorAll<HTMLElement>('.reveal')
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('is-visible')
            io.unobserve(e.target)
          }
        }),
      { threshold: 0.15, rootMargin: '0px 0px -40px 0px' },
    )
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])
  return ref
}

/** Smoothly animates a number toward `target`. */
export function useTween(target: number, duration = 900) {
  const [value, setValue] = useState(target)
  const from = useRef(target)
  useEffect(() => {
    const start = performance.now()
    const initial = from.current
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      const v = initial + (target - initial) * eased
      setValue(v)
      from.current = v
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, duration])
  return value
}
