import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { GAME_NAME, ROLE } from './config'
import { Backdrop } from './Festive'
import { BoardApp } from './board/BoardApp'
import { HostApp } from './host/HostApp'
import { PlayerApp } from './player/PlayerApp'
import '@fontsource/mountains-of-christmas/latin-700.css'
import './styles/base.css'
import './styles/theme.css'

document.title = GAME_NAME
const App = { host: HostApp, board: BoardApp, player: PlayerApp }[ROLE]
createRoot(document.getElementById('root')!).render(<StrictMode><Backdrop /><App /></StrictMode>)
