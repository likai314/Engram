import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Topic, TopicGroup } from '../shared/types'
import { AppError } from '../shared/errors'
import { grammarTreeSchema } from '../shared/validation'
import { getContentDir } from './paths'

export interface ContentBundle {
  groups: TopicGroup[]
  topicsById: Map<string, Topic>
  docs: Map<string, string>
}

let bundle: ContentBundle | null = null

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new AppError('CONTENT_INVALID', `无法读取内容文件 ${path}：${message}`)
  }
}

function titleFromMarkdown(markdown: string, fallback: string): string {
  const match = /^#\s+(.+)$/m.exec(markdown)
  return match?.[1]?.trim() || fallback
}

export function loadContent(): ContentBundle {
  const contentDir = getContentDir()
  const treePath = join(contentDir, 'grammar-tree.json')

  if (!existsSync(treePath)) {
    throw new AppError('CONTENT_MISSING', `缺少语法树文件：${treePath}`)
  }

  const treeResult = grammarTreeSchema.safeParse(readJson(treePath))
  if (!treeResult.success) {
    throw new AppError('CONTENT_INVALID', `语法树格式不正确：${treeResult.error.message}`)
  }

  const topicsById = new Map<string, Topic>()
  const docs = new Map<string, string>()
  const groups: TopicGroup[] = treeResult.data.groups.map((group) => ({
    id: group.id,
    name: group.name,
    topics: group.topics.map((topic) => {
      const docPath = join(contentDir, topic.doc)
      const available = existsSync(docPath)
      const resolved: Topic = {
        ...topic,
        difficulty: topic.difficulty as Topic['difficulty'],
        available
      }

      if (available) {
        docs.set(topic.id, readFileSync(docPath, 'utf8'))
      }

      topicsById.set(topic.id, resolved)
      return resolved
    })
  }))

  bundle = { groups, topicsById, docs }
  return bundle
}

export function getContent(): ContentBundle {
  if (!bundle) throw new AppError('CONTENT_NOT_LOADED', '内容尚未加载')
  return bundle
}

export function getTopicDoc(topicId: string): { title: string; markdown: string } {
  const content = getContent()
  const topic = content.topicsById.get(topicId)
  const markdown = content.docs.get(topicId)
  if (!topic || !markdown) {
    throw new AppError('TOPIC_DOC_NOT_FOUND', '这个主题还没有规则卡')
  }
  return { title: titleFromMarkdown(markdown, topic.name), markdown }
}
