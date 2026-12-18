const find = (selector) => document.querySelector(selector)
const cards = [...document.querySelectorAll('article')]
const search = find('.search input')
const hearts = document.querySelectorAll('.heart')
const favorites = new Set()
export function setFavorites(ids) {
    favorites.clear()
    ids.forEach((id) => favorites.add(id))
    render()
}

function render() {
    const query = search.value.trim().toLowerCase()
    const liked = location.hash === '#favoriten'
    const browse = liked || location.hash === '#games' || !!query
    document.body.classList.toggle('browsing', browse)
    find('#heading').textContent = query
        ? 'Suchergebnisse'
        : liked
          ? 'Favoriten'
          : browse
            ? 'Alle Spiele'
            : 'Direkt einsteigen'
    for (const link of document.querySelectorAll('nav a')) {
        if (link.hash === (query ? '#games' : location.hash || '#start'))
            link.setAttribute('aria-current', 'page')
        else link.removeAttribute('aria-current')
    }
    for (const button of hearts) button.setAttribute('aria-pressed', favorites.has(button.dataset.fav))
    for (const game of cards) {
        game.hidden = query
            ? !game.textContent.toLowerCase().includes(query)
            : liked && !favorites.has(game.id)
    }
    find('#empty').hidden = cards.some((game) => !game.hidden)
    find('#empty p').textContent = query
        ? 'Kein Spiel gefunden.'
        : 'Tippe auf das Herz, um ein Spiel hier zu speichern.'
    find('.note').hidden = !find('#empty').hidden
}

const hero = find('.hero')
const title = find('h1')
const initial = [find('.copy strong').textContent, find('.copy p').textContent]
function switchGame() {
    const second = hero.classList.toggle('second')
    const card = cards[Number(second)]
    title.firstChild.textContent = second ? 'Rip' : 'Apex '
    title.lastElementChild.textContent = second ? 'tide' : 'Rush'
    find('.copy strong').textContent = second ? 'Drei Arenen. Präzision zählt.' : initial[0]
    find('.copy p').textContent = second ? 'Trainiere allein oder fordere einen Freund heraus.' : initial[1]
    find('.copy a').href = card.querySelector('a').href
    const heart = find('.copy .heart')
    heart.dataset.fav = card.id
    heart.ariaLabel = card.querySelector('button').ariaLabel
    find('#current').textContent = second ? '02' : '01'
    render()
}
for (const button of document.querySelectorAll('.pager button')) button.onclick = switchGame

function navigate() {
    search.value = ''
    render()
    window.scrollTo(0, 0)
}
window.addEventListener('hashchange', navigate)
for (const link of document.querySelectorAll('a[href^="#"]')) {
    link.onclick = () => {
        if (location.hash === link.hash) navigate()
    }
}
search.oninput = render
window.addEventListener('keydown', (event) => {
    if (
        event.key === '/' &&
        !document.querySelector('dialog[open]') &&
        document.activeElement !== search &&
        !event.ctrlKey &&
        !event.metaKey
    ) {
        event.preventDefault()
        search.focus()
    }
})
render()
