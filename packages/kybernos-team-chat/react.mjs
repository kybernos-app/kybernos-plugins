// A reaction to a teammate's message. The tool only answers « noted »: the call itself, already in the agent's log, is what the tab reads. It
// wakes nobody and sends no message, so an « ok 👍 » costs no turn to the colleague.
export const REACT_TOOL = 'team_react'
const EMOJI = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2})[\p{Emoji_Modifier}\u200d\ufe0f\p{Extended_Pictographic}]*$/u
export const isEmoji = (s) => typeof s === 'string' && s.length <= 16 && EMOJI.test(s)
export const reactTool = () => ({
  name: REACT_TOOL,
  description: 'Put one emoji reaction on a message a teammate sent you in the team chat. It is shown under their message, wakes nobody and expects no answer. Use it instead of a message that would only say yes, thanks or well done.',
  parameters: {
    type: 'object',
    additionalProperties: false,
    properties: {
      author: { type: 'string', description: 'Name of the teammate who wrote the message, as in list_agents.' },
      quote: { type: 'string', description: 'Four to eight consecutive words copied exactly from that message.' },
      emoji: { type: 'string', description: 'One emoji.' }
    },
    required: ['author', 'quote', 'emoji']
  },
  output: {
    schema: { type: 'object', additionalProperties: false, properties: { ok: { type: 'boolean' } }, required: ['ok'] },
    render: (args, value) => [{ type: 'text', text: value.ok ? 'reaction shown' : 'not shown: one emoji only' }]
  },
  async execute (args) { return { ok: isEmoji(args?.emoji) } }
})
