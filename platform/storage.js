// The game's SDK owns caching, conflict resolution and retries.
function hopriftStorage(progress, nonce) {
    globalThis.hopriftBoot = { progress, nonce }
}
