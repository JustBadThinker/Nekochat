import type { ProviderConfig } from '../types';

export interface OnboardingProviderInit {
  provMode: 'gemini' | 'openrouter' | 'openai' | 'custom';
  customPreset: 'anoman' | 'sumopod' | 'local' | 'other';
  endpoint: string;
  apiKey: string;
  modelId: string;
}

/**
 * Infers initial Onboarding Step 2 provider selection from an existing saved ProviderConfig
 * so replaying setup preserves user configuration instead of hardcoding Gemini/Anoman.
 */
export function inferOnboardingProviderInit(config?: Partial<ProviderConfig> | null): OnboardingProviderInit {
  const rawType = String(config?.providerType || config?.provider || '').toLowerCase();
  const baseUrl = String(config?.baseUrl || config?.customEndpoint || '').trim();
  const apiKey = String(config?.apiKey || '');
  const modelId = String(config?.model || config?.defaultModel || '').trim();

  if (rawType === 'gemini' || (!rawType && !baseUrl)) {
    return {
      provMode: 'gemini',
      customPreset: 'anoman',
      endpoint: baseUrl,
      apiKey,
      modelId: modelId || 'gemini-2.5-flash',
    };
  }

  if (rawType === 'openrouter' || baseUrl.toLowerCase().includes('openrouter.ai')) {
    return {
      provMode: 'openrouter',
      customPreset: 'other',
      endpoint: baseUrl || 'https://openrouter.ai/api/v1',
      apiKey,
      modelId: modelId || 'deepseek/deepseek-chat',
    };
  }

  if (rawType === 'openai' || baseUrl.toLowerCase().includes('api.openai.com')) {
    return {
      provMode: 'openai',
      customPreset: 'other',
      endpoint: baseUrl || 'https://api.openai.com/v1',
      apiKey,
      modelId: modelId || 'gpt-4o-mini',
    };
  }

  const lowerUrl = baseUrl.toLowerCase();
  let customPreset: 'anoman' | 'sumopod' | 'local' | 'other' = 'other';
  if (lowerUrl.includes('anoman')) customPreset = 'anoman';
  else if (lowerUrl.includes('sumopod')) customPreset = 'sumopod';
  else if (
    lowerUrl.includes('localhost') ||
    lowerUrl.includes('127.0.0.1') ||
    lowerUrl.includes('192.168.') ||
    lowerUrl.includes(':11434') ||
    lowerUrl.includes(':1234')
  ) {
    customPreset = 'local';
  }

  return {
    provMode: 'custom',
    customPreset,
    endpoint: baseUrl || 'https://api.anoman.io/v1',
    apiKey,
    modelId: modelId || 'gpt-4o-mini',
  };
}
