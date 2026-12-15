// apps/web/app/api/auth/[...nextauth]/route.ts
import NextAuth from "next-auth"
import { authOptions, withDemoProvider } from "@/lib/auth"
import { demoEnvOn, isDemo } from "@/lib/demo/config"

const handler = NextAuth(authOptions)

// On a demo server the same handler with one more way in: the "demo" provider
// (lib/auth.ts). Built the first time it is needed, and never on a server
// without DEMO_MODE, which goes straight to the handler above as it always has.
let demoHandler: typeof handler | null = null

function auth(...args: Parameters<typeof handler>): ReturnType<typeof handler> {
  if (!demoEnvOn()) return handler(...args)
  return isDemo().then((demo) => {
    if (!demo) return handler(...args)
    demoHandler ??= NextAuth(withDemoProvider(authOptions))
    return demoHandler(...args)
  })
}

export { auth as GET, auth as POST }
