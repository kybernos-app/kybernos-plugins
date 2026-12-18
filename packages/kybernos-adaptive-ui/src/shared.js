import React from "react"
export function useShared(store, key, initial) {
  const get = () => store.values.get(key) ?? initial
  const value = React.useSyncExternalStore(
    (cb) => {
      store.listeners.add(cb)
      return () => store.listeners.delete(cb)
    },
    get,
    get,
  )
  return [
    value,
    (next) => {
      if (next === get()) return
      store.values.set(key, next)
      for (const cb of store.listeners) cb()
    },
  ]
}
export function useStyle(key) {
  const read = () => {
    try {
      const v = localStorage.getItem(key)
      return ["bar", "line"].includes(v) ? v : null
    } catch {
      return null
    }
  }
  const subscribe = (cb) => {
    window.addEventListener("kc-style", cb)
    window.addEventListener("storage", cb)
    return () => {
      window.removeEventListener("kc-style", cb)
      window.removeEventListener("storage", cb)
    }
  }
  return [
    React.useSyncExternalStore(subscribe, read, () => null),
    (next) => {
      if (next) localStorage.setItem(key, next)
      else localStorage.removeItem(key)
      window.dispatchEvent(new Event("kc-style"))
    },
  ]
}
