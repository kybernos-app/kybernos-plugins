import assert from "node:assert/strict"
import test from "node:test"
import { HABIT_LIMITS, createHabitTracker } from "./habits.js"

const fx = (minutes = 15, palette = "océan") =>
  `KabyStyleV1 fx : courbe · ${minutes} min · MM50 + tendance · ${palette} · normal.`

test("suggestion needs evidence from distinct cards, not repeated choices on one card", () => {
  const habits = createHabitTracker()
  const style = fx()
  const first = habits.record({ account: "a", kind: "fx", style, card: "card-1" })
  assert.deepEqual(first, {
    recorded: true,
    reason: "recorded",
    cardAdded: true,
    distinctCards: 1,
    suggested: false,
  })
  const again = habits.record({ account: "a", kind: "fx", style, card: "card-1" })
  assert.equal(again.distinctCards, 1)
  assert.equal(again.suggested, false)
  assert.equal(again.cardAdded, false)
  assert.deepEqual(habits.suggestion({ account: "a", kind: "fx", style }), {
    suggested: false,
    distinctCards: 1,
    dismissed: false,
    optedOut: false,
  })
  const second = habits.record({ account: "a", kind: "fx", style, card: "card-2" })
  assert.equal(second.distinctCards, 2)
  assert.equal(second.suggested, true)
  assert.deepEqual(habits.suggestion({ account: "a", kind: "fx", style }), {
    suggested: true,
    distinctCards: 2,
    dismissed: false,
    optedOut: false,
  })
  // A third card increases the displayed evidence without changing the fact it is suggested.
  assert.equal(habits.record({ account: "a", kind: "fx", style, card: "card-3" }).distinctCards, 3)
})

test("learning, dismissals and opt-out are scoped to the account", () => {
  const habits = createHabitTracker()
  const style = fx(30, "violet")
  habits.record({ account: "a", kind: "fx", style, card: "one" })
  habits.record({ account: "b", kind: "fx", style, card: "one" })
  assert.equal(habits.suggestion({ account: "a", kind: "fx", style }).suggested, false)
  assert.equal(habits.suggestion({ account: "b", kind: "fx", style }).suggested, false)
  habits.record({ account: "a", kind: "fx", style, card: "two" })
  assert.equal(habits.suggestion({ account: "a", kind: "fx", style }).suggested, true)
  assert.equal(habits.suggestion({ account: "b", kind: "fx", style }).suggested, false)

  habits.dismiss({ account: "a", kind: "fx", style })
  assert.equal(habits.suggestion({ account: "a", kind: "fx", style }).suggested, false)
  habits.record({ account: "b", kind: "fx", style, card: "two" })
  assert.equal(habits.suggestion({ account: "b", kind: "fx", style }).suggested, true)
  assert.equal(habits.suggestion({ account: "a", kind: "fx", style }).dismissed, true)

  habits.setOptOut({ account: "b", optOut: true })
  assert.equal(habits.isOptedOut("b"), true)
  assert.equal(habits.isOptedOut("a"), false)
  assert.equal(habits.suggestion({ account: "b", kind: "fx", style }).suggested, false)
  habits.clear("b")
  assert.equal(habits.isOptedOut("b"), true)
  assert.equal(habits.isOptedOut("a"), false)
})

test("dismissal prevents repeated suggestions and recording for that exact style", () => {
  const habits = createHabitTracker()
  const style = fx()
  const other = fx(60)
  habits.record({ account: "a", kind: "fx", style, card: "1" })
  habits.record({ account: "a", kind: "fx", style, card: "2" })
  assert.equal(habits.suggestion({ account: "a", kind: "fx", style }).suggested, true)
  assert.deepEqual(habits.dismiss({ account: "a", kind: "fx", style }), {
    dismissed: true,
    already: false,
    reason: "dismissed",
  })
  assert.deepEqual(habits.dismiss({ account: "a", kind: "fx", style }), {
    dismissed: false,
    already: true,
    reason: "already",
  })
  assert.equal(habits.suggestion({ account: "a", kind: "fx", style }).suggested, false)
  assert.equal(habits.suggestion({ account: "a", kind: "fx", style }).dismissed, true)
  const denied = habits.record({ account: "a", kind: "fx", style, card: "3" })
  assert.equal(denied.recorded, false)
  assert.equal(denied.reason, "dismissed")
  assert.equal(habits.suggestion({ account: "a", kind: "fx", style }).distinctCards, 0)

  // Another style is still learned and can be suggested independently.
  habits.record({ account: "a", kind: "fx", style: other, card: "1" })
  habits.record({ account: "a", kind: "fx", style: other, card: "2" })
  assert.equal(habits.suggestion({ account: "a", kind: "fx", style: other }).suggested, true)
})

