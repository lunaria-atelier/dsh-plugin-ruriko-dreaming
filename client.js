// DSH Web supplies React and the module loader. No bundler or external scripts.
window.__ModuleLoader__.load({
  id: 'dsh-plugin-ruriko-dreaming',
  factory(require) {
    const { createElement: h } = require('react')
    const id = 'ruriko-dreaming'
    const label = '梦境日记'

    function Moon({ size = 18 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true,
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.7,
        strokeLinecap: 'round', strokeLinejoin: 'round',
      },
      h('path', { d: 'M10 3a9.2 9.2 0 1 0 11 11A8 8 0 0 1 10 3Z' }),
      h('path', { d: 'M17 2.5Q17.5 6 21 6.5Q17.5 7 17 10.5Q16.5 7 13 6.5Q16.5 6 17 2.5Z' }))
    }

    function Diary() {
      // Stay inside the global panel. DSH reserves space above it on phones
      // for its own drawer opener. A fixed viewport overlay would cover that.
      return h('iframe', {
        title: label, src: '/ruriko-dreaming/', referrerPolicy: 'no-referrer',
        style: {
          display: 'block', border: 0, flex: '1 1 0%',
          minWidth: 0, minHeight: 0, width: '100%', height: '100%',
          marginTop: 'var(--dsh-frame-top-clearance, 0px)',
        },
      })
    }

    function apply(ctx) {
      // This gate hides the entry from viewers. Every actual HTTP request
      // is independently checked by the host, including direct bookmarks.
      const action = 'ruriko-dreaming/diary'
      function* mount() {
        yield ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: id,
        }, Diary))
        yield ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id, order: 15, label: () => label,
        }, Moon))
      }
      if (typeof ctx.remoteAccess.whenAccess === 'function') {
        ctx.remoteAccess.whenAccess(action, mount)
        return
      }
      // DSH 0.2.1 supplies observable access sources but no whenAccess.
      // No grant is defined for this private resource. Only owners pass.
      const access = ctx.remoteAccess.source?.(id, 'diary', action)
      if (!access) return
      ctx.effect(() => {
        let remove = []
        function clear() {
          for (const dispose of remove.splice(0).reverse()) dispose()
        }
        function sync() {
          if (!access.getSnapshot()) clear()
          else if (!remove.length) remove = [...mount()]
        }
        sync()
        const stop = access.subscribe(sync)
        return () => { stop(); clear() }
      })
    }

    return { inject: ['slots', 'remoteAccess'], apply }
  },
})
