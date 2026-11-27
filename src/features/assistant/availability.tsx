'use client';

import { createContext, useContext } from 'react';

/**
 * Whether this deployment can serve the model-editor assistant. Decided on the
 * server, per request, by the assistant module's `isAssistantConfigured()`, and
 * handed down from the editor layout, so the editor does not offer an assistant
 * whose endpoint would only answer that it is not configured.
 */
const AssistantAvailabilityContext = createContext(false);

export const AssistantAvailabilityProvider = AssistantAvailabilityContext.Provider;

export function useIsAssistantAvailable(): boolean {
  return useContext(AssistantAvailabilityContext);
}
