function hopriftStorage({ state, revision }, nonce, lobby) {
    const changes = new Map()
    let saving = false,
        failed = false
    async function sync(save) {
        const response = await fetch('/hoprift/progress', {
            method: save ? 'PUT' : 'GET',
            cache: 'no-store',
            keepalive: !!save && JSON.stringify(state).length < 16000,
            headers: { 'content-type': 'application/json', 'x-hoprift-tab': nonce },
            body: save ? JSON.stringify({ state, revision }) : undefined,
        })
        if ([401, 403].includes(response.status)) {
            location.replace(lobby)
            throw Error('Sitzung abgelaufen')
        }
        if (response.status === 409) return null
        if (!response.ok) throw Error('Spielstand nicht gespeichert')
        return response.json()
    }
    function warn() {
        if (failed) return
        failed = true
        const msg = document.createElement('div')
        msg.textContent = 'Hoprift ist nicht erreichbar. Spielstand noch nicht synchronisiert.'
        msg.style.cssText =
            'position:fixed;bottom:0;left:0;z-index:2147483647;background:#261744;color:white;padding:10px'
        msg.id = 'hoprift-warning'
        document.body?.append(msg)
    }
    async function flush() {
        if (saving || !changes.size) return
        saving = true
        let wait = 0
        try {
            const sent = new Map(changes)
            const saved = await sync(true)
            if (!saved) {
                const fresh = await sync(false)
                revision = fresh.revision
                state = fresh.state
                for (const [key, value] of changes) state[key] = value
                wait = 100
            } else {
                revision = saved.revision
                for (const [key, value] of sent) if (changes.get(key) === value) changes.delete(key)
                failed = false
                document.getElementById('hoprift-warning')?.remove()
            }
        } catch {
            warn()
            wait = 3000
        } finally {
            saving = false
            if (changes.size) setTimeout(flush, wait)
        }
    }
    globalThis.hopriftStorage = {
        getItem(key) {
            return Object.hasOwn(state, key) && typeof state[key] === 'string' ? state[key] : null
        },
        setItem(key, value) {
            if (!/^(apex-|riptide\.)/.test(key) || state[key] === String(value)) return
            state[key] = String(value)
            changes.set(key, state[key])
            void flush()
        },
    }
    setInterval(
        () =>
            sync(false)
                .then(() => {
                    if (!changes.size) {
                        failed = false
                        document.getElementById('hoprift-warning')?.remove()
                    }
                })
                .catch(warn),
        15000
    )
}
