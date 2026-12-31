import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/gioco_capodanno/',
  plugins: [react()],
  // I browser delle TV sono spesso fermi a versioni di Chrome di qualche anno fa.
  build: { target: 'es2019', cssTarget: 'chrome80' },
})
