/* Synchronous, external first-paint theme initialization. No credentials or application data. */
;(function () {
  'use strict'
  if (window.TwinkleTheme) return
  var key = 'twinkle.theme.preference.v1'
  var modes = ['light', 'dark', 'system']
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null
  var listeners = new Set()
  var preference = 'system'
  var storageUnavailable = false
  var transitionVersion = 0
  function valid(value) {
    return modes.indexOf(value) >= 0 ? value : 'system'
  }
  try {
    preference = valid(window.localStorage.getItem(key))
  } catch (_) {
    storageUnavailable = true
  }
  function snapshot() {
    return {
      preference: preference,
      effective: preference === 'system' ? (media && media.matches ? 'dark' : 'light') : preference,
      storageUnavailable: storageUnavailable,
    }
  }
  function apply() {
    var state = snapshot()
    var root = document.documentElement
    var version = ++transitionVersion
    if (root.classList) root.classList.add('theme-applying')
    root.dataset.theme = state.effective
    root.dataset.themePreference = state.preference
    root.style.colorScheme = state.effective
    root.style.backgroundColor = state.effective === 'dark' ? '#181818' : '#fafafa'
    var meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', state.effective === 'dark' ? '#181818' : '#fafafa')
    listeners.forEach(function (listener) {
      listener(state)
    })
    function releaseTransitions() {
      if (root.classList && transitionVersion === version) root.classList.remove('theme-applying')
    }
    if (window.requestAnimationFrame)
      window.requestAnimationFrame(function () {
        window.requestAnimationFrame(releaseTransitions)
      })
    else releaseTransitions()
  }
  function setPreference(value) {
    if (modes.indexOf(value) < 0) return
    preference = value
    try {
      window.localStorage.setItem(key, value)
      storageUnavailable = false
    } catch (_) {
      storageUnavailable = true
    }
    apply()
  }
  function systemChanged() {
    if (preference === 'system') apply()
  }
  if (media && media.addEventListener) media.addEventListener('change', systemChanged)
  else if (media && media.addListener) media.addListener(systemChanged)
  window.addEventListener('storage', function (event) {
    if (event.key !== key && event.key !== null) return
    try {
      if (event.storageArea && event.storageArea !== window.localStorage) return
    } catch (_) {}
    preference = valid(event.key === null ? null : event.newValue)
    apply()
  })
  window.TwinkleTheme = Object.freeze({
    getSnapshot: snapshot,
    setPreference: setPreference,
    subscribe: function (listener) {
      listeners.add(listener)
      return function () {
        listeners.delete(listener)
      }
    },
  })
  apply()
})()
