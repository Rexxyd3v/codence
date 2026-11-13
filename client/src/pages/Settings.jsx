import { Button, Heading } from '../components/ui.jsx'
import ProviderLogo from '../components/ProviderLogo.jsx'

const themes = [
  { id: 'dark', name: 'Dark', description: 'Soft dark workspace' },
  { id: 'light', name: 'Light', description: 'Bright workspace' },
]

export default function Settings({ theme, setTheme, provider, go }) {
  return (
    <div className="settings-page">
      <Heading
        title="Settings"
        label="Your preferences"
        description="Manage your workspace appearance and AI assistant."
      />
      <div className="form-grid">
        <div className="stack-form">
          <section className="panel padded panel-heading">
            <div><h2>Profile</h2><p className="muted">Manage your profile photo and sign-in details.</p></div>
            <Button onClick={() => go('account')}>Edit profile</Button>
          </section>
          <section className="panel padded stack-form">
            <h2>AI assistant</h2>
            <div className="panel-heading">
              <div className="actions">
                <span className="icon-tile">
                  <ProviderLogo provider={provider} />
                </span>
                <div>
                  <strong>{provider}</strong>
                  <small>Assistant used for code questions and edits</small>
                </div>
              </div>
              <Button onClick={() => go('ai-settings')}>Manage providers</Button>
            </div>
          </section>
        </div>
        <section className="panel padded stack-form">
          <div>
            <h2>Appearance</h2>
            <p className="muted">Choose the theme that feels comfortable for you.</p>
          </div>
          <fieldset className="theme-options">
            <legend className="sr-only">Color theme</legend>
            {themes.map(option => (
              <label
                key={option.id}
                className={'theme-option' + (theme === option.id ? ' is-selected' : '')}
              >
                <span className={'theme-preview theme-preview-' + option.id} aria-hidden="true">
                  <span className="theme-preview-sidebar" />
                  <span className="theme-preview-content">
                    <span />
                    <span />
                    <span />
                  </span>
                </span>
                <span className="theme-option-label">
                  <input
                    type="radio"
                    name="theme"
                    value={option.id}
                    checked={theme === option.id}
                    onChange={() => setTheme(option.id)}
                  />
                  <span>
                    <strong>{option.name}</strong>
                    <small>{option.description}</small>
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          <small>Your theme preference is saved on this browser.</small>
        </section>
      </div>
    </div>
  )
}
