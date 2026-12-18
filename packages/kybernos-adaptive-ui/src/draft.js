const refuse = () => false

// Pin the session generation at review time, not whichever chat is active later.
export function prepare(ctx, sessionId) {
  if (typeof sessionId !== "string" || !sessionId.trim()) return refuse
  let binding
  try {
    binding = ctx.sessions.binding(sessionId)
    if (binding?.sessionId !== sessionId) return refuse
  } catch {
    return refuse
  }

  return (text) => {
    if (typeof text !== "string" || !text.trim()) return false
    try {
      if (ctx.sessions.binding(sessionId) !== binding || binding.sessionId !== sessionId) return false
      const conversation = ctx.sessions.scope(sessionId)?.get("conversation")
      // DSH checks both draft text and attachments atomically at confirmation.
      return conversation?.input.requestDraftInitialization(binding, {
        prompt: text,
        whenDraftExists: "keep",
      }) === "applied"
    } catch {
      return false
    }
  }
}
