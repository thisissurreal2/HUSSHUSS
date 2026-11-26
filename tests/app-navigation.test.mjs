import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

let vite, AppNavigation
before(async () => {
  vite = await createServer({server: {middlewareMode: true, hmr: false}, appType: 'custom'})
  AppNavigation = (await vite.ssrLoadModule('/src/AppNavigation.tsx')).AppNavigation
})
after(async () => { await vite?.close() })

function markup(activeTab, mobile) {
  return renderToStaticMarkup(createElement(AppNavigation, {activeTab, mobile, onNavigate: () => {}, renderIcon: () => null}))
}

test('desktop and mobile navigation expose six destinations and exactly one current page', () => {
  for (const mobile of [false, true]) {
    for (const [tab, label] of [['overview', 'Today'], ['rotation', 'Train'], ['isotefle', 'IsoTeFle'], ['history', 'History'], ['progress', 'Progress'], ['body', mobile ? 'Body measurements' : 'Measurements']]) {
      const html = markup(tab, mobile)
      assert.equal((html.match(/<button /g) ?? []).length, 6)
      assert.equal((html.match(/aria-current=/g) ?? []).length, 1)
      assert.match(html, new RegExp(`selected" aria-current="page" aria-label="${label}"`))
    }
  }
})

test('nested training views retain Train as the current navigation location without claiming the parent page is open', () => {
  for (const mobile of [false, true]) {
    for (const tab of ['extras', 'calisthenics']) {
      const html = markup(tab, mobile)
      assert.equal((html.match(/aria-current=/g) ?? []).length, 1)
      assert.match(html, /selected" aria-current="location" aria-label="Train"/)
      assert.doesNotMatch(html, /aria-current="page"/)
    }
  }
})