test("capture disabled records nothing and suggests nothing", () => {
  const habits = createHabitTracker()
  const style = fx()
  for (const capture of [false, null, "true", 1]) {
    const result = habits.record({ account: "a", kind: "fx", style, card: "1", capture })
    assert.equal(result.recorded, false)
    assert.equal(result.reason, "capture")
  }
  assert.equal(habits.stats("a").styles, 0)
  assert.deepEqual(habits.suggestion({ account: "a", kind: "fx", style, capture: false }), {
    suggested: false,
    distinctCards: 0,
    dismissed: false,
    optedOut: false,
  })
  // Explicit capture: true is required to count; the default remains enabled.
  assert.equal(habits.record({ account: "a", kind: "fx", style, card: "1", capture: true }).recorded, true)
  assert.equal(habits.record({ account: "a", kind: "fx", style, card: "2" }).suggested, true)
  // Turning capture off hides an existing suggestion without deleting it.
  assert.equal(habits.suggestion({ account: "a", kind: "fx", style, capture: false }).suggested, false)
  assert.equal(habits.suggestion({ account: "a", kind: "fx", style, capture: true }).suggested, true)
})

test("opt-out stops recording and suggestions without erasing, and clear wipes the session learning", () => {
  const habits = createHabitTracker()
  const style = fx()
  habits.record({ account: "a", kind: "fx", style, card: "1" })
  habits.record({ account: "a", kind: "fx", style, card: "2" })
  assert.equal(habits.setOptOut({ account: "a", optOut: true }).changed, true)
  assert.equal(habits.setOptOut({ account: "a", optOut: true }).changed, false)
  assert.equal(habits.suggestion({ account: "a", kind: "fx", style }).suggested, false)
  assert.equal(habits.suggestion({ account: "a", kind: "fx", style }).optedOut, true)
  const blocked = habits.record({ account: "a", kind: "fx", style, card: "3" })
  assert.equal(blocked.recorded, false)
  assert.equal(blocked.reason, "optout")
  assert.equal(habits.stats("a").styles, 1)

  const cleared = habits.clear("a")
  assert.equal(cleared.cleared, true)
  assert.equal(cleared.styles, 1)
  assert.equal(habits.stats("a").styles, 0)
  assert.equal(habits.isOptedOut("a"), true)
  assert.equal(habits.setOptOut({ account: "a", optOut: false }).changed, true)
  assert.equal(habits.suggestion({ account: "a", kind: "fx", style }).suggested, false)
  assert.equal(habits.stats("a").styles, 0)
})

test("clear also removes dismissed styles and is scoped", () => {
  const habits = createHabitTracker()
  const style = fx()
  habits.record({ account: "a", kind: "fx", style, card: "1" })
  habits.dismiss({ account: "a", kind: "fx", style })
  habits.record({ account: "b", kind: "fx", style, card: "1" })
  assert.equal(habits.stats("a").dismissed, 1)
  assert.deepEqual(habits.clear("a"), { cleared: true, styles: 0, dismissed: 1 })
  assert.equal(habits.stats("a").dismissed, 0)
  assert.equal(habits.suggestion({ account: "a", kind: "fx", style }).dismissed, false)
  assert.equal(habits.stats("b").styles, 1)
  // After clearing, the style can be learned again.
  habits.record({ account: "a", kind: "fx", style, card: "1" })
  assert.equal(habits.record({ account: "a", kind: "fx", style, card: "2" }).suggested, true)
})

