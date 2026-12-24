import '@fontsource/baloo-bhaijaan-2/latin-700.css'
import '@fontsource/baloo-bhaijaan-2/latin-800.css'
import '@fontsource/baloo-bhaijaan-2/arabic-800.css'
import './ui/style.css'
import { Game } from './game'

declare global { interface Window { game?: Game } }

// Signs and tags are painted on canvases, so the letters have to be there first.
await Promise.race([Promise.all([document.fonts.load('800 40px "Baloo Bhaijaan 2"', 'Rush'), document.fonts.load('800 40px "Baloo Bhaijaan 2"', 'چائے'), document.fonts.load('700 20px "Baloo Bhaijaan 2"', 'Rush')]), new Promise((r) => setTimeout(r, 2500))])
try { window.game = new Game() } catch (e) {
  console.error(e); document.getElementById('screen')!.innerHTML = '<div class="panel"><h2>This browser cannot draw the city</h2><p class="lead">The game needs WebGL 2. Please try a current Chrome, Edge, Firefox or Safari.</p></div>'
}
