import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { NodeDetail } from '@/components/helios/node-detail'
import { getNode, nodes } from '@/lib/nodes'

type Params = { params: Promise<{ node: string }> }

export function generateStaticParams() {
  return nodes.map((node) => ({ node: node.slug }))
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { node } = await params
  const definition = getNode(node)
  return { title: definition?.name ?? 'Node' }
}

export default async function NodePage({ params }: Params) {
  const { node: slug } = await params
  const node = getNode(slug)
  if (!node) notFound()

  return <NodeDetail slug={node.slug} />
}
