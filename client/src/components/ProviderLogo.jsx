import { Icon } from './ui.jsx'

const providerLogos = {
  'Google Gemini': '/assets/ai-gemini.svg',
  'Anthropic Claude': '/assets/ai-claude.svg',
  OpenAI: '/assets/ai-openai.svg',
}

export default function ProviderLogo({ provider }) {
  const source = providerLogos[provider]
  if (!source) return <Icon name="spark-chat" />

  return (
    <img
      className={provider === 'OpenAI' ? 'provider-logo provider-logo-openai' : 'provider-logo'}
      src={source}
      alt={provider + ' logo'}
      width="24"
      height="24"
    />
  )
}
