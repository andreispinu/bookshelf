import VendorAnthropic from '@anthropic-ai/sdk'
import { Anthropic as PostHogAnthropic } from '@posthog/ai/anthropic'
import { PostHog } from 'posthog-node'
import { randomUUID } from 'crypto'

const projectToken = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN
const host = process.env.NEXT_PUBLIC_POSTHOG_HOST
const anthropicApiKey = process.env.ANTHROPIC_API_KEY

if ((!projectToken || !host) && process.env.NODE_ENV !== 'production') {
  const missingVariable = projectToken
    ? 'NEXT_PUBLIC_POSTHOG_HOST'
    : 'NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN'
  console.warn(`${missingVariable} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${missingVariable} is configured`)
}

const posthog = projectToken && host
  ? new PostHog(projectToken, {
      host,
      flushAt: 1,
      flushInterval: 0,
      requestTimeout: 2000,
      fetchRetryCount: 0,
      // Don't send prompt/response content (incl. users' cover photos) — only
      // model, tokens, cost and latency.
      privacyMode: true,
    })
  : null

export const anthropic = posthog && anthropicApiKey
  ? new PostHogAnthropic({ apiKey: anthropicApiKey, posthog })
  : new VendorAnthropic({ apiKey: anthropicApiKey }) as unknown as PostHogAnthropic

const processSessionId = randomUUID()

export function aiObservabilityContext(distinctId: string, sessionId = processSessionId) {
  if (!posthog) return {}

  return {
    posthogDistinctId: distinctId,
    posthogTraceId: randomUUID(),
    posthogProperties: { $ai_session_id: sessionId },
  }
}

export async function flushAiObservability() {
  await posthog?.flush().catch(() => {})
}
