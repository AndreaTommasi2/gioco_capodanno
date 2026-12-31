import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ROLE } from './config'
import { BoardApp } from './board/BoardApp'
import { HostApp } from './host/HostApp'
import { PlayerApp } from './player/PlayerApp'
import './styles/base.css'

const App = { host: HostApp, board: BoardApp, player: PlayerApp }[ROLE]
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
