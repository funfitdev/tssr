import { router } from './routes'

const port = Number(process.env.PORT ?? 3000)

Bun.serve({
  port,
  routes: {
    '/public/*': (req) => {
      const path = new URL(req.url).pathname.slice(1)
      return new Response(Bun.file(path))
    },
    '/*': router.handle,
  },
})

console.log(`Listening on http://localhost:${port}`)
