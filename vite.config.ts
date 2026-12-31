import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/gioco_capodanno/',
  plugins: [react()],
})