test("state stays bounded: accounts, styles, cards and dismissals", () => {
  const habits = createHabitTracker({
    accounts: 2,
    stylesPerAccount: 3,
    cardsPerStyle: 4,
    dismissedPerAccount: 2,
    threshold: 2,
  })
  for (let account = 0; account < 5; account += 1)
    habits.record({ account: `owner-${account}`, kind: "fx", style: fx(15 + account), card: "1" })
  assert.equal(habits.stats().accounts, 2)
  assert.equal(habits.suggestion({ account: "owner-0", kind: "fx", style: fx(15) }).distinctCards, 0)
  assert.equal(habits.suggestion({ account: "owner-4", kind: "fx", style: fx(19) }).distinctCards, 1)

  const owner = "owner-4"
  for (let n = 0; n < 20; n += 1)
    habits.record({ account: owner, kind: "fx", style: fx(20 + n), card: `card-${n}` })
  assert.equal(habits.stats(owner).styles, 3)
  assert.equal(habits.stats(owner).cards, 3)
  assert.equal(habits.suggestion({ account: owner, kind: "fx", style: fx(20) }).distinctCards, 0)

  const style = fx(39)
  for (let n = 0; n < 20; n += 1) habits.record({ account: owner, kind: "fx", style, card: `c-${n}` })
  const bounded = habits.record({ account: owner, kind: "fx", style, card: "c-extra" })
  assert.equal(bounded.distinctCards, 4)
  assert.equal(bounded.cardAdded, false)
  assert.ok(habits.stats(owner).cards <= 3 * 4)
  assert.equal(habits.stats(owner).cards, 6, "two oldest styles keep one card, the newest holds four cards")

  for (let n = 0; n < 10; n += 1)
    habits.dismiss({ account: owner, kind: "fx", style: fx(50 + n) })
  assert.equal(habits.stats(owner).dismissed, 2)
  assert.equal(habits.suggestion({ account: owner, kind: "fx", style: fx(50) }).dismissed, false)
  assert.equal(habits.suggestion({ account: owner, kind: "fx", style: fx(59) }).dismissed, true)
})

test("default limits are bounded and invalid inputs are ignored", () => {
  const habits = createHabitTracker()
  assert.deepEqual(habits.limits, HABIT_LIMITS)
  for (const bad of [
    {},
    { account: "", kind: "fx", style: fx(), card: "1" },
    { account: "a", kind: "fx", style: fx(), card: "" },
    { account: "a", kind: 42, style: fx(), card: "1" },
    { account: "a", kind: "fx", style: null, card: "1" },
  ]) {
    const result = habits.record(bad)
    assert.equal(result.recorded, false)
    assert.equal(result.reason, "invalid")
  }
  assert.equal(habits.suggestion({ account: "unknown", kind: "fx", style: fx() }).suggested, false)
  assert.equal(habits.dismiss({ account: "a", kind: "fx", style: "" }).dismissed, false)
  assert.equal(habits.setOptOut({ account: "a", optOut: "yes" }).changed, false)
  assert.equal(habits.clear("a").cleared, false)
  assert.equal(habits.stats().accounts, 0)

  for (let n = 0; n < 30; n += 1) {
    const owner = `acc-${n}`
    for (let s = 0; s < 80; s += 1)
      for (let c = 0; c < 10; c += 1)
        habits.record({ account: owner, kind: "fx", style: fx(s), card: `${owner}-${c}` })
  }
  const all = habits.stats()
  assert.ok(all.accounts <= HABIT_LIMITS.accounts)
  assert.ok(all.styles <= HABIT_LIMITS.accounts * HABIT_LIMITS.stylesPerAccount)
  assert.ok(all.cards <= all.styles * HABIT_LIMITS.cardsPerStyle)
})

test("subscribers are notified on real changes and can unsubscribe", () => {
  const habits = createHabitTracker()
  const seen = []
  const off = habits.subscribe(() => seen.push(habits.version()))
  const style = fx()
  habits.record({ account: "a", kind: "fx", style, card: "1" })
  const afterFirst = seen.length
  habits.record({ account: "a", kind: "fx", style, card: "1" })
  assert.equal(seen.length, afterFirst, "repeating the same card does not notify")
  habits.record({ account: "a", kind: "fx", style, card: "2" })
  habits.dismiss({ account: "a", kind: "fx", style })
  habits.dismiss({ account: "a", kind: "fx", style })
  habits.setOptOut({ account: "a", optOut: true })
  habits.setOptOut({ account: "a", optOut: true })
  assert.equal(seen.length, afterFirst + 3)
  off()
  const before = seen.length
  habits.setOptOut({ account: "a", optOut: false })
  assert.equal(seen.length, before)
  assert.ok(habits.version() > seen.at(-1))
})
