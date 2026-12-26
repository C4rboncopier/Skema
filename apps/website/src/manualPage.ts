import { MANUAL, type Block } from './manualText.ts'
import places from './data/views.json' with { type: 'json' }

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const write = (block: Block): string => {
  switch (block.kind) {
    case 'text':
      return `<p>${escape(block.text)}</p>`
    case 'heading':
      return `<h3>${escape(block.text)}</h3>`
    case 'steps':
      return `<ol>${block.steps.map((s) => `<li>${escape(s)}</li>`).join('')}</ol>`
    case 'terms':
      return `<dl>${block.terms.map(([t, d]) => `<div><dt>${escape(t)}</dt><dd>${escape(d)}</dd></div>`).join('')}</dl>`
    case 'picture': {
      const size = `width="${places.width * 1.5}" height="${places.height * 1.5}" loading="lazy" decoding="async"`
      const one = (theme: string) =>
        `<img class="on-${theme}" src="/views/${block.view}-${theme}.webp" alt="${escape(block.alt)}" ${size} />`
      return `<figure>${one('light')}${one('dark')}</figure>`
    }
  }
}

export const manualNav = MANUAL.map(
  (group) =>
    `<li><b>${group.title}</b><ol>${group.chapters
      .map((c) => `<li><a href="#${c.id}">${escape(c.title)}</a></li>`)
      .join('')}</ol></li>`,
).join('')

export const manualPages = MANUAL.map(
  (group) =>
    `<div class="group">${group.chapters
      .map(
        (c) =>
          `<section id="${c.id}" data-chapter><h2><i class="stop"></i>${escape(c.title)}</h2>${c.blocks.map(write).join('')}</section>`,
      )
      .join('')}</div>`,
).join('')
