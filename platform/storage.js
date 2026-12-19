// The game's SDK owns caching, conflict resolution and retries.
function hopriftStorage(progress, nonce, ops) {
    globalThis.hopriftBoot = { progress, nonce, ops }
}
