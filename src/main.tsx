import { createRoot } from 'react-dom/client'
import { loadFonts } from './card/type'
import { cardAsset } from './card/assets'
import App from './App'
import '@fontsource-variable/inter'
import '@fontsource-variable/space-grotesk'
import './styles.css'

const root = createRoot(document.getElementById('root')!)
function boot() {
  root.render(
    <div className="startup" role="status">
      <img width="34" height="34" src={cardAsset('/printcard.svg')} alt="Loading PrintCard" />
    </div>,
  )
  loadFonts()
    .then(() => root.render(<App />))
    .catch(() =>
      root.render(
        <div className="startup">
          <p>Couldn’t load the card fonts.</p>
          <button className="button primary" onClick={boot}>
            Try again
          </button>
        </div>,
      ),
    )
}
boot()
document.addEventListener(
  'keydown',
  (e) => {
    if (!e.metaKey && !e.ctrlKey) document.documentElement.classList.add('keyboard')
  },
  true,
)
document.addEventListener(
  'pointerdown',
  () => document.documentElement.classList.remove('keyboard'),
  true,
)
