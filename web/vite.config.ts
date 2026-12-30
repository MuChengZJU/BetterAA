import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { execFile } from 'node:child_process'
import path from 'node:path'

function localScraperApi(): Plugin {
  return {
    name: 'better-aa-scraper-api',
    configureServer(server) {
      server.middlewares.use('/api/refresh', (req, res, next) => {
        if (req.method !== 'POST') return next()
        const scriptPath = path.resolve(__dirname, '../scraper/scrape_aa.py')
        execFile('python3', [scriptPath, '--no-logos'], { timeout: 45000 }, (err, stdout, stderr) => {
          res.setHeader('Content-Type', 'application/json')
          if (err) {
            res.statusCode = 500
            res.end(JSON.stringify({ ok: false, error: err.message, stderr }))
            return
          }
          res.statusCode = 200
          res.end(JSON.stringify({ ok: true, output: stdout.trim() }))
        })
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localScraperApi()],
  server: {
    port: 5173,
    host: true,
  },
})
