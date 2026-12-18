import { defineConfig } from 'vite'
export default defineConfig({
    server: {
        host: '127.0.0.1',
        port: 5189,
        strictPort: true,
        proxy: {
            '/api/auth': 'http://127.0.0.1:5190',
            '/api/': { target: 'http://127.0.0.1:5191', ws: true },
        },
    },
})
