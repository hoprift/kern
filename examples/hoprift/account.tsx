import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
    hopriftGame,
    type GameId,
    type Progress,
    type Stats,
} from '../../packages/engine-runtime/src/hoprift.ts'
import { setFavorites } from './games.js'
import './account.css'

type Game = { id: GameId; title: string; stats: Stats; favorite: boolean }
type Profile = { name: string; code: string; avatar: string; games: Game[]; credits: number; plan: string }
type Friend = { name: string; code: string; incoming: boolean; accepted: boolean }
const play = new URLSearchParams(location.search).get('play')
const target = play === 'apex' || play === 'riptide' ? play : null
const channel = new BroadcastChannel('hoprift.account')
async function send<T>(path: string, method = 'GET', data?: unknown, token?: string): Promise<T> {
    const response = await fetch(path, {
        method,
        cache: 'no-store',
        headers: {
            ...(token ? { Authorization: 'Bearer ' + token } : {}),
            ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: JSON.stringify(data),
    })
    if (!response.ok) {
        if (response.status === 401) throw Error('Bitte prüfe deine Anmeldedaten oder melde dich erneut an.')
        if (response.status === 429) throw Error('Zu viele Versuche. Bitte warte eine Minute.')
        if (response.status === 409) throw Error('Dieser Eintrag existiert bereits.')
        if (response.status === 404) throw Error('Eintrag nicht gefunden. Bitte prüfe den Freundescode.')
        if (response.status >= 500) throw Error('Der Server ist gerade nicht erreichbar.')
        throw Error('Bitte prüfe deine Angaben.')
    }
    return response.json()
}
const auth = <T,>(path: string, data?: unknown) => send<T>('/api/auth/' + path, data ? 'POST' : 'GET', data)
async function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
    const { token } = await auth<{ token: string }>('token')
    return send<T>(path, method, data, token)
}
function Account() {
    const dialog = useRef<HTMLDialogElement>(null)
    const [user, setUser] = useState<Profile | null>(null)
    const [tab, setTab] = useState('Anmelden')
    const [error, setError] = useState('')
    const [note, setNote] = useState('')
    const [busy, setBusy] = useState(false)
    const [providers, setProviders] = useState<string[]>([])
    const [friends, setFriends] = useState<Friend[]>([])
    const [detail, setDetail] = useState<{
        game: Game
        progress: Progress
        leaders: { name: string; score: number }[]
    } | null>(null)
    const pending = useRef<string | null>(null)
    function show(next: string) {
        setError('')
        setNote('')
        setTab(next)
        dialog.current?.showModal()
    }
    function update(profile: Profile | null) {
        setUser(profile)
        setFavorites(profile?.games.filter((g) => g.favorite).map((g) => g.id) ?? [])
    }
    async function run(action: () => Promise<void>) {
        if (busy) return
        setBusy(true)
        setError('')
        setNote('')
        try {
            await action()
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Anfrage fehlgeschlagen.')
            dialog.current?.showModal()
        } finally {
            setBusy(false)
        }
    }
    async function refresh() {
        const profile = await api<Profile>('/api/me')
        update(profile)
        return profile
    }
    async function enter() {
        if (target) {
            const { url, ticket } = await hopriftGame(target, api).launch()
            const form = document.createElement('form')
            form.method = 'POST'
            form.action = new URL('/hoprift/start', url).href
            const input = document.createElement('input')
            input.type = 'hidden'
            input.name = 'ticket'
            input.value = ticket
            form.append(input)
            document.body.append(form)
            form.submit()
            return
        }
        await refresh()
        dialog.current?.close()
    }
    useEffect(() => {
        auth<string[]>('providers')
            .then(setProviders)
            .catch(() => {})
        run(async () => {
            if (await auth('get-session')) await enter()
            else if (target) show('Anmelden')
        })
        channel.onmessage = async () => {
            try {
                if (await auth('get-session')) await refresh()
                else update(null)
            } catch {
                update(null)
            }
        }
        return () => {
            channel.onmessage = null
        }
    }, [])
    useEffect(() => {
        function favorite(e: Event) {
            const id = (e.currentTarget as HTMLElement).dataset.fav as GameId
            if (!user) {
                pending.current = id
                show('Anmelden')
                return
            }
            run(async () => {
                const on = !user.games.find((g) => g.id === id)?.favorite
                await hopriftGame(id, api).favorite(on)
                await refresh()
                channel.postMessage('sync')
            })
        }
        const buttons = document.querySelectorAll('.heart')
        buttons.forEach((b) => b.addEventListener('click', favorite))
        return () => buttons.forEach((b) => b.removeEventListener('click', favorite))
    }, [user, busy])
    const signup = tab === 'Registrieren'
    async function signIn(data: FormData) {
        const values = Object.fromEntries(data)
        await auth(signup ? 'sign-up/email' : 'sign-in/email', values)
        if (pending.current) {
            await hopriftGame(pending.current as GameId, api).favorite(true)
            pending.current = null
        }
        channel.postMessage('sync')
        await enter()
    }
    async function social(action?: string, code?: string) {
        if (action) await api('/api/friends', 'POST', { action, code })
        setFriends(await api<Friend[]>('/api/friends'))
    }
    const submit = (fn: (values: FormData) => Promise<void>) => (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        const values = new FormData(e.currentTarget)
        run(() => fn(values))
    }
    return (
        <>
            <button
                className="account-button"
                disabled={busy}
                onClick={() => show(user ? 'Profil' : 'Anmelden')}
            >
                {user && <i className={user.avatar} />}
                {user?.name ?? 'Anmelden'}
            </button>
            <dialog
                ref={dialog}
                onClose={() => {
                    pending.current = null
                    if (target) location.replace('./#games')
                }}
            >
                <div className="account-head">
                    <img src={new URL('./assets/hoprift.svg', import.meta.url).href} alt="Hoprift" />
                    <button aria-label="Schließen" onClick={() => dialog.current?.close()}>
                        ×
                    </button>
                </div>
                {!user ? (
                    <>
                        <h2>{signup ? 'Konto erstellen' : 'Anmelden'}</h2>
                        <p>
                            {target
                                ? 'Melde dich an, um ' +
                                  (target === 'apex' ? 'Apex Rush' : 'Riptide') +
                                  ' zu starten.'
                                : 'Ein Konto für alle Hoprift-Spiele.'}
                        </p>
                        <form onSubmit={submit(signIn)}>
                            {signup && (
                                <label>
                                    Spielername
                                    <input
                                        autoComplete="nickname"
                                        name="name"
                                        required
                                        maxLength={24}
                                        pattern=".*\S.*"
                                    />
                                </label>
                            )}
                            <label>
                                E-Mail
                                <input type="email" name="email" autoComplete="email" required />
                            </label>
                            <label>
                                Passwort
                                <input
                                    type="password"
                                    autoComplete={signup ? 'new-password' : 'current-password'}
                                    name="password"
                                    minLength={10}
                                    required
                                    placeholder="Mindestens 10 Zeichen"
                                />
                            </label>
                            <button className="primary" disabled={busy}>
                                {signup ? 'Registrieren' : 'Anmelden'}
                            </button>
                        </form>
                        {providers.map((provider) => (
                            <button
                                key={provider}
                                onClick={() =>
                                    run(async () => {
                                        const result = await auth<{ url: string }>('sign-in/social', {
                                            provider,
                                            callbackURL: location.href,
                                        })
                                        location.assign(result.url)
                                    })
                                }
                            >
                                Weiter mit {provider}
                            </button>
                        ))}
                        <button className="link" onClick={() => show(signup ? 'Anmelden' : 'Registrieren')}>
                            {signup ? 'Schon registriert? Anmelden' : 'Kostenlos registrieren'}
                        </button>
                    </>
                ) : (
                    <>
                        <div className="tabs">
                            {['Profil', 'Spiele', 'Freunde', 'Passwort'].map((t) => (
                                <button
                                    className={tab === t ? 'active' : ''}
                                    key={t}
                                    onClick={() => {
                                        show(t)
                                        setDetail(null)
                                        if (t === 'Spiele')
                                            run(async () => {
                                                await refresh()
                                            })
                                        if (t === 'Freunde') run(() => social())
                                    }}
                                >
                                    {t}
                                </button>
                            ))}
                        </div>
                        {tab === 'Profil' && (
                            <>
                                <p>
                                    {user.plan} · {user.credits} Credits
                                </p>
                                <form
                                    onSubmit={submit(async (data) => {
                                        await api('/api/me', 'PUT', Object.fromEntries(data))
                                        await refresh()
                                        channel.postMessage('sync')
                                        setNote('Profil gespeichert.')
                                    })}
                                >
                                    <label>
                                        Spielername
                                        <input name="name" required maxLength={24} defaultValue={user.name} />
                                    </label>
                                    <label>
                                        Profilfarbe
                                        <select name="avatar" defaultValue={user.avatar}>
                                            <option value="violet">Violett</option>
                                            <option value="lime">Limette</option>
                                            <option value="mint">Minze</option>
                                        </select>
                                    </label>
                                    <button className="primary" disabled={busy}>
                                        Speichern
                                    </button>
                                </form>
                            </>
                        )}
                        {tab === 'Spiele' && (
                            <>
                                {user.games.map((g) => (
                                    <button
                                        key={g.id}
                                        disabled={busy}
                                        onClick={() =>
                                            run(async () => {
                                                const client = hopriftGame(g.id, api)
                                                setDetail({
                                                    game: g,
                                                    progress: await client.load(),
                                                    leaders: await client.leaderboard(),
                                                })
                                            })
                                        }
                                    >
                                        {g.title} · {g.stats.played} Partien · {g.stats.wins} Siege
                                    </button>
                                ))}
                                {detail ? (
                                    <>
                                        <h3>{detail.game.title}</h3>
                                        <p>
                                            {detail.progress.revision
                                                ? 'Spielstand ' + detail.progress.revision
                                                : 'Kein Cloud-Spielstand'}
                                        </p>
                                        <p>Bestes Ergebnis · {detail.progress.stats.best ?? '–'}</p>
                                        <p>Inventar · {detail.progress.inventory.join(', ') || 'Leer'}</p>
                                        <p>Erfolge · {detail.progress.achievements.join(', ') || 'Keine'}</p>
                                        <h4>Rangliste</h4>
                                        {detail.leaders.length ? (
                                            <ol>
                                                {detail.leaders.map((l, i) => (
                                                    <li key={i}>
                                                        {l.name} · {l.score}
                                                    </li>
                                                ))}
                                            </ol>
                                        ) : (
                                            <p>Noch keine bestätigten Ergebnisse.</p>
                                        )}
                                    </>
                                ) : (
                                    <p>
                                        Wähle ein Spiel für Details. Die Rangliste wertet abgeschlossene
                                        Online-Partien aus.
                                    </p>
                                )}
                            </>
                        )}
                        {tab === 'Freunde' && (
                            <>
                                <p>Dein Freundescode</p>
                                <code>{user.code}</code>
                                <button
                                    onClick={() =>
                                        run(async () => {
                                            await navigator.clipboard.writeText(user.code)
                                            setNote('Code kopiert.')
                                        })
                                    }
                                >
                                    Code kopieren
                                </button>
                                <form
                                    onSubmit={submit(async (data) =>
                                        social('invite', String(data.get('code')).trim())
                                    )}
                                >
                                    <input
                                        aria-label="Freundescode"
                                        name="code"
                                        placeholder="Freundescode eingeben"
                                        required
                                    />
                                    <button className="primary" disabled={busy}>
                                        Anfrage senden
                                    </button>
                                </form>
                                {friends.map((f) => (
                                    <div key={f.code}>
                                        <p>
                                            {f.name} ·{' '}
                                            {f.accepted
                                                ? 'Befreundet'
                                                : f.incoming
                                                  ? 'Neue Anfrage'
                                                  : 'Angefragt'}
                                        </p>
                                        {!f.accepted && f.incoming && (
                                            <button onClick={() => run(() => social('accept', f.code))}>
                                                Annehmen
                                            </button>
                                        )}
                                        <button onClick={() => run(() => social('remove', f.code))}>
                                            Entfernen
                                        </button>
                                    </div>
                                ))}
                            </>
                        )}
                        {tab === 'Passwort' && (
                            <form
                                onSubmit={submit(async (data) => {
                                    await auth('change-password', {
                                        ...Object.fromEntries(data),
                                        revokeOtherSessions: true,
                                    })
                                    dialog.current?.querySelector('form')?.reset()
                                    setNote('Passwort geändert.')
                                })}
                            >
                                <label>
                                    Aktuelles Passwort
                                    <input
                                        type="password"
                                        name="currentPassword"
                                        autoComplete="current-password"
                                        required
                                    />
                                </label>
                                <label>
                                    Neues Passwort
                                    <input
                                        type="password"
                                        name="newPassword"
                                        autoComplete="new-password"
                                        minLength={10}
                                        required
                                    />
                                </label>
                                <button className="primary" disabled={busy}>
                                    Passwort ändern
                                </button>
                            </form>
                        )}
                        <button
                            className="link"
                            onClick={() =>
                                run(async () => {
                                    await auth('sign-out', {})
                                    update(null)
                                    setTab('Anmelden')
                                    channel.postMessage('sync')
                                    dialog.current?.close()
                                })
                            }
                        >
                            Abmelden
                        </button>
                    </>
                )}
                {error && <p role="alert">{error}</p>}
                {note && <p role="status">{note}</p>}
            </dialog>
        </>
    )
}
createRoot(document.getElementById('account')!).render(<Account />)
