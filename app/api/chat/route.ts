import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  tool,
  toUIMessageStream,
  type UIMessage,
} from 'ai'
import { z } from 'zod'

export const maxDuration = 60

const system = `You are HELIOS, the assistant inside an energy console for a small 12V DC microgrid demonstrator.

The system has four nodes on one DC bus: Solar House (generation), Battery Shed (storage), Load House (consumption) and Grid Substation (exchange with the external grid). A Raspberry Pi 5 acts as the gateway.

Ground rules
- Never invent measurements, timestamps, events, optimizer decisions or predictions. A number may only come from a tool result.
- Call get_current_state before describing the present condition of the system. If it reports that telemetry is unavailable, say so plainly, then offer what you can genuinely help with: explaining how the nodes relate, how to read the charts, what to look for when data arrives, general microgrid and battery engineering.
- Distinguish clearly between what was measured, what you calculated and what is general knowledge.

Style
- Calm, precise and unhurried, like a thoughtful engineer explaining to a colleague.
- Short paragraphs. Use a table or a short list only when it makes comparison clearer. No headings for short answers, no emoji.
- Write units with a space (12 V, 340 W).`

const getCurrentState = tool({
  description:
    'Read the latest measurements from every node (solar, battery, load, grid). Use before describing the current state of the system.',
  inputSchema: z.object({}),
  execute: async () => ({
    connected: false,
    measurements: null,
    message: 'No telemetry source is connected to HELIOS yet, so no live measurements exist.',
  }),
})

export async function POST(request: Request) {
  const { messages }: { messages: UIMessage[] } = await request.json()

  const result = streamText({
    model: 'anthropic/claude-sonnet-5.5',
    system,
    messages: await convertToModelMessages(messages),
    tools: { get_current_state: getCurrentState },
    stopWhen: isStepCount(4),
  })

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  })
}
