import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

const BACKEND = process.env.HELIOS_API_URL || 'http://127.0.0.1:3001'

type Context = { params: Promise<{ path: string[] }> }

async function forward(request: Request, context: Context) {
  const { path } = await context.params
  const search = new URL(request.url).search
  const target = `${BACKEND}/api/${path.join('/')}${search}`

  const init: RequestInit = {
    method: request.method,
    cache: 'no-store',
    headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
    signal: AbortSignal.timeout(55000),
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const body = await request.text()
    if (body) init.body = body
  }

  try {
    const response = await fetch(target, init)
    const payload = await response.text()
    return new NextResponse(payload, {
      status: response.status,
      headers: {
        'content-type': response.headers.get('content-type') || 'application/json',
        'cache-control': 'no-store',
      },
    })
  } catch (error) {
    const offline = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'TypeError')
    return NextResponse.json(
      {
        ok: false,
        error: offline
          ? 'The HELIOS backend is not running. Start it with "npm run server" (port 3001).'
          : 'The HELIOS backend returned an unexpected error.',
      },
      { status: 503 },
    )
  }
}

export const GET = forward
export const POST = forward
export const PUT = forward
export const DELETE = forward
