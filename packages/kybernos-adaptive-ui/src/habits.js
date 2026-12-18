// In-memory, per-account habit tracking for presentation styles.
// Pure state and transitions: no React, DOM, storage or network.
export const HABIT_LIMITS = Object.freeze({
  accounts: 16,
  stylesPerAccount: 64,
  cardsPerStyle: 8,
  dismissedPerAccount: 32,
  threshold: 2,
})

const EMPTY = Object.freeze({ suggested: false, distinctCards: 0, dismissed: false, optedOut: false })

function valid(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 512
}

function signature(kind, style) {
  return kind + "\u0000" + style
}

function positive(value, fallback) {
  return Number.isSafeInteger(value) && value > 0 ? value : fallback
}

export function createHabitTracker(options = {}) {
  const limits = Object.freeze({
    accounts: positive(options.accounts, HABIT_LIMITS.accounts),
    stylesPerAccount: positive(options.stylesPerAccount, HABIT_LIMITS.stylesPerAccount),
    cardsPerStyle: positive(options.cardsPerStyle, HABIT_LIMITS.cardsPerStyle),
    dismissedPerAccount: positive(options.dismissedPerAccount, HABIT_LIMITS.dismissedPerAccount),
    threshold: positive(options.threshold, HABIT_LIMITS.threshold),
  })
  const accounts = new Map()
  const listeners = new Set()
  let revision = 0

  function notify() {
    revision += 1
    for (const listener of [...listeners]) listener()
  }

  function subscribe(listener) {
    if (typeof listener !== "function") return () => {}
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }

  function version() {
    return revision
  }

  function evictOldest(map, max) {
    while (map.size > max) map.delete(map.keys().next().value)
  }

  function account(owner, create) {
    let state = accounts.get(owner)
    if (!state) {
      if (!create) return null
      state = { styles: new Map(), dismissed: new Map(), optedOut: false }
      accounts.set(owner, state)
      evictOldest(accounts, limits.accounts)
    } else if (create) {
      // Least recently written account is evicted first when the bound is reached.
      accounts.delete(owner)
      accounts.set(owner, state)
    }
    return state
  }

  function record(input = {}) {
    const { account: owner, kind, style, card, capture = true } = input
    if (capture !== true) return { recorded: false, reason: "capture", distinctCards: 0, suggested: false }
    if (!valid(owner) || !valid(kind) || !valid(style) || !valid(card))
      return { recorded: false, reason: "invalid", distinctCards: 0, suggested: false }
    const state = account(owner, true)
    if (state.optedOut) return { recorded: false, reason: "optout", distinctCards: 0, suggested: false }
    const key = signature(kind, style)
    if (state.dismissed.has(key))
      return { recorded: false, reason: "dismissed", distinctCards: 0, suggested: false }
    let entry = state.styles.get(key)
    let changed = false
    if (!entry) {
      entry = { cards: new Set() }
      state.styles.set(key, entry)
      evictOldest(state.styles, limits.stylesPerAccount)
      changed = true
    } else {
      state.styles.delete(key)
      state.styles.set(key, entry)
    }
    let cardAdded = false
    if (!entry.cards.has(card) && entry.cards.size < limits.cardsPerStyle) {
      entry.cards.add(card)
      cardAdded = true
      changed = true
    }
    if (changed) notify()
    const distinctCards = entry.cards.size
    return {
      recorded: true,
      reason: cardAdded ? "recorded" : "duplicate-card",
      cardAdded,
      distinctCards,
      suggested: distinctCards >= limits.threshold,
    }
  }

  function suggestion(input = {}) {
    const { account: owner, kind, style, capture = true } = input
    if (capture !== true) return { ...EMPTY }
    if (!valid(owner) || !valid(kind) || !valid(style)) return { ...EMPTY }
    const state = accounts.get(owner)
    if (!state) return { ...EMPTY }
    if (state.optedOut) return { ...EMPTY, optedOut: true }
    const key = signature(kind, style)
    if (state.dismissed.has(key)) return { ...EMPTY, dismissed: true }
    const entry = state.styles.get(key)
    if (!entry) return { ...EMPTY }
    const distinctCards = entry.cards.size
    return {
      suggested: distinctCards >= limits.threshold,
      distinctCards,
      dismissed: false,
      optedOut: false,
    }
  }

  function dismiss(input = {}) {
    const { account: owner, kind, style } = input
    if (!valid(owner) || !valid(kind) || !valid(style))
      return { dismissed: false, already: false, reason: "invalid" }
    const state = account(owner, true)
    const key = signature(kind, style)
    if (state.dismissed.has(key)) return { dismissed: false, already: true, reason: "already" }
    state.dismissed.set(key, true)
    state.styles.delete(key)
    evictOldest(state.dismissed, limits.dismissedPerAccount)
    notify()
    return { dismissed: true, already: false, reason: "dismissed" }
  }

  function setOptOut(input = {}) {
    const { account: owner, optOut } = input
    if (!valid(owner) || typeof optOut !== "boolean")
      return { changed: false, optedOut: false, reason: "invalid" }
    if (!accounts.has(owner) && !optOut)
      return { changed: false, optedOut: false, reason: "unchanged" }
    const state = account(owner, true)
    if (state.optedOut === optOut) return { changed: false, optedOut: optOut, reason: "unchanged" }
    state.optedOut = optOut
    notify()
    return { changed: true, optedOut: optOut, reason: "updated" }
  }

  function isOptedOut(owner) {
    return accounts.get(owner)?.optedOut === true
  }

  function clear(owner) {
    if (!valid(owner)) return { cleared: false, styles: 0, dismissed: 0 }
    const state = accounts.get(owner)
    if (!state) return { cleared: false, styles: 0, dismissed: 0 }
    const styles = state.styles.size
    const dismissed = state.dismissed.size
    state.styles.clear()
    state.dismissed.clear()
    // The opt-out choice belongs to the session, not to the learned data.
    if (!state.optedOut) accounts.delete(owner)
    if (styles || dismissed) notify()
    return { cleared: styles > 0 || dismissed > 0, styles, dismissed }
  }

  function reset() {
    const had = accounts.size > 0
    accounts.clear()
    if (had) notify()
  }

  function stats(owner) {
    const list = owner === undefined ? [...accounts.values()] : [accounts.get(owner)].filter(Boolean)
    let styles = 0
    let cards = 0
    let dismissed = 0
    let optedOut = 0
    for (const state of list) {
      styles += state.styles.size
      dismissed += state.dismissed.size
      if (state.optedOut) optedOut += 1
      for (const entry of state.styles.values()) cards += entry.cards.size
    }
    return { accounts: owner === undefined ? accounts.size : list.length, styles, cards, dismissed, optedOut }
  }

  return {
    limits,
    subscribe,
    version,
    record,
    suggestion,
    dismiss,
    setOptOut,
    isOptedOut,
    clear,
    reset,
    stats,
  }
}
