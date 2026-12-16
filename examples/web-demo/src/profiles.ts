type Profile = { id: string; name: string }
type Summary = { scene: string; rounds: number; wins: number; points: number; seconds: number }
type Entry = {
    id: string
    film: number
    scene: string
    round: number
    ended: number
    rank: number
    phase: string
    score: number
    seconds: number
}
type History = { rows: Entry[]; summary: Summary[] }

const accountKey = 'kern:session'
export function session() {
    try {
        return sessionStorage.getItem(accountKey) ?? undefined
    } catch {
        return undefined
    }
}

export function request<T>(action: string, fields: object = {}): Promise<T> {
    return new Promise((resolve, reject) => {
        const socket = new WebSocket('ws://' + location.host + '/kern-room')
        const timeout = setTimeout(() => socket.close(), 6000)
        socket.onopen = () =>
            socket.send(JSON.stringify({ type: 'profiles', action, ...fields, session: session() }))
        socket.onmessage = (e) => {
            const response = JSON.parse(e.data)
            if (response.error) reject(Error(response.error))
            else resolve(response.data)
        }
        socket.onclose = () => {
            clearTimeout(timeout)
            reject(Error('Lokaler Profilserver nicht erreichbar'))
        }
    })
}
function modeName(mode: string) {
    return mode === 'racing' ? 'Sprint' : 'Parcours'
}
function duration(seconds: number) {
    const total = Math.round(seconds)
    return Math.floor(total / 60) + ' min ' + (total % 60) + ' s'
}
export function profilePicker(controls: HTMLElement, key: string) {
    const row = document.createElement('div')
    row.className = 'picker'
    row.innerHTML = `<select aria-label="Lokales Profil" id="profile"><option value="">Gast</option></select>
 <button type="button" id="new-profile">Profil / Konto</button><button type="button" id="history" disabled>Verlauf</button>`
    controls.prepend(row)
    const select = row.querySelector('select')!
    const historyButton = row.querySelector<HTMLButtonElement>('#history')!
    const dialog = document.createElement('dialog')
    dialog.className = 'profiles'
    dialog.innerHTML = `<button id="close" aria-label="Schließen">×</button>
 <small>LOKALER SERVER</small><h2></h2>
 <form><label>Aktion<select id="account-action"><option value="create">Gemeinsames Profil erstellen</option><option value="register">Lokales Konto erstellen</option><option value="login">Einloggen</option></select></label>
 <label id="user-name">Anzeigename<input id="nickname" autocomplete="username" maxlength="24" required></label>
 <label id="secret" hidden>Passwort (12–128 Zeichen)<input id="password" type="password" minlength="12" maxlength="128" autocomplete="new-password" disabled></label>
 <p id="hint">Gemeinsame Profile und deren Verlauf sind für alle am lokalen Server zugänglich.</p>
 <button id="save-profile">Profil erstellen</button></form>
 <section class="log">
 <div class="filters"><label>Modus<select id="filter-mode"><option value="">Alle</option><option value="racing">Sprint</option><option value="character">Parcours</option></select></label>
 <label>Von<input type="date" id="from"></label><label>Bis<input type="date" id="until"></label></div>
 <div id="summary"></div>
 <table><thead><tr><th>Datum</th><th>Modus</th><th>Platz</th><th>Punkte</th><th>Zeit</th><th>Replay</th></tr></thead><tbody></tbody></table>
 <div class="pages"><button id="prev">Zurück</button><span></span><button id="next">Weiter</button></div>
 </section><div role="status"></div>`
    document.body.append(dialog)
    const title = dialog.querySelector('h2')!
    const form = dialog.querySelector('form')!
    const log = dialog.querySelector<HTMLElement>('.log')!
    const status = dialog.querySelector<HTMLElement>('[role=status]')!
    const name = dialog.querySelector<HTMLInputElement>('#nickname')!
    const button = (id: string) => dialog.querySelector<HTMLButtonElement>('#' + id)!
    const summary = log.querySelector<HTMLElement>('#summary')!
    const tbody = log.querySelector('tbody')!
    const mode = log.querySelector('select')!
    const from = log.querySelector<HTMLInputElement>('#from')!
    const until = log.querySelector<HTMLInputElement>('#until')!
    let version = 0,
        page = 0
    function choose() {
        historyButton.disabled = !select.value
        try {
            sessionStorage.setItem(key, select.value)
        } catch {
            /* optional */
        }
    }
    async function refresh() {
        const before = select.value
        try {
            const profiles = await request<Profile[]>('list')
            let current = select.value
            if (!current && !before)
                try {
                    current = sessionStorage.getItem(key) ?? ''
                } catch {
                    /* optional */
                }
            select.replaceChildren(new Option('Gast', ''), ...profiles.map((p) => new Option(p.name, p.id)))
            select.value = profiles.some((p) => p.id === current) ? current : ''
            choose()
        } catch {
            select.title = 'Profile nicht erreichbar'
        }
    }
    select.onchange = choose
    const action = form.querySelector<HTMLSelectElement>('#account-action')!
    const password = form.querySelector<HTMLInputElement>('#password')!
    const submit = button('save-profile')
    const labels: Record<string, string> = {
        create: 'Profil erstellen',
        register: 'Konto erstellen',
        login: 'Einloggen',
        logout: 'Abmelden',
    }
    function update() {
        const auth = action.value === 'register' || action.value === 'login'
        name.disabled = dialog.querySelector<HTMLElement>('#user-name')!.hidden = action.value === 'logout'
        password.disabled = dialog.querySelector<HTMLElement>('#secret')!.hidden = !auth
        password.required = auth
        password.value = ''
        password.setAttribute('autocomplete', action.value === 'login' ? 'current-password' : 'new-password')
        submit.textContent = labels[action.value]
        dialog.querySelector('#hint')!.textContent = auth
            ? 'Lokales Konto für diesen Server. Der Name ist in der Runde sichtbar. Aufnahmen werden mit Mitspielern geteilt.'
            : name.disabled
              ? 'Sitzung in diesem Tab beenden.'
              : 'Gemeinsame Profile und deren Verlauf sind für alle am lokalen Server zugänglich.'
        status.textContent = ''
    }
    action.onchange = update
    dialog.onclose = () => {
        password.value = ''
    }
    void refresh()
    button('close').onclick = () => dialog.close()
    row.querySelector<HTMLButtonElement>('#new-profile')!.onclick = () => {
        log.hidden = true
        form.hidden = false
        title.textContent = 'Profil und Konto'
        const options = session() ? ['logout', 'create'] : ['create', 'register', 'login']
        action.replaceChildren(
            ...options.map((v) => new Option(v === 'create' ? 'Gemeinsames Profil erstellen' : labels[v], v))
        )
        update()
        status.textContent = ''
        dialog.showModal()
        name.focus()
    }
    form.onsubmit = async (e) => {
        e.preventDefault()
        button('save-profile').disabled = true
        try {
            const mode = action.value
            if (mode === 'logout') {
                await request('logout')
                sessionStorage.removeItem(accountKey)
                select.value = ''
                choose()
                await refresh()
            } else {
                let profile: Profile
                if (mode === 'create') profile = await request<Profile>('create', { name: name.value })
                else {
                    const result = await request<{ profile: Profile; token: string }>(mode, {
                        name: name.value,
                        password: password.value,
                    })
                    sessionStorage.setItem(accountKey, result.token)
                    profile = result.profile
                }
                select.add(new Option(profile.name, profile.id))
                select.value = profile.id
            }
            choose()
            name.value = ''
            dialog.close()
        } catch (err) {
            status.textContent = (err as Error).message
        } finally {
            button('save-profile').disabled = false
        }
    }
    function date(input: HTMLInputElement, nextDay = false) {
        if (!input.value) return undefined
        const local = new Date(input.value + 'T00:00:00')
        if (nextDay) local.setDate(local.getDate() + 1)
        return local.getTime()
    }
    async function show(index = 0) {
        const seq = ++version
        summary.replaceChildren()
        tbody.replaceChildren()
        status.textContent = 'Lade Verlauf …'
        button('prev').disabled = button('next').disabled = true
        try {
            const data = await request<History>('history', {
                id: select.value,
                mode: mode.value,
                from: date(from),
                until: date(until, true),
                page: index,
            })
            if (seq !== version) return
            page = index
            const total = data.summary.reduce((sum, s) => sum + s.rounds, 0)
            for (const s of data.summary) {
                const item = document.createElement('p')
                item.textContent =
                    modeName(s.scene) +
                    ' · ' +
                    s.rounds +
                    ' Runden · ' +
                    s.wins +
                    ' Siege · ' +
                    s.points +
                    ' Punkte · ' +
                    duration(s.seconds)
                summary.append(item)
            }
            for (const r of data.rows) {
                const tr = tbody.insertRow()
                const label =
                    r.phase === 'timeout'
                        ? 'Zeit aus'
                        : r.phase === 'blocked'
                          ? 'Blockiert'
                          : r.seconds.toFixed(2) + ' s'
                for (const value of [
                    new Date(r.ended).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }),
                    modeName(r.scene),
                    r.rank + '.',
                    String(r.score),
                    label,
                ])
                    tr.insertCell().textContent = value
                const cell = tr.insertCell()
                if (!r.film) {
                    cell.textContent = 'Fehlt'
                    continue
                }
                const open = document.createElement('a')
                open.textContent = 'Ansehen'
                open.href =
                    (r.scene === 'racing' ? '/sprint.html' : '/parcours.html') +
                    '?net&film=' +
                    r.id +
                    '&player=' +
                    select.value
                const del = document.createElement('button')
                del.textContent = 'Löschen'
                del.onclick = async () => {
                    if (!confirm('Diese Aufnahme für alle Teilnehmer löschen? Die Wertung bleibt erhalten.'))
                        return
                    try {
                        await request('erase', { id: select.value, game: r.id })
                        await show(index)
                    } catch (err) {
                        status.textContent = (err as Error).message
                    }
                }
                cell.append(open, del)
            }
            status.textContent = total ? '' : 'Keine Runden in diesem Zeitraum.'
            log.querySelector('.pages span')!.textContent =
                page + 1 + ' / ' + Math.max(1, Math.ceil(total / 10))
            button('prev').disabled = !page
            button('next').disabled = (page + 1) * 10 >= total
        } catch (err) {
            if (seq === version) status.textContent = (err as Error).message
        }
    }
    button('prev').onclick = () => void show(page - 1)
    button('next').onclick = () => void show(page + 1)
    for (const filter of [mode, from, until]) filter.onchange = () => void show()
    historyButton.onclick = () => {
        log.hidden = false
        form.hidden = true
        title.textContent = select.selectedOptions[0].text
        dialog.showModal()
        void show()
    }
    return select
}
